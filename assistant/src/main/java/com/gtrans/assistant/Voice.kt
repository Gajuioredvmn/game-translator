package com.gtrans.assistant

import android.annotation.SuppressLint
import android.content.Context
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.speech.tts.TextToSpeech
import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.Locale

/** 錄音（16kHz 單聲道），交給 Gemma 直接「聽」。 */
class Recorder {
    private var rec: AudioRecord? = null
    private var thread: Thread? = null
    private val pcm = ByteArrayOutputStream()
    @Volatile private var running = false

    /** 目前音量 0–1（畫面上顯示用） */
    @Volatile var level = 0f
        private set

    @SuppressLint("MissingPermission")
    fun start() {
        val min = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
        val r = AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, RATE,
            AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, maxOf(min, RATE))
        rec = r
        pcm.reset()
        running = true
        r.startRecording()
        thread = Thread {
            val buf = ByteArray(3200)
            while (running) {
                val n = r.read(buf, 0, buf.size)
                if (n > 0) {
                    synchronized(pcm) { if (pcm.size() < RATE * 2 * MAX_SEC) pcm.write(buf, 0, n) }
                    var peak = 0
                    var i = 0
                    while (i + 1 < n) {
                        val v = (buf[i].toInt() and 0xff) or (buf[i + 1].toInt() shl 8)
                        peak = maxOf(peak, kotlin.math.abs(v.toShort().toInt()))
                        i += 2
                    }
                    level = peak / 32768f
                }
            }
        }.also { it.start() }
    }

    /** 停止並回傳 WAV 檔內容；太短回傳 null。 */
    fun stop(): ByteArray? {
        running = false
        thread?.join(500)
        runCatching { rec?.stop() }
        runCatching { rec?.release() }
        rec = null
        val data = synchronized(pcm) { pcm.toByteArray() }
        if (data.size < RATE * 2 / 2) return null // 不到 0.5 秒
        return wav(data)
    }

    private fun wav(pcm: ByteArray): ByteArray {
        val h = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN)
        h.put("RIFF".toByteArray()).putInt(36 + pcm.size).put("WAVE".toByteArray())
        h.put("fmt ".toByteArray()).putInt(16).putShort(1).putShort(1).putInt(RATE).putInt(RATE * 2)
            .putShort(2).putShort(16)
        h.put("data".toByteArray()).putInt(pcm.size)
        return h.array() + pcm
    }

    companion object {
        const val RATE = 16000
        const val MAX_SEC = 30
    }
}

/** 把回答唸出來（手機內建的離線語音）。可以一句一句接著唸。 */
class Speaker(ctx: Context) {
    private val appCtx = ctx.applicationContext
    /** Kokoro AI 語音一句一句依序產生、播放 */
    private val kokoroExec = java.util.concurrent.Executors.newSingleThreadExecutor()
    private val breezyBuf = StringBuilder()
    private var ready = false
    private val main = android.os.Handler(android.os.Looper.getMainLooper())
    private var pendingCount = 0
    private var finalQueued = false
    private var finalCb: (() -> Unit)? = null
    private var gen = 0
    private var langSet = false
    private val tts: TextToSpeech = TextToSpeech(ctx.applicationContext) { status ->
        ready = status == TextToSpeech.SUCCESS
    }

    init {
        tts.setOnUtteranceProgressListener(object : android.speech.tts.UtteranceProgressListener() {
            override fun onStart(id: String?) {}
            override fun onDone(id: String?) { finished(id) }
            @Deprecated("old API") override fun onError(id: String?) { finished(id) }
            override fun onError(id: String?, code: Int) { finished(id) }
        })
    }

    private fun finished(id: String?) = main.post {
        if (id == null || !id.startsWith("g$gen-")) return@post
        pendingCount--
        check()
    }

    private fun check() {
        if (finalQueued && pendingCount <= 0) {
            finalQueued = false
            val cb = finalCb
            finalCb = null
            cb?.invoke()
        }
    }

