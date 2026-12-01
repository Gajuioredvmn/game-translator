package com.gtrans.assistant

import android.annotation.SuppressLint
import android.app.DownloadManager
import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.AudioTrack
import android.media.MediaRecorder
import android.net.Uri
import android.util.Log
import com.k2fsa.sherpa.onnx.FeatureConfig
import com.k2fsa.sherpa.onnx.OfflineModelConfig
import com.k2fsa.sherpa.onnx.OfflineRecognizer
import com.k2fsa.sherpa.onnx.OfflineRecognizerConfig
import com.k2fsa.sherpa.onnx.OfflineTts
import com.k2fsa.sherpa.onnx.OfflineTtsConfig
import com.k2fsa.sherpa.onnx.OfflineTtsKokoroModelConfig
import com.k2fsa.sherpa.onnx.OfflineTtsModelConfig
import com.k2fsa.sherpa.onnx.OfflineWhisperModelConfig
import com.k2fsa.sherpa.onnx.SileroVadModelConfig
import com.k2fsa.sherpa.onnx.Vad
import com.k2fsa.sherpa.onnx.VadModelConfig
import org.apache.commons.compress.archivers.tar.TarArchiveInputStream
import org.apache.commons.compress.compressors.bzip2.BZip2CompressorInputStream
import java.io.File
import java.util.concurrent.ConcurrentHashMap

/**
 * 內建語音（sherpa-onnx，全部離線）：
 * - Whisper 語音辨識（取代 Google 語音服務）＋ Silero 偵測有沒有在說話
 * - Kokoro AI 語音（取代手機內建的唸稿聲音）
 */
object SherpaPacks {
    /** url 是 .tar.bz2 壓縮包；files 不是空的就是「直接下載這幾個檔案」 */
    enum class Pack(val id: String, val label: String, val url: String, val size: String, val files: List<String> = emptyList(), val tts: Boolean = false) {
        WHISPER_TURBO("whisper_turbo", "Whisper Turbo 語音辨識（最準，稍慢）",
            "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-whisper-turbo.tar.bz2", "約 560 MB"),
        WHISPER_SMALL("whisper_small", "Whisper Small 語音辨識（較快，沒那麼準）",
            "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-whisper-small.tar.bz2", "約 640 MB"),
        BREEZE_ASR("breeze_asr25", "Breeze ASR 25 語音辨識（聯發科，台灣口音、中英夾雜最準，輸出繁體；比較慢）", "", "約 1.8 GB",
            listOf("https://huggingface.co/MediaTek-Research/Breeze-ASR-25-onnx-250806/resolve/main/breeze-asr-25-half-encoder.int8.onnx",
                "https://huggingface.co/MediaTek-Research/Breeze-ASR-25-onnx-250806/resolve/main/breeze-asr-25-half-decoder.int8.onnx",
                "https://huggingface.co/MediaTek-Research/Breeze-ASR-25-onnx-250806/resolve/main/breeze-asr-25-half-tokens.txt")),
        KOKORO("kokoro11", "Kokoro AI 語音（自然的中英文說話聲，100 種聲音，大陸腔）",
            "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-int8-multi-lang-v1_1.tar.bz2", "約 150 MB", tts = true),
        BREEZY("breezyvoice", "BreezyVoice AI 語音（聯發科，台灣腔）", "", "約 680 MB",
            listOf("https://huggingface.co/BricksDisplay/BreezyVoice-GGUF/resolve/main/breezyvoice-lm-q8_0.gguf",
                "https://huggingface.co/BricksDisplay/BreezyVoice-GGUF/resolve/main/breezyvoice-codec-q8_0.gguf"), tts = true),
    }

    private fun sp(ctx: Context) = ctx.getSharedPreferences("assistant", Context.MODE_PRIVATE)
    fun dir(ctx: Context, p: Pack) = File(AiModel.dir(ctx), "sherpa_${p.id}")
    fun isReady(ctx: Context, p: Pack) = File(dir(ctx, p), ".ready").exists()

    private val unpacking = ConcurrentHashMap<Pack, String>()

