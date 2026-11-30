package com.gtrans.assistant

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.annotation.SuppressLint
import android.graphics.Color
import android.graphics.Path
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.graphics.Rect
import android.os.Bundle
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast

/**
 * 自動練功：在畫面上放幾個點，按 ▶ 後照順序一直點（只在開始時的那個遊戲裡點）。
 * 遇到付款視窗、其他 App 就自動暫停，回到遊戲才繼續。
 */
class AutoPlayService : AccessibilityService() {

    /** 一個點：位置與動作種類 */
    class Point(var x: Float, var y: Float, var type: Int, var view: TextView? = null)

    private lateinit var wm: WindowManager
    private val main = Handler(Looper.getMainLooper())
    private val points = ArrayList<Point>()
    private var panel: LinearLayout? = null
    private var playBtn: TextView? = null
    private var statusView: TextView? = null

    private var playing = false
    private var index = 0
    /** 開始練功時的遊戲，只在它裡面點 */
    private var targetPkg: String? = null
    @Volatile private var currentPkg: String? = null

    override fun onServiceConnected() {
        instance = this
        wm = getSystemService(WindowManager::class.java)!!
        loadPoints()
    }

    /** 設定裡開關練功面板 */
    fun setPanelVisible(on: Boolean) = main.post {
        if (on) { if (currentPkg?.let { isGame(it) } == true) showPanel() } else { stopPlay(); removeAll() }
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        val pkg = event?.packageName?.toString() ?: return
        if (event.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
        if (pkg == packageName || pkg == "com.android.systemui") return
        currentPkg = pkg
        // 練功面板只在遊戲裡出現
        if (!playing && Prefs.panel(this)) {
            if (isGame(pkg)) showPanel() else if (panel != null) removeAll()
        }
    }

    private val gameCache = HashMap<String, Boolean>()

    @Suppress("DEPRECATION")
    private fun isGame(pkg: String): Boolean = gameCache.getOrPut(pkg) {
        runCatching {
            val ai = packageManager.getApplicationInfo(pkg, 0)
            ai.category == android.content.pm.ApplicationInfo.CATEGORY_GAME ||
                (ai.flags and android.content.pm.ApplicationInfo.FLAG_IS_GAME) != 0
        }.getOrDefault(false)
    }

    override fun onInterrupt() {}

    override fun onDestroy() {
        stopPlay()
        removeAll()
        if (instance === this) instance = null
        super.onDestroy()
    }

    // ---------- 控制面板 ----------

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

    private fun overlayParams(w: Int, h: Int, touchable: Boolean) = WindowManager.LayoutParams(
        w, h,
        WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS or
            (if (touchable) 0 else WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE),
        PixelFormat.TRANSLUCENT,
    ).apply { gravity = Gravity.TOP or Gravity.START }

    private fun button(text: String, onClick: () -> Unit) = TextView(this).apply {
        this.text = text
        textSize = 18f
        setTextColor(Color.WHITE)
        gravity = Gravity.CENTER
        setPadding(0, dp(6), 0, dp(6))
        setOnClickListener { onClick() }
    }

    private fun showPanel() {
        if (panel != null) return
        val p = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = GradientDrawable().apply { setColor(0xCC20304A.toInt()); cornerRadius = dp(12).toFloat() }
            setPadding(dp(4), dp(4), dp(4), dp(4))
        }
        p.addView(TextView(this).apply {
            text = "練功"; textSize = 11f; setTextColor(0xFF7FD3C4.toInt()); gravity = Gravity.CENTER
        })
        p.addView(button("＋") { addPoint() })
        playBtn = button("▶") { if (playing) stopPlay() else startPlay() }
        p.addView(playBtn)
        p.addView(button("✕") { clearPoints() })
        p.addView(button("—") { togglePoints() })
        statusView = TextView(this).apply { textSize = 10f; setTextColor(Color.WHITE); gravity = Gravity.CENTER }
        p.addView(statusView)
        val lp = overlayParams(dp(48), WindowManager.LayoutParams.WRAP_CONTENT, true).apply {
            x = 0; y = resources.displayMetrics.heightPixels / 4
        }
        makeDraggable(p, lp)
        wm.addView(p, lp)
        panel = p
        points.forEach { showMarker(it) }
    }

