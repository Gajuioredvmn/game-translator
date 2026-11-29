package com.gtrans.app

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Typeface
import android.os.SystemClock
import android.text.TextPaint
import android.view.View
import java.util.Locale
import kotlin.math.max
import kotlin.math.min

/** 一段已翻好的文字。 */
data class Shown(
    val box: TextBox,
    val zh: String,
    /** false = 還沒翻好：先用底色把英文蓋住，中文翻好才出現 */
    val done: Boolean = true,
    /** 舊參數，保留相容 */
    val estLen: Int = 0,
    /** 連續幾次辨識沒看到這段英文（偶爾漏認一次不拿掉，避免閃爍） */
    val misses: Int = 0,
)

/**
 * 全螢幕透明圖層：把中文畫在原本英文的位置上，觸控會直接穿透給遊戲。
 *
 * 排版規則：中文照英文原本的行數分配，每一行都從英文那一行的「句頭」開始、到「句尾」結束
 * （字距自動拉開或縮緊），整句完整蓋住原本的英文。
 */
class OverlayView(ctx: Context) : View(ctx) {

    private class Line(val text: String, val x: Float, val baseline: Float, val paint: TextPaint)

    private class Item(
        val key: String,
        val rect: RectF,
        val bg: Int,
        val tex: android.graphics.Bitmap?,
        val lines: List<Line>,
        val len: Int,
    )