    fun start(ctx: Context, p: Pack) {
        val app = ctx.applicationContext
        if (p.files.isNotEmpty()) {
            val d = dir(app, p).also { it.deleteRecursively(); it.mkdirs() }
            val dm = app.getSystemService(DownloadManager::class.java)!!
            val ids = p.files.map { url ->
                dm.enqueue(DownloadManager.Request(Uri.parse(url))
                    .setTitle("離線助理：${p.label.substringBefore('（')}")
                    .setDestinationUri(Uri.fromFile(File(d, url.substringAfterLast('/'))))
                    .setAllowedOverMetered(true))
            }
            sp(app).edit().putString("sherpa_dls_${p.id}", ids.joinToString(",")).apply()
            return
        }
        val dest = File(app.getExternalFilesDir(null), "sherpa_${p.id}.tar.bz2").also { it.delete() }
        val dm = app.getSystemService(DownloadManager::class.java)!!
        val id = dm.enqueue(DownloadManager.Request(Uri.parse(p.url))
            .setTitle("離線助理：${p.label}")
            .setDestinationUri(Uri.fromFile(dest))
            .setAllowedOverMetered(true))
        sp(app).edit().putLong("sherpa_dl_${p.id}", id).apply()
    }

    /** 下載／解壓進度；null = 沒在進行 */
    fun poll(ctx: Context, p: Pack): String? {
        val app = ctx.applicationContext
        unpacking[p]?.let { return it }
        if (p.files.isNotEmpty()) return pollFiles(app, p)
        val id = sp(app).getLong("sherpa_dl_${p.id}", -1L)
        if (id < 0) return null
        val dm = app.getSystemService(DownloadManager::class.java)!!
        dm.query(DownloadManager.Query().setFilterById(id)).use { c ->
            if (!c.moveToFirst()) { sp(app).edit().remove("sherpa_dl_${p.id}").apply(); return null }
            val done = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR))
            val total = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES))
            return when (c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS))) {
                DownloadManager.STATUS_FAILED -> {
                    sp(app).edit().remove("sherpa_dl_${p.id}").apply(); dm.remove(id)
                    "下載失敗，請檢查網路後重試"
                }
                DownloadManager.STATUS_SUCCESSFUL -> {
                    sp(app).edit().remove("sherpa_dl_${p.id}").apply()
                    unpacking[p] = "解壓縮中（約 1～2 分鐘）…"
                    Thread { unpack(app, p) }.start()
                    unpacking[p]
                }
                else -> if (total > 0) "下載中 %d / %d MB（%d%%）".format(done shr 20, total shr 20, done * 100 / total) else "準備下載…"
            }
        }
    }

    /** 好幾個檔案一起下載：全部完成才算好 */
    private fun pollFiles(app: Context, p: Pack): String? {
        val ids = sp(app).getString("sherpa_dls_${p.id}", null)?.split(',')?.mapNotNull { it.toLongOrNull() } ?: return null
        val dm = app.getSystemService(DownloadManager::class.java)!!
        var done = 0L; var total = 0L; var finished = 0; var failed = false
        dm.query(DownloadManager.Query().setFilterById(*ids.toLongArray())).use { c ->
            while (c.moveToNext()) {
                done += c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR))
                total += maxOf(0L, c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES)))
                when (c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS))) {
                    DownloadManager.STATUS_SUCCESSFUL -> finished++
                    DownloadManager.STATUS_FAILED -> failed = true
                }
            }
        }
        if (failed) {
            ids.forEach { dm.remove(it) }
            sp(app).edit().remove("sherpa_dls_${p.id}").apply()
            return "下載失敗，請檢查網路後重試"
        }
        if (finished == ids.size) {
            sp(app).edit().remove("sherpa_dls_${p.id}").apply()
            File(dir(app, p), ".ready").writeText("ok")
            return null
        }
        return if (total > 0) "下載中 %d / %d MB（%d%%）".format(done shr 20, total shr 20, done * 100 / total) else "準備下載…"
    }

    private fun unpack(ctx: Context, p: Pack) {
        val src = File(ctx.getExternalFilesDir(null), "sherpa_${p.id}.tar.bz2")
        val d = dir(ctx, p)
        runCatching {
            d.deleteRecursively(); d.mkdirs()
            TarArchiveInputStream(BZip2CompressorInputStream(src.inputStream().buffered(1 shl 20))).use { tar ->
                var e = tar.nextEntry
                while (e != null) {
                    // 去掉最外層資料夾名稱
                    val rel = e.name.substringAfter('/', e.name)
                    val name = rel.substringAfterLast('/')
                    // Whisper 只留 int8 的模型（省一半空間）
                    val skip = p != Pack.KOKORO && name.endsWith(".onnx") && !name.contains("int8")
                    if (rel.isNotEmpty() && !skip && !e.isDirectory) {
                        val f = File(d, rel)
                        f.parentFile?.mkdirs()
                        f.outputStream().buffered(1 shl 20).use { tar.copyTo(it) }
                    }
                    e = tar.nextEntry
                }
            }
            File(d, ".ready").writeText("ok")
        }.onFailure { Log.w("SherpaPacks", "unpack", it); d.deleteRecursively() }
        src.delete()
        unpacking.remove(p)
    }

    fun delete(ctx: Context, p: Pack) {
        val id = sp(ctx).getLong("sherpa_dl_${p.id}", -1L)
        if (id >= 0) ctx.getSystemService(DownloadManager::class.java)?.remove(id)
        sp(ctx).getString("sherpa_dls_${p.id}", null)?.split(',')?.mapNotNull { it.toLongOrNull() }?.forEach {
            ctx.getSystemService(DownloadManager::class.java)?.remove(it)
        }
        sp(ctx).edit().remove("sherpa_dl_${p.id}").remove("sherpa_dls_${p.id}").apply()
        when (p) { Pack.KOKORO -> Kokoro.release(); Pack.BREEZY -> Unit; else -> Ear.release() }
        dir(ctx, p).deleteRecursively()
    }

    fun find(d: File, test: (String) -> Boolean): File? = d.walkTopDown().firstOrNull { it.isFile && test(it.name) }
}

