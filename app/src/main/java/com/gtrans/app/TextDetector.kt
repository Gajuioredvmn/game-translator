package com.gtrans.app

import android.graphics.Bitmap
import android.graphics.Rect
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.Text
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
    /** 每一行英文在螢幕上的位置 */
    val lines: List<Rect> = emptyList(),
)

/** 用 ML Kit 在手機上離線辨識英文。 */
class TextDetector {
    private val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)

    /** 上一次辨識時，畫面文字中中文字所佔的比例 */
    @Volatile var lastCjkRatio = 0f
        private set

    private class Raw(
        val text: String,
        val rect: Rect,
        val lineHeight: Float,
        val lineCount: Int,
        /** 每一行英文的位置（中文要頭尾對齊這些行） */
        val lines: List<Rect>,
        /** 說話者名字：不跟對話合併 */
        val noMerge: Boolean = false,
    )

    /**
     * @param bounds 截圖在螢幕上的位置
     */
    fun detect(bmp: Bitmap, bounds: Rect): List<TextBox> {
        val result = Tasks.await(recognizer.process(InputImage.fromBitmap(bmp, 0)), 5, TimeUnit.SECONDS)
        val raws = ArrayList<Raw>()
        val all = result.text
        val cjk = all.count { Character.UnicodeScript.of(it.code) == Character.UnicodeScript.HAN }
        val letters = all.count { it.isLetter() }
        lastCjkRatio = if (letters > 20) cjk.toFloat() / letters else 0f
        for (block in result.textBlocks) {
            val bb = block.boundingBox ?: continue
            val lines = block.lines
            if (lines.isEmpty()) continue
            // 每一行先檢查：按鈕圖示（START、R1…）要拿掉，同一行中間空很大的要拆開
            val perLine = lines.map { splitLine(it) }
            val untouched = perLine.all { it.size == 1 && it[0].whole }
            if (untouched) {
                // 第一行是說話者名字（短、沒有標點，下一行用引號或括號開頭）→ 名字自己一段，不跟對話混在一起
                var body = lines
                if (lines.size >= 2 && isSpeakerName(lines[0].text, lines[1].text)) {
                    val nb = lines[0].boundingBox
                    if (nb != null) raws.add(Raw(lines[0].text, Rect(nb), nb.height().toFloat(), 1, listOf(Rect(nb)), noMerge = true))
                    body = lines.drop(1)
                }
                val heights = body.mapNotNull { it.boundingBox?.height() }
                val rect = Rect(body[0].boundingBox ?: bb)
                for (l in body) l.boundingBox?.let { rect.union(it) }
                val lh = if (heights.isEmpty()) rect.height().toFloat() else heights.average().toFloat()
                val lineRects = body.map { l -> l.boundingBox?.let { Rect(it) } ?: Rect(rect) }
                raws.add(Raw(body.joinToString("\n") { it.text }, rect, lh, body.size, lineRects))
            } else {
                for (segs in perLine) for (seg in segs) {
                    raws.add(Raw(seg.text, seg.rect, seg.rect.height().toFloat(), 1, listOf(Rect(seg.rect))))
                }
            }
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
            // 蓋的範圍往外多留一點，英文邊緣才不會漏出來
            val pad = maxOf(5, (r.lineHeight * 0.35f).toInt())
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
                linePitch = pitch * sy, inset = pad * sy,
                lines = r.lines.sortedWith(compareBy({ it.top }, { it.left })).map { l ->
                    Rect(
                        bounds.left + (l.left * sx).toInt(), bounds.top + (l.top * sy).toInt(),
                        bounds.left + (l.right * sx).toInt(), bounds.top + (l.bottom * sy).toInt(),
                    )
                }))
        }
        return out
    }

    fun close() = recognizer.close()

    private class Seg(val text: String, val rect: Rect, val whole: Boolean)

    /**
     * 一行字拆成真正要翻的片段：
     * - 中間空隙超過 1.2 個字高就拆開（例如「START    Pause」是按鈕圖示 + 說明）
     * - 片段開頭/結尾的按鈕名稱（START、SELECT、R1、A…）不翻也不蓋，保留遊戲原本的圖示
     */
    private fun splitLine(line: Text.Line): List<Seg> {
        val lb = line.boundingBox ?: return emptyList()
        val els = line.elements.filter { it.boundingBox != null }.sortedBy { it.boundingBox!!.left }
        if (els.isEmpty()) return listOf(Seg(line.text, Rect(lb), true))
        val gapLimit = lb.height() * 1.2f
        val groups = ArrayList<MutableList<Text.Element>>()
        var cur = mutableListOf(els[0])
        for (i in 1 until els.size) {
            val gap = els[i].boundingBox!!.left - els[i - 1].boundingBox!!.right
            if (gap > gapLimit) {
                groups.add(cur)
                cur = mutableListOf()
            }
            cur.add(els[i])
        }
        groups.add(cur)
        val out = ArrayList<Seg>()
        var changed = groups.size > 1
        for (g in groups) {
            val trimmed = g.toMutableList()
            val lh = lb.height().toFloat()
            while (trimmed.size > 1 && isButton(trimmed[0], trimmed[1], lh, first = true)) { trimmed.removeAt(0); changed = true }
            while (trimmed.size > 1 && isButton(trimmed.last(), trimmed[trimmed.size - 2], lh, first = false)) {
                trimmed.removeAt(trimmed.size - 1); changed = true
            }
            if (trimmed.size == 1 && groups.size > 1 && isButtonWord(trimmed[0].text)) { changed = true; continue }
            val r = Rect(trimmed[0].boundingBox!!)
            for (e in trimmed) r.union(e.boundingBox!!)
            out.add(Seg(trimmed.joinToString(" ") { it.text }, r, false))
        }
        if (!changed && out.size == 1) return listOf(Seg(line.text, Rect(lb), true))
        return out
    }

    /** 全大寫、而且是按鈕名稱（Select、A new day 這種一般句子的字不算）。 */
    private fun isButtonWord(t: String): Boolean {
        val w = t.trim().trim('(', ')', '[', ']', ':')
        return w.isNotEmpty() && w.none { it.isLowerCase() } && w in BUTTONS
    }

    /** 單一字母的按鈕（A、B、X…）要跟旁邊的字隔開一段距離才算按鈕。 */
    private fun isButton(e: Text.Element, neighbor: Text.Element, lh: Float, first: Boolean): Boolean {
        if (!isButtonWord(e.text)) return false
        if (e.text.trim().trim('(', ')', '[', ']', ':').length > 1) return true
        val a = e.boundingBox ?: return false
        val b = neighbor.boundingBox ?: return false
        val gap = if (first) b.left - a.right else a.left - b.right
        return gap > lh * 0.6f
    }

    companion object {
        private val BUTTONS = setOf(
            "START", "SELECT", "L1", "L2", "L3", "R1", "R2", "R3", "LB", "RB", "LT", "RT", "ZL", "ZR",
            "A", "B", "X", "Y", "L", "R", "+", "-", "OPTIONS", "MENU", "SHARE",
        )
    }

    private fun isTranslatable(s: String): Boolean {
        if (TextUtil.hasCjk(s)) return false
        val letters = TextUtil.letterCount(s)
        if (letters < 3) return false
        // 字母表、鍵盤（A B C D…）這種一個字母一格的不是句子，不翻
        val tokens = s.split(' ').filter { it.isNotBlank() }
        if (tokens.isNotEmpty() && tokens.count { it.length <= 1 }.toFloat() / tokens.size >= 0.5f) return false
        if (tokens.none { w -> w.count { it.isLetter() } >= 3 }) return false
        // 一整串沒有空白的長字母（例如 abcdefghijklmn）也不是句子
        if (tokens.size == 1 && tokens[0].length >= 10 && tokens[0].all { it.isLetterOrDigit() } &&
            tokens[0].lowercase().let { w -> w.zipWithNext().count { (a, b) -> b - a == 1 } >= w.length / 2 }) return false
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
                            a.lines + b.lines,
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

    private fun isSpeakerName(first: String, next: String): Boolean {
        val f = first.trim()
        val words = f.split(' ').filter { it.isNotBlank() }
        if (words.isEmpty() || words.size > 3 || f.length > 24) return false
        if (f.any { it in ".,!?:;\"“”(" }) return false
        if (!f[0].isUpperCase()) return false
        val n = next.trimStart()
        return n.isNotEmpty() && n[0] in "\"“'‘(「"
    }

    private fun canMerge(a: Raw, b: Raw): Boolean {
        if (a.noMerge || b.noMerge) return false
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