    private fun clean(text: String) = text.replace(Regex("```[\\s\\S]*?```"), "（程式碼請看畫面）")
        .replace(Regex("[*#`>|_]"), "").replace(Regex("\\p{So}"), "")
        .replace(Regex("https?://\\S+"), "").trim()

    /** 接著唸一段；last = 這是最後一段，全部唸完呼叫 onDone（主執行緒） */
    fun enqueue(text: String, last: Boolean = false, onDone: (() -> Unit)? = null) = main.post {
        if (last) { finalQueued = true; finalCb = onDone }
        val c = clean(text)
        if (Breezy.enabled(appCtx)) {
            // 台灣腔語音：一次唸整段（每次都要啟動引擎，分句唸會很慢）
            if (c.isNotEmpty()) breezyBuf.append(c).append(' ')
            if (last && breezyBuf.isNotBlank()) {
                val all = breezyBuf.toString().trim(); breezyBuf.setLength(0)
                pendingCount++
                val g = gen
                val kg = Kokoro.playGen
                kokoroExec.execute {
                    val ok = Breezy.speakBlocking(appCtx, all) { kg == Kokoro.playGen }
                    main.post {
                        if (g != gen) return@post
                        if (!ok && ready) {
                            if (!langSet) { tts.language = Locale.TAIWAN; langSet = true }
                            if (tts.speak(all, TextToSpeech.QUEUE_ADD, null, "g$gen-${System.nanoTime()}") == TextToSpeech.SUCCESS) return@post
                        }
                        pendingCount--; check()
                    }
                }
            }
        } else if (c.isNotEmpty() && Kokoro.enabled(appCtx)) {
            pendingCount++
            val g = gen
            val kg = Kokoro.playGen
            kokoroExec.execute {
                val ok = Kokoro.speakBlocking(appCtx, c, kg)
                main.post {
                    if (g != gen) return@post
                    if (!ok && ready) {
                        // AI 語音出問題：這句改用手機內建的聲音
                        if (!langSet) { tts.language = Locale.TAIWAN; langSet = true }
                        if (tts.speak(c, TextToSpeech.QUEUE_ADD, null, "g$gen-${System.nanoTime()}") == TextToSpeech.SUCCESS) return@post
                    }
                    pendingCount--; check()
                }
            }
        } else if (ready && c.isNotEmpty()) {
            if (!langSet) { tts.language = Locale.TAIWAN; langSet = true }
            pendingCount++
            val r = tts.speak(c, TextToSpeech.QUEUE_ADD, null, "g$gen-${System.nanoTime()}")
            // 唸不出來（沒有中文語音）不會有回呼，要自己算完成，不然會一直卡住不聽
            if (r != TextToSpeech.SUCCESS) pendingCount--
            else {
                val g = gen
                main.postDelayed({ if (g == gen && pendingCount > 0) { pendingCount--; check() } }, 4000L + c.length * 250L)
            }
        }
        check()
    }

    /** 從頭唸（會先停掉正在唸的） */
    fun say(text: String, onDone: (() -> Unit)? = null) = main.post {
        // 換新的一句：舊的那句的「唸完」不再呼叫（不然會在唸新句子時就開始聽，聽到自己的聲音）
        stopNow(notify = false)
        enqueue(text, true, onDone)
    }

    private fun stopNow(notify: Boolean = true) {
        runCatching { tts.stop() }
        Kokoro.stopPlayback()
        PcmPlayer.stop()
        breezyBuf.setLength(0)
        gen++
        pendingCount = 0
        val cb = finalCb
        finalCb = null
        finalQueued = false
        if (notify) cb?.invoke()
    }

    fun stop() = main.post { stopNow() }
    fun shutdown() { runCatching { tts.shutdown() } }
}

/**
 * 背景喚醒用的麥克風：自己錄音再交給語音辨識，這樣同一段聲音還能拿來比對聲紋。
 */
