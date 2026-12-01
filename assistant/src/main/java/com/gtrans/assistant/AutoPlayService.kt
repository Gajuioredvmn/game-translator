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
 * AI 練功：使用者在遊戲畫面放幾個「按鍵」並取名，AI 看畫面決定要按哪個（只在開始時的那個遊戲裡）。
 * 遇到付款視窗、其他 App 就自動暫停，回到遊戲才繼續。也負責代為操控時讀畫面、點按。
 */
class AutoPlayService : AccessibilityService() {

    /** 一個點：位置與動作種類 */
    class Point(var x: Float, var y: Float, var type: Int, var name: String = "", var view: TextView? = null)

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
        playBtn = button("AI▶") { if (playing) stopPlay() else startPlay() }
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
        Toast.makeText(this, "拖到遊戲按鍵上；點一下可換成「按住／左滑／右滑」。到 App 設定幫它取名字（例如：確認）", Toast.LENGTH_LONG).show()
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
        pt.view?.text = "${points.indexOf(pt) + 1}\n${pt.name.ifEmpty { typeLabel(pt.type) }.take(4)}"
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
        // 先讀回設定裡改過的名字
        val names = parsePoints(Prefs.points(this)).map { it.name }
        points.forEachIndexed { i, p -> if (p.name.isEmpty() && i < names.size) p.name = names[i] }
        Prefs.setPoints(this, formatPoints(points))
        points.forEach { refreshLabel(it) }
    }

    private fun loadPoints() {
        points.clear()
        points.addAll(parsePoints(Prefs.points(this)))
    }

    /** 設定裡改了名字後重新讀 */
    fun reloadNames() = main.post {
        val saved = parsePoints(Prefs.points(this))
        points.forEachIndexed { i, p -> if (i < saved.size) p.name = saved[i].name }
        points.forEach { refreshLabel(it) }
    }

    private fun removeAll() {
        points.forEach { p -> p.view?.let { runCatching { wm.removeView(it) } }; p.view = null }
        panel?.let { runCatching { wm.removeView(it) } }
        panel = null
    }

    // ---------- AI 練功 ----------

    fun startPlay() = main.post {
        if (playing) return@post
        val pkg = currentPkg
        if (pkg == null || pkg == packageName) {
            Toast.makeText(this, "請先打開遊戲，再按 AI▶", Toast.LENGTH_SHORT).show()
            return@post
        }
        if (Safety.isMoneyApp(pkg)) {
            Toast.makeText(this, "這是付款或購物 App，不能自動玩", Toast.LENGTH_SHORT).show()
            return@post
        }
        val err = GamePlayer.canStart()
        if (err != null) { Toast.makeText(this, err, Toast.LENGTH_LONG).show(); return@post }
        targetPkg = pkg
        playing = true
        playBtn?.text = "■"
        setMarkersTouchable(false)
        GamePlayer.start(this, pkg)
    }

    fun stopPlay() = main.post {
        GamePlayer.stop()
        playing = false
        playBtn?.text = "AI▶"
        statusView?.text = ""
        setMarkersTouchable(true)
    }

    /** AI 練功結束時呼叫 */
    fun onPlayEnded() = main.post {
        playing = false
        playBtn?.text = "AI▶"
        statusView?.text = ""
        setMarkersTouchable(true)
        hideBanner()
    }

    fun inTargetGame(): Boolean = currentPkg == targetPkg
    fun gamePoints(): List<Point> = synchronized(points) { points.toList() }

    /** 照按鍵的種類按下去 */
    fun pressPoint(pt: Point) {
        val hold = Prefs.holdMs(this).toLong()
        val path = Path().apply { moveTo(pt.x, pt.y) }
        val swipe = dp(160).toFloat()
        val dur = when (pt.type) {
            0 -> 60L
            1 -> hold
            2 -> { path.lineTo(pt.x - swipe, pt.y); hold }
            else -> { path.lineTo(pt.x + swipe, pt.y); hold }
        }
        dispatchGesture(GestureDescription.Builder().addStroke(GestureDescription.StrokeDescription(path, 0, dur)).build(), null, null)
        android.os.SystemClock.sleep(dur)
    }

    fun tap(x: Float, y: Float) = tapAt(x, y)

    /**
     * 截取遊戲畫面（先把自己的面板、按鍵圓圈藏起來）。在背景執行緒呼叫。
     */
    fun captureGame(): android.graphics.Bitmap? {
        val hide = CountDownLatch(1)
        main.post {
            panel?.visibility = View.INVISIBLE
            banner?.visibility = View.INVISIBLE
            points.forEach { it.view?.visibility = View.INVISIBLE }
            hide.countDown()
        }
        hide.await(1, TimeUnit.SECONDS)
        android.os.SystemClock.sleep(120)
        val done = CountDownLatch(1)
        var bmp: android.graphics.Bitmap? = null
        takeScreenshot(android.view.Display.DEFAULT_DISPLAY, { it.run() }, object : TakeScreenshotCallback {
            override fun onSuccess(r: ScreenshotResult) {
                bmp = runCatching {
                    val hw = android.graphics.Bitmap.wrapHardwareBuffer(r.hardwareBuffer, r.colorSpace)
                    val copy = hw?.copy(android.graphics.Bitmap.Config.ARGB_8888, false)
                    r.hardwareBuffer.close()
                    copy
                }.getOrNull()
                done.countDown()
            }
            override fun onFailure(errorCode: Int) { done.countDown() }
        })
        done.await(3, TimeUnit.SECONDS)
        main.post {
            panel?.visibility = View.VISIBLE
            banner?.visibility = View.VISIBLE
            if (!pointsHidden) points.forEach { it.view?.visibility = View.VISIBLE }
        }
        return bmp
    }

    // ---------- 代為操控用 ----------

    fun currentPackage(): String? = runCatching { appRoot()?.packageName?.toString() }.getOrNull() ?: currentPkg

    /** 最上層的 App 畫面（不要讀到下拉通知列、輸入法或我們自己的浮動視窗） */
    fun appRoot(): android.view.accessibility.AccessibilityNodeInfo? = runCatching {
        val apps = windows.filter { it.type == android.view.accessibility.AccessibilityWindowInfo.TYPE_APPLICATION }
        (apps.firstOrNull { it.isActive || it.isFocused } ?: apps.maxByOrNull { it.layer })?.root
    }.getOrNull() ?: runCatching { rootInActiveWindow }.getOrNull()

    /** 收起下拉的通知列／快速設定 */
    fun closeShade() { performGlobalAction(GLOBAL_ACTION_DISMISS_NOTIFICATION_SHADE) }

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
        val root = appRoot()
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

    /** 找畫面上文字或說明符合的元件（回傳可以點的那一層） */
    /** self = true：回傳字本身那個節點（點它的位置，不會點到旁邊的按鈕） */
    fun findNode(pattern: Regex, exclude: AccessibilityNodeInfo? = null, self: Boolean = false): AccessibilityNodeInfo? {
        val root = appRoot() ?: return null
        var hit: AccessibilityNodeInfo? = null
        fun walk(n: AccessibilityNodeInfo) {
            if (hit != null || !n.isVisibleToUser) return
            val t = (n.text ?: n.contentDescription)?.toString()?.trim().orEmpty()
            if (t.isNotEmpty() && pattern.containsMatchIn(t) && !n.isEditable && n != exclude) {
                if (self) { hit = n; return }
                var c: AccessibilityNodeInfo? = n
                while (c != null && !c.isClickable) c = c.parent
                hit = c ?: n
                return
            }
            for (i in 0 until n.childCount) n.getChild(i)?.let { walk(it) }
        }
        walk(root)
        return hit
    }

    /** 目前畫面上可以輸入的框 */
    fun findEditable(): AccessibilityNodeInfo? {
        val root = appRoot() ?: return null
        root.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)?.takeIf { it.isEditable }?.let { return it }
        var hit: AccessibilityNodeInfo? = null
        fun walk(n: AccessibilityNodeInfo) {
            if (hit != null) return
            if (n.isEditable && n.isVisibleToUser) { hit = n; return }
            for (i in 0 until n.childCount) n.getChild(i)?.let { walk(it) }
        }
        walk(root)
        return hit
    }

    /** 直接模擬手指點元件中間（有些 App 的按鈕不吃無障礙點擊） */
    fun tapNode(n: AccessibilityNodeInfo): Boolean {
        val r = Rect(); n.getBoundsInScreen(r)
        if (r.isEmpty) return false
        tapAt(r.exactCenterX(), r.exactCenterY())
        return true
    }

    /** 用「點擊」動作按（比模擬手指可靠）；按鈕本身不能點才改成模擬手指點中心 */
    fun clickNode(n: AccessibilityNodeInfo): Boolean {
        val r0 = Rect(); n.getBoundsInScreen(r0)
        val area0 = maxOf(1, r0.width() * r0.height())
        // 往上找可以點的那層，但不要找到把旁邊按鈕也包進去的大框框
        var c: AccessibilityNodeInfo? = n
        var depth = 0
        while (c != null && depth < 4) {
            if (c.isClickable) {
                val r = Rect(); c.getBoundsInScreen(r)
                if (r.width() * r.height() <= area0 * 6 &&
                    runCatching { c.performAction(AccessibilityNodeInfo.ACTION_CLICK) }.getOrDefault(false)) return true
                break
            }
            c = c.parent; depth++
        }
        return tapNode(n)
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
        appRoot()?.let { find(it) }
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
            WakeService.yesNoStatus = null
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
            // 語音狀態：讓你看得到它有沒有在聽、聽到什麼
            val heard = TextView(this).apply {
                textSize = 14f; setTextColor(0xFF2F7D73.toInt()); setPadding(0, dp(6), 0, 0)
                text = if (WakeService.instance != null) "🔊 準備聽你回答…" else "🔇 背景語音沒開，請直接點按鈕"
            }
            box.addView(heard)
            WakeService.yesNoStatus = { st -> heard.text = st }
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

        fun parsePoints(str: String): List<Point> = str.split(';').mapNotNull { seg ->
            val f = seg.split(',')
            if (f.size < 3) return@mapNotNull null
            val x = f[0].toFloatOrNull() ?: return@mapNotNull null
            val y = f[1].toFloatOrNull() ?: return@mapNotNull null
            Point(x, y, f[2].toIntOrNull() ?: 0, f.getOrNull(3).orEmpty())
        }

        fun formatPoints(list: List<Point>) = list.joinToString(";") {
            "${it.x.toInt()},${it.y.toInt()},${it.type},${it.name.replace(Regex("[,;]"), " ").trim()}"
        }

        fun typeName(t: Int) = TYPES[t % TYPES.size]
        private val TOKEN = Any()
        private val TYPES = listOf("點", "按住", "左滑", "右滑")
    }
}
