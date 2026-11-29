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
    /** 還在翻的時候，用預估的中文字數決定字級 */
    val estLen: Int = 0,
    /** 連續幾次辨識沒看到這段英文（偶爾漏認一次不拿掉，避免閃爍） */
    val misses: Int = 0,
)

/** 全螢幕透明圖層：把中文畫在原本英文的位置上，觸控會直接穿透給遊戲。 */
class OverlayView(ctx: Context) : View(ctx) {

    private class Item(
        val rect: RectF,
        val bg: Int,
        val tex: android.graphics.Bitmap?,
        val layout: StaticLayout,
        val textX: Float,
        val textY: Float,
    )

    private var items: List<Item> = emptyList()
    /** 每段文字第一次出現時決定的字級，顯示期間鎖住不變 */
    private val lockedSize = HashMap<String, Float>()
    private val loc = IntArray(2)
    private val bgPaint = Paint().apply { style = Paint.Style.FILL }
    private val texPaint = Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG)
    private val basePaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        textLocale = Locale.TAIWAN
        typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.NORMAL)
    }

    fun setBoxes(list: List<Shown>) {
        val keys = list.map { lockKey(it) }.toHashSet()
        lockedSize.keys.retainAll(keys)
        items = list.map { build(it) }
        invalidate()
    }

    private fun lockKey(s: Shown) = s.box.key

    private fun build(s: Shown): Item {
        val box = s.box
        val rect = RectF(box.rect)
        val inset = box.inset
        val availW = (rect.width() - 2 * inset).toInt().coerceAtLeast(16)
        val availH = rect.height() - 2 * inset
        val multi = box.lineCount > 1
        val align = if (multi) Layout.Alignment.ALIGN_NORMAL else Layout.Alignment.ALIGN_CENTER

        val p = TextPaint(basePaint)
        p.color = box.fg
        val key = lockKey(s)
        val size = lockedSize[key] ?: run {
            // 第一次出現：字級跟英文一樣大（行高的 0.9 倍），放不下才稍微縮小，然後鎖住
            val base = (box.lineHeight * 0.9f).coerceIn(12f, 140f)
            val minSize = max(11f, base * 0.72f)
            val sizing = if (!s.done && s.zh.length < s.estLen) s.zh + "國".repeat(s.estLen - s.zh.length) else s.zh
            var sz = base
            while (sz > minSize) {
                p.textSize = sz
                if (make(sizing, p, availW, align, box.linePitch, multi).height <= availH) break
                sz -= 1f
            }
            lockedSize[key] = sz
            sz
        }
        p.textSize = size
        // 跟遊戲原本的字一樣加一點陰影，任何底色上都看得清楚
        val fgLight = (Color.red(box.fg) * 3 + Color.green(box.fg) * 6 + Color.blue(box.fg)) / 10 > 128
        p.setShadowLayer(max(1.5f, size * 0.08f), size * 0.05f, size * 0.05f,
            if (fgLight) Color.argb(200, 0, 0, 0) else Color.argb(160, 255, 255, 255))
        val layout = make(s.zh, p, availW, align, box.linePitch, multi)
        // 中文比原框多行時，底框往下延伸，不讓字超出底色
        if (layout.height > availH) rect.bottom = rect.top + layout.height + 2 * inset
        // 多行：第一行對齊英文第一行；單行：垂直置中
        val offsetY = if (multi) 0f else max(0f, (availH - layout.height) / 2f)
        return Item(rect, box.bg, box.bgTex, layout, rect.left + inset, rect.top + inset + offsetY)
    }

    /** 多行時行距跟英文原本一樣。 */
    private fun make(text: String, p: TextPaint, width: Int, align: Layout.Alignment, pitch: Float, multi: Boolean): StaticLayout {
        val extra = if (multi) (pitch - p.fontSpacing).coerceIn(-p.textSize * 0.1f, p.textSize * 1.5f) else 0f
        return StaticLayout.Builder.obtain(text, 0, text.length, p, width)
            .setAlignment(align)
            .setIncludePad(false)
            .setLineSpacing(extra, 1f)
            .build()
    }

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
            canvas.translate(it.textX, it.textY)
            it.layout.draw(canvas)
            canvas.restore()
        }
        canvas.restore()
    }
}