class MicPump {
    private var rec: AudioRecord? = null
    private var thread: Thread? = null
    @Volatile private var running = false
    private val queue = java.util.concurrent.LinkedBlockingQueue<ByteArray>(64)
    private var writer: Thread? = null
    @Volatile private var out: java.io.OutputStream? = null
    private var readSide: android.os.ParcelFileDescriptor? = null
    private val session = ByteArrayOutputStream()

    @SuppressLint("MissingPermission")
    fun start(): Boolean {
        if (running) return true
        val min = AudioRecord.getMinBufferSize(Recorder.RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
        val r = runCatching {
            AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, Recorder.RATE,
                AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, maxOf(min, Recorder.RATE))
        }.getOrNull() ?: return false
        if (r.state != AudioRecord.STATE_INITIALIZED) { r.release(); return false }
        rec = r
        running = true
        r.startRecording()
        thread = Thread {
            val buf = ByteArray(1600)
            while (running) {
                val n = r.read(buf, 0, buf.size)
                if (n <= 0) continue
                val chunk = buf.copyOf(n)
                synchronized(session) { if (out != null && session.size() < Recorder.RATE * 2 * 15) session.write(chunk) }
                if (out != null) queue.offer(chunk)
            }
        }.also { it.start() }
        writer = Thread {
            while (running) {
                val c = runCatching { queue.poll(200, java.util.concurrent.TimeUnit.MILLISECONDS) }.getOrNull() ?: continue
                val o = out ?: continue
                runCatching { o.write(c) }.onFailure { out = null }
            }
        }.also { it.start() }
        return true
    }

    /** 開始新的一段：回傳要交給語音辨識的讀取端 */
    fun newSession(): android.os.ParcelFileDescriptor {
        endSession()
        val (r, w) = android.os.ParcelFileDescriptor.createPipe()
        synchronized(session) { session.reset() }
        queue.clear()
        readSide = r
        out = android.os.ParcelFileDescriptor.AutoCloseOutputStream(w)
        return r
    }

    /** 結束這一段，回傳這段的聲音（PCM） */
    fun endSession(): ByteArray? {
        val o = out
        out = null
        runCatching { o?.close() }
        runCatching { readSide?.close() }
        readSide = null
        return synchronized(session) { if (session.size() > 0) session.toByteArray() else null }
    }

    fun stop() {
        endSession()
        running = false
        thread?.join(500)
        writer?.join(500)
        runCatching { rec?.stop() }
        runCatching { rec?.release() }
        rec = null
    }
}

/**
 * 找出這支手機「已安裝」的離線中文語音辨識語言；沒有就幫忙開始下載。
 */
object SpeechLang {
    private val CANDIDATES = listOf("cmn-Hant-TW", "zh-TW", "zh-Hant-TW", "cmn-Hant", "zh-Hant", "yue-Hant-HK", "cmn-Hans-CN", "zh-CN", "zh")
    const val DEFAULT = "cmn-Hant-TW"

    fun current(ctx: Context): String =
        ctx.getSharedPreferences("assistant", Context.MODE_PRIVATE).getString("speech_lang", null) ?: DEFAULT

    private fun save(ctx: Context, s: String) =
        ctx.getSharedPreferences("assistant", Context.MODE_PRIVATE).edit().putString("speech_lang", s).apply()

    private fun intent(lang: String) = android.content.Intent(android.speech.RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
        .putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE_MODEL, android.speech.RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        .putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE, lang)

    private fun pick(list: List<String>): String? {
        for (c in CANDIDATES) list.firstOrNull { it.equals(c, true) }?.let { return it }
        return list.firstOrNull { it.lowercase().startsWith("cmn") || it.lowercase().startsWith("zh") }
    }