/** 簡體 ↔ 繁體（OpenCC 字表，打包在 App 裡） */
object ZhConv {
    @Volatile private var s2t: Map<Char, Char>? = null
    @Volatile private var t2s: Map<Char, Char>? = null

    private fun load(ctx: Context, file: String): Map<Char, Char> = runCatching {
        val m = HashMap<Char, Char>(8000)
        ctx.assets.open(file).bufferedReader().forEachLine { line ->
            val parts = line.split('\t')
            if (parts.size >= 2 && parts[0].length == 1) {
                val to = parts[1].trim().split(' ').firstOrNull()
                if (to != null && to.length == 1) m[parts[0][0]] = to[0]
            }
        }
        m
    }.getOrDefault(emptyMap())

    fun toTrad(ctx: Context, s: String): String {
        val m = s2t ?: load(ctx, "opencc_st.txt").also { s2t = it }
        return String(CharArray(s.length) { m[s[it]] ?: s[it] })
    }

    fun toSimp(ctx: Context, s: String): String {
        val m = t2s ?: load(ctx, "opencc_ts.txt").also { t2s = it }
        return String(CharArray(s.length) { m[s[it]] ?: s[it] })
    }
}

/** 語音設定 */
object VoicePrefs {
    private fun sp(ctx: Context) = ctx.getSharedPreferences("assistant", Context.MODE_PRIVATE)
    /** "google" 或 Whisper 的 pack id */
    fun asr(ctx: Context): String = sp(ctx).getString("asr_engine", "google") ?: "google"
    fun setAsr(ctx: Context, v: String) = sp(ctx).edit().putString("asr_engine", v).apply()
    fun kokoro(ctx: Context): Boolean = sp(ctx).getBoolean("tts_kokoro", false)
    fun setKokoro(ctx: Context, v: Boolean) { sp(ctx).edit().putBoolean("tts_kokoro", v).apply(); if (v) sp(ctx).edit().putBoolean("tts_breezy", false).apply() }
    fun breezy(ctx: Context): Boolean = sp(ctx).getBoolean("tts_breezy", false)
    fun setBreezy(ctx: Context, v: Boolean) { sp(ctx).edit().putBoolean("tts_breezy", v).apply(); if (v) sp(ctx).edit().putBoolean("tts_kokoro", false).apply() }
    fun breezyVoice(ctx: Context): String = sp(ctx).getString("breezy_voice", "") ?: ""
    fun setBreezyVoice(ctx: Context, v: String) = sp(ctx).edit().putString("breezy_voice", v).apply()
    /** Kokoro 的聲音編號：3–57 中文女聲，58–102 中文男聲 */
    fun voice(ctx: Context): Int = sp(ctx).getInt("tts_voice", 3)
    fun setVoice(ctx: Context, v: Int) = sp(ctx).edit().putInt("tts_voice", v.coerceIn(3, 102)).apply()
    fun speed(ctx: Context): Float = sp(ctx).getFloat("tts_speed", 1.05f)
}

