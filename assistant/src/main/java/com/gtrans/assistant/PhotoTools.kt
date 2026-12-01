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
 * - 放大變清楚：Real-ESRGAN general x4v3
 * - 去背：BRIA RMBG-1.4（非商業授權）
 * - 景深圖：Depth Anything V2 Small
 */
object PhotoTools {
    enum class Tool(val model: AiModel, val label: String) {
        UPSCALE(AiModel.UPSCALE, "放大變清楚"),
        CUTOUT(AiModel.RMBG, "去背"),
        DEPTH(AiModel.DEPTH, "景深圖"),
    }

    /** 從使用者的話判斷要做哪一種（附了照片才會問） */
    fun detect(text: String): Tool? = when {
        Regex("去背|去背景|摳圖|扣圖|背景去掉|背景拿掉|透明背景").containsMatchIn(text) -> Tool.CUTOUT
        Regex("景深|深度圖|深度|3D|立體").containsMatchIn(text) -> Tool.DEPTH
        Regex("放大|變清楚|清晰|高清|畫質|超解析|修復模糊|變大").containsMatchIn(text) -> Tool.UPSCALE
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
            Tool.UPSCALE -> upscale(ctx, src, onStage)
            Tool.CUTOUT -> cutout(ctx, src, onStage)
            Tool.DEPTH -> depth(ctx, src, onStage)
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

    // ---------- 放大 ×4（分塊處理，避免吃光記憶體） ----------
    private fun upscale(ctx: Context, input: Bitmap, onStage: (String) -> Unit): Bitmap {
        val s = session(ctx, AiModel.UPSCALE)
        val src = scaleDown(input, 1024)
        val w = src.width; val h = src.height
        val out = Bitmap.createBitmap(w * 4, h * 4, Bitmap.Config.ARGB_8888)
        val tile = 192; val pad = 8
        val zero = floatArrayOf(0f, 0f, 0f); val one = floatArrayOf(1f, 1f, 1f)
        val tilesX = (w + tile - 1) / tile; val tilesY = (h + tile - 1) / tile
        var done = 0
        for (ty in 0 until tilesY) for (tx in 0 until tilesX) {
            onStage("🔍 放大中 ${done * 100 / (tilesX * tilesY)}%")
            val x0 = tx * tile; val y0 = ty * tile
            val x1 = minOf(x0 + tile, w); val y1 = minOf(y0 + tile, h)
            val px0 = maxOf(0, x0 - pad); val py0 = maxOf(0, y0 - pad)
            val px1 = minOf(w, x1 + pad); val py1 = minOf(h, y1 + pad)
            val part = Bitmap.createBitmap(src, px0, py0, px1 - px0, py1 - py0)
            val pw = part.width; val ph = part.height
            val res = runModel(s, toChw(part, zero, one), longArrayOf(1, 3, ph.toLong(), pw.toLong()))
            val ow = pw * 4; val oh = ph * 4; val n = ow * oh
            // 只貼回中間那塊（去掉重疊邊）
            val cx0 = (x0 - px0) * 4; val cy0 = (y0 - py0) * 4
            val cw = (x1 - x0) * 4; val ch = (y1 - y0) * 4
            val row = IntArray(cw)
            for (yy in 0 until ch) {
                val sy = cy0 + yy
                for (xx in 0 until cw) {
                    val i = sy * ow + cx0 + xx
                    fun c(v: Float) = (v.coerceIn(0f, 1f) * 255f + 0.5f).toInt()
                    row[xx] = Color.rgb(c(res[i]), c(res[n + i]), c(res[2 * n + i]))
                }
                out.setPixels(row, 0, cw, x0 * 4, y0 * 4 + yy, cw, 1)
            }
            done++
        }
        return out
    }

    // ---------- 去背 ----------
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

    // ---------- 景深圖（近的亮、遠的暗，用彩色表示） ----------
    private fun depth(ctx: Context, input: Bitmap, onStage: (String) -> Unit): Bitmap {
        onStage("🌄 算景深中…")
        val s = session(ctx, AiModel.DEPTH)
        val src = scaleDown(input, 1536)
        val side = 518
        val small = Bitmap.createScaledBitmap(src, side, side, true)
        val res = runModel(s, toChw(small, floatArrayOf(0.485f, 0.456f, 0.406f), floatArrayOf(0.229f, 0.224f, 0.225f)),
            longArrayOf(1, 3, side.toLong(), side.toLong()))
        val n = res.size
        val dim = kotlin.math.sqrt(n.toDouble()).toInt()
        var mn = Float.MAX_VALUE; var mx = -Float.MAX_VALUE
        for (v in res) { if (v < mn) mn = v; if (v > mx) mx = v }
        val range = (mx - mn).takeIf { it > 1e-6f } ?: 1f
        val px = IntArray(dim * dim) { i -> colormap((res[i] - mn) / range) }
        return Bitmap.createScaledBitmap(Bitmap.createBitmap(px, dim, dim, Bitmap.Config.ARGB_8888), src.width, src.height, true)
    }

    /** 0（遠）→ 深藍紫，1（近）→ 黃 */
    private fun colormap(t: Float): Int {
        val stops = arrayOf(
            floatArrayOf(0.05f, 0.03f, 0.25f), floatArrayOf(0.35f, 0.05f, 0.55f), floatArrayOf(0.8f, 0.25f, 0.4f),
            floatArrayOf(0.98f, 0.6f, 0.15f), floatArrayOf(0.98f, 0.95f, 0.45f))
        val x = t.coerceIn(0f, 1f) * (stops.size - 1)
        val i = x.toInt().coerceAtMost(stops.size - 2); val f = x - i
        fun ch(k: Int) = ((stops[i][k] * (1 - f) + stops[i + 1][k] * f) * 255).toInt().coerceIn(0, 255)
        return Color.rgb(ch(0), ch(1), ch(2))
    }
}
