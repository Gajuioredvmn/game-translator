package com.gtrans.assistant

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import java.io.File
import java.nio.FloatBuffer

/**
 * 照片魔法（全部離線）：
 * - 去背：BRIA RMBG-1.4（非商業授權）
 */
object PhotoTools {
    enum class Tool(val model: AiModel, val label: String) {
        CUTOUT(AiModel.RMBG, "去背"),
    }

    /** 從使用者的話判斷要做哪一種（附了照片才會問） */
    fun detect(text: String): Tool? = when {
        Regex("去背|去背景|摳圖|扣圖|背景去掉|背景拿掉|透明背景").containsMatchIn(text) -> Tool.CUTOUT
        else -> null
    }

    private val env by lazy { OrtEnvironment.getEnvironment() }
    private val sessions = HashMap<AiModel, OrtSession>()

    private fun session(ctx: Context, m: AiModel): OrtSession = synchronized(sessions) {
        sessions[m] ?: env.createSession(m.file(ctx).absolutePath, OrtSession.SessionOptions().apply {
            setIntraOpNumThreads(4)
            runCatching { addXnnpack(mapOf("intra_op_num_threads" to "4")) }
        }).also { sessions[m] = it }
    }

    fun release() = synchronized(sessions) { sessions.values.forEach { runCatching { it.close() } }; sessions.clear() }

    /** 背景執行緒呼叫；回傳處理好的圖存成的檔案 */
    fun run(ctx: Context, tool: Tool, imagePath: String, onStage: (String) -> Unit): File {
        if (!ModelStore.isReady(ctx, tool.model))
            throw IllegalStateException("要先到「設定 → 模型管理」下載「${tool.model.label}」")
        val opts = BitmapFactory.Options().apply { inPreferredConfig = Bitmap.Config.ARGB_8888 }
        val src = BitmapFactory.decodeFile(imagePath, opts) ?: throw IllegalStateException("讀不到這張圖")
        val out = when (tool) {
            Tool.CUTOUT -> cutout(ctx, src, onStage)
        }
        val f = File(ChatLog.imageDir(ctx), "photo_${System.currentTimeMillis()}.png")
        f.outputStream().use { out.compress(Bitmap.CompressFormat.PNG, 100, it) }
        ImageGen.saveToGallery(ctx, out)
        return f
    }

    private fun scaleDown(b: Bitmap, maxSide: Int): Bitmap {
        val s = maxSide.toFloat() / maxOf(b.width, b.height)
        return if (s >= 1f) b else Bitmap.createScaledBitmap(b, (b.width * s).toInt().coerceAtLeast(1), (b.height * s).toInt().coerceAtLeast(1), true)
    }

    /** 圖片 → NCHW 浮點陣列 */
    private fun toChw(b: Bitmap, mean: FloatArray, std: FloatArray): FloatArray {
        val w = b.width; val h = b.height
        val px = IntArray(w * h); b.getPixels(px, 0, w, 0, 0, w, h)
        val out = FloatArray(3 * w * h)
        for (i in px.indices) {
            val c = px[i]
            out[i] = (Color.red(c) / 255f - mean[0]) / std[0]
            out[w * h + i] = (Color.green(c) / 255f - mean[1]) / std[1]
            out[2 * w * h + i] = (Color.blue(c) / 255f - mean[2]) / std[2]
        }
        return out
    }

    private fun runModel(s: OrtSession, data: FloatArray, shape: LongArray): FloatArray {
        OnnxTensor.createTensor(env, FloatBuffer.wrap(data), shape).use { t ->
            s.run(mapOf(s.inputNames.first() to t)).use { r ->
                val v = r[0] as OnnxTensor
                val fb = v.floatBuffer
                return FloatArray(fb.remaining()).also { fb.get(it) }
            }
        }
    }

    // ---------- 去背 ----------
    /** 給做遊戲用：把角色圖去背 */
    fun cutoutBitmap(ctx: Context, b: Bitmap): Bitmap = cutout(ctx, b) {}

    private fun cutout(ctx: Context, input: Bitmap, onStage: (String) -> Unit): Bitmap {
        onStage("✂️ 去背中…")
        val s = session(ctx, AiModel.RMBG)
        val src = scaleDown(input, 2048)
        val small = Bitmap.createScaledBitmap(src, 1024, 1024, true)
        val res = runModel(s, toChw(small, floatArrayOf(0.5f, 0.5f, 0.5f), floatArrayOf(1f, 1f, 1f)), longArrayOf(1, 3, 1024, 1024))
        var mn = Float.MAX_VALUE; var mx = -Float.MAX_VALUE
        for (v in res) { if (v < mn) mn = v; if (v > mx) mx = v }
        val range = (mx - mn).takeIf { it > 1e-6f } ?: 1f
        val maskPx = IntArray(1024 * 1024) { i -> Color.argb(((res[i] - mn) / range * 255f).toInt().coerceIn(0, 255), 0, 0, 0) }
        val mask = Bitmap.createScaledBitmap(Bitmap.createBitmap(maskPx, 1024, 1024, Bitmap.Config.ARGB_8888), src.width, src.height, true)
        val w = src.width; val h = src.height
        val px = IntArray(w * h); src.getPixels(px, 0, w, 0, 0, w, h)
        val mp = IntArray(w * h); mask.getPixels(mp, 0, w, 0, 0, w, h)
        for (i in px.indices) px[i] = (px[i] and 0x00FFFFFF) or ((mp[i] ushr 24) shl 24)
        return Bitmap.createBitmap(px, w, h, Bitmap.Config.ARGB_8888)
    }

}
