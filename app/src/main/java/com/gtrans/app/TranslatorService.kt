package com.gtrans.app

import android.accessibilityservice.AccessibilityService
import android.graphics.Bitmap
import android.graphics.PixelFormat
import android.graphics.Rect
import android.os.Handler
import android.os.HandlerThread
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import android.view.Display
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityWindowInfo
import android.widget.Toast
import java.util.Collections
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executor
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/**
 * 核心服務：在系統「無障礙」裡開啟後就開始翻譯，關掉就停止。
 *
 * 流程：截遊戲視窗（不含我們的中文圖層）→ 離線 OCR → 同一段英文連續出現兩次（打字機效果跑完）→
 * 離線 AI 翻譯 → 中文蓋回原位。畫面上的英文換掉或消失，對應的中文也會跟著拿掉。
 */
class TranslatorService : AccessibilityService() {

    private val main = Handler(Looper.getMainLooper())
    private var captureThread: HandlerThread? = null
    private var captureHandler: Handler? = null
    private var captureExecutor: Executor? = null
    private var ocrExecutor: ExecutorService? = null
    private var llmExecutor: ExecutorService? = null

    private var overlay: OverlayView? = null
    private var detector: TextDetector? = null
    private var translator: Translator? = null

    @Volatile private var running = false
    @Volatile private var modelReady = false
    private val busy = AtomicBoolean(false)

    // 截圖方式：預設只截遊戲視窗；若手機不支援就改截整個螢幕（截圖瞬間先把中文藏起來）
    @Volatile private var useFullDisplay = false
    @Volatile private var probeDisplay = false
    private var blackCooldown = 0
    private var probePositives = 0
    @Volatile private var shownCount = 0
    private var hasMisses = false
    /** 截圖間隔：從快開始，被系統擋了才放慢 */
    @Volatile private var tickMs = 120L
    private var okShots = 0
    private var stableKeys: List<String> = emptyList()
    @Volatile private var lastPeekAt = 0L
    @Volatile private var forcePeek = false
    private var windowFailures = 0
    private var secureNotified = false

    // 以下只在 OCR 執行緒使用
    private var lastSig: ByteArray? = null
    private var lastOcrAt = 0L
    private var displayed: List<Shown> = emptyList()
    private var lastSeen: List<TextBox> = emptyList()

    @Volatile private var wantedKeys: List<String> = emptyList()
    private val pending: MutableSet<String> = Collections.synchronizedSet(HashSet())
    private val partials = ConcurrentHashMap<String, String>()

    override fun onServiceConnected() {
        super.onServiceConnected()
        val model = Prefs.activeModel(this)
        if (!ModelStore.isReady(this, model)) {
            toast("還沒下載翻譯模型，請先打開「遊戲即時翻譯」App 下載，再重新開啟服務。")
            return
        }
        running = true
        addOverlay()

        val ct = HandlerThread("capture").apply { start() }
        captureThread = ct
        val ch = Handler(ct.looper)
        captureHandler = ch
        captureExecutor = Executor { ch.post(it) }
        ocrExecutor = Executors.newSingleThreadExecutor()
        llmExecutor = Executors.newSingleThreadExecutor()
        detector = TextDetector()
        val tr = Translator(applicationContext)
        translator = tr

        toast("正在載入翻譯模型（${model.shortName}），第一次約需 10–30 秒…")
        llmExecutor?.execute {
            // 先讀翻譯記憶：翻過的句子在模型載入完成前就能顯示
            tr.loadMemory()
            ocrExecutor?.execute { lastSig = null; rerender() }
            try {
                tr.load(model)
                modelReady = true
                toast("翻譯已啟動（${model.shortName}・${tr.backendName}）")
                ocrExecutor?.execute { lastSig = null; rerender() }
                translateLoop()
            } catch (t: Throwable) {
                Log.e(TAG, "load failed", t)
                toast("模型載入失敗：${t.message}")
            }
        }
        ch.post(tick)
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        // 切換 App 或視窗時，下一張截圖一定重新辨識
        if (event?.eventType == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) lastOcrAt = 0L
    }

    override fun onInterrupt() {}

    override fun onDestroy() {
        shutdown()
        super.onDestroy()
    }

    override fun onUnbind(intent: android.content.Intent?): Boolean {
        shutdown()
        return super.onUnbind(intent)
    }

