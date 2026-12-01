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
    enum class Pack(val id: String, val label: String, val url: String, val size: String) {
        WHISPER_TURBO("whisper_turbo", "Whisper Turbo 語音辨識（最準，稍慢）",
            "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-whisper-turbo.tar.bz2", "約 560 MB"),
        WHISPER_SMALL("whisper_small", "Whisper Small 語音辨識（較快，沒那麼準）",
            "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-whisper-small.tar.bz2", "約 640 MB"),
        KOKORO("kokoro11", "Kokoro AI 語音（自然的中英文說話聲，100 種聲音）",
            "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-int8-multi-lang-v1_1.tar.bz2", "約 150 MB"),
    }

    private fun sp(ctx: Context) = ctx.getSharedPreferences("assistant", Context.MODE_PRIVATE)
    fun dir(ctx: Context, p: Pack) = File(AiModel.dir(ctx), "sherpa_${p.id}")
    fun isReady(ctx: Context, p: Pack) = File(dir(ctx, p), ".ready").exists()

    private val unpacking = ConcurrentHashMap<Pack, String>()

    fun start(ctx: Context, p: Pack) {
        val app = ctx.applicationContext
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
        sp(ctx).edit().remove("sherpa_dl_${p.id}").apply()
        if (p == Pack.KOKORO) Kokoro.release() else Ear.release()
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
    fun setKokoro(ctx: Context, v: Boolean) = sp(ctx).edit().putBoolean("tts_kokoro", v).apply()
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
        .firstOrNull { it.id == VoicePrefs.asr(ctx) && it != SherpaPacks.Pack.KOKORO && SherpaPacks.isReady(ctx, it) }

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
            val enc = SherpaPacks.find(d) { it.contains("encoder") && it.endsWith(".onnx") } ?: throw IllegalStateException("Whisper 模型檔不完整，請刪掉重新下載")
            val dec = SherpaPacks.find(d) { it.contains("decoder") && it.endsWith(".onnx") } ?: throw IllegalStateException("Whisper 模型檔不完整，請刪掉重新下載")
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