    /**
     * 檢查並設定語言。callback（主執行緒）：ok = 已可使用；downloading = 正在下載中文語音。
     */
    fun check(ctx: Context, cb: (ok: Boolean, downloading: Boolean) -> Unit) {
        val main = android.os.Handler(android.os.Looper.getMainLooper())
        if (!android.speech.SpeechRecognizer.isOnDeviceRecognitionAvailable(ctx)) { cb(false, false); return }
        val r = android.speech.SpeechRecognizer.createOnDeviceSpeechRecognizer(ctx)
        runCatching {
            r.checkRecognitionSupport(intent(DEFAULT), { it.run() }, object : android.speech.RecognitionSupportCallback {
                override fun onSupportResult(s: android.speech.RecognitionSupport) {
                    val installed = pick(s.installedOnDeviceLanguages)
                    val pending = pick(s.pendingOnDeviceLanguages)
                    val supported = pick(s.supportedOnDeviceLanguages)
                    main.post {
                        when {
                            installed != null -> { save(ctx, installed); cb(true, false) }
                            pending != null -> { save(ctx, pending); cb(false, true) }
                            supported != null -> {
                                save(ctx, supported)
                                runCatching { r.triggerModelDownload(intent(supported)) }
                                cb(false, true)
                            }
                            else -> cb(false, false)
                        }
                        main.postDelayed({ runCatching { r.destroy() } }, 3000)
                    }
                }
                override fun onError(error: Int) {
                    main.post { runCatching { r.destroy() }; cb(true, false) } // 查不到就照預設試試
                }
            })
        }.onFailure { runCatching { r.destroy() }; cb(true, false) }
    }
}

/**
 * 跟系統語音辨識「同時」錄音（留最近 12 秒），拿說話那一段來比對聲紋。
 */
class RingRecorder {
    private var rec: AudioRecord? = null
    private var thread: Thread? = null
    @Volatile private var running = false
    private val size = Recorder.RATE * 2 * 12
    private val ring = ByteArray(size)
    private var written = 0L
    private var t0 = 0L

    @SuppressLint("MissingPermission")
    fun start(): Boolean {
        if (running) return true
        val min = AudioRecord.getMinBufferSize(Recorder.RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
        val r = runCatching {
            AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, Recorder.RATE,
                AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, maxOf(min, Recorder.RATE))
        }.getOrNull() ?: return false
        if (r.state != AudioRecord.STATE_INITIALIZED) { r.release(); return false }
        rec = r
        running = true
        r.startRecording()
        t0 = android.os.SystemClock.uptimeMillis()
        written = 0
        thread = Thread {
            val buf = ByteArray(1600)
            while (running) {
                val n = r.read(buf, 0, buf.size)
                if (n <= 0) continue
                synchronized(ring) {
                    for (i in 0 until n) ring[((written + i) % size).toInt()] = buf[i]
                    written += n
                }
            }
        }.also { it.start() }
        return true
    }

    /** 取出某段時間（uptime 毫秒）錄到的聲音 */
    fun slice(fromMs: Long, toMs: Long): ByteArray? = synchronized(ring) {
        if (!running) return null
        val bytesPerMs = Recorder.RATE * 2 / 1000
        // 以「現在寫到哪裡」推回時間
        val now = android.os.SystemClock.uptimeMillis()
        val endByte = written - (now - toMs).coerceAtLeast(0) * bytesPerMs
        var startByte = written - (now - fromMs).coerceAtLeast(0) * bytesPerMs
        startByte = maxOf(startByte, written - size, 0)
        val len = ((endByte - startByte) / 2 * 2).toInt()
        if (len < Recorder.RATE) return null // 不到 0.5 秒
        ByteArray(len) { ring[((startByte + it) % size).toInt()] }
    }

    fun stop() {
        running = false
        thread?.join(500)
        runCatching { rec?.stop() }
        runCatching { rec?.release() }
        rec = null
    }

    companion object {
        /** 錄到的是不是幾乎無聲（被系統擋掉） */
        fun isSilent(pcm: ByteArray): Boolean {
            var peak = 0
            var i = 0
            while (i + 1 < pcm.size) {
                val v = ((pcm[i].toInt() and 0xff) or (pcm[i + 1].toInt() shl 8)).toShort().toInt()
                peak = maxOf(peak, kotlin.math.abs(v))
                i += 2
            }
            return peak < 200
        }
    }
}

