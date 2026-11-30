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

    /** 聲紋鎖：自己錄音交給辨識，才能比對是不是你 */
    private var pump: MicPump? = null
    private var pumpErrors = 0
    private var pumpBroken = false
    /** App 裡按住 🎤 錄音時，先把麥克風讓出來 */
    private var micHeld = false

    private fun lockActive() = Prefs.voiceLock(this) && VoicePrint.isEnrolled(this) && VoicePrint.modelReady(this)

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
        pump?.stop()
        pump = null
        VoicePrint.close()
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
        .putExtra(RecognizerIntent.EXTRA_LANGUAGE, SpeechLang.current(this))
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
                pumpErrors = 0
                val audio = pump?.endSession()
                val text = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
                if (norm(text).isEmpty()) { listenLater(100); return }
                if (lockActive()) {
                    // 聲紋鎖：不是你的聲音就不理（判斷不了也不理，安全第一）
                    val score = if (audio == null) -1f else runCatching { VoicePrint.score(this@WakeService, audio) }.getOrDefault(-1f)
                    if (score < Prefs.voiceThreshold(this@WakeService)) {
                        Log.i(TAG, "voice rejected score=$score")
                        if (mode == Mode.WAKE && findName(norm(text), norm(Prefs.name(this@WakeService))) >= 0) {
                            updateNote(if (score < 0) "聽不清楚是不是你，沒有動作" else "不是主人的聲音，沒有動作")
                        }
                        listenLater(100)
                        return
                    }
                }
                onHeard(text)
            }

            override fun onError(error: Int) {
                listening = false
                pump?.endSession()
                if (pump != null && (error == SpeechRecognizer.ERROR_CLIENT || error == SpeechRecognizer.ERROR_AUDIO ||
                        error == SpeechRecognizer.ERROR_SERVER_DISCONNECTED || error == SpeechRecognizer.ERROR_CANNOT_CHECK_SUPPORT)) {
                    if (++pumpErrors >= 4) {
                        // 這支手機的語音辨識不接受我們給的聲音：改回一般收音，聲紋鎖就沒辦法判斷 → 一律不理
                        pump?.stop(); pump = null; pumpBroken = true
                        updateNote("這支手機的語音辨識不支援聲紋鎖，請到設定關閉「只聽我的聲音」")
                    }
                }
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
        if (listening || paused || micHeld) return
        // 通話中麥克風給電話用，先不聽
        val am = getSystemService(android.media.AudioManager::class.java)
        if (am != null && (am.mode == android.media.AudioManager.MODE_IN_CALL || am.mode == android.media.AudioManager.MODE_IN_COMMUNICATION)) {
            listenLater(3000)
            return
        }
        val intent = recognizeIntent()
        if (lockActive() && !pumpBroken) {
            val p = pump ?: MicPump().takeIf { it.start() }?.also { pump = it }
            if (p != null) {
                intent.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE, p.newSession())
                    .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_CHANNEL_COUNT, 1)
                    .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_ENCODING, android.media.AudioFormat.ENCODING_PCM_16BIT)
                    .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_SAMPLING_RATE, Recorder.RATE)
            }
        } else if (pump != null) {
            pump?.stop(); pump = null
        }
        listening = true
        runCatching { r.startListening(intent) }.onFailure {
            listening = false
            pump?.endSession()
            Log.w(TAG, "startListening", it)
            listenLater(2000)
        }
    }

    private fun pause() {
        paused = true
        main.removeCallbacksAndMessages(LISTEN)
        if (listening) runCatching { recognizer?.cancel() }
        pump?.endSession()
        listening = false
    }

    /** 喊到名字就把螢幕點亮（鎖定畫面還是要你自己解鎖） */
    @Suppress("DEPRECATION")
    private fun wakeScreen() {
        val pm = getSystemService(PowerManager::class.java) ?: return
        if (pm.isInteractive) return
        runCatching {
            pm.newWakeLock(PowerManager.SCREEN_BRIGHT_WAKE_LOCK or PowerManager.ACQUIRE_CAUSES_WAKEUP, "assistant:screen")
                .acquire(8000)
        }
    }

    /** App 裡要錄音時先讓出麥克風 */
    fun holdMic(hold: Boolean) = main.post {
        micHeld = hold
        if (hold) {
            if (listening) runCatching { recognizer?.cancel() }
            listening = false
            pump?.stop(); pump = null
        } else listenLater(300)
    }

    /** 來電：唸出是誰，問要不要接 */
    fun onIncomingCall(who: String) = main.post {
        if (mode == Mode.YESNO) finishYesNo(false)
        askYesNo("$who 打來了，要接嗎？") { ok ->
            if (MessageListener.ringing == null) return@askYesNo
            if (ok) { if (!Phone.answer(this)) say("接不起來，請到設定允許接聽電話") }
            else { if (Phone.decline(this)) say("好，已經掛掉") else say("掛不掉，請到設定允許接聽電話") }
        }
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

    private fun norm(s: String) = s.replace(Regex("[\\s，。,.!！?？、]"), "").lowercase()

    private fun onHeard(raw: String) {
        val text = norm(raw)
        if (text.isEmpty()) { listenLater(100); return }
        if (mode == Mode.WAKE) updateNote("聽到：${raw.take(30)}")
        when (mode) {
            Mode.YESNO -> {
                when {
                    Regex("不要|不用|取消|不行|不可以|停|掛|拒").containsMatchIn(text) -> finishYesNo(false)
                    Regex("好|可以|確定|對|是|允許|沒問題|嗯|接|OK|ok").containsMatchIn(text) -> finishYesNo(true)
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
                wakeScreen()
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