// ======================= Whisper 語音辨識 =======================

object Ear {
    private const val TAG = "Ear"
    private const val RATE = 16000

    /** 目前選的 Whisper 模型（有下載才算） */
    fun pack(ctx: Context): SherpaPacks.Pack? = SherpaPacks.Pack.entries
        .firstOrNull { it.id == VoicePrefs.asr(ctx) && !it.tts && SherpaPacks.isReady(ctx, it) }

    fun enabled(ctx: Context) = pack(ctx) != null

    private var recognizer: OfflineRecognizer? = null
    private var recognizerPack: SherpaPacks.Pack? = null
    private var vad: Vad? = null
    private var thread: Thread? = null
    @Volatile private var running = false
    /** false 的時候收到的聲音全部丟掉（例如正在唸話，避免聽到自己） */
    @Volatile var accepting = false
    private val lock = Any()

    private fun vadFile(ctx: Context): File {
        val f = File(ctx.filesDir, "silero_vad.onnx")
        if (!f.exists() || f.length() < 1000) ctx.assets.open("silero_vad.onnx").use { i -> f.outputStream().use { i.copyTo(it) } }
        return f
    }

    private fun ensure(ctx: Context) = synchronized(lock) {
        val p = pack(ctx) ?: throw IllegalStateException("沒有下載 Whisper")
        if (recognizer == null || recognizerPack != p) {
            runCatching { recognizer?.release() }
            val d = SherpaPacks.dir(ctx, p)
            val enc = SherpaPacks.find(d) { it.contains("encoder") && it.endsWith(".int8.onnx") } ?: SherpaPacks.find(d) { it.contains("encoder") && it.endsWith(".onnx") } ?: throw IllegalStateException("Whisper 模型檔不完整，請刪掉重新下載")
            val dec = SherpaPacks.find(d) { it.contains("decoder") && it.endsWith(".int8.onnx") } ?: SherpaPacks.find(d) { it.contains("decoder") && it.endsWith(".onnx") } ?: throw IllegalStateException("Whisper 模型檔不完整，請刪掉重新下載")
            val tok = SherpaPacks.find(d) { it.endsWith("tokens.txt") } ?: throw IllegalStateException("Whisper 模型檔不完整，請刪掉重新下載")
            recognizer = OfflineRecognizer(null, OfflineRecognizerConfig(
                featConfig = FeatureConfig(sampleRate = RATE, featureDim = 80),
                modelConfig = OfflineModelConfig(
                    whisper = OfflineWhisperModelConfig(encoder = enc.absolutePath, decoder = dec.absolutePath, language = "zh", task = "transcribe"),
                    tokens = tok.absolutePath, numThreads = 4, modelType = "whisper",
                ),
            ))
            recognizerPack = p
        }
        if (vad == null) vad = Vad(null, VadModelConfig(
            sileroVadModelConfig = SileroVadModelConfig(model = vadFile(ctx).absolutePath, threshold = 0.5f,
                minSilenceDuration = 0.6f, minSpeechDuration = 0.25f, windowSize = 512, maxSpeechDuration = 15f),
            sampleRate = RATE, numThreads = 1))
    }

    /** 把一段聲音轉成文字（繁體） */
    fun transcribe(ctx: Context, samples: FloatArray): String {
        ensure(ctx)
        val r = recognizer ?: return ""
        val s = r.createStream()
        return try {
            s.acceptWaveform(samples, RATE)
            r.decode(s)
            ZhConv.toTrad(ctx, r.getResult(s).text.trim())
        } finally { s.release() }
    }

