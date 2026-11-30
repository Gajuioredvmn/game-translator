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

/** 把回答唸出來（手機內建的離線語音）。 */
class Speaker(ctx: Context) {
    private var ready = false
    private val main = android.os.Handler(android.os.Looper.getMainLooper())
    @Volatile private var pending: (() -> Unit)? = null
    private val tts = TextToSpeech(ctx.applicationContext) { status ->
        ready = status == TextToSpeech.SUCCESS
    }

    init {
        tts.setOnUtteranceProgressListener(object : android.speech.tts.UtteranceProgressListener() {
            override fun onStart(id: String?) {}
            override fun onDone(id: String?) = finish()
            @Deprecated("old API") override fun onError(id: String?) = finish()
            override fun onError(id: String?, code: Int) = finish()
        })
    }

    private fun finish() {
        val cb = pending
        pending = null
        if (cb != null) main.post(cb)
    }

    /** 唸完（或唸不出來）時呼叫 onDone（主執行緒）。 */
    fun say(text: String, onDone: (() -> Unit)? = null) {
        val clean = text.replace(Regex("[*#`>|_]"), "").replace(Regex("\\p{So}"), "")
            .replace(Regex("https?://\\S+"), "").trim()
        if (!ready || clean.isEmpty()) { onDone?.let { main.post(it) }; return }
        pending = onDone
        tts.language = Locale.TAIWAN
        tts.speak(clean, TextToSpeech.QUEUE_FLUSH, null, "reply${System.nanoTime()}")
    }

    fun stop() {
        runCatching { tts.stop() }
        finish()
    }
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
