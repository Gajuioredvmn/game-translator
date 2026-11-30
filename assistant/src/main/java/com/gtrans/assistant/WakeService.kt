package com.gtrans.assistant

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.util.Log

/**
 * 背景喚醒：一直用手機內建的「離線語音辨識」聽，聽到助理的名字就醒來。
 * 只在這支手機上辨識，不會把聲音傳出去。
 */
class WakeService : Service() {

    private enum class Mode { WAKE, COMMAND, YESNO }

    private val main = Handler(Looper.getMainLooper())
    private var recognizer: SpeechRecognizer? = null
    private lateinit var speaker: Speaker
    private var wakeLock: PowerManager.WakeLock? = null

    private var mode = Mode.WAKE
    private var listening = false
    /** 說話中或在忙時不要聽，免得聽到自己的聲音 */
    private var paused = false
    private var yesNoCallback: ((Boolean) -> Unit)? = null
    private var commandDeadline = 0L
    private var errorStreak = 0

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        instance = this
        speaker = Speaker(this)
        val pm = getSystemService(PowerManager::class.java)
        wakeLock = pm?.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "assistant:listen")?.apply { setReferenceCounted(false); acquire() }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            Prefs.setWake(this, false)
            stopSelf()
            return START_NOT_STICKY
        }
        startForeground(NOTE_ID, notification("喊「${Prefs.name(this)}」叫醒我"), ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
        Assistant.load(this) { r ->
            r.onFailure { updateNote("模型沒載入：${it.message}") }
        }
        if (recognizer == null) setupRecognizer()
        return START_STICKY
    }

    override fun onDestroy() {
        instance = null
        main.removeCallbacksAndMessages(null)
        runCatching { recognizer?.destroy() }
        recognizer = null
        speaker.shutdown()
        runCatching { wakeLock?.release() }
        super.onDestroy()
    }

    // ---------- 通知 ----------

    private fun notification(text: String): Notification {
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel(CHANNEL, "背景喚醒", NotificationManager.IMPORTANCE_LOW))
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        val stop = PendingIntent.getService(this, 1, Intent(this, WakeService::class.java).setAction(ACTION_STOP), PendingIntent.FLAG_IMMUTABLE)
        return Notification.Builder(this, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setContentTitle("${Prefs.name(this)} 在聽")
            .setContentText(text)
            .setContentIntent(open)
            .setOngoing(true)
            .addAction(Notification.Action.Builder(null, "關閉喚醒", stop).build())
            .build()
    }

    private fun updateNote(text: String) {
        getSystemService(NotificationManager::class.java).notify(NOTE_ID, notification(text))
    }

    // ---------- 語音辨識 ----------

    private fun recognizeIntent() = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
        .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "zh-TW")
        .putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
        .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false)
        .putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1200L)

    private fun setupRecognizer() {
        if (!SpeechRecognizer.isOnDeviceRecognitionAvailable(this)) {
            updateNote("這支手機沒有離線語音辨識，無法背景喚醒")
            return
        }
        val r = SpeechRecognizer.createOnDeviceSpeechRecognizer(this)
        r.setRecognitionListener(object : RecognitionListener {
            override fun onReadyForSpeech(params: Bundle?) { errorStreak = 0 }
            override fun onBeginningOfSpeech() {}
            override fun onRmsChanged(rmsdB: Float) {}
            override fun onBufferReceived(buffer: ByteArray?) {}
            override fun onEndOfSpeech() {}
            override fun onPartialResults(partialResults: Bundle?) {}
            override fun onEvent(eventType: Int, params: Bundle?) {}

            override fun onResults(results: Bundle?) {
                listening = false
                val text = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
                onHeard(text)
            }

            override fun onError(error: Int) {
                listening = false
                when (error) {
                    SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED, SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE -> {
                        updateNote("請下載「中文（台灣）」離線語音（已幫你打開下載）")
                        runCatching { recognizer?.triggerModelDownload(recognizeIntent()) }
                        listenLater(30_000)
                    }
                    SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> updateNote("沒有麥克風權限，請打開 App 允許")
                    SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> {
                        if (mode == Mode.COMMAND && System.currentTimeMillis() > commandDeadline) mode = Mode.WAKE
                        if (mode == Mode.YESNO && System.currentTimeMillis() > commandDeadline) finishYesNo(false)
                        listenLater(150)
                    }
                    else -> {
                        errorStreak++
                        listenLater(minOf(10_000L, 500L * errorStreak))
                    }
                }
            }
        })
        recognizer = r
        listenLater(300)
    }

    private fun listenLater(ms: Long) {
        main.removeCallbacksAndMessages(LISTEN)
        main.postAtTime({ listen() }, LISTEN, android.os.SystemClock.uptimeMillis() + ms)
    }

    private fun listen() {
        val r = recognizer ?: return
        if (listening || paused) return
        listening = true
        runCatching { r.startListening(recognizeIntent()) }.onFailure {
            listening = false
            Log.w(TAG, "startListening", it)
            listenLater(2000)
        }
    }

    private fun pause() {
        paused = true
        main.removeCallbacksAndMessages(LISTEN)
        if (listening) runCatching { recognizer?.cancel() }
        listening = false
    }

    private fun resume() {
        paused = false
        listenLater(250)
    }

    /** 唸出來，唸完再繼續聽 */
    fun say(text: String, then: (() -> Unit)? = null) = main.post {
        pause()
        speaker.say(text) {
            resume()
            then?.invoke()
        }
    }

    private fun norm(s: String) = s.replace(Regex("[\\s，。,.!！?？、]"), "")

    private fun onHeard(raw: String) {
        val text = norm(raw)
        if (text.isEmpty()) { listenLater(100); return }
        when (mode) {
            Mode.YESNO -> {
                when {
                    Regex("不要|不用|取消|不行|不可以|停").containsMatchIn(text) -> finishYesNo(false)
                    Regex("好|可以|確定|對|是|允許|沒問題|嗯|OK|ok").containsMatchIn(text) -> finishYesNo(true)
                    else -> say("請說「好」或「不要」")
                }
                if (mode == Mode.YESNO) listenLater(100)
            }
            Mode.COMMAND -> {
                mode = Mode.WAKE
                handle(text)
            }
            Mode.WAKE -> {
                val name = norm(Prefs.name(this))
                val at = findName(text, name)
                if (at < 0) { listenLater(100); return }
                val cmd = text.substring(at + name.length)
                if (cmd.length < 2) {
                    mode = Mode.COMMAND
                    commandDeadline = System.currentTimeMillis() + 8000
                    say("我在，請說")
                } else {
                    handle(cmd)
                }
            }
        }
    }

    /** 找名字；三個字以上的名字容許辨識錯一個字 */
    private fun findName(text: String, name: String): Int {
        if (name.isEmpty()) return -1
        text.indexOf(name).let { if (it >= 0) return it }
        if (name.length < 3) return -1
        for (i in 0..text.length - name.length) {
            var miss = 0
            for (j in name.indices) if (text[i + j] != name[j]) miss++
            if (miss <= 1) return i
        }
        return -1
    }

    private fun handle(cmd: String) {
        if (Agent.running) {
            if (Regex("停|取消|算了").containsMatchIn(cmd)) { Agent.stop(); say("好，停下來了") }
            else say("我正在幫你操作，說「停止」可以中斷")
            return
        }
        if (Assistant.brain == null) { say("模型還沒準備好"); return }
        pause()
        updateNote("思考中：$cmd")
        Assistant.voiceTurn(this, cmd) { r ->
            updateNote("喊「${Prefs.name(this)}」叫醒我")
            r.onSuccess { t ->
                val speech = buildString {
                    append(t.shown)
                    // 動作結果去掉表情符號再唸
                    t.results.forEach { append("。").append(it.replace(Regex("^\\W+"), "")) }
                }.ifBlank { "好" }
                val q = t.query
                if (q != null && Prefs.web(this)) {
                    say(speech) {
                        askYesNo("要上網查「$q」嗎？只會送出關鍵字") { ok ->
                            if (!ok) { say("好，不查"); return@askYesNo }
                            pause()
                            Assistant.voiceSearch(this, q) { sr ->
                                sr.onSuccess { say(it) }.onFailure { say("查不到，請確認有連上網路") }
                            }
                        }
                    }
                } else {
                    say(speech)
                }
            }.onFailure { say(it.message ?: "出了點問題") }
        }
    }

    /** 問使用者「好／不要」（代為操控的重要動作、上網查詢前） */
    fun askYesNo(question: String, cb: (Boolean) -> Unit) = main.post {
        yesNoCallback = cb
        say(question.replace("\n", "，")) {
            mode = Mode.YESNO
            commandDeadline = System.currentTimeMillis() + 15_000
        }
    }

    private fun finishYesNo(v: Boolean) {
        val cb = yesNoCallback
        yesNoCallback = null
        mode = Mode.WAKE
        cb?.invoke(v)
        listenLater(200)
    }

    companion object {
        @Volatile var instance: WakeService? = null
        private const val TAG = "WakeService"
        private const val CHANNEL = "wake"
        private const val NOTE_ID = 7
        private const val ACTION_STOP = "stop"
        private val LISTEN = Any()

        fun start(ctx: Context) {
            ctx.startForegroundService(Intent(ctx, WakeService::class.java))
        }

        fun stop(ctx: Context) {
            ctx.stopService(Intent(ctx, WakeService::class.java))
        }
    }
}
