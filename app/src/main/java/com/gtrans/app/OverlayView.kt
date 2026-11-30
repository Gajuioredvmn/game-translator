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

    /**
     * 排版：從英文第一行的句頭開始，用跟英文一樣大的字一行一行排下去（像書一樣），
     * 排滿的行左右對齊到英文那一行的句尾；英文單字（名字等）不會被拆開。
     */
    private fun layoutLines(text: String, box: TextBox): List<Line> {
        val rows: List<Rect> = box.lines.ifEmpty { listOf(box.rect) }
        val tokens = TOKEN.findAll(text).map { it.value }.toList()
        val lineH = rows.map { it.height() }.sorted()[rows.size / 2].toFloat()
        // 字級統一：跟畫面上其他文字的常見大小差不多（文字辨識量到的高度常有誤差，例如把圖示算進去）
        recordHeight(lineH)
        val typical = typicalHeight()
        val h = if (typical > 0f) lineH.coerceIn(typical * 0.85f, typical * 1.15f) else lineH
        // 絕對上限：不超過螢幕高度的 4.5%，不會變超大蓋到選單
        val cap = resources.displayMetrics.heightPixels.coerceAtMost(resources.displayMetrics.widthPixels) * 0.045f
        val base = (h * 0.95f).coerceIn(10f, cap.coerceAtLeast(12f))
        val pitch = if (rows.size > 1) (rows.last().top - rows.first().top).toFloat() / (rows.size - 1) else lineH * 1.35f

        val p = TextPaint(basePaint)
        var size = base
        var lines: List<String>
        // 放不下就整段一起縮小一點（最多縮到 7 成），再不行就往下多排幾行
        while (true) {
            p.textSize = size
            lines = fill(tokens, rows, p, pitch)
            if (lines.size <= rows.size || size <= base * 0.7f) break
            size *= 0.94f
        }

        val fgLight = (Color.red(box.fg) * 3 + Color.green(box.fg) * 6 + Color.blue(box.fg)) / 10 > 128
        val center = rows.size == 1 && box.lineCount == 1 && text.length <= 8
        val out = ArrayList<Line>()
        for ((i, t) in lines.withIndex()) {
            val r = rowAt(rows, i, pitch)
            val lp = TextPaint(basePaint)
            lp.color = box.fg
            lp.textSize = size
            lp.setShadowLayer(max(1.5f, size * 0.08f), size * 0.05f, size * 0.05f,
                if (fgLight) Color.argb(200, 0, 0, 0) else Color.argb(160, 255, 255, 255))
            val natural = lp.measureText(t)
            // 不是最後一行、而且已經快排滿：微調字距讓句尾剛好對齊英文句尾
            if (i < lines.size - 1 && natural > r.width() * 0.8f && t.length > 1) {
                lp.letterSpacing = ((r.width() - natural) / t.length / size).coerceIn(0f, 0.5f)
            }
            val drawn = lp.measureText(t)
            val x = if (center) r.left + (r.width() - drawn) / 2f else r.left.toFloat()
            val fm = lp.fontMetrics
            val baseline = r.exactCenterY() - (fm.ascent + fm.descent) / 2f
            out.add(Line(t, x, baseline, lp))
        }
        return out
    }

    private val recentHeights = ArrayDeque<Float>()

    private fun recordHeight(h: Float) {
        recentHeights.addLast(h)
        while (recentHeights.size > 40) recentHeights.removeFirst()
    }

    /** 最近看到的文字高度的中位數。 */
    private fun typicalHeight(): Float {
        if (recentHeights.size < 3) return 0f
        val sorted = recentHeights.sorted()
        return sorted[sorted.size / 2]
    }

    /** 第 i 行的位置；超過英文行數時依行距往下延伸。 */
    private fun rowAt(rows: List<Rect>, i: Int, pitch: Float): Rect {
        if (i < rows.size) return rows[i]
        val last = rows.last()
        val dy = ((i - rows.size + 1) * pitch).toInt()
        val left = rows.minOf { it.left }
        val right = rows.maxOf { it.right }
        return Rect(left, last.top + dy, right, last.bottom + dy)
    }

    /** 依序把字填進每一行；行首不放標點。 */
    private fun fill(tokens: List<String>, rows: List<Rect>, p: TextPaint, pitch: Float): List<String> {
        val out = ArrayList<String>()
        var cur = StringBuilder()
        var row = 0
        for (tok in tokens) {
            val w = rowAt(rows, row, pitch).width().toFloat()
            val cand = cur.toString() + tok
            val fits = p.measureText(cand.trimEnd()) <= w
            val isPunct = tok.length == 1 && tok[0] in NO_LINE_START
            if (fits || cur.isEmpty() || isPunct) {
                cur.append(tok)
            } else {
                out.add(cur.toString().trim())
                row++
                cur = StringBuilder(tok.trimStart())
            }
        }
        if (cur.isNotBlank()) out.add(cur.toString().trim())
        return out.filter { it.isNotEmpty() }
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        if (items.isEmpty()) return
        getLocationOnScreen(loc)
        canvas.save()
        canvas.translate(-loc[0].toFloat(), -loc[1].toFloat())
        for (it in items) {
            val layer = -1

            val tex = it.tex
            if (tex != null && !tex.isRecycled) {
                // 底下的英文用還原的背景蓋掉（平滑放大，跟遊戲的漸層接在一起）
                canvas.drawBitmap(tex, null, it.rect, texPaint)
            } else {
                bgPaint.color = it.bg
                canvas.drawRect(it.rect, bgPaint)
            }

            // 中文翻好就整句直接出現（不做打字機、淡入效果，減少畫面閃動）
            for (line in it.lines) canvas.drawText(line.text, line.x, line.baseline, line.paint)
            if (layer >= 0) canvas.restoreToCount(layer)
        }
        canvas.restore()
    }

    companion object {
        /** 打字機速度：每秒幾個字（快） */
        private const val CHARS_PER_SEC = 50L
        private const val FADE_MS = 110f
        private const val NO_LINE_START = "，。、！？：；」』）》〉…,.!?:;)"
        /** 英文單字、數字一組不拆；其他每個字一組 */
        private val TOKEN = Regex("[A-Za-z0-9'’\\-]+|\\s+|.")
    }
}