    private var items: List<Item> = emptyList()
    /** 每段文字決定好的排版，顯示期間鎖住不變 */
    private val lockedLines = HashMap<String, Pair<String, List<Line>>>()
    /** 錯覺用：底框第一次出現的時間（淡入）、中文開始出字的時間（打字機效果） */
    private val appearAt = HashMap<String, Long>()
    private val textStartAt = HashMap<String, Long>()
    private val loc = IntArray(2)
    private val bgPaint = Paint().apply { style = Paint.Style.FILL }
    private val texPaint = Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG)
    private val basePaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        textLocale = Locale.TAIWAN
        typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.NORMAL)
    }

    fun setBoxes(list: List<Shown>) {
        val keys = list.map { it.box.key }.toHashSet()
        lockedLines.keys.retainAll(keys)
        appearAt.keys.retainAll(keys)
        textStartAt.keys.retainAll(keys)
        val now = SystemClock.uptimeMillis()
        for (s in list) {
            appearAt.getOrPut(s.box.key) { now }
            if (s.done && s.zh.isNotEmpty()) textStartAt.getOrPut(s.box.key) { now }
        }
        items = list.map { build(it) }
        invalidate()
    }

    private fun build(s: Shown): Item {
        val box = s.box
        val rect = RectF(box.rect)
        val text = if (s.done) s.zh.replace("\n", "").trim() else ""
        if (text.isEmpty()) return Item(box.key, rect, box.bg, box.bgTex, emptyList(), 0)
        val locked = lockedLines[box.key]
        val lines = if (locked != null && locked.first == text) locked.second else {
            val l = layoutLines(text, box)
            lockedLines[box.key] = text to l
            l
        }
        // 字比原框多出來時（很少見），底框往下延伸蓋住
        lines.lastOrNull()?.let { last ->
            val bottom = last.baseline + last.paint.fontMetrics.descent + box.inset
            if (bottom > rect.bottom) rect.bottom = bottom
        }
        return Item(box.key, rect, box.bg, box.bgTex, lines, lines.sumOf { it.text.length })
    }

    /** 把中文分配到英文原本的每一行，並讓每一行頭尾對齊英文那一行。 */
    private fun layoutLines(text: String, box: TextBox): List<Line> {
        val rows: List<Rect> = box.lines.ifEmpty { listOf(box.rect) }
        // 字太少時只用前面幾行（每行至少一個字）
        val used = rows.take(min(rows.size, text.length))
        val widths = used.map { it.width().coerceAtLeast(1).toFloat() }
        val parts = splitByWidth(text, widths)

        // 統一字級：跟英文一樣高，有一行放不下就整段一起縮（最多縮到 6 成）
        val p0 = TextPaint(basePaint)
        val lineH = used.map { it.height() }.sorted()[used.size / 2].toFloat()
        val base = (lineH * 0.95f).coerceIn(10f, 160f)
        var size = base
        p0.textSize = base
        for ((i, part) in parts.withIndex()) {
            if (part.isEmpty()) continue
            val w = p0.measureText(part)
            if (w > widths[i]) size = min(size, base * widths[i] / w)
        }
        size = max(size, base * 0.6f)

        val fgLight = (Color.red(box.fg) * 3 + Color.green(box.fg) * 6 + Color.blue(box.fg)) / 10 > 128
        val out = ArrayList<Line>()
        for ((i, part) in parts.withIndex()) {
            if (part.isEmpty()) continue
            val r = used[i]
            val p = TextPaint(basePaint)
            p.color = box.fg
            p.textSize = size
            p.setShadowLayer(max(1.5f, size * 0.08f), size * 0.05f, size * 0.05f,
                if (fgLight) Color.argb(200, 0, 0, 0) else Color.argb(160, 255, 255, 255))
            // 字距：讓這一行剛好從英文句頭排到句尾
            val natural = p.measureText(part)
            val spacingPx = (r.width() - natural) / part.length
            p.letterSpacing = (spacingPx / size).coerceIn(-0.3f, 3f)
            val drawn = p.measureText(part)
            // 字距到上限還是太短（例如兩個字蓋一長行）就置中，不要硬拉到很開
            val x = if (drawn < r.width() - size) r.left + (r.width() - drawn) / 2f else r.left.toFloat()
            val fm = p.fontMetrics
            val baseline = r.exactCenterY() - (fm.ascent + fm.descent) / 2f
            out.add(Line(part, x, baseline, p))
        }
        return out
    }

    /** 依每行寬度比例切字；標點不放在行首。 */
    private fun splitByWidth(text: String, widths: List<Float>): List<String> {
        val n = widths.size
        if (n <= 1) return listOf(text)
        val total = widths.sum()
        val counts = IntArray(n) { max(1, Math.round(text.length * widths[it] / total)) }
        // 修正總數
        var diff = text.length - counts.sum()
        var i = n - 1
        var guard = 0
        while (diff != 0 && guard++ < 10_000) {
            if (diff > 0) { counts[i]++; diff-- }
            else if (counts[i] > 1) { counts[i]--; diff++ }
            i = if (i == 0) n - 1 else i - 1
        }
        val parts = ArrayList<String>()
        var pos = 0
        for (c in counts) {
            val end = min(text.length, pos + c)
            parts.add(text.substring(pos, end))
            pos = end
        }
        if (pos < text.length) parts[parts.size - 1] = parts.last() + text.substring(pos)
        // 行首是標點的話，移到上一行行尾
        for (k in 1 until parts.size) {
            while (parts[k].isNotEmpty() && parts[k][0] in NO_LINE_START) {
                parts[k - 1] = parts[k - 1] + parts[k][0]
                parts[k] = parts[k].substring(1)
            }
        }
        return parts
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        if (items.isEmpty()) return
        val now = SystemClock.uptimeMillis()
        var animating = false
        getLocationOnScreen(loc)
        canvas.save()
        canvas.translate(-loc[0].toFloat(), -loc[1].toFloat())
        for (it in items) {
            // 淡入：底框很快地浮現，不會「啪」一下跳出來
            val a = ((now - (appearAt[it.key] ?: now)).toFloat() / FADE_MS).coerceIn(0f, 1f)
            if (a < 1f) animating = true
            val layer = if (a < 1f) canvas.saveLayerAlpha(it.rect, (a * 255).toInt()) else -1

            val tex = it.tex
            if (tex != null && !tex.isRecycled) {
                // 底下的英文用還原的背景蓋掉（平滑放大，跟遊戲的漸層接在一起）
                canvas.drawBitmap(tex, null, it.rect, texPaint)
            } else {
                bgPaint.color = it.bg
                canvas.drawRect(it.rect, bgPaint)
            }

            // 打字機效果：中文一個字一個字出現
            val start = textStartAt[it.key]
            if (start != null && it.len > 0) {
                var remain = (((now - start) * CHARS_PER_SEC) / 1000L).toInt().coerceIn(0, it.len)
                if (remain < it.len) animating = true
                for (line in it.lines) {
                    if (remain <= 0) break
                    val k = min(remain, line.text.length)
                    canvas.drawText(line.text, 0, k, line.x, line.baseline, line.paint)
                    remain -= k
                }
            }
            if (layer >= 0) canvas.restoreToCount(layer)
        }
        canvas.restore()
        if (animating) postInvalidateOnAnimation()
    }

    companion object {
        /** 打字機速度：每秒幾個字（快） */
        private const val CHARS_PER_SEC = 50L
        private const val FADE_MS = 110f
        private const val NO_LINE_START = "，。、！？：；」』）》〉…,.!?:;)"
    }
}
