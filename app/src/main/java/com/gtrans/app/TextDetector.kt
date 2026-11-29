package com.gtrans.app

import android.graphics.Bitmap
import android.graphics.Rect
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import java.util.concurrent.TimeUnit
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/** 畫面上的一段英文（座標已換成螢幕座標）。 */
data class TextBox(
    val key: String,
    val rect: Rect,
    val lineHeight: Float,
    val lineCount: Int,
    val bg: Int,
    val fg: Int,
    /** 還原後的背景小圖（蓋在英文上的底） */
    val bgTex: android.graphics.Bitmap? = null,
    /** 英文原本的行距（一行頂端到下一行頂端） */
    val linePitch: Float = lineHeight * 1.3f,
    /** 框邊到文字的距離（rect 比文字大一圈） */
    val inset: Float = 0f,
)

/** 用 ML Kit 在手機上離線辨識英文。 */
class TextDetector {
    private val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)

    private class Raw(val text: String, val rect: Rect, val lineHeight: Float, val lineCount: Int)

    /**
     * @param bounds 截圖在螢幕上的位置
     */
    fun detect(bmp: Bitmap, bounds: Rect): List<TextBox> {
        val result = Tasks.await(recognizer.process(InputImage.fromBitmap(bmp, 0)), 5, TimeUnit.SECONDS)
        val raws = ArrayList<Raw>()
        for (block in result.textBlocks) {
            val bb = block.boundingBox ?: continue
            val lines = block.lines
            if (lines.isEmpty()) continue
            val heights = lines.mapNotNull { it.boundingBox?.height() }
            val lh = if (heights.isEmpty()) bb.height().toFloat() else heights.average().toFloat()
            raws.add(Raw(lines.joinToString("\n") { it.text }, Rect(bb), lh, lines.size))
        }

        val sx = bounds.width().toFloat() / bmp.width
        val sy = bounds.height().toFloat() / bmp.height
        val out = ArrayList<TextBox>()
        for (r in merge(raws)) {
            val key = TextUtil.normalize(r.text)
            if (!isTranslatable(key)) continue
            if (r.rect.height() < 8 || r.rect.width() < 8) continue
            val colors = ColorSampler.sample(bmp, Rect(r.rect).apply { inset(-2, -2) })
            // 蓋的範圍比字稍大一點，邊緣用還原的背景接上
            val pad = maxOf(3, (r.lineHeight * 0.2f).toInt())
            val patch = Rect(r.rect).apply {
                inset(-pad, -pad)
                intersect(0, 0, bmp.width, bmp.height)
            }
            val tex = ColorSampler.sampleTexture(bmp, patch, r.lineHeight.toInt())
            val screen = Rect(
                bounds.left + (patch.left * sx).toInt(),
                bounds.top + (patch.top * sy).toInt(),
                bounds.left + (patch.right * sx).toInt(),
                bounds.top + (patch.bottom * sy).toInt(),
            )
            val pitch = if (r.lineCount > 1) (r.rect.height() - r.lineHeight) / (r.lineCount - 1) else r.lineHeight * 1.3f
            out.add(TextBox(key, screen, r.lineHeight * sy, r.lineCount, colors.bg, colors.fg, tex,
                linePitch = pitch * sy, inset = pad * sy))
        }
        return out
    }

    fun close() = recognizer.close()

    private fun isTranslatable(s: String): Boolean {
        if (TextUtil.hasCjk(s)) return false
        val letters = TextUtil.letterCount(s)
        if (letters < 3) return false
        val visible = s.count { !it.isWhitespace() }
        return visible > 0 && letters.toFloat() / visible >= 0.45f
    }

    /** ML Kit 有時把同一段對話拆成好幾塊，這裡把緊貼在一起、字一樣大的段落合回去。 */
    private fun merge(input: List<Raw>): List<Raw> {
        val list = input.sortedBy { it.rect.top }.toMutableList()
        var changed = true
        while (changed) {
            changed = false
            outer@ for (i in list.indices) {
                for (j in list.indices) {
                    if (i == j) continue
                    val a = list[i]
                    val b = list[j]
                    if (canMerge(a, b)) {
                        list[i] = Raw(
                            a.text + "\n" + b.text,
                            Rect(a.rect).apply { union(b.rect) },
                            (a.lineHeight * a.lineCount + b.lineHeight * b.lineCount) / (a.lineCount + b.lineCount),
                            a.lineCount + b.lineCount,
                        )
                        list.removeAt(j)
                        changed = true
                        break@outer
                    }
                }
            }
        }
        return list
    }

    private fun canMerge(a: Raw, b: Raw): Boolean {
        if (b.rect.top < a.rect.top) return false
        val lh = max(a.lineHeight, b.lineHeight)
        if (abs(a.lineHeight - b.lineHeight) > lh * 0.3f) return false
        val gap = b.rect.top - a.rect.bottom
        if (gap < -lh * 0.4f || gap > lh * 0.6f) return false
        val overlapW = min(a.rect.right, b.rect.right) - max(a.rect.left, b.rect.left)
        if (overlapW < min(a.rect.width(), b.rect.width()) * 0.3f) return false
        // 選單常是一行一個短詞，不要合併；對話至少有一邊是完整句子
        val words = max(a.text.split(' ').size, b.text.split(' ').size)
        return words >= 4
    }
}