    /**
     * 開始一直聽：偵測到有人說話 → onSpeech；一句說完 → onText(文字, 這句的 16-bit PCM)。
     * 回呼都在背景執行緒，呼叫端自己切回主執行緒。
     */
    @SuppressLint("MissingPermission")
    fun start(ctx: Context, onSpeech: () -> Unit, onText: (String, ByteArray) -> Unit, onError: (String) -> Unit) {
        if (running) return
        val app = ctx.applicationContext
        running = true
        thread = Thread {
            var rec: AudioRecord? = null
            try {
                ensure(app)
                val min = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
                rec = AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, RATE, AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT, maxOf(min, RATE))
                if (rec.state != AudioRecord.STATE_INITIALIZED) throw IllegalStateException("麥克風打不開")
                rec.startRecording()
                val v = vad!!
                val buf = ShortArray(512)
                var inSpeech = false
                while (running) {
                    val n = rec.read(buf, 0, buf.size)
                    if (n <= 0) continue
                    if (!accepting) { if (inSpeech) { v.reset(); inSpeech = false }; continue }
                    val f = FloatArray(n) { buf[it] / 32768f }
                    v.acceptWaveform(f)
                    if (v.isSpeechDetected() && !inSpeech) { inSpeech = true; onSpeech() }
                    while (!v.empty()) {
                        val seg = v.front().samples
                        v.pop()
                        inSpeech = false
                        if (!accepting) continue
                        val text = runCatching { transcribe(app, seg) }.getOrElse { Log.w(TAG, "decode", it); "" }
                        val pcm = ByteArray(seg.size * 2)
                        for (i in seg.indices) {
                            val s = (seg[i] * 32767f).toInt().coerceIn(-32768, 32767)
                            pcm[2 * i] = (s and 0xFF).toByte(); pcm[2 * i + 1] = (s shr 8 and 0xFF).toByte()
                        }
                        onText(text, pcm)
                    }
                }
            } catch (t: Throwable) {
                Log.w(TAG, "ear", t)
                onError(t.message ?: t.toString())
            } finally {
                runCatching { rec?.stop() }; runCatching { rec?.release() }
                running = false
            }
        }.apply { name = "Ear"; isDaemon = true; start() }
    }

    fun stop() {
        running = false
        accepting = false
        runCatching { thread?.join(1500) }
        thread = null
        synchronized(lock) { runCatching { vad?.reset() } }
    }

    fun isRunning() = running

    fun release() {
        stop()
        synchronized(lock) {
            runCatching { recognizer?.release() }; recognizer = null; recognizerPack = null
            runCatching { vad?.release() }; vad = null
        }
    }
}

// ======================= Kokoro AI 語音 =======================

object Kokoro {
    private const val TAG = "Kokoro"
    private var tts: OfflineTts? = null
    private val lock = Any()
    @Volatile private var track: AudioTrack? = null
    /** 每次停止就 +1，舊的句子就不唸了 */
    @Volatile var playGen = 0

    fun enabled(ctx: Context) = VoicePrefs.kokoro(ctx) && SherpaPacks.isReady(ctx, SherpaPacks.Pack.KOKORO)

    private fun ensure(ctx: Context): OfflineTts = synchronized(lock) {
        tts?.let { return it }
        val d = SherpaPacks.dir(ctx, SherpaPacks.Pack.KOKORO)
        val model = SherpaPacks.find(d) { it.endsWith(".onnx") } ?: throw IllegalStateException("Kokoro 模型檔不完整，請刪掉重新下載")
        val voices = SherpaPacks.find(d) { it == "voices.bin" } ?: throw IllegalStateException("Kokoro 模型檔不完整")
        val tokens = SherpaPacks.find(d) { it == "tokens.txt" } ?: throw IllegalStateException("Kokoro 模型檔不完整")
        val lex = d.walkTopDown().filter { it.isFile && it.name.startsWith("lexicon") && it.name.endsWith(".txt") }
            .sortedBy { if (it.name.contains("en")) 0 else 1 }.joinToString(",") { it.absolutePath }
        val espeak = d.walkTopDown().firstOrNull { it.isDirectory && it.name == "espeak-ng-data" }?.absolutePath.orEmpty()
        val fsts = d.walkTopDown().filter { it.isFile && it.name.endsWith(".fst") }.joinToString(",") { it.absolutePath }
        val t = OfflineTts(null, OfflineTtsConfig(
            model = OfflineTtsModelConfig(
                kokoro = OfflineTtsKokoroModelConfig(model = model.absolutePath, voices = voices.absolutePath,
                    tokens = tokens.absolutePath, dataDir = espeak, lexicon = lex),
                numThreads = 4,
            ),
            ruleFsts = fsts,
            maxNumSentences = 1,
        ))
        tts = t
        t
    }

