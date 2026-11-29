package com.gtrans.app

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import android.view.View
import java.util.Locale
import kotlin.math.max

/** 一段已翻好的文字。 */
data class Shown(
    val box: TextBox,
    val zh: String,
    /** false = AI 還在翻（中文一個字一個字跑出來） */
    val done: Boolean = true,
    /** 還在翻的時候，用預估的中文字數決定字級，字才不會越跑越小 */
    val estLen: Int = 0,
)

/** 全螢幕透明圖層：把中文畫在原本英文的位置上，觸控會直接穿透給遊戲。 */
class OverlayView(ctx: Context) : View(ctx) {

    private class Item(
        val rect: RectF,
        val bg: Int,
        val tex: android.graphics.Bitmap?,
        val layout: StaticLayout,
        val pad: Float,
        val offsetY: Float,
    )

    private var items: List<Item> = emptyList()
    private val loc = IntArray(2)
    private val bgPaint = Paint().apply { style = Paint.Style.FILL }
    private val texPaint = Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG)
    private val basePaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        textLocale = Locale.TAIWAN
        typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.NORMAL)
    }

    fun setBoxes(list: List<Shown>) {
        items = list.map { build(it) }
        invalidate()
    }

    private fun build(s: Shown): Item {
        val box = s.box
        // box.rect 已經包含外圍邊距；pad 是文字離邊的距離
        val pad = max(3f, box.lineHeight * 0.2f)
        val rect = RectF(box.rect)
        val availW = (rect.width() - 2 * pad).toInt().coerceAtLeast(16)
        val availH = rect.height() - 2 * pad

        val p = TextPaint(basePaint)
        p.color = box.fg
        // 中文字看起來比英文大，起始字級抓英文行高的 0.9 倍
        var size = (box.lineHeight * 0.9f).coerceIn(12f, 140f)
        val minSize = max(11f, box.lineHeight * 0.5f)
        val align = if (box.lineCount == 1) Layout.Alignment.ALIGN_CENTER else Layout.Alignment.ALIGN_NORMAL
        val sizing = if (!s.done && s.zh.length < s.estLen) s.zh + "國".repeat(s.estLen - s.zh.length) else s.zh
        p.textSize = size
        var layout = make(sizing, p, availW, align)
        while (layout.height > availH && size > minSize) {
            size -= 1f
            p.textSize = size
            layout = make(sizing, p, availW, align)
        }
        val fitHeight = layout.height
        // 跟遊戲原本的字一樣加一點陰影，任何底色上都看得清楚
        val fgLight = (Color.red(box.fg) * 3 + Color.green(box.fg) * 6 + Color.blue(box.fg)) / 10 > 128
        p.setShadowLayer(max(1.5f, size * 0.08f), size * 0.05f, size * 0.05f,
            if (fgLight) Color.argb(200, 0, 0, 0) else Color.argb(160, 255, 255, 255))
        layout = make(s.zh, p, availW, align)
        // 真的放不下就把底框往下延伸，不讓字超出底色
        val h = max(fitHeight, layout.height)
        if (h > availH) rect.bottom = rect.top + h + 2 * pad
        val offsetY = if (box.lineCount == 1) max(0f, (availH - h) / 2f) else 0f
        return Item(rect, box.bg, box.bgTex, layout, pad, offsetY)
    }

    private fun make(text: String, p: TextPaint, width: Int, align: Layout.Alignment): StaticLayout =
        StaticLayout.Builder.obtain(text, 0, text.length, p, width)
            .setAlignment(align)
            .setIncludePad(false)
            .setLineSpacing(0f, 1.05f)
            .build()

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        if (items.isEmpty()) return
        getLocationOnScreen(loc)
        canvas.save()
        canvas.translate(-loc[0].toFloat(), -loc[1].toFloat())
        for (it in items) {
            val tex = it.tex
            if (tex != null && !tex.isRecycled) {
                // 底下的英文用還原的背景蓋掉（平滑放大，跟遊戲的漸層接在一起）
                canvas.drawBitmap(tex, null, it.rect, texPaint)
            } else {
                bgPaint.color = it.bg
                canvas.drawRect(it.rect, bgPaint)
            }
            canvas.save()
            canvas.translate(it.rect.left + it.pad, it.rect.top + it.pad + it.offsetY)
            it.layout.draw(canvas)
            canvas.restore()
        }
        canvas.restore()
    }
}
