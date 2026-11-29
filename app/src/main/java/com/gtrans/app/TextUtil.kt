package com.gtrans.app

import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Rect
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

object TextUtil {
    private val hyphenBreak = Regex("-\\s*\\n\\s*")
    private val spaces = Regex("\\s+")

    /** 把 OCR 的多行文字整理成一句（斷行接起來、多餘空白去掉）。 */
    fun normalize(s: String): String = s.replace(hyphenBreak, "").replace(spaces, " ").trim()

    fun hasCjk(s: String): Boolean = s.any { Character.UnicodeScript.of(it.code) == Character.UnicodeScript.HAN }

    fun letterCount(s: String): Int = s.count { it in 'a'..'z' || it in 'A'..'Z' }

    /** 兩段文字是否「同一句」（容許 OCR 每次辨識有些微差異）。 */
    fun similar(a: String, b: String): Boolean {
        if (a == b) return true
        val la = a.length
        val lb = b.length
        val longest = max(la, lb)
        if (longest == 0) return true
        if (abs(la - lb) > longest * 0.15) return false
        if (longest > 400) return false
        return 1.0 - levenshtein(a.lowercase(), b.lowercase()).toDouble() / longest >= 0.88
    }

    private fun levenshtein(a: String, b: String): Int {
        var prev = IntArray(b.length + 1) { it }
        var cur = IntArray(b.length + 1)
        for (i in 1..a.length) {
            cur[0] = i
            for (j in 1..b.length) {
                val cost = if (a[i - 1] == b[j - 1]) 0 else 1
                cur[j] = min(min(cur[j - 1] + 1, prev[j] + 1), prev[j - 1] + cost)
            }
            val t = prev; prev = cur; cur = t
        }
        return prev[b.length]
    }

    /** 兩個框重疊比例（相對於較小的框）。 */
    fun overlap(a: Rect, b: Rect): Float {
        val l = max(a.left, b.left)
        val t = max(a.top, b.top)
        val r = min(a.right, b.right)
        val btm = min(a.bottom, b.bottom)
        if (r <= l || btm <= t) return 0f
        val inter = (r - l).toFloat() * (btm - t)
        val small = min(a.width().toFloat() * a.height(), b.width().toFloat() * b.height())
        return if (small <= 0f) 0f else inter / small
    }
}

/** 畫面縮小成 128x72 的灰階格子，用來快速判斷畫面有沒有變。 */
object Signature {
    private const val W = 128
    private const val H = 72

    fun of(bmp: Bitmap): ByteArray {
        val s = Bitmap.createScaledBitmap(bmp, W, H, true)
        val px = IntArray(W * H)
        s.getPixels(px, 0, W, 0, 0, W, H)
        if (s !== bmp) s.recycle()
        return ByteArray(px.size) { i ->
            val c = px[i]
            ((Color.red(c) * 3 + Color.green(c) * 6 + Color.blue(c)) / 10).toByte()
        }
    }

    /** 有幾格明顯變了。 */
    fun changedCells(a: ByteArray, b: ByteArray): Int {
        var n = 0
        for (i in a.indices) {
            if (abs((a[i].toInt() and 0xFF) - (b[i].toInt() and 0xFF)) > 8) n++
        }
        return n
    }

    /** 只算指定範圍（截圖座標）內有幾格變了。 */
    fun changedCellsIn(a: ByteArray, b: ByteArray, rects: List<Rect>, imgW: Int, imgH: Int): Int {
        var n = 0
        for (r in rects) {
            val x0 = (r.left * W / imgW).coerceIn(0, W - 1)
            val x1 = (r.right * W / imgW).coerceIn(0, W - 1)
            val y0 = (r.top * H / imgH).coerceIn(0, H - 1)
            val y1 = (r.bottom * H / imgH).coerceIn(0, H - 1)
            for (y in y0..y1) for (x in x0..x1) {
                val i = y * W + x
                if (abs((a[i].toInt() and 0xFF) - (b[i].toInt() and 0xFF)) > 8) n++
            }
        }
        return n
    }

    /** 整個畫面幾乎全黑（截圖可能失敗）。 */
    fun isBlack(a: ByteArray): Boolean = a.all { (it.toInt() and 0xFF) < 6 }
}

/** 取樣框內的底色與字色，讓蓋上去的中文看起來像遊戲原本的字。 */
object ColorSampler {
    data class Colors(val bg: Int, val fg: Int)

    fun sample(bmp: Bitmap, rect: Rect): Colors {
        val l = rect.left.coerceIn(0, bmp.width - 1)
        val t = rect.top.coerceIn(0, bmp.height - 1)
        val r = rect.right.coerceIn(l + 1, bmp.width)
        val b = rect.bottom.coerceIn(t + 1, bmp.height)
        val w = r - l
        val h = b - t
        val step = max(1, kotlin.math.sqrt((w.toDouble() * h) / 3000.0).toInt())
        val count = IntArray(4096)
        val sumR = LongArray(4096)
        val sumG = LongArray(4096)
        val sumB = LongArray(4096)
        val row = IntArray(w)
        var y = t
        while (y < b) {
            bmp.getPixels(row, 0, w, l, y, w, 1)
            var x = 0
            while (x < w) {
                val c = row[x]
                val cr = Color.red(c)
                val cg = Color.green(c)
                val cb = Color.blue(c)
                val bin = ((cr shr 4) shl 8) or ((cg shr 4) shl 4) or (cb shr 4)
                count[bin]++
                sumR[bin] += cr.toLong(); sumG[bin] += cg.toLong(); sumB[bin] += cb.toLong()
                x += step
            }
            y += step
        }
        var bgBin = 0
        for (i in count.indices) if (count[i] > count[bgBin]) bgBin = i
        val bg = avg(bgBin, count, sumR, sumG, sumB)

        // 字色一定要跟底色有明顯的亮度差（漸層底色的另一種灰不算字色）
        val bgL = luma(bg)
        var fgBin = -1
        for (i in count.indices) {
            if (count[i] == 0 || i == bgBin) continue
            val c = avg(i, count, sumR, sumG, sumB)
            if (abs(luma(c) - bgL) < 110) continue
            if (fgBin == -1 || count[i] > count[fgBin]) fgBin = i
        }
        val fg = if (fgBin >= 0) avg(fgBin, count, sumR, sumG, sumB)
        else if (bgL > 140) Color.BLACK else Color.WHITE
        return Colors(bg = bg, fg = fg)
    }

