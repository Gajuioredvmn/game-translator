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
    private var ring: RingRecorder? = null
    /** 連續沒聽到東西的次數（用來判斷辨識是不是壞了） */
    private var emptyStreak = 0
    private var everHeard = false
    private var heardSound = false
    /** 這一輪麥克風最大音量（判斷是不是完全收不到聲音） */
    private var maxRms = -100f
    private var lastRmsNote = 0L
    /** 連續幾輪完全沒有聲音進來 */
    private var deafStreak = 0

    /** 狀態給 App 畫面顯示 */
    private fun status(s: String) { main.post { onStatus?.invoke(s); yesNoStatus?.invoke(s) } }

    /** 離線辨識一直沒結果：改用手機預設的語音辨識 */
    private fun switchToStandard(): Boolean {
        if (!Recog.next(this)) return false
        runCatching { recognizer?.destroy() }
        recognizer = null
        emptyStreak = 0; errorStreak = 0; deafStreak = 0
        status("換一種語音辨識試試：${Recog.label(this)}")
        main.post { setupRecognizer() }
        return true
    }
    private var speechStart = 0L
    private var speechEnd = 0L
    /** App 裡按住 🎤 錄音時，先把麥克風讓出來 */
    private var micHeld = false

    /** 連續對話中：不用喊名字，直接說就好（說「結束」或 2 分鐘沒說話就停） */
    @Volatile var conversing = false
        private set
    private var convIdleDeadline = 0L
    private var pendingConvStart = false

    private fun baseMode() = if (conversing) Mode.COMMAND else Mode.WAKE
    private fun idleNote() = if (conversing) "對話中：直接說話就好，說「結束」可以停" else "喊「${Prefs.name(this)}」叫醒我"

    fun startConversation() = main.post {
        if (Assistant.brain == null) { say("模型還沒準備好"); return@post }
        conversing = true
        mode = Mode.COMMAND
        convIdleDeadline = System.currentTimeMillis() + CONV_IDLE_MS
        updateNote(idleNote())
        say("我在，直接說話就好")
    }

    fun endConversation(speak: Boolean = true) = main.post {
        if (!conversing) return@post
        conversing = false
        if (mode == Mode.COMMAND) mode = Mode.WAKE
        updateNote(idleNote())
        val after = { if (!Prefs.wake(this)) stopSelf() }
        if (speak) say("好，有事再叫我") { after() } else after()
    }

    private fun lockActive() = Prefs.voiceLock(this) && VoicePrint.isEnrolled(this) && VoicePrint.modelReady(this)

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        instance = this
        Llama.initFiles(filesDir)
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
        startForeground(NOTE_ID, notification(idleNote()), ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
        if (intent?.action == ACTION_CONV) startConversation()
        else if (intent?.action == ACTION_CONV_END) endConversation()
        Assistant.load(this) { r ->
            r.onFailure { updateNote("模型沒載入：${it.message}") }
        }
        if (recognizer == null) setupRecognizer()
        return if (Prefs.wake(this)) START_STICKY else START_NOT_STICKY
    }

    override fun onDestroy() {
        Thread { Ear.stop() }.start()
        instance = null
        main.removeCallbacksAndMessages(null)
        ring?.stop()
        ring = null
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
        .putExtra(RecognizerIntent.EXTRA_LANGUAGE, Recog.lang(this))
        .putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
        .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false)
        .putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 800L)
        .putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 800L)

    private fun setupRecognizer() {
        // 用內建 Whisper 就不需要手機的語音服務
        if (Ear.enabled(this)) { listenLater(300); return }
        if (!Recog.available(this)) {
            updateNote("這支手機沒有語音辨識，無法用語音")
            return
        }
        val r = Recog.create(this)
        r.setRecognitionListener(object : RecognitionListener {
            override fun onReadyForSpeech(params: Bundle?) {
                errorStreak = 0; speechStart = android.os.SystemClock.uptimeMillis()
                status(when {
                    mode == Mode.YESNO -> "❓ 在聽，請說「好」或「不要」"
                    conversing -> "👂 在聽，直接說話"
                    else -> "👂 等你叫「${Prefs.name(this@WakeService)}」"
                })
            }
            override fun onBeginningOfSpeech() { heardSound = true; speechStart = android.os.SystemClock.uptimeMillis() - 300; status("🗣️ 聽到聲音…") }
            override fun onRmsChanged(rmsdB: Float) {
                // 讓你看得到麥克風有沒有收到聲音：一直沒動就是麥克風被別的東西佔走
                if (rmsdB > maxRms) maxRms = rmsdB
                val now = android.os.SystemClock.uptimeMillis()
                if (!heardSound && rmsdB > 4f && now - lastRmsNote > 700) {
                    lastRmsNote = now
                    status((if (conversing) "👂 在聽" else "👂 等你叫「${Prefs.name(this@WakeService)}」") + "（🎚️ 收到聲音）")
                }
            }
            override fun onBufferReceived(buffer: ByteArray?) {}
            override fun onEndOfSpeech() { speechEnd = android.os.SystemClock.uptimeMillis() }
            override fun onPartialResults(partialResults: Bundle?) {}
            override fun onEvent(eventType: Int, params: Bundle?) {}

            override fun onResults(results: Bundle?) {
                listening = false
                val end = if (speechEnd > speechStart) speechEnd else android.os.SystemClock.uptimeMillis()
                val audio = ring?.slice(speechStart, end)
                val text = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
                gotResult(text, audio, fromEar = false)
            }

            override fun onError(error: Int) {
                listening = false

                when (error) {
                    SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED, SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE -> {
                        if (!Recog.useStandard(this@WakeService)) runCatching { recognizer?.triggerModelDownload(recognizeIntent()) }
                        // 這個辨識／語言代碼不支援中文：換下一種
                        if (!switchToStandard()) {
                            status("⚠️ 語音辨識不支援中文")
                            updateNote("手機上所有語音辨識都不支援中文，請到手機設定加入「中文（台灣）」語音")
                            main.post { setupRecognizer() }
                        }
                    }
                    SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> updateNote("沒有麥克風權限，請打開 App 允許")
                    SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> {
                        // 完全沒有聲音進來（音量一直是最低）
                        if (!heardSound && maxRms < 1f) deafStreak++ else deafStreak = 0
                        // 聲紋鎖自己也在錄音，會跟辨識搶麥克風：一直沒聽到聲音就關掉聲紋鎖
                        if (ring != null && !heardSound && (emptyStreak >= 2 || deafStreak >= 2)) {
                            ring?.stop(); ring = null
                            Prefs.setVoiceLock(this@WakeService, false)
                            status("聲紋鎖跟語音辨識搶麥克風，已自動關閉聲紋鎖")
                            updateNote("聲紋鎖跟語音辨識搶麥克風，已自動關閉")
                        }
                        // 離線辨識一直聽不出字（常見於沒裝中文）：改用手機預設辨識
                        if (++emptyStreak >= 6 && !everHeard && switchToStandard()) return
                        // 離線辨識完全收不到聲音：換手機預設的辨識試試
                        if (deafStreak >= 3 && !everHeard && switchToStandard()) return
                        if (deafStreak >= 3 && maxRms > -100f) {
                            status("⚠️ 麥克風收不到聲音：可能被別的 App 佔用（錄影、通話、其他語音助理），或手機的麥克風權限開關被關了")
                        } else status(if (conversing) "👂 在聽，直接說話" else "👂 等你叫「${Prefs.name(this@WakeService)}」")
                        if (conversing && System.currentTimeMillis() > convIdleDeadline) endConversation(speak = true)
                        if (!conversing && mode == Mode.COMMAND && System.currentTimeMillis() > commandDeadline) mode = Mode.WAKE
                        if (mode == Mode.YESNO && System.currentTimeMillis() > commandDeadline) finishYesNo(false)
                        listenLater(150)
                    }
                    else -> {
                        errorStreak++
                        status("⚠️ 語音辨識出錯（代碼 $error），重試中")
                        if (errorStreak >= 3 && !everHeard && switchToStandard()) return
                        if (errorStreak >= 3 && !everHeard) status("⚠️ 語音辨識一直出錯（代碼 $error）")
                        listenLater(minOf(10_000L, 500L * errorStreak))
                    }
                }
            }
        })
        recognizer = r
        listenLater(300)
    }

    /** 辨識出一句話（Google 語音服務或內建 Whisper 都走這裡） */
    private fun gotResult(text: String, audio: ByteArray?, fromEar: Boolean) {
        listening = false
        if (norm(text).isEmpty()) {
            if (!fromEar && ++emptyStreak >= 5 && !everHeard && switchToStandard()) return
            listenLater(100); return
        }
        emptyStreak = 0
        everHeard = true
        status("聽到：$text")
        // 回答「不要」誰說都算（取消不會有危險）
        val denyOnly = mode == Mode.YESNO && Regex(DENY).containsMatchIn(norm(text))
        if (lockActive() && !denyOnly) {
            // 聲紋鎖：不是你的聲音就不理（判斷不了也不理，安全第一）
            if (!fromEar && audio != null && RingRecorder.isSilent(audio)) {
                updateNote("系統不讓 App 同時錄音，聲紋鎖無法判斷；請到設定關閉「只聽我的聲音」")
                listenLater(100); return
            }
            val score = if (audio == null) -1f else runCatching { VoicePrint.score(this@WakeService, audio) }.getOrDefault(-1f)
            // 確認的時候稍微放寬一點（「好」這種短句比較難比對）
            val need = Prefs.voiceThreshold(this@WakeService) - (if (mode == Mode.YESNO) 0.08f else 0f)
            if (score < need) {
                Log.i(TAG, "voice rejected score=$score")
                if (mode == Mode.YESNO) {
                    status("聲紋鎖：聽不出是你（${if (score < 0) "太短" else "%.2f".format(score)}）")
                    say(if (score < 0) "太短了聽不出是不是你，請說長一點，例如「好，可以打」，或直接點允許"
                        else "聽不出是你的聲音，請再說一次「好，可以打」，或直接點允許")
                    return
                }
                if (mode == Mode.WAKE && findName(norm(text), norm(Prefs.name(this@WakeService))) >= 0) {
                    updateNote(if (score < 0) "聽不清楚是不是你，沒有動作" else "不是主人的聲音，沒有動作")
                }
                listenLater(100)
                return
            }
        }
        onHeard(text)
    }

    private fun listenLater(ms: Long) {
        main.removeCallbacksAndMessages(LISTEN)
        main.postAtTime({ listen() }, LISTEN, android.os.SystemClock.uptimeMillis() + ms)
    }

    private fun listen() {
        if (Ear.enabled(this)) { earListen(); return }
        if (Ear.isRunning()) Ear.stop()
        val r = recognizer ?: return
        if (listening || paused || micHeld) return
        // 通話中麥克風給電話用，先不聽
        val am = getSystemService(android.media.AudioManager::class.java)
        if (am != null && (am.mode == android.media.AudioManager.MODE_IN_CALL || am.mode == android.media.AudioManager.MODE_IN_COMMUNICATION)) {
            listenLater(3000)
            return
        }
        val intent = recognizeIntent()
        // 聲紋鎖：同時自己錄一份來比對
        if (lockActive()) { if (ring == null) ring = RingRecorder().takeIf { it.start() } }
        else if (ring != null) { ring?.stop(); ring = null }
        listening = true
        heardSound = false
        maxRms = -100f
        runCatching { r.startListening(intent) }.onFailure {
            listening = false
            Log.w(TAG, "startListening", it)
            listenLater(2000)
        }
    }

    /** 內建 Whisper：麥克風一直開著，只是「要不要收」 */
    private fun earListen() {
        if (listening || paused || micHeld) return
        val am = getSystemService(android.media.AudioManager::class.java)
        if (am != null && (am.mode == android.media.AudioManager.MODE_IN_CALL || am.mode == android.media.AudioManager.MODE_IN_COMMUNICATION)) {
            if (Ear.isRunning()) Ear.stop()
            listenLater(3000)
            return
        }
        if (ring != null) { ring?.stop(); ring = null }
        listening = true
        heardSound = false
        status(when {
            mode == Mode.YESNO -> "❓ 在聽，請說「好」或「不要」"
            conversing -> "👂 在聽，直接說話（內建辨識）"
            else -> "👂 等你叫「${Prefs.name(this)}」（內建辨識）"
        })
        if (!Ear.isRunning()) {
            Ear.start(this,
                onSpeech = { main.post { heardSound = true; status("🗣️ 聽到聲音…") } },
                onText = { text, pcm -> main.post {
                    if (!listening) return@post
                    Ear.accepting = false
                    if (conversing && System.currentTimeMillis() > convIdleDeadline) { endConversation(speak = true) }
                    if (mode == Mode.YESNO && System.currentTimeMillis() > commandDeadline) { finishYesNo(false); return@post }
                    gotResult(text, pcm, fromEar = true)
                } },
                onError = { msg -> main.post {
                    listening = false
                    status("⚠️ 內建辨識出錯：${msg.take(60)}，改用手機的語音辨識")
                    VoicePrefs.setAsr(this, "google")
                    if (recognizer == null) setupRecognizer() else listenLater(500)
                } })
        }
        Ear.accepting = true
        main.removeCallbacks(earTick); main.postDelayed(earTick, 3000)
    }

    /** 內建辨識沒有「逾時」事件：自己定時檢查對話、確認是不是該結束 */
    private val earTick: Runnable = object : Runnable {
        override fun run() {
            if (!Ear.isRunning()) return
            val now = System.currentTimeMillis()
            if (conversing && now > convIdleDeadline) endConversation(speak = true)
            if (!conversing && mode == Mode.COMMAND && now > commandDeadline) mode = Mode.WAKE
            if (mode == Mode.YESNO && now > commandDeadline) finishYesNo(false)
            main.postDelayed(this, 3000)
        }
    }

    private fun pause() {
        Ear.accepting = false
        paused = true
        main.removeCallbacksAndMessages(LISTEN)
        if (listening) runCatching { recognizer?.cancel() }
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
    /** App 那邊換了辨識方式：這邊也重建 */
    fun recreateRecognizer() = main.post {
        if (Ear.isRunning()) Ear.stop()
        runCatching { recognizer?.destroy() }
        recognizer = null
        listening = false
        setupRecognizer()
    }

    fun holdMic(hold: Boolean) = main.post {
        micHeld = hold
        if (hold) {
            if (Ear.isRunning()) { Ear.stop(); listening = false }
            if (listening) runCatching { recognizer?.cancel() }
            listening = false
            ring?.stop(); ring = null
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
                status("聽到：${raw.take(20)}")
                when {
                    Regex(DENY).containsMatchIn(text) -> finishYesNo(false)
                    Regex("好|可以|確定|對|是|允許|沒問題|嗯|接|OK|ok").containsMatchIn(text) -> finishYesNo(true)
                    else -> say("沒聽懂，請說「好」或「不要」")
                }
                if (mode == Mode.YESNO) listenLater(100)
            }
            Mode.COMMAND -> {
                if (conversing && Regex("^(結束|結束對話|停止對話|不聊了|掰掰|拜拜|再見|先這樣)").containsMatchIn(text)) {
                    endConversation(); return
                }
                mode = baseMode()
                handle(text)
            }
            Mode.WAKE -> {
                val name = norm(Prefs.name(this))
                val at = findName(text, name)
                if (at < 0) { listenLater(100); return }
                val cmd = text.substring((at + name.length).coerceIn(0, text.length))
                wakeScreen()
                // 叫醒後進入連續對話，接下來不用再喊名字
                conversing = true
                convIdleDeadline = System.currentTimeMillis() + CONV_IDLE_MS
                mode = Mode.COMMAND
                if (cmd.length < 2) say("我在，請說") else handle(cmd)
            }
        }
    }

    /** 找名字：容許辨識錯幾個字（長名字錯得越多也認得），也接受只喊名字的後半段（例如「小機歪」） */
    private fun findName(text: String, name: String): Int {
        if (name.isEmpty()) return -1
        text.indexOf(name).let { if (it >= 0) return it }
        val allowed = if (name.length >= 5) 2 else if (name.length >= 3) 1 else 0
        if (allowed > 0) for (i in 0..text.length - name.length) {
            var miss = 0
            for (j in name.indices) if (text[i + j] != name[j]) miss++
            if (miss <= allowed) return i
        }
        // 只喊後半段（像「哈囉小機歪」只說「小機歪」）
        if (name.length >= 5) {
            val tail = name.takeLast(3)
            for (i in 0..text.length - 3) {
                var miss = 0
                for (j in 0 until 3) if (text[i + j] != tail[j]) miss++
                if (miss <= 1) return i - (name.length - 3)
            }
        }
        return -1
    }

    private fun handle(cmd: String) {
        if (Agent.running) {
            if (Regex("停|取消|算了").containsMatchIn(cmd)) { Agent.stop(); say("好，停下來了") }
            else say("我正在幫你操作，說「停止」可以中斷")
            return
        }
        // 開始／結束文字冒險
        var aiCmd = cmd
        Adventure.command(this, cmd)?.let { (ai, note) ->
            if (ai == null) { say(note.replace(Regex("^\\W+"), "")); return }
            aiCmd = ai
        }
        // 調音量直接做
        if (!Adventure.active(this)) (Volume.quick(this, cmd) ?: ScreenOff.quick(this, cmd))?.let { r ->
            runCatching { val log = ChatLog.load(this); log.add(ChatMsg(true, "🎙️ $cmd")); log.add(ChatMsg(false, r)); ChatLog.save(this, log) }
            say(r.removePrefix("🔊 ").removePrefix("📴 ")); return
        }
        // 常用指令直接做（冒險中不做，免得劇情裡的「打」被當成打電話）
        if (!Adventure.active(this)) QuickIntent.run(this, cmd)?.let { q ->
            val log = ChatLog.load(this); log.add(ChatMsg(true, "🎙️ $cmd")); log.add(ChatMsg(false, q)); ChatLog.save(this, log)
            say(q.replace(Regex("^\\W+"), ""))
            return
        }
        // 做遊戲／改遊戲／玩遊戲
        if (!Adventure.active(this)) GameMaker.detect(this, cmd)?.let { kind ->
            fun log(a: String) = runCatching { val l = ChatLog.load(this); l.add(ChatMsg(true, "🎙️ $cmd")); l.add(ChatMsg(false, a)); ChatLog.save(this, l) }
            when (kind) {
                GameMaker.Kind.HOWTO -> { val f = GameMaker.last(this); log(GameMaker.howToText(f)); say(GameMaker.howTo(f).ifEmpty { "操作方式寫在遊戲開始畫面上" }) }
                GameMaker.Kind.INFO -> { log(GameMaker.INFO_TEXT); say("可以，直接說幫我做一個打磚塊，我就開始做。") }
                GameMaker.Kind.PLAY -> { log("🎮 打開遊戲"); GameMaker.play(this); say("好，打開遊戲") }
                GameMaker.Kind.END -> { GameMaker.editing = false; log("好，遊戲存好了。"); say("好，遊戲存好了，想玩說玩遊戲") }
                GameMaker.Kind.CANCEL -> { GameMaker.pending = null; log("好，不做了。"); say("好，不做了") }
                else -> {
                    if (Assistant.busy) { say("我還在忙上一件事"); return }
                    if (kind == GameMaker.Kind.MAKE || kind == GameMaker.Kind.GODOT) GameMaker.askFirst(cmd, kind == GameMaker.Kind.GODOT)?.let { q ->
                        log(q); say(GameMaker.ASK_VOICE); return
                    }
                    val ans = if (kind == GameMaker.Kind.ANSWER) GameMaker.takeAnswer(cmd) else null
                    val req = ans?.first ?: cmd
                    val gd = ans?.second ?: (kind == GameMaker.Kind.GODOT)
                    val modify = kind == GameMaker.Kind.MODIFY
                    Assistant.busy = true
                    say(if (modify) "好，我來改，等我一下" else "好，開始做遊戲，大概要幾分鐘，做好會自動打開")
                    val h = android.os.Handler(mainLooper)
                    Assistant.worker.execute {
                        val r = runCatching { (if (kind == GameMaker.Kind.ART) GameMaker.redrawArt(this) { st -> h.post { updateNote(st) } } else if (kind == GameMaker.Kind.RESUME) GameMaker.resume(this) { st -> h.post { updateNote(st) } } else GameMaker.build(this, req, modify, gd) { st -> h.post { updateNote(st) } }) }
                        h.post {
                            Assistant.busy = false
                            updateNote(idleNote())
                            r.onSuccess { f ->
                                log("🎮 「${GameMaker.titleOf(f)}」${if (modify) "改好了" else "做好了"}！點這裡開始玩\n" + GameMaker.lastSummary + GameMaker.howTo(f).let { if (it.isNotEmpty()) "$it\n" else "" } + (if (GameMaker.isGodot(f)) "📦 Godot 專案已存到「下載」資料夾：${GameMaker.titleOf(f)}_Godot.zip。打開 Godot 編輯器 →「匯入」選這個 zip → 執行。\n" else "") + GameMaker.editHint(f))
                                say("遊戲${if (modify) "改" else "做"}好了，打開給你玩")
                                GameMaker.play(this, f)
                            }.onFailure { e -> log("⚠️ ${e.message}"); say(e.message ?: "沒做成功") }
                        }
                    }
                }
            }
            return
        }
        if (Assistant.brain == null) { say("模型還沒準備好"); return }
        pause()
        convIdleDeadline = System.currentTimeMillis() + CONV_IDLE_MS
        updateNote("思考中：$cmd")
        speaker.stop()
        // 邊想邊唸：每想好一句就先唸那一句
        var spokenLen = 0
        val onPartial: (String) -> Unit = { p ->
            val shown = Actions.split(p).first
            val cut = shown.indexOfLast { it in "。！？!?；\n" } + 1
            if (cut > spokenLen && cut - spokenLen >= 4) {
                speaker.enqueue(shown.substring(spokenLen, cut))
                spokenLen = cut
            }
        }
        if (Adventure.useWayfarer(this)) {
            Adventure.turn(this, aiCmd, { st -> updateNote(st) }) { r ->
                updateNote(idleNote())
                convIdleDeadline = System.currentTimeMillis() + CONV_IDLE_MS
                val t = r.getOrElse { it.message ?: "出了點問題" }
                runCatching { val log = ChatLog.load(this); log.add(ChatMsg(true, "🎙️ $cmd")); log.add(ChatMsg(false, t)); ChatLog.save(this, log) }
                say(t)
            }
            return
        }
        Assistant.voiceTurn(this, aiCmd, onPartial) { r ->
            updateNote(idleNote())
            convIdleDeadline = System.currentTimeMillis() + CONV_IDLE_MS
            r.onSuccess { t ->
                val rest = buildString {
                    if (spokenLen < t.shown.length) append(t.shown.substring(spokenLen))
                    // 動作結果去掉表情符號再唸
                    t.results.forEach { append("。").append(it.replace(Regex("^\\W+"), "")) }
                }.let { if (spokenLen == 0 && it.isBlank()) "好" else it }
                val q = t.query
                speaker.enqueue(rest, last = true) {
                    if (q != null && Prefs.web(this)) {
                        askYesNo("要上網查「$q」嗎？只會送出關鍵字") { ok ->
                            if (!ok) { say("好，不查"); return@askYesNo }
                            pause()
                            Assistant.voiceSearch(this, q) { sr ->
                                sr.onSuccess { say(it) }.onFailure { say("查不到，請確認有連上網路") }
                            }
                        }
                    } else resume()
                }
            }.onFailure { say(it.message ?: "出了點問題") }
        }
    }

    /** 問使用者「好／不要」（代為操控的重要動作、上網查詢前） */
    fun askYesNo(question: String, cb: (Boolean) -> Unit) = main.post {
        yesNoCallback = cb
        // 只唸第一行（問題本身），太長你會等很久才輪到你回答
        val q = question.lines().first().trim().take(40)
        status("🔊 唸問題中…唸完再回答")
        say(q) {
            mode = Mode.YESNO
            commandDeadline = System.currentTimeMillis() + 28_000
            status("❓ 等你回答：好／不要")
            listenLater(150)
        }
    }

    private fun finishYesNo(v: Boolean) {
        val cb = yesNoCallback
        yesNoCallback = null
        mode = baseMode()
        cb?.invoke(v)
        listenLater(200)
    }

    companion object {
        @Volatile var instance: WakeService? = null
        /** App 畫面開著時顯示語音狀態 */
        @Volatile var onStatus: ((String) -> Unit)? = null
        /** 確認視窗顯示聽到了什麼 */
        @Volatile var yesNoStatus: ((String) -> Unit)? = null
        private const val TAG = "WakeService"
        private const val DENY = "不要|不用|取消|不行|不可以|停|掛|拒"
        private const val CHANNEL = "wake"
        private const val NOTE_ID = 7
        private const val ACTION_STOP = "stop"
        private const val ACTION_CONV = "conv"
        private const val ACTION_CONV_END = "conv_end"
        private const val CONV_IDLE_MS = 120_000L

        /** 開始連續對話（切到別的 App 也會繼續） */
        fun startConversation(ctx: Context) {
            ctx.startForegroundService(Intent(ctx, WakeService::class.java).setAction(ACTION_CONV))
        }

        fun endConversation(ctx: Context) {
            instance?.endConversation() ?: Unit
        }
        private val LISTEN = Any()

        fun start(ctx: Context) {
            ctx.startForegroundService(Intent(ctx, WakeService::class.java))
        }

        fun stop(ctx: Context) {
            ctx.stopService(Intent(ctx, WakeService::class.java))
        }
    }
}