/**
 * 建立語音辨識：優先用手機的離線辨識；手機沒有離線中文時，改用手機預設的語音辨識（Google，會盡量離線）。
 */
object Recog {
    private fun sp(ctx: Context) = ctx.getSharedPreferences("assistant", Context.MODE_PRIVATE)
    private val LANGS = listOf("zh-TW", "cmn-Hant-TW", "zh-Hant-TW", "zh-CN", "zh")

    /** 一種辨識方式：哪個語音辨識服務（null = 手機的離線辨識）＋ 用哪個語言代碼 */
    data class Combo(val service: android.content.ComponentName?, val lang: String, val label: String)

    /** 手機上所有語音辨識服務，Google 的排前面 */
    private fun services(ctx: Context): List<android.content.ComponentName> {
        val list = runCatching {
            ctx.packageManager.queryIntentServices(android.content.Intent(android.speech.RecognitionService.SERVICE_INTERFACE), 0)
        }.getOrDefault(emptyList())
        fun rank(pkg: String) = when (pkg) {
            "com.google.android.googlequicksearchbox" -> 0
            "com.google.android.tts" -> 1
            "com.google.android.as" -> 2
            else -> 3
        }
        return list.map { android.content.ComponentName(it.serviceInfo.packageName, it.serviceInfo.name) }
            .distinct().sortedBy { rank(it.packageName) }
    }

    /** 依序嘗試的所有組合：離線辨識 → 每個辨識服務 × 每種中文代碼 */
    fun combos(ctx: Context): List<Combo> {
        val out = ArrayList<Combo>()
        if (android.speech.SpeechRecognizer.isOnDeviceRecognitionAvailable(ctx))
            out += Combo(null, SpeechLang.current(ctx), "離線辨識")
        val svcs = services(ctx)
        for (svc in svcs) for (l in LANGS) out += Combo(svc, l, svc.packageName.substringAfterLast('.') + " " + l)
        // 找不到任何服務時，至少試系統預設
        if (svcs.isEmpty()) for (l in LANGS) out += Combo(android.content.ComponentName("", ""), l, "預設 $l")
        return out
    }

    private fun index(ctx: Context) = sp(ctx).getInt("recog_combo", 0)

    fun current(ctx: Context): Combo {
        val all = combos(ctx)
        if (all.isEmpty()) return Combo(null, SpeechLang.current(ctx), "離線辨識")
        return all[index(ctx).coerceIn(0, all.size - 1)]
    }

    /** 這個組合用不了，換下一個；全部試過回傳 false（並從頭開始） */
    fun next(ctx: Context): Boolean {
        val n = combos(ctx).size
        val i = index(ctx) + 1
        if (i >= n) { sp(ctx).edit().putInt("recog_combo", 0).apply(); return false }
        sp(ctx).edit().putInt("recog_combo", i).apply()
        return true
    }

    fun reset(ctx: Context) = sp(ctx).edit().putInt("recog_combo", 0).apply()

    /** 舊介面：是否已經不是離線辨識 */
    fun useStandard(ctx: Context): Boolean = current(ctx).service != null
    fun markStandard(ctx: Context) { next(ctx) }

    fun create(ctx: Context): android.speech.SpeechRecognizer {
        val c = current(ctx)
        return when {
            c.service == null -> android.speech.SpeechRecognizer.createOnDeviceSpeechRecognizer(ctx)
            c.service.packageName.isEmpty() -> android.speech.SpeechRecognizer.createSpeechRecognizer(ctx)
            else -> android.speech.SpeechRecognizer.createSpeechRecognizer(ctx, c.service)
        }
    }

    fun available(ctx: Context) = combos(ctx).isNotEmpty()

    fun lang(ctx: Context) = current(ctx).lang
    fun label(ctx: Context) = current(ctx).label
}