    /**
     * 把文字底下的背景「還原」成一張小圖：切成約一行字大小的格子，每格只取接近底色的像素平均
     * （排除文字和陰影），畫的時候放大平滑，漸層底色也能接得天衣無縫。
     */
    fun sampleTexture(bmp: Bitmap, rect: Rect, cellSize: Int): Bitmap {
        val l = rect.left.coerceIn(0, bmp.width - 1)
        val t = rect.top.coerceIn(0, bmp.height - 1)
        val r = rect.right.coerceIn(l + 1, bmp.width)
        val b = rect.bottom.coerceIn(t + 1, bmp.height)
        val w = r - l
        val h = b - t
        val cs = cellSize.coerceAtLeast(6)
        val cols = (w / cs).coerceIn(2, 64)
        val rows = (h / cs).coerceIn(2, 32)
        val px = IntArray(w * h)
        bmp.getPixels(px, 0, w, l, t, w, h)
        val out = IntArray(cols * rows)
        val lumaHist = IntArray(256)
        for (cy in 0 until rows) {
            val y0 = cy * h / rows
            val y1 = (cy + 1) * h / rows
            for (cx in 0 until cols) {
                val x0 = cx * w / cols
                val x1 = (cx + 1) * w / cols
                java.util.Arrays.fill(lumaHist, 0)
                var n = 0
                for (y in y0 until y1) for (x in x0 until x1) {
                    lumaHist[luma(px[y * w + x]).coerceIn(0, 255)]++
                    n++
                }
                // 出現最多的亮度 = 底色（文字只佔少數）
                var mode = 0
                for (i in 1..255) if (lumaHist[i] > lumaHist[mode]) mode = i
                var sr = 0L; var sg = 0L; var sb = 0L; var m = 0
                for (y in y0 until y1) for (x in x0 until x1) {
                    val c = px[y * w + x]
                    if (abs(luma(c) - mode) <= 18) {
                        sr += Color.red(c); sg += Color.green(c); sb += Color.blue(c); m++
                    }
                }
                out[cy * cols + cx] = if (m > 0) Color.rgb((sr / m).toInt(), (sg / m).toInt(), (sb / m).toInt())
                else Color.rgb(mode, mode, mode)
            }
        }
        // 格子裡有圖示（例如手指游標）時那格會跟周圍差很多：換成周圍正常格子的平均，避免一團模糊
        val lumas = out.map { luma(it) }.sorted()
        val med = lumas[lumas.size / 2]
        val ok = BooleanArray(out.size) { abs(luma(out[it]) - med) <= 45 }
        var gr = 0L; var gg = 0L; var gb = 0L; var gn = 0
        for (i in out.indices) if (ok[i]) { gr += Color.red(out[i]); gg += Color.green(out[i]); gb += Color.blue(out[i]); gn++ }
        if (gn > 0 && gn < out.size) {
            val fixed = out.copyOf()
            for (cy in 0 until rows) for (cx in 0 until cols) {
                val i = cy * cols + cx
                if (ok[i]) continue
                var sr = 0L; var sg = 0L; var sb = 0L; var n = 0
                for (dy in -2..2) for (dx in -2..2) {
                    val x = cx + dx; val y = cy + dy
                    if (x < 0 || y < 0 || x >= cols || y >= rows) continue
                    val j = y * cols + x
                    if (!ok[j]) continue
                    sr += Color.red(out[j]); sg += Color.green(out[j]); sb += Color.blue(out[j]); n++
                }
                fixed[i] = if (n > 0) Color.rgb((sr / n).toInt(), (sg / n).toInt(), (sb / n).toInt())
                else Color.rgb((gr / gn).toInt(), (gg / gn).toInt(), (gb / gn).toInt())
            }
            return Bitmap.createBitmap(fixed, cols, rows, Bitmap.Config.ARGB_8888)
        }
        return Bitmap.createBitmap(out, cols, rows, Bitmap.Config.ARGB_8888)
    }

    private fun avg(bin: Int, n: IntArray, r: LongArray, g: LongArray, b: LongArray): Int {
        val c = n[bin].coerceAtLeast(1)
        return Color.rgb((r[bin] / c).toInt(), (g[bin] / c).toInt(), (b[bin] / c).toInt())
    }

    private fun dist(a: Int, b: Int): Double {
        val dr = (Color.red(a) - Color.red(b)).toDouble()
        val dg = (Color.green(a) - Color.green(b)).toDouble()
        val db = (Color.blue(a) - Color.blue(b)).toDouble()
        return kotlin.math.sqrt(dr * dr + dg * dg + db * db)
    }

    private fun luma(c: Int): Int = (Color.red(c) * 3 + Color.green(c) * 6 + Color.blue(c)) / 10
}