    private fun shutdown() {
        if (!running && overlay == null) return
        running = false
        modelReady = false
        captureHandler?.removeCallbacksAndMessages(null)
        captureThread?.quitSafely()
        captureThread = null
        ocrExecutor?.execute { runCatching { detector?.close() } }
        ocrExecutor?.shutdown()
        val tr = translator
        llmExecutor?.execute { tr?.close() }
        llmExecutor?.shutdown()
        main.post {
            overlay?.let { v -> runCatching { getSystemService(WindowManager::class.java)!!.removeView(v) } }
            overlay = null
        }
    }

    // ---------------------------------------------------------------- 圖層

    private fun addOverlay() {
        val v = OverlayView(this)
        val lp = WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE or
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
                WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
            PixelFormat.TRANSLUCENT,
        )
        lp.gravity = Gravity.TOP or Gravity.START
        lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
        lp.fitInsetsTypes = 0
        lp.title = "GameTranslatorOverlay"
        try {
            getSystemService(WindowManager::class.java)!!.addView(v, lp)
            overlay = v
        } catch (t: Throwable) {
            Log.e(TAG, "addOverlay", t)
            toast("無法顯示翻譯圖層：${t.message}")
        }
    }

    private fun pushOverlay(list: List<Shown>) {
        main.post { overlay?.setBoxes(list) }
    }

    // ---------------------------------------------------------------- 截圖

    private val tick = object : Runnable {
        override fun run() {
            if (!running) return
            if (busy.get()) {
                scheduleNext(80)
                return
            }
            capture()
        }
    }

    private fun scheduleNext(delayMs: Long) {
        val h = captureHandler ?: return
        if (!running) return
        h.removeCallbacks(tick)
        h.postDelayed(tick, delayMs)
    }

    private class Target(val id: Int, val bounds: Rect, val own: Boolean)

    private fun findTarget(): Target? {
        val list = try { windows } catch (t: Throwable) { return null }
        val apps = list.filter { it.type == AccessibilityWindowInfo.TYPE_APPLICATION }
        if (apps.isEmpty()) return null
        val w = apps.firstOrNull { it.isFocused }
            ?: apps.firstOrNull { it.isActive }
            ?: apps.maxByOrNull { val r = Rect(); it.getBoundsInScreen(r); r.width() * r.height() }
            ?: return null
        val r = Rect()
        w.getBoundsInScreen(r)
        val pkg = try { w.root?.packageName?.toString() } catch (t: Throwable) { null }
        // 只翻遊戲：不是遊戲的 App（例如聊天、瀏覽器）一律不碰，除非使用者在設定裡打開「所有 App」
        val skip = pkg == packageName || (pkg != null && !Prefs.allApps(this) && !isGame(pkg))
        return Target(w.id, r, skip)
    }

    private val gameCache = HashMap<String, Boolean>()

    /** Android 系統標記為「遊戲」的 App。 */
    private fun isGame(pkg: String): Boolean = gameCache.getOrPut(pkg) {
        try {
            val ai = packageManager.getApplicationInfo(pkg, 0)
            @Suppress("DEPRECATION")
            ai.category == android.content.pm.ApplicationInfo.CATEGORY_GAME ||
                (ai.flags and android.content.pm.ApplicationInfo.FLAG_IS_GAME) != 0
        } catch (t: Throwable) {
            false
        }
    }

    private fun capture() {
        val t = findTarget()
        if (t == null || t.own || t.bounds.isEmpty) {
            clearAll()
            scheduleNext(700)
            return
        }
        when {
            probeDisplay -> captureDisplay(t, hide = true, probing = true)
            useFullDisplay -> {
                // 相容模式：畫面上沒有中文時直接截；有中文時大多數時間「不藏」直接截，
                // 只偶爾（或畫面明顯變化時）藏起來一瞬間，確認底下的英文有沒有換
                val now = SystemClock.uptimeMillis()
                val sincePeek = now - lastPeekAt
                val needPeek = shownCount > 0 &&
                    (sincePeek > PEEK_MS || (forcePeek && sincePeek > MIN_PEEK_GAP_MS))
                if (needPeek) {
                    lastPeekAt = now
                    forcePeek = false
                }
                captureDisplay(t, hide = needPeek, probing = false)
            }
            else -> captureWindow(t)
        }
    }

    private fun captureWindow(t: Target) {
        val ex = captureExecutor ?: return
        try {
            takeScreenshotOfWindow(t.id, ex, object : TakeScreenshotCallback {
                override fun onSuccess(result: ScreenshotResult) {
                    windowFailures = 0
                    handleShot(result, t.bounds, fromDisplay = false, clean = true, probing = false)
                }

                override fun onFailure(errorCode: Int) = handleFailure(errorCode)
            })
        } catch (e: Throwable) {
            Log.w(TAG, "takeScreenshotOfWindow", e)
            switchToFullDisplay()
            scheduleNext(300)
        }
    }

    /** 截整個螢幕。hide=true 時截圖前先把中文藏起來，截完馬上顯示回來。 */
    private fun captureDisplay(t: Target, hide: Boolean, probing: Boolean) {
        val ex = captureExecutor ?: return
        val hidden = hide && shownCount > 0
        val clean = hidden || shownCount == 0
        val shoot = Runnable {
            try {
                takeScreenshot(Display.DEFAULT_DISPLAY, ex, object : TakeScreenshotCallback {
                    override fun onSuccess(result: ScreenshotResult) {
                        if (hidden) main.post { overlay?.visibility = View.VISIBLE }
                        handleShot(result, t.bounds, fromDisplay = true, clean = clean, probing = probing)
                    }

                    override fun onFailure(errorCode: Int) {
                        if (hidden) main.post { overlay?.visibility = View.VISIBLE }
                        handleFailure(errorCode)
                    }
                })
            } catch (e: Throwable) {
                if (hidden) main.post { overlay?.visibility = View.VISIBLE }
                scheduleNext(500)
            }
        }
        if (hidden) {
            main.post {
                overlay?.visibility = View.INVISIBLE
                captureHandler?.postDelayed(shoot, 34)
            }
        } else {
            shoot.run()
        }
    }

    private fun switchToFullDisplay() {
        if (useFullDisplay) return
        useFullDisplay = true
        toast("這個遊戲改用相容截圖模式（中文偶爾會閃一下）")
    }

    private fun handleFailure(code: Int) {
        when (code) {
            ERROR_TAKE_SCREENSHOT_INTERVAL_TIME_SHORT -> {
                // 截太快被系統擋：放慢一點
                tickMs = (tickMs + 40).coerceAtMost(MAX_TICK_MS)
                scheduleNext(tickMs)
            }
            ERROR_TAKE_SCREENSHOT_SECURE_WINDOW -> {
                if (!secureNotified) {
                    secureNotified = true
                    toast("這個遊戲禁止截圖，沒辦法翻譯。")
                }
                clearAll()
                scheduleNext(1500)
            }
            else -> {
                windowFailures++
                if (windowFailures >= 5) switchToFullDisplay()
                scheduleNext(400)
            }
        }
    }

    private fun handleShot(result: ScreenshotResult, bounds: Rect, fromDisplay: Boolean, clean: Boolean, probing: Boolean) {
        val hb = result.hardwareBuffer
        val bmp: Bitmap? = try {
            val hw = Bitmap.wrapHardwareBuffer(hb, result.colorSpace)
            val sw = hw?.copy(Bitmap.Config.ARGB_8888, false)
            hw?.recycle()
            sw
        } catch (t: Throwable) {
            null
        } finally {
            hb.close()
        }
        if (bmp == null) {
            scheduleNext(400)
            return
        }
        // 整個螢幕截圖時，座標就是整個螢幕
        val area = if (fromDisplay) Rect(0, 0, bmp.width, bmp.height) else Rect(bounds)
        // 縮小到寬 1600 再辨識：遊戲字夠大，準確度不變，辨識快很多（座標會自動換算回螢幕）
        val work = downscale(bmp)
        if (work !== bmp) bmp.recycle()
        busy.set(true)
        val ex = ocrExecutor
        if (ex == null) {
            work.recycle()
            busy.set(false)
            return
        }
        try {
            ex.execute {
                try {
                    process(work, area, fromDisplay, clean, probing)
                } catch (t: Throwable) {
                    Log.w(TAG, "process", t)
                } finally {
                    work.recycle()
                    busy.set(false)
                }
            }
        } catch (t: Throwable) {
            work.recycle()
            busy.set(false)
            return
        }
        // 成功：維持目前速度，偶爾試著再快一點
        okShots++
        if (okShots % 15 == 0) tickMs = (tickMs - 20).coerceAtLeast(MIN_TICK_MS)
        scheduleNext(tickMs)
    }

    private fun downscale(b: Bitmap): Bitmap {
        if (b.width <= MAX_OCR_WIDTH) return b
        val h = (b.height.toLong() * MAX_OCR_WIDTH / b.width).toInt()
        return Bitmap.createScaledBitmap(b, MAX_OCR_WIDTH, h, true)
    }

    // ---------------------------------------------------------------- 辨識與追蹤（OCR 執行緒）

    private fun process(bmp: Bitmap, area: Rect, fromDisplay: Boolean, clean: Boolean, probing: Boolean) {
        val sig = Signature.of(bmp)
        val black = Signature.isBlack(sig)

        // 單一視窗截圖如果是黑的，再截一次整個螢幕比對；連續 3 次「視窗黑、螢幕有畫面」才改用相容模式
        // （避免遊戲淡入淡出的黑畫面造成誤判）
        if (probing) {
            probeDisplay = false
            if (!black) {
                probePositives++
                if (probePositives >= 3) switchToFullDisplay()
            } else {
                blackCooldown = 15
            }
            return
        } else if (!fromDisplay) {
            if (black) {
                if (blackCooldown > 0) blackCooldown-- else probeDisplay = true
            } else {
                probePositives = 0
            }
        }
        if (black) {
            clearAll()
            return
        }

        val now = SystemClock.uptimeMillis()
        val prev = lastSig
        val stale = now - lastOcrAt > 2000
        val changed = prev == null || Signature.changedCells(sig, prev) >= 2
        lastSig = sig
        // 相容模式下中文還蓋著時看不到底下的英文：中文框附近有變化（對話框換頁、關閉）就排一次「藏起來確認」
        if (!clean && prev != null) {
            val near = displayed.map { d ->
                val pad = d.box.lineHeight.toInt() * 2
                Rect(d.box.rect.left - area.left - pad, d.box.rect.top - area.top - pad,
                    d.box.rect.right - area.left + pad, d.box.rect.bottom - area.top + pad)
            }
            if (Signature.changedCellsIn(sig, prev, near, bmp.width, bmp.height) >= 3) forcePeek = true
        }
        // 有段落剛漏認一次：下一張一定重新辨識，盡快確認是真的消失還是漏認
        if (!changed && !stale && !hasMisses) return
        lastOcrAt = now

        val all = detector?.detect(bmp, area) ?: return
        // 只翻對話：只留像句子的文字（4 個英文單字以上，或兩行以上的段落）；選單、按鈕上的短字詞不碰
        val boxes = if (Prefs.dialogueOnly(this)) all.filter { isSentence(it) } else all
        // 畫面上大部分是中文（例如已經是中文介面）→ 不翻，避免亂蓋
        if ((detector?.lastCjkRatio ?: 0f) > 0.5f) {
            clearAll()
            return
        }
        refresh(boxes, keepCovered = !clean)
    }

    /**
     * @param ocr true = 新的辨識結果；false = 只是翻譯有進度，用上次的結果重畫（不更新追蹤狀態）
     */
    private fun isSentence(b: TextBox): Boolean {
        val words = b.key.split(' ').count { w -> w.count { it.isLetter() } >= 2 }
        return words >= 4 || (b.lineCount >= 2 && words >= 3)
    }

    private fun refresh(boxesIn: List<TextBox>, keepCovered: Boolean = false, ocr: Boolean = true) {
        val tr = translator ?: return
        val boxes = boxesIn.sortedByDescending { it.key.length }
        val shown = ArrayList<Shown>()
        val used = BooleanArray(displayed.size)
        val newStable = ArrayList<String>()
        for (b in boxes) {
            val pi = displayed.indexOfFirst { TextUtil.similar(it.box.key, b.key) && TextUtil.overlap(it.box.rect, b.rect) > 0.3f }
            val prev = if (pi >= 0) displayed[pi] else null
            if (pi >= 0) used[pi] = true
            // 位置、大小、背景鎖住：沒有明顯移動就沿用第一次的，不跟著每次辨識的小誤差跳動
            // 新框完全在舊框裡 → 沿用舊的；新框比較大（對話框還在展開）→ 換成新的，英文才不會漏出來
            val box = when {
                prev == null -> b
                Rect(prev.box.rect).contains(b.rect) -> prev.box
                else -> b.copy(fg = prev.box.fg)
            }
            // 已經顯示中、或上一次就看到同一句 = 打字效果跑完了
            val stable = if (ocr) {
                prev != null || lastSeen.any { TextUtil.similar(it.key, b.key) && TextUtil.overlap(it.rect, b.rect) > 0.3f }
            } else {
                prev != null || stableKeys.any { TextUtil.similar(it, b.key) }
            }
            if (stable) newStable.add(b.key)
            val zh = tr.cached(b.key)
            if (zh != null) {
                shown.add(Shown(box, zh))
                continue
            }
            // AI 正在翻：英文一出現就蓋上去，中文邊翻邊跑出來
            // （遊戲是整段一次出現，不用等打字效果；萬一英文又變了，舊的會中途停掉換新的）
            val partialKey = partials.keys.firstOrNull { TextUtil.similar(it, b.key) }
            if (partialKey != null) {
                if (stable) shown.add(Shown(box, "", done = false, estLen = estimateLen(b.key)))
                continue
            }
            if (prev != null && prev.done) {
                shown.add(prev.copy(box = box, misses = if (ocr) 0 else prev.misses))
                continue
            }
            // 第一次看到就先開始翻（搶時間）；如果英文還在變，會自動丟掉重翻，畫面上不會出現翻錯的字
            if (modelReady) {
                // 第一次看到就先開始翻（搶時間），但畫面上先不動
                if (pending.add(b.key)) requestTranslate(b.key)
                // 英文停在同一個位置、連續兩次都一樣（不是正在展開／移動／跑字的視窗）才蓋上去，減少閃爍
                if (stable) shown.add(Shown(box, "", done = false, estLen = estimateLen(b.key)))
            }
        }
        // 這次沒辨識到、但同位置也沒有新文字的：先保留一次，避免偶爾漏認就閃
        val extra = ArrayList<Shown>()
        for ((i, d) in displayed.withIndex()) {
            if (used[i]) continue
            if (boxes.any { TextUtil.overlap(it.rect, d.box.rect) > 0.3f }) continue
            if (keepCovered || !ocr) extra.add(d)
            else if (d.misses < 1) extra.add(d.copy(misses = d.misses + 1))
        }
        shown.addAll(extra)
        if (ocr) {
            hasMisses = extra.any { it.misses > 0 }
            lastSeen = boxesIn + extra.map { it.box }
            wantedKeys = lastSeen.map { it.key }
            stableKeys = newStable
        }
        displayed = shown
        shownCount = shown.size
        pushOverlay(shown)
    }

    /** 用上次的辨識結果重畫（翻譯有進度、翻好了、記憶讀進來時）。 */
    private fun rerender() {
        val boxes = lastSeen.filter { b -> displayed.none { it.misses > 0 && it.box === b } }
        refresh(boxes, ocr = false)
    }

    private class Job(val key: String, val seq: Long)

    /** 翻譯排隊：字多的（對話）優先，選單小字排後面 */
    private val jobs = java.util.concurrent.PriorityBlockingQueue<Job>(32,
        compareByDescending<Job> { it.key.length }.thenBy { it.seq })
    private var jobSeq = 0L

    private fun requestTranslate(key: String) {
        jobs.add(Job(key, jobSeq++))
    }

    /** 模型載入後在翻譯執行緒上一直跑：每次拿最優先的一句來翻。 */
    private fun translateLoop() {
        while (running) {
            val job = try { jobs.poll(200, java.util.concurrent.TimeUnit.MILLISECONDS) } catch (e: InterruptedException) { null }
                ?: continue
            val key = job.key
            try {
                val wanted = { wantedKeys.any { TextUtil.similar(it, key) } }
                // 排隊期間英文已經換掉了就不用翻
                if (!wanted()) continue
                val tr = translator ?: continue
                partials[key] = ""
                tr.translate(key, Prefs.glossary(this), wanted)
            } catch (t: Throwable) {
                Log.w(TAG, "translate", t)
            } finally {
                partials.remove(key)
                pending.remove(key)
                runCatching { ocrExecutor?.execute { rerender() } }
            }
        }
    }

    /** 預估中文大約幾個字（英文字元數的 0.4 倍）。 */
    private fun estimateLen(en: String): Int = maxOf(2, (en.length * 0.4f).toInt())

    private fun clearAll() {
        val ex = ocrExecutor ?: return
        try {
            ex.execute {
                if (displayed.isEmpty() && lastSeen.isEmpty()) return@execute
                displayed = emptyList()
                shownCount = 0
                lastSeen = emptyList()
                wantedKeys = emptyList()
                lastSig = null
                pushOverlay(emptyList())
            }
        } catch (_: Throwable) {
        }
    }

    private fun toast(msg: String) {
        main.post { Toast.makeText(applicationContext, msg, Toast.LENGTH_LONG).show() }
    }

    companion object {
        private const val TAG = "GameTranslator"
        private const val MIN_TICK_MS = 100L
        private const val MAX_TICK_MS = 400L
        private const val MAX_OCR_WIDTH = 1600
        private const val PEEK_MS = 1500L
        private const val MIN_PEEK_GAP_MS = 700L
    }
}
