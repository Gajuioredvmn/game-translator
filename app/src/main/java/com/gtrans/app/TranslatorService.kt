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
    private var windowFailures = 0
    private var secureNotified = false

    // 以下只在 OCR 執行緒使用
    private var lastSig: ByteArray? = null
    private var lastOcrAt = 0L
    private var displayed: List<Shown> = emptyList()
    private var lastSeen: List<TextBox> = emptyList()

    @Volatile private var wantedKeys: List<String> = emptyList()
    private val pending: MutableSet<String> = Collections.synchronizedSet(HashSet())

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
            try {
                tr.load(model.file(this).absolutePath)
                modelReady = true
                toast("翻譯已啟動（${model.shortName}・${tr.backendName}）")
                ocrExecutor?.execute { lastSig = null; refresh(lastSeen) }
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
        return Target(w.id, r, pkg == packageName)
    }

    private fun capture() {
        val t = findTarget()
        if (t == null || t.own || t.bounds.isEmpty) {
            clearAll()
            scheduleNext(700)
            return
        }
        if (useFullDisplay || probeDisplay) captureDisplay(t) else captureWindow(t)
    }

    private fun captureWindow(t: Target) {
        val ex = captureExecutor ?: return
        try {
            takeScreenshotOfWindow(t.id, ex, object : TakeScreenshotCallback {
                override fun onSuccess(result: ScreenshotResult) {
                    windowFailures = 0
                    handleShot(result, t.bounds, fromDisplay = false)
                }

                override fun onFailure(errorCode: Int) = handleFailure(errorCode)
            })
        } catch (e: Throwable) {
            Log.w(TAG, "takeScreenshotOfWindow", e)
            useFullDisplay = true
            scheduleNext(300)
        }
    }

    /** 截整個螢幕：截圖前先把中文藏起來，截完馬上顯示回來。 */
    private fun captureDisplay(t: Target) {
        val ex = captureExecutor ?: return
        main.post {
            overlay?.visibility = View.INVISIBLE
            captureHandler?.postDelayed({
                try {
                    takeScreenshot(Display.DEFAULT_DISPLAY, ex, object : TakeScreenshotCallback {
                        override fun onSuccess(result: ScreenshotResult) {
                            main.post { overlay?.visibility = View.VISIBLE }
                            handleShot(result, t.bounds, fromDisplay = true)
                        }

                        override fun onFailure(errorCode: Int) {
                            main.post { overlay?.visibility = View.VISIBLE }
                            handleFailure(errorCode)
                        }
                    })
                } catch (e: Throwable) {
                    main.post { overlay?.visibility = View.VISIBLE }
                    scheduleNext(500)
                }
            }, 40)
        }
    }

    private fun handleFailure(code: Int) {
        when (code) {
            ERROR_TAKE_SCREENSHOT_INTERVAL_TIME_SHORT -> scheduleNext(150)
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
                if (!useFullDisplay && windowFailures >= 3) useFullDisplay = true
                scheduleNext(400)
            }
        }
    }

    private fun handleShot(result: ScreenshotResult, bounds: Rect, fromDisplay: Boolean) {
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
        val probing = probeDisplay
        busy.set(true)
        val ex = ocrExecutor
        if (ex == null) {
            bmp.recycle()
            busy.set(false)
            return
        }
        try {
            ex.execute {
                try {
                    process(bmp, area, fromDisplay, probing)
                } catch (t: Throwable) {
                    Log.w(TAG, "process", t)
                } finally {
                    bmp.recycle()
                    busy.set(false)
                }
            }
        } catch (t: Throwable) {
            bmp.recycle()
            busy.set(false)
            return
        }
        scheduleNext(TICK_MS)
    }

    // ---------------------------------------------------------------- 辨識與追蹤（OCR 執行緒）

    private fun process(bmp: Bitmap, area: Rect, fromDisplay: Boolean, probing: Boolean) {
        val sig = Signature.of(bmp)
        val black = Signature.isBlack(sig)

        // 單一視窗截圖如果一直是黑的，試一次整個螢幕；整個螢幕有畫面就代表這台手機要用整個螢幕截圖
        if (probing && fromDisplay) {
            probeDisplay = false
            if (!black) useFullDisplay = true else blackCooldown = 15
        } else if (!fromDisplay && black) {
            if (blackCooldown > 0) blackCooldown-- else probeDisplay = true
        }
        if (black) {
            clearAll()
            return
        }

        val now = SystemClock.uptimeMillis()
        val prev = lastSig
        val stale = now - lastOcrAt > 2000
        if (prev != null && !stale && Signature.changedCells(sig, prev) < 2) return
        lastSig = sig
        lastOcrAt = now

        val boxes = detector?.detect(bmp, area) ?: return
        refresh(boxes)
    }

    private fun refresh(boxesIn: List<TextBox>) {
        val tr = translator ?: return
        val boxes = boxesIn.sortedByDescending { it.key.length }
        val shown = ArrayList<Shown>()
        for (b in boxes) {
            val prev = displayed.firstOrNull { TextUtil.similar(it.box.key, b.key) && TextUtil.overlap(it.box.rect, b.rect) > 0.3f }
            if (prev != null) {
                // 位置跟著最新畫面，顏色沿用，避免閃爍
                shown.add(Shown(b.copy(bg = prev.box.bg, fg = prev.box.fg), prev.zh))
                continue
            }
            val zh = tr.cached(b.key)
            if (zh != null) {
                shown.add(Shown(b, zh))
                continue
            }
            val stable = lastSeen.any { TextUtil.similar(it.key, b.key) && TextUtil.overlap(it.rect, b.rect) > 0.3f }
            if (stable && modelReady && pending.add(b.key)) requestTranslate(b.key)
        }
        lastSeen = boxesIn
        wantedKeys = boxesIn.map { it.key }
        displayed = shown
        pushOverlay(shown)
    }

    private fun requestTranslate(key: String) {
        val ex = llmExecutor ?: return
        try {
            ex.execute {
                try {
                    // 排隊期間英文已經換掉了就不用翻
                    if (wantedKeys.none { TextUtil.similar(it, key) }) return@execute
                    val tr = translator ?: return@execute
                    tr.translate(key, Prefs.glossary(this))
                    ocrExecutor?.execute { refresh(lastSeen) }
                } catch (t: Throwable) {
                    Log.w(TAG, "translate", t)
                } finally {
                    pending.remove(key)
                }
            }
        } catch (t: Throwable) {
            pending.remove(key)
        }
    }

    private fun clearAll() {
        val ex = ocrExecutor ?: return
        try {
            ex.execute {
                if (displayed.isEmpty() && lastSeen.isEmpty()) return@execute
                displayed = emptyList()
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
        private const val TICK_MS = 340L
    }
}
