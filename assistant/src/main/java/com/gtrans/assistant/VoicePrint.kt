package com.gtrans.assistant

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import ai.onnxruntime.TensorInfo
import android.content.Context
import org.json.JSONArray
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import kotlin.math.sqrt

/**
 * 聲紋：把一段聲音變成一串代表「聲音特徵」的數字，跟主人的比對。
 * 全部在手機上算，聲音不會傳出去。
 */
object VoicePrint {
    private var env: OrtEnvironment? = null
    private var session: OrtSession? = null
    private val lock = Any()

    private fun file(ctx: Context) = File(ctx.filesDir, "voiceprint.json")

    fun isEnrolled(ctx: Context) = file(ctx).exists()
    fun clear(ctx: Context) { file(ctx).delete() }
    fun modelReady(ctx: Context) = ModelStore.isReady(ctx, AiModel.VOICE)

    fun close() = synchronized(lock) {
        runCatching { session?.close() }
        session = null
    }

    private fun open(ctx: Context): OrtSession = synchronized(lock) {
        session?.let { return it }
        val e = env ?: OrtEnvironment.getEnvironment().also { env = it }
        val s = e.createSession(AiModel.VOICE.file(ctx).absolutePath, OrtSession.SessionOptions())
        session = s
        s
    }

    /** 16-bit PCM（16kHz 單聲道，可含 WAV 檔頭）→ 聲紋 */
    fun embed(ctx: Context, pcmOrWav: ByteArray): FloatArray = synchronized(lock) {
        val s = open(ctx)
        val e = env!!
        val start = if (pcmOrWav.size > 44 && String(pcmOrWav, 0, 4) == "RIFF") 44 else 0
        val bb = ByteBuffer.wrap(pcmOrWav, start, pcmOrWav.size - start).order(ByteOrder.LITTLE_ENDIAN)
        val n = (pcmOrWav.size - start) / 2
        // 最多取 6 秒
        val take = minOf(n, Recorder.RATE * 6)
        val skip = n - take
        val wave = FloatArray(take)
        bb.position(start + skip * 2)
        for (i in 0 until take) wave[i] = bb.short / 32768f
        val name = s.inputNames.first()
        val info = s.inputInfo[name]?.info as? TensorInfo
        val rank = info?.shape?.size ?: 3
        val shape = when (rank) {
            2 -> longArrayOf(1, take.toLong())
            else -> longArrayOf(1, 1, take.toLong())
        }
        OnnxTensor.createTensor(e, FloatBuffer.wrap(wave), shape).use { t ->
            s.run(mapOf(name to t)).use { r ->
                val out = r[0] as OnnxTensor
                val fb = out.floatBuffer
                val v = FloatArray(fb.remaining())
                fb.get(v)
                normalize(v)
            }
        }
    }

    private fun normalize(v: FloatArray): FloatArray {
        var sum = 0.0
        for (x in v) sum += x * x
        val len = sqrt(sum).toFloat().coerceAtLeast(1e-6f)
        return FloatArray(v.size) { v[it] / len }
    }

    fun similarity(a: FloatArray, b: FloatArray): Float {
        if (a.size != b.size) return 0f
        var d = 0f
        for (i in a.indices) d += a[i] * b[i]
        return d
    }

    /** 用幾段錄音建立主人的聲紋；回傳幾段錄音彼此的平均相似度（給使用者參考） */
    fun enroll(ctx: Context, clips: List<ByteArray>): Float {
        val embs = clips.map { embed(ctx, it) }
        val dim = embs.first().size
        val mean = FloatArray(dim)
        for (v in embs) for (i in 0 until dim) mean[i] += v[i]
        val m = normalize(mean)
        val arr = JSONArray()
        m.forEach { arr.put(it.toDouble()) }
        file(ctx).writeText(arr.toString())
        var total = 0f
        var cnt = 0
        for (i in embs.indices) for (j in i + 1 until embs.size) { total += similarity(embs[i], embs[j]); cnt++ }
        return if (cnt > 0) total / cnt else 1f
    }

    private fun owner(ctx: Context): FloatArray? = runCatching {
        val arr = JSONArray(file(ctx).readText())
        FloatArray(arr.length()) { arr.getDouble(it).toFloat() }
    }.getOrNull()

    /** 是不是主人的聲音？回傳相似度（-1 = 沒辦法判斷） */
    fun score(ctx: Context, pcm: ByteArray): Float {
        val o = owner(ctx) ?: return -1f
        if (pcm.size < Recorder.RATE * 2 / 2) return -1f // 不到 0.5 秒
        return similarity(o, embed(ctx, pcm))
    }
}