    /** 唸一段（背景執行緒呼叫，唸完才回傳）；回傳 false = 唸不出來 */
    fun speakBlocking(ctx: Context, text: String, gen: Int, sid: Int = VoicePrefs.voice(ctx)): Boolean {
        val t = runCatching { ensure(ctx) }.getOrElse { Log.w(TAG, "init", it); return false }
        val audio = runCatching { synchronized(lock) { t.generate(ZhConv.toSimp(ctx, text), sid, VoicePrefs.speed(ctx)) } }
            .getOrElse { Log.w(TAG, "gen", it); return false }
        if (gen != playGen || audio.samples.isEmpty()) return true
        val pcm = ShortArray(audio.samples.size) { (audio.samples[it] * 32767f).toInt().coerceIn(-32768, 32767).toShort() }
        val tr = AudioTrack.Builder()
            .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANT)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
            .setAudioFormat(AudioFormat.Builder().setSampleRate(audio.sampleRate).setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                .setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
            .setTransferMode(AudioTrack.MODE_STATIC)
            .setBufferSizeInBytes(pcm.size * 2)
            .build()
        track = tr
        try {
            tr.write(pcm, 0, pcm.size)
            if (gen != playGen) return true
            tr.play()
            val ms = pcm.size * 1000L / audio.sampleRate
            val end = System.currentTimeMillis() + ms + 150
            while (System.currentTimeMillis() < end && gen == playGen) Thread.sleep(40)
        } finally {
            runCatching { tr.stop() }; runCatching { tr.release() }
            if (track === tr) track = null
        }
        return true
    }

    fun stopPlayback() {
        playGen++
        runCatching { track?.pause(); track?.flush() }
    }

    fun release() = synchronized(lock) { runCatching { tts?.release() }; tts = null }
}


/** 播一段 PCM（16-bit 單聲道）；playGen 變了就中途停 */
object PcmPlayer {
    @Volatile var track: AudioTrack? = null

    fun play(pcm: ShortArray, rate: Int, isCurrent: () -> Boolean) {
        if (pcm.isEmpty() || !isCurrent()) return
        val tr = AudioTrack.Builder()
            .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANT)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
            .setAudioFormat(AudioFormat.Builder().setSampleRate(rate).setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                .setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
            .setTransferMode(AudioTrack.MODE_STATIC)
            .setBufferSizeInBytes(pcm.size * 2)
            .build()
        track = tr
        try {
            tr.write(pcm, 0, pcm.size)
            if (!isCurrent()) return
            tr.play()
            val end = System.currentTimeMillis() + pcm.size * 1000L / rate + 150
            while (System.currentTimeMillis() < end && isCurrent()) Thread.sleep(40)
        } finally {
            runCatching { tr.stop() }; runCatching { tr.release() }
            if (track === tr) track = null
        }
    }

    fun stop() { runCatching { track?.pause(); track?.flush() } }
}

// ======================= BreezyVoice 台灣腔 AI 語音 =======================

/**
 * 聯發科 BreezyVoice（台灣腔中文）。引擎是開源的 codec.cpp（打包在 App 裡），
 * 每次唸話啟動一次 tts-cli 把整段文字轉成聲音。
 */
object Breezy {
    private const val TAG = "Breezy"
    private const val EXE = "libtts_cli.so"

    fun enabled(ctx: Context) = VoicePrefs.breezy(ctx) && SherpaPacks.isReady(ctx, SherpaPacks.Pack.BREEZY) && exe(ctx).exists()
    private fun exe(ctx: Context) = File(ctx.applicationInfo.nativeLibraryDir, EXE)
    private fun lm(ctx: Context) = SherpaPacks.find(SherpaPacks.dir(ctx, SherpaPacks.Pack.BREEZY)) { it.startsWith("breezyvoice-lm") }
    private fun codec(ctx: Context) = SherpaPacks.find(SherpaPacks.dir(ctx, SherpaPacks.Pack.BREEZY)) { it.startsWith("breezyvoice-codec") }

