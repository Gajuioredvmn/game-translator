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