    /** 面板可以拖到不擋路的地方 */
    @SuppressLint("ClickableViewAccessibility")
    private fun makeDraggable(v: View, lp: WindowManager.LayoutParams) {
        var sx = 0f; var sy = 0f; var ox = 0; var oy = 0
        v.setOnTouchListener { _, e ->
            when (e.actionMasked) {
                MotionEvent.ACTION_DOWN -> { sx = e.rawX; sy = e.rawY; ox = lp.x; oy = lp.y; false }
                MotionEvent.ACTION_MOVE -> {
                    lp.x = ox + (e.rawX - sx).toInt(); lp.y = oy + (e.rawY - sy).toInt()
                    runCatching { wm.updateViewLayout(v, lp) }
                    true
                }
                else -> false
            }
        }
    }

    // ---------- 點 ----------

    private fun typeLabel(t: Int) = TYPES[t % TYPES.size]

    private fun addPoint() {
        if (playing) return
        val m = resources.displayMetrics
        val pt = Point(m.widthPixels / 2f, m.heightPixels / 2f, 0)
        points.add(pt)
        showMarker(pt)
        savePoints()
        Toast.makeText(this, "拖到要點的位置；點一下可換成「按住／左滑／右滑」", Toast.LENGTH_SHORT).show()
    }

    @SuppressLint("ClickableViewAccessibility")
    private fun showMarker(pt: Point) {
        val size = dp(52)
        val v = TextView(this).apply {
            gravity = Gravity.CENTER
            textSize = 11f
            setTextColor(Color.WHITE)
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(0x99E0524A.toInt())
                setStroke(dp(2), Color.WHITE)
            }
        }
        pt.view = v
        refreshLabel(pt)
        val lp = overlayParams(size, size, true).apply {
            x = (pt.x - size / 2).toInt(); y = (pt.y - size / 2).toInt()
        }
        var sx = 0f; var sy = 0f; var ox = 0; var oy = 0; var moved = false
        v.setOnTouchListener { _, e ->
            when (e.actionMasked) {
                MotionEvent.ACTION_DOWN -> { sx = e.rawX; sy = e.rawY; ox = lp.x; oy = lp.y; moved = false }
                MotionEvent.ACTION_MOVE -> {
                    val dx = e.rawX - sx; val dy = e.rawY - sy
                    if (kotlin.math.abs(dx) + kotlin.math.abs(dy) > dp(6)) moved = true
                    lp.x = ox + dx.toInt(); lp.y = oy + dy.toInt()
                    runCatching { wm.updateViewLayout(v, lp) }
                }
                MotionEvent.ACTION_UP -> {
                    if (moved) {
                        pt.x = lp.x + size / 2f; pt.y = lp.y + size / 2f
                    } else {
                        pt.type = (pt.type + 1) % TYPES.size
                        refreshLabel(pt)
                    }
                    savePoints()
                }
            }
            true
        }
        wm.addView(v, lp)
    }

    private fun refreshLabel(pt: Point) {
        pt.view?.text = "${points.indexOf(pt) + 1}\n${typeLabel(pt.type)}"
    }

    private fun clearPoints() {
        if (playing) stopPlay()
        points.forEach { p -> p.view?.let { runCatching { wm.removeView(it) } } }
        points.clear()
        savePoints()
    }

    private var pointsHidden = false

    private fun togglePoints() {
        pointsHidden = !pointsHidden
        points.forEach { it.view?.visibility = if (pointsHidden) View.GONE else View.VISIBLE }
    }

    /** 練功時點點不接受觸控，模擬的點擊才會打到遊戲上 */
    private fun setMarkersTouchable(on: Boolean) {
        for (p in points) {
            val v = p.view ?: continue
            val lp = v.layoutParams as? WindowManager.LayoutParams ?: continue
            lp.flags = if (on) lp.flags and WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE.inv()
            else lp.flags or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
            v.alpha = if (on) 1f else 0.35f
            runCatching { wm.updateViewLayout(v, lp) }
        }
    }

    private fun savePoints() {
        Prefs.setPoints(this, points.joinToString(";") { "${it.x.toInt()},${it.y.toInt()},${it.type}" })
        points.forEach { refreshLabel(it) }
    }

    private fun loadPoints() {
        points.clear()
        for (s in Prefs.points(this).split(';')) {
            val f = s.split(',')
            if (f.size == 3) {
                val x = f[0].toFloatOrNull() ?: continue
                val y = f[1].toFloatOrNull() ?: continue
                points.add(Point(x, y, f[2].toIntOrNull() ?: 0))
            }
        }
    }

    private fun removeAll() {
        points.forEach { p -> p.view?.let { runCatching { wm.removeView(it) } }; p.view = null }
        panel?.let { runCatching { wm.removeView(it) } }
        panel = null
    }

    // ---------- 自動點 ----------

    fun startPlay() = main.post {
        if (playing) return@post
        if (points.isEmpty()) {
            Toast.makeText(this, "先按 ＋ 放一個要點的位置", Toast.LENGTH_SHORT).show()
            return@post
        }
        val pkg = currentPkg
        if (pkg == null || pkg == packageName) {
            Toast.makeText(this, "請先打開遊戲，再按 ▶", Toast.LENGTH_SHORT).show()
            return@post
        }
        if (Safety.isMoneyApp(pkg)) {
            Toast.makeText(this, "這是付款或購物 App，不能自動點", Toast.LENGTH_SHORT).show()
            return@post
        }
        targetPkg = pkg
        playing = true
        index = 0
        playBtn?.text = "■"
        setMarkersTouchable(false)
        step()
    }

    fun stopPlay() = main.post {
        playing = false
        main.removeCallbacksAndMessages(TOKEN)
        playBtn?.text = "▶"
        statusView?.text = ""
        setMarkersTouchable(true)
    }

    private fun step() {
        if (!playing) return
        val gap = Prefs.tapGapMs(this).toLong()
        // 不在原本的遊戲裡（跳出付款視窗、切到別的 App）就暫停，不亂點
        if (currentPkg != targetPkg) {
            statusView?.text = "暫停"
            main.postAtTime({ step() }, TOKEN, android.os.SystemClock.uptimeMillis() + 500)
            return
        }
        statusView?.text = "練功中"
        val pt = points[index % points.size]
        index++
        val hold = Prefs.holdMs(this).toLong()
        val path = Path().apply { moveTo(pt.x, pt.y) }
        val swipe = dp(160).toFloat()
        val dur = when (pt.type) {
            0 -> 60L
            1 -> hold
            2 -> { path.lineTo(pt.x - swipe, pt.y); hold }
            else -> { path.lineTo(pt.x + swipe, pt.y); hold }
        }
        val g = GestureDescription.Builder().addStroke(GestureDescription.StrokeDescription(path, 0, dur)).build()
        dispatchGesture(g, null, null)
        main.postAtTime({ step() }, TOKEN, android.os.SystemClock.uptimeMillis() + dur + gap)
    }

    // ---------- 代為操控用 ----------

    fun currentPackage(): String? = runCatching { rootInActiveWindow?.packageName?.toString() }.getOrNull() ?: currentPkg

    fun appLabel(pkg: String?): String {
        if (pkg == null) return "（不明）"
        return runCatching {
            packageManager.getApplicationLabel(packageManager.getApplicationInfo(pkg, 0)).toString()
        }.getOrDefault(pkg)
    }

    private fun labelOf(n: AccessibilityNodeInfo): String {
        val own = (n.text ?: n.contentDescription ?: n.hintText)?.toString()?.trim().orEmpty()
        if (own.isNotEmpty()) return own
        // 按鈕本身沒有字，就拿裡面的字
        val sb = StringBuilder()
        fun dig(c: AccessibilityNodeInfo, depth: Int) {
            if (depth > 4 || sb.length > 40) return
            for (i in 0 until c.childCount) {
                val ch = c.getChild(i) ?: continue
                val t = (ch.text ?: ch.contentDescription)?.toString()?.trim().orEmpty()
                if (t.isNotEmpty()) { if (sb.isNotEmpty()) sb.append(' '); sb.append(t) }
                dig(ch, depth + 1)
            }
        }
        dig(n, 0)
        return sb.toString().take(60)
    }

    /** 把畫面整理成「編號＋元件」的清單給 AI 看 */
    fun readScreen(): Agent.Screen {
        val root = runCatching { rootInActiveWindow }.getOrNull()
            ?: return Agent.Screen("", emptyMap(), emptyMap())
        val lines = StringBuilder()
        val nodes = HashMap<Int, AccessibilityNodeInfo>()
        val labels = HashMap<Int, String>()
        var id = 0
        var count = 0
        fun walk(n: AccessibilityNodeInfo, insideButton: Boolean) {
            if (count > 90 || lines.length > 2600) return
            if (!n.isVisibleToUser) return
            var inButton = insideButton
            when {
                n.isEditable -> {
                    if (n.isPassword) {
                        lines.append("密碼欄（不可操作）\n")
                    } else {
                        id++; nodes[id] = n
                        val hint = n.hintText?.toString().orEmpty()
                        val cur = n.text?.toString().orEmpty()
                        labels[id] = hint.ifEmpty { "輸入框" }
                        lines.append("[$id] 輸入框「${hint.ifEmpty { n.contentDescription ?: "" }}」")
                        if (cur.isNotEmpty() && cur != hint) lines.append(" 目前內容：").append(cur.take(80))
                        lines.append('\n')
                    }
                    count++
                }
                (n.isClickable || n.isLongClickable) && !insideButton -> {
                    val l = labelOf(n)
                    id++; nodes[id] = n; labels[id] = l
                    val kind = n.className?.toString()?.substringAfterLast('.')?.let {
                        when {
                            it.contains("Switch") || it.contains("CheckBox") -> if (n.isChecked) "開關(開)" else "開關(關)"
                            it.contains("ImageButton") || it.contains("ImageView") -> "圖示按鈕"
                            else -> "按鈕"
                        }
                    } ?: "按鈕"
                    lines.append("[$id] $kind「${l.ifEmpty { "沒有文字" }}」\n")
                    inButton = true
                    count++
                }
                !insideButton -> {
                    val t = (n.text ?: n.contentDescription)?.toString()?.trim().orEmpty()
                    if (t.isNotEmpty()) { lines.append("文字：").append(t.take(100)).append('\n'); count++ }
                }
            }
            if (n.isScrollable && !insideButton) lines.append("（這裡可以捲動）\n")
            for (i in 0 until n.childCount) n.getChild(i)?.let { walk(it, inButton) }
        }
        walk(root, false)
        return Agent.Screen(lines.toString().trim(), nodes, labels)
    }

    private fun tapAt(x: Float, y: Float) {
        val path = Path().apply { moveTo(x, y) }
        dispatchGesture(GestureDescription.Builder().addStroke(GestureDescription.StrokeDescription(path, 0, 60)).build(), null, null)
    }

    fun click(n: AccessibilityNodeInfo): Boolean {
        if (runCatching { n.performAction(AccessibilityNodeInfo.ACTION_CLICK) }.getOrDefault(false)) return true
        val r = Rect(); n.getBoundsInScreen(r)
        if (r.isEmpty) return false
        tapAt(r.exactCenterX(), r.exactCenterY())
        return true
    }

    fun setText(n: AccessibilityNodeInfo, text: String): Boolean {
        runCatching { n.performAction(AccessibilityNodeInfo.ACTION_FOCUS) }
        val args = Bundle().apply { putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text) }
        return runCatching { n.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args) }.getOrDefault(false)
    }

    fun scroll(down: Boolean) {
        var best: AccessibilityNodeInfo? = null
        var bestArea = 0
        fun find(n: AccessibilityNodeInfo) {
            if (n.isScrollable && n.isVisibleToUser) {
                val r = Rect(); n.getBoundsInScreen(r)
                val a = r.width() * r.height()
                if (a > bestArea) { bestArea = a; best = n }
            }
            for (i in 0 until n.childCount) n.getChild(i)?.let { find(it) }
        }
        runCatching { rootInActiveWindow }.getOrNull()?.let { find(it) }
        val ok = best?.performAction(
            if (down) AccessibilityNodeInfo.ACTION_SCROLL_FORWARD else AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD) ?: false
        if (!ok) {
            val m = resources.displayMetrics
            val x = m.widthPixels / 2f
            val path = Path().apply {
                moveTo(x, m.heightPixels * if (down) 0.75f else 0.3f)
                lineTo(x, m.heightPixels * if (down) 0.3f else 0.75f)
            }
            dispatchGesture(GestureDescription.Builder().addStroke(GestureDescription.StrokeDescription(path, 0, 350)).build(), null, null)
        }
    }

    fun back() { performGlobalAction(GLOBAL_ACTION_BACK) }
    fun home() { performGlobalAction(GLOBAL_ACTION_HOME) }

    fun toast(s: String) = main.post { Toast.makeText(this, s, Toast.LENGTH_LONG).show() }

    private var banner: LinearLayout? = null
    private var bannerText: TextView? = null

    /** 畫面上方顯示「正在幫你操作」＋停止鈕 */
    fun showBanner(text: String) = main.post {
        if (banner == null) {
            val b = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                background = GradientDrawable().apply { setColor(0xE620304A.toInt()); cornerRadius = dp(14).toFloat() }
                setPadding(dp(12), dp(6), dp(6), dp(6))
            }
            bannerText = TextView(this).apply { textSize = 13f; setTextColor(Color.WHITE) }
            b.addView(bannerText, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
            b.addView(button("停止") { Agent.stop() }.apply { setPadding(dp(12), dp(6), dp(12), dp(6)); textSize = 14f })
            val lp = overlayParams(resources.displayMetrics.widthPixels - dp(24), WindowManager.LayoutParams.WRAP_CONTENT, true).apply {
                x = dp(12); y = dp(40)
            }
            runCatching { wm.addView(b, lp) }
            banner = b
        }
        bannerText?.text = text
    }

    fun hideBanner() = main.post {
        banner?.let { runCatching { wm.removeView(it) } }
        banner = null
        bannerText = null
    }

    /**
     * 重要動作前先問使用者（畫面上按鈕，或用語音回答「好／不要」）。
     * 在背景執行緒呼叫，會等使用者回答（最多 30 秒，沒回答就當作不要）。
     */
    fun confirm(question: String): Boolean {
        val latch = CountDownLatch(1)
        var answer = false
        var view: View? = null
        fun resolve(v: Boolean) {
            if (latch.count == 0L) return
            answer = v
            latch.countDown()
            main.post { view?.let { runCatching { wm.removeView(it) } }; view = null }
        }
        main.post {
            val box = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                background = GradientDrawable().apply { setColor(Color.WHITE); cornerRadius = dp(16).toFloat(); setStroke(dp(2), 0xFF2F7D73.toInt()) }
                setPadding(dp(18), dp(14), dp(18), dp(10))
            }
            box.addView(TextView(this).apply {
                text = "🤖 $question\n（也可以直接說「好」或「不要」）"; textSize = 16f; setTextColor(0xFF1C2433.toInt())
            })
            val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.END }
            row.addView(TextView(this).apply {
                text = "不要"; textSize = 16f; setTextColor(0xFFD9534F.toInt()); setPadding(dp(16), dp(12), dp(16), dp(8))
                setOnClickListener { resolve(false) }
            })
            row.addView(TextView(this).apply {
                text = "允許"; textSize = 16f; setTextColor(0xFF2F7D73.toInt()); typeface = android.graphics.Typeface.DEFAULT_BOLD
                setPadding(dp(16), dp(12), dp(16), dp(8))
                setOnClickListener { resolve(true) }
            })
            box.addView(row)
            val lp = overlayParams(resources.displayMetrics.widthPixels - dp(40), WindowManager.LayoutParams.WRAP_CONTENT, true).apply {
                gravity = Gravity.CENTER; x = 0; y = 0
            }
            runCatching { wm.addView(box, lp) }
            view = box
            WakeService.instance?.askYesNo(question) { resolve(it) }
        }
        latch.await(30, TimeUnit.SECONDS)
        resolve(false)
        return answer
    }

    companion object {
        @Volatile var instance: AutoPlayService? = null
        private val TOKEN = Any()
        private val TYPES = listOf("點", "按住", "左滑", "右滑")
    }
}