    private fun run(ctx: Context, args: List<String>, timeoutSec: Long): Pair<Int, String> {
        val pb = ProcessBuilder(listOf(exe(ctx).absolutePath) + args).redirectErrorStream(true)
        pb.environment()["LD_LIBRARY_PATH"] = ctx.applicationInfo.nativeLibraryDir
        val p = pb.start()
        val out = StringBuilder()
        val reader = Thread { runCatching { p.inputStream.bufferedReader().forEachLine { out.append(it).append('\n') } } }.apply { isDaemon = true; start() }
        if (!p.waitFor(timeoutSec, java.util.concurrent.TimeUnit.SECONDS)) { p.destroyForcibly(); return -1 to "逾時" }
        reader.join(500)
        return p.exitValue() to out.toString()
    }

    /** 內建的聲音名稱（第一次問引擎，之後記住） */
    fun voices(ctx: Context): List<String> {
        val sp = ctx.getSharedPreferences("assistant", Context.MODE_PRIVATE)
        sp.getString("breezy_voices", null)?.let { if (it.isNotEmpty()) return it.split('|') }
        val c = codec(ctx) ?: return emptyList()
        val (code, out) = runCatching { run(ctx, listOf("voices", "--model", c.absolutePath), 60) }.getOrElse { -1 to "" }
        if (code != 0) { Log.w(TAG, "voices: $out"); return emptyList() }
        val list = out.lines().map { it.trim().removePrefix("*").trim().substringBefore(' ').substringBefore('\t') }
            .filter { it.isNotEmpty() && !it.contains(':') && !it.contains('/') && !it.startsWith("[") && it.length < 40 }
            .distinct()
        sp.edit().putString("breezy_voices", list.joinToString("|")).apply()
        return list
    }

    @Volatile var lastError = ""

    /** 唸一段（背景執行緒）；回傳 false = 唸不出來 */
    fun speakBlocking(ctx: Context, text: String, isCurrent: () -> Boolean): Boolean {
        val l = lm(ctx) ?: return false
        val c = codec(ctx) ?: return false
        val wav = File(ctx.cacheDir, "breezy_${System.nanoTime()}.wav")
        val args = mutableListOf("synthesize", "--model", c.absolutePath, "--backbone", l.absolutePath,
            "--text", text.take(1500), "--output", wav.absolutePath, "--n-threads", "6", "--segment-bytes", "240", "--seed", "-1")
        VoicePrefs.breezyVoice(ctx).takeIf { it.isNotEmpty() }?.let { args += listOf("--voice", it) }
        val (code, out) = runCatching { run(ctx, args, 180) }.getOrElse { -1 to (it.message ?: "") }
        if (code != 0 || !wav.exists()) { lastError = out.takeLast(300); Log.w(TAG, "synth failed: $out"); wav.delete(); return false }
        if (!isCurrent()) { wav.delete(); return true }
        val (pcm, rate) = readWav(wav)
        wav.delete()
        PcmPlayer.play(pcm, rate, isCurrent)
        return true
    }

    /** 讀 16-bit PCM 或 32-bit float 的 WAV */
    private fun readWav(f: File): Pair<ShortArray, Int> {
        val b = f.readBytes()
        val bb = java.nio.ByteBuffer.wrap(b).order(java.nio.ByteOrder.LITTLE_ENDIAN)
        var pos = 12; var rate = 24000; var bits = 16; var fmt = 1
        while (pos + 8 <= b.size) {
            val id = String(b, pos, 4, Charsets.US_ASCII); val size = bb.getInt(pos + 4)
            if (id == "fmt ") { fmt = bb.getShort(pos + 8).toInt(); rate = bb.getInt(pos + 12); bits = bb.getShort(pos + 22).toInt() }
            if (id == "data") {
                val start = pos + 8; val end = minOf(b.size, start + size)
                return if (bits == 32 && fmt == 3) {
                    ShortArray((end - start) / 4) { (bb.getFloat(start + it * 4) * 32767f).toInt().coerceIn(-32768, 32767).toShort() } to rate
                } else ShortArray((end - start) / 2) { bb.getShort(start + it * 2) } to rate
            }
            pos += 8 + size + (size and 1)
        }
        return ShortArray(0) to rate
    }
}
