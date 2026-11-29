package com.gtrans.app

import android.content.Context
import android.graphics.Canvas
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
data class Shown(val box: TextBox, val zh: String)

/** 全螢幕透明圖層：把中文畫在原本英文的位置上，觸控會直接穿透給遊戲。 */
class OverlayView(ctx: Context) : View(ctx) {

    private class Item(
        val rect: RectF,
        val bg: Int,
        val layout: StaticLayout,
        val pad: Float,
        val offsetY: Float,
    )

    private var items: List<Item> = emptyList()
    private val loc = IntArray(2)
    private val bgPaint = Paint().apply { style = Paint.Style.FILL }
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
        val pad = max(2f, box.lineHeight * 0.12f)
        val rect = RectF(box.rect)
        rect.inset(-pad, -pad)
        val availW = (rect.width() - 2 * pad).toInt().coerceAtLeast(16)
        val availH = rect.height() - 2 * pad

        val p = TextPaint(basePaint)
        p.color = box.fg
        // 中文字看起來比英文大，起始字級抓英文行高的 0.8 倍
        var size = (box.lineHeight * 0.8f).coerceIn(12f, 140f)
        val minSize = max(11f, box.lineHeight * 0.5f)
        val align = if (box.lineCount == 1) Layout.Alignment.ALIGN_CENTER else Layout.Alignment.ALIGN_NORMAL
        p.textSize = size
        var layout = make(s.zh, p, availW, align)
        while (layout.height > availH && size > minSize) {
            size -= 1f
            p.textSize = size
            layout = make(s.zh, p, availW, align)
        }
        // 真的放不下就把底框往下延伸，不讓字超出底色
        if (layout.height > availH) rect.bottom = rect.top + layout.height + 2 * pad
        val offsetY = if (box.lineCount == 1) max(0f, (availH - layout.height) / 2f) else 0f
        return Item(rect, box.bg, layout, pad, offsetY)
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
            bgPaint.color = it.bg
            canvas.drawRect(it.rect, bgPaint)
            canvas.save()
            canvas.translate(it.rect.left + it.pad, it.rect.top + it.pad + it.offsetY)
            it.layout.draw(canvas)
            canvas.restore()
        }
        canvas.restore()
    }
}
