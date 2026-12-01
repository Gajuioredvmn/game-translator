package com.gtrans.assistant

import android.content.Context
import android.content.Intent
import android.provider.AlarmClock
import android.provider.CalendarContract
import org.json.JSONObject
import java.util.Calendar

/**
 * 手機小幫手：AI 在回答裡寫 <動作>{...}</動作>，App 照著做（設鬧鐘、計時、記住事情…）。
 */
object Actions {
    /** 小模型很愛亂記：使用者沒說要記，就不執行「記住／筆記」 */
    fun allowed(userText: String, a: org.json.JSONObject): Boolean = when (a.optString("做")) {
        "記住", "忘記" -> Regex("記住|記得|幫我記|別忘|忘記|忘掉|不要記").containsMatchIn(userText)
        "筆記" -> Regex("筆記|記下|記錄|備忘|寫下|存起來").containsMatchIn(userText)
        else -> true
    }


    /** 給 AI 看的說明。 */
    const val GUIDE = """
你可以幫使用者操作手機。需要時，在回答最後另起一行寫動作，格式固定是：
<動作>{"做":"種類", ...}</動作>
可以用的動作：
- 設鬧鐘：<動作>{"做":"鬧鐘","時":7,"分":30,"說明":"起床"}</動作>（時用 0–23）
- 計時／幾分鐘後提醒：<動作>{"做":"計時","秒":600,"說明":"泡麵好了"}</動作>
- 加行程到行事曆：<動作>{"做":"行程","年":2026,"月":12,"日":24,"時":19,"分":0,"標題":"聖誕晚餐"}</動作>
- 記住使用者的事（只有使用者明確說「記住…」「幫我記…」時才用；平常聊天、問問題、想玩遊戲都不要用）：<動作>{"做":"記住","內容":"喜歡吃辣"}</動作>
- 忘記某件事：<動作>{"做":"忘記","內容":"喜歡吃辣"}</動作>
- 存筆記（只有使用者說「記下來」「存筆記」「備忘」時才用）：<動作>{"做":"筆記","內容":"..."}</動作>
- 打開 App：<動作>{"做":"開啟","名稱":"相機"}</動作>
- AI 自己玩遊戲練功（使用者要你幫他玩、練等級時）：<動作>{"做":"練功","開關":"開始"}</動作> 或 "停止"
- 唸出新訊息（LINE 等通知）：<動作>{"做":"唸訊息","App":"LINE"}</動作>（全部 App 就把 App 留空）
- 回覆訊息（直接用通知回覆，會先問使用者）：<動作>{"做":"回訊息","對象":"媽媽","內容":"我晚點到"}</動作>
- 接聽來電：<動作>{"做":"接電話"}</動作>；拒接或掛斷：<動作>{"做":"掛電話"}</動作>
- 畫圖（使用者明確說要畫什麼時才用；只是問「可以畫圖嗎」就用說的回答，問他要畫什麼）：<動作>{"做":"畫圖","提示詞":"1girl, solo, long black hair in a high ponytail, riding a bicycle, smiling, white t-shirt, denim shorts, city street, summer, sunlight, full body"}</動作>（提示詞一定要用英文、用逗號分隔的短詞：主角與人數（1girl/1boy/a cat）、髮型與長相、衣服、動作、地點、時間與光線、鏡頭（close-up/upper body/full body）；使用者說的每個細節都要寫進去，不要加他沒說的怪東西；要的是照片就不要加 anime、painting 這類畫風詞）
- 打電話（一般電話，從聯絡人找）：<動作>{"做":"打電話","對象":"崇哲"}</動作>
- 導航：<動作>{"做":"導航","地點":"高雄車站"}</動作>
- 手電筒：<動作>{"做":"手電筒","開關":"開"}</動作>（或 "關"）
- 音量：<動作>{"做":"音量","調整":"大","種類":"媒體"}</動作>（調整："大"、"小"、"靜音"、"取消靜音" 或 0～100 的數字；種類："媒體"、"鈴聲"、"鬧鐘"、"通話"、"全部"，沒說就用 "媒體"）
- 代為操控其他 App（要在別的 App 裡幫使用者點按、打字，例如傳訊息、找設定）：<動作>{"做":"操控","目標":"打開 LINE，傳「我晚點到」給媽媽"}</動作>（目標要寫完整、具體）
規則：有專門的動作（打電話、導航、回訊息…）就用專門的，比「操控」快很多；「操控」只用在其他 App 裡的操作（例如 LINE 通話、找設定）。
不要自己寫「已開始幫你」「已設定」這類結果文字，App 會自己顯示結果。只有使用者要求或明顯需要時才寫動作；不確定時間就先問清楚，不要亂猜；動作行之外，用一句話說明你做了什麼。
"""

    private val TAG = Regex("<[動动]作>([\\s\\S]*?)</[動动]作>")

    /** 把回答切成「要顯示的文字」和「要執行的動作」。 */
    fun split(reply: String): Pair<String, List<JSONObject>> {
        val actions = TAG.findAll(reply).mapNotNull { m ->
            runCatching { JSONObject(m.groupValues[1].trim()) }.getOrNull()
        }.toList()
        // 還沒寫完的 <動作> 也先藏起來，避免畫面出現半截 JSON
        var text = TAG.replace(reply, "")
        val open = Regex("<[動动]作>").find(text)?.range?.first ?: -1
        if (open >= 0) text = text.substring(0, open)
        val partial = text.lastIndexOf('<')
        if (partial >= 0 && ("<動作>".startsWith(text.substring(partial)) || "<动作>".startsWith(text.substring(partial)))) text = text.substring(0, partial)
        return text.trim() to actions
    }

    /** 執行動作，回傳要給使用者看的結果。 */
    fun run(ctx: Context, a: JSONObject): String = runCatching {
        when (a.optString("做")) {
            "鬧鐘" -> {
                val h = a.getInt("時")
                val m = a.optInt("分", 0)
                val msg = a.optString("說明")
                start(ctx, Intent(AlarmClock.ACTION_SET_ALARM)
                    .putExtra(AlarmClock.EXTRA_HOUR, h)
                    .putExtra(AlarmClock.EXTRA_MINUTES, m)
                    .putExtra(AlarmClock.EXTRA_MESSAGE, msg)
                    .putExtra(AlarmClock.EXTRA_SKIP_UI, true))
                "⏰ 已設定 %02d:%02d 鬧鐘%s".format(h, m, if (msg.isNotBlank()) "（$msg）" else "")
            }
            "計時" -> {
                val sec = a.getInt("秒").coerceIn(1, 86_399)
                val msg = a.optString("說明")
                start(ctx, Intent(AlarmClock.ACTION_SET_TIMER)
                    .putExtra(AlarmClock.EXTRA_LENGTH, sec)
                    .putExtra(AlarmClock.EXTRA_MESSAGE, msg)
                    .putExtra(AlarmClock.EXTRA_SKIP_UI, true))
                "⏱️ 已開始計時 ${duration(sec)}${if (msg.isNotBlank()) "（$msg）" else ""}"
            }
            "行程" -> {
                val now = Calendar.getInstance()
                val c = Calendar.getInstance().apply {
                    set(a.optInt("年", now.get(Calendar.YEAR)), a.optInt("月", now.get(Calendar.MONTH) + 1) - 1,
                        a.optInt("日", now.get(Calendar.DAY_OF_MONTH)), a.optInt("時", 9), a.optInt("分", 0), 0)
                }
                val title = a.optString("標題", "行程")
                start(ctx, Intent(Intent.ACTION_INSERT)
                    .setData(CalendarContract.Events.CONTENT_URI)
                    .putExtra(CalendarContract.Events.TITLE, title)
                    .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, c.timeInMillis)
                    .putExtra(CalendarContract.EXTRA_EVENT_END_TIME, c.timeInMillis + 3_600_000L))
                "📅 已打開行事曆，請確認「$title」後按儲存"
            }
            "記住" -> {
                val s = a.getString("內容")
                Memory.of(ctx).add(s)
                "🧠 記住了：$s"
            }
            "忘記" -> {
                val n = Memory.of(ctx).removeMatching(a.getString("內容"))
                if (n > 0) "🧠 已忘記 $n 件事" else "🧠 沒找到要忘記的內容"
            }
            "筆記" -> {
                val s = a.getString("內容")
                Notes.of(ctx).add(s)
                "📝 已存筆記"
            }
            "開啟" -> openApp(ctx, a.getString("名稱"))
            "操控" -> Agent.start(ctx, a.getString("目標"))
            "畫圖" -> Painter.start(ctx, a.optString("提示詞"))
            "唸訊息" -> {
                if (MessageListener.instance == null) "📩 要先到「設定 → 讀訊息」開啟通知存取，我才看得到訊息"
                else {
                    val list = MessageListener.unread(a.optString("App"))
                    if (list.isEmpty()) "📩 沒有新訊息"
                    else "📩 " + list.takeLast(8).joinToString("；") { "${it.app}，${it.sender}說：${it.text.take(120)}" }
                }
            }
            "回訊息" -> {
                val who = a.getString("對象")
                val text = Safety.maskCards(a.getString("內容"))
                val m = MessageListener.findReplyable(who)
                if (m == null) {
                    // 通知上沒辦法回，就改成打開 App 幫你回（按傳送前一樣會問你）
                    Agent.start(ctx, "打開 LINE（或對方傳訊息來的 App），找到「$who」的聊天，輸入「$text」後傳送")
                } else {
                    Confirm.ask(ctx, "要回覆${m.sender}（${m.app}）：「$text」嗎？") { ok ->
                        if (!ok) Report.say(ctx, "好，沒有傳")
                        else Report.say(ctx, if (MessageListener.sendReply(m, text)) "✅ 已回覆${m.sender}" else "⚠️ 回覆失敗，可以叫我打開 App 幫你回")
                    }
                    "✉️ 等你確認要不要傳給${m.sender}"
                }
            }
            "打電話" -> Phone.call(ctx, a.getString("對象"))
            "導航" -> {
                val place = a.getString("地點")
                start(ctx, Intent(Intent.ACTION_VIEW, android.net.Uri.parse("google.navigation:q=" + android.net.Uri.encode(place))))
                "🧭 開始導航到 $place"
            }
            "手電筒" -> {
                val on = a.optString("開關") != "關"
                val cm = ctx.getSystemService(android.hardware.camera2.CameraManager::class.java)
                val id = cm.cameraIdList.firstOrNull { cm.getCameraCharacteristics(it).get(android.hardware.camera2.CameraCharacteristics.FLASH_INFO_AVAILABLE) == true }
                if (id == null) "🔦 這支手機沒有閃光燈" else { cm.setTorchMode(id, on); if (on) "🔦 手電筒開了" else "🔦 手電筒關了" }
            }
            "音量" -> Volume.set(ctx, a.optString("調整"), a.optString("種類"))
            "接電話" -> if (Phone.answer(ctx)) "📞 已接聽" else "📞 沒辦法接聽（請到設定允許「接聽電話」權限）"
            "掛電話" -> if (Phone.decline(ctx)) "📞 已掛斷" else "📞 沒辦法掛斷（請到設定允許「接聽電話」權限）"
            "練功" -> {
                val on = a.optString("開關") != "停止"
                val svc = AutoPlayService.instance
                when {
                    svc == null -> A11y.need(ctx)
                    on -> { svc.startPlay(); "🎮 開始 AI 練功（請先打開遊戲；按畫面上的「停止」可結束）" }
                    else -> { svc.stopPlay(); "🎮 已停止練功" }
                }
            }
            else -> {
                // AI 自己編的動作名稱（例如「打開 LINE，傳訊息給…」）：當成要操控手機的目標
                val goal = buildString {
                    append(a.optString("做"))
                    a.keys().forEach { k -> if (k != "做") append("，").append(a.optString(k)) }
                }.trim('，', ' ')
                if (goal.length >= 2) Agent.start(ctx, goal) else "（看不懂的動作）"
            }
        }
    }.getOrElse { "⚠️ 動作失敗：${it.message}" }

    private fun start(ctx: Context, i: Intent) {
        ctx.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    private fun duration(sec: Int): String {
        val h = sec / 3600
        val m = sec % 3600 / 60
        val s = sec % 60
        return buildString {
            if (h > 0) append("${h} 小時")
            if (m > 0) append("${m} 分")
            if (s > 0 || isEmpty()) append("${s} 秒")
        }
    }

    fun openApp(ctx: Context, name: String): String {
        val pm = ctx.packageManager
        val apps = pm.queryIntentActivities(
            Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)
        val key = name.trim().lowercase()
        val hit = apps.firstOrNull { it.loadLabel(pm).toString().lowercase() == key }
            ?: apps.firstOrNull { it.loadLabel(pm).toString().lowercase().contains(key) }
            ?: apps.firstOrNull { key.contains(it.loadLabel(pm).toString().lowercase()) }
            ?: return "📱 找不到叫「$name」的 App"
        val i = pm.getLaunchIntentForPackage(hit.activityInfo.packageName) ?: return "📱 「$name」打不開"
        start(ctx, i)
        return "📱 已打開 ${hit.loadLabel(pm)}"
    }
}

/** 不會卡住畫面的「先問使用者」：有背景喚醒就用說的，也會在畫面上顯示按鈕。 */
object Confirm {
    private val main = android.os.Handler(android.os.Looper.getMainLooper())

    fun ask(ctx: Context, question: String, cb: (Boolean) -> Unit) {
        val svc = AutoPlayService.instance
        if (svc != null) {
            Thread { val ok = svc.confirm(question); main.post { cb(ok) } }.start()
            return
        }
        val wake = WakeService.instance
        if (wake != null) { wake.askYesNo(question) { ok -> main.post { cb(ok) } }; return }
        // 沒有可以問的方式就不做（安全第一）
        Report.say(ctx, "要先開啟「無障礙權限」我才能先問過你再傳送，所以這次沒有傳")
        cb(false)
    }
}

/** 把結果告訴使用者：背景喚醒開著就唸出來，同時寫進對話紀錄 */
object Report {
    fun say(ctx: Context, text: String) {
        val app = ctx.applicationContext
        val log = ChatLog.load(app); log.add(ChatMsg(false, text)); ChatLog.save(app, log)
        WakeService.instance?.say(text) ?: AutoPlayService.instance?.toast(text)
            ?: android.os.Handler(android.os.Looper.getMainLooper()).post {
                android.widget.Toast.makeText(app, text, android.widget.Toast.LENGTH_LONG).show()
            }
    }
}

/** 打電話、接聽、拒接 */
object Phone {
    /** 從聯絡人找人，問過使用者再撥（沒辦法問就打開撥號畫面讓你自己按） */
    fun call(ctx: Context, who: String): String {
        val app = ctx.applicationContext
        if (app.checkSelfPermission(android.Manifest.permission.READ_CONTACTS) != android.content.pm.PackageManager.PERMISSION_GRANTED)
            return "📞 要先到「設定 → 讀訊息、接電話」允許讀取聯絡人和撥打電話"
        val key = who.trim()
        var name: String? = null
        var number: String? = null
        app.contentResolver.query(
            android.provider.ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
            arrayOf(android.provider.ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME, android.provider.ContactsContract.CommonDataKinds.Phone.NUMBER),
            android.provider.ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME + " LIKE ?", arrayOf("%$key%"), null,
        )?.use { c -> if (c.moveToFirst()) { name = c.getString(0); number = c.getString(1) } }
        val n = number ?: return "📞 聯絡人裡找不到「$key」"
        val canCall = app.checkSelfPermission(android.Manifest.permission.CALL_PHONE) == android.content.pm.PackageManager.PERMISSION_GRANTED
        if (!canCall || (AutoPlayService.instance == null && WakeService.instance == null)) {
            app.startActivity(Intent(Intent.ACTION_DIAL, android.net.Uri.parse("tel:" + android.net.Uri.encode(n))).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            return "📞 已打開撥號畫面（$name），按撥出就好"
        }
        Confirm.ask(app, "要打電話給$name 嗎？") { ok ->
            if (ok) {
                runCatching {
                    app.startActivity(Intent(Intent.ACTION_CALL, android.net.Uri.parse("tel:" + android.net.Uri.encode(n))).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                }.onFailure { Report.say(app, "撥不出去：${it.message}") }
            } else Report.say(app, "好，不打")
        }
        return "📞 找到$name，等你確認"
    }

    @Suppress("DEPRECATION", "MissingPermission")
    fun answer(ctx: Context): Boolean {
        if (ctx.checkSelfPermission(android.Manifest.permission.ANSWER_PHONE_CALLS) == android.content.pm.PackageManager.PERMISSION_GRANTED) {
            val tm = ctx.getSystemService(android.telecom.TelecomManager::class.java)
            if (tm != null && runCatching { tm.acceptRingingCall(); true }.getOrDefault(false)) return true
        }
        return MessageListener.pressCallAction(true)
    }

    @Suppress("DEPRECATION", "MissingPermission")
    fun decline(ctx: Context): Boolean {
        if (ctx.checkSelfPermission(android.Manifest.permission.ANSWER_PHONE_CALLS) == android.content.pm.PackageManager.PERMISSION_GRANTED) {
            val tm = ctx.getSystemService(android.telecom.TelecomManager::class.java)
            if (tm != null && runCatching { tm.endCall() }.getOrDefault(false)) return true
        }
        return MessageListener.pressCallAction(false)
    }
}


/** 背景畫圖，畫好放進對話、存到相簿 */
object Painter {
    /** App 畫面開著時，畫好直接顯示 */
    @Volatile var onDone: ((ChatMsg) -> Unit)? = null
    @Volatile var running = false
        private set

    private fun sp(ctx: Context) = ctx.getSharedPreferences("assistant", Context.MODE_PRIVATE)
    /** 內建畫圖引擎在這支手機的顯示晶片上建立不起來 */
    fun builtinBroken(ctx: Context) = sp(ctx).getBoolean("sd_broken", false)
    fun resetBroken(ctx: Context) = sp(ctx).edit().putBoolean("sd_broken", false).apply()

    /** 有裝 Local Dream（用驍龍 NPU 畫圖的離線 App）就交給它：提示詞先複製好 */
    private fun localDream(ctx: Context): android.content.pm.ResolveInfo? {
        val pm = ctx.packageManager
        return pm.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)
            .firstOrNull { it.loadLabel(pm).toString().replace(" ", "").contains("localdream", true) }
    }

    private fun handOff(ctx: Context, prompt: String, why: String): String {
        if (NpuDream.supported(ctx)) return "$why\n請到「設定 → 模型管理」下載 NPU 畫圖模型（用手機的 AI 晶片畫，幾秒一張），下載好再叫我畫。"
        val ld = localDream(ctx) ?: return "$why\n建議裝「Local Dream」（免費、開源、完全離線，用驍龍 8 Elite 的 NPU 畫圖，幾秒一張）：" +
            "https://github.com/xororz/local-dream/releases 。裝好後跟我說畫什麼，我會幫你打開它並把提示詞複製好。"
        runCatching {
            val cm = ctx.getSystemService(android.content.ClipboardManager::class.java)
            cm.setPrimaryClip(android.content.ClipData.newPlainText("prompt", prompt))
        }
        ctx.packageManager.getLaunchIntentForPackage(ld.activityInfo.packageName)?.let {
            runCatching { ctx.startActivity(it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
        }
        return "🎨 已打開 Local Dream，提示詞已複製，在輸入框長按貼上就能畫：\n$prompt"
    }

    private fun deliver(app: Context, msg: ChatMsg) = android.os.Handler(android.os.Looper.getMainLooper()).post {
        val cb = onDone
        if (cb != null) cb(msg)
        else {
            val log = ChatLog.load(app); log.add(msg); ChatLog.save(app, log)
            WakeService.instance?.say(if (msg.image != null) "畫好了，存在相簿" else msg.text)
        }
    }

    fun start(ctx: Context, prompt: String): String {
        val app = ctx.applicationContext
        if (prompt.isBlank()) return "🎨 要畫什麼？跟我說內容，例如「畫一隻穿盔甲的貓」"
        // 優先用 NPU 引擎（快、不用跟聊天模型搶顯示記憶體）
        if (NpuDream.anyReady(app)) {
            if (running) return "🎨 還在畫上一張，等一下"
            running = true
            Thread {
                val msg = runCatching {
                    val bmp = NpuDream.generate(app, prompt)
                    val f = java.io.File(ChatLog.imageDir(app), "gen_${System.currentTimeMillis()}.png")
                    f.outputStream().use { bmp.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it) }
                    ImageGen.saveToGallery(app, bmp)
                    ChatMsg(false, "🎨 畫好了（也存到相簿「離線助理」）\n提示詞：$prompt", f.absolutePath)
                }.getOrElse { ChatMsg(false, "⚠️ NPU 畫圖失敗：${it.message}") }
                running = false
                deliver(app, msg)
            }.start()
            return "🎨 用 NPU 開始畫，第一張要先載入（約半分鐘），之後幾秒一張…"
        }
        if (NpuDream.supported(app) && !ImageGen.isReady(app))
            return "🎨 要先到「設定 → 模型管理」下載 NPU 畫圖模型（寫實或動漫，各約 1.1 GB）"
        if (builtinBroken(app) || !ImageGen.isReady(app)) {
            if (localDream(app) != null || builtinBroken(app))
                return handOff(app, prompt, "🎨 內建畫圖在這支手機上跑不起來。")
            return "🎨 要先到「設定 → 模型管理」下載生圖模型（約 2 GB）"
        }
        if (running) return "🎨 還在畫上一張，等一下"
        running = true
        Thread {
            val msg = runCatching {
                val bmp = runCatching { ImageGen.generate(app, prompt) }.getOrElse { first ->
                    // 圖形記憶體被聊天模型佔走：先暫時釋放聊天模型，畫完再載回來
                    ImageGen.close()
                    val latch = java.util.concurrent.CountDownLatch(1)
                    android.os.Handler(android.os.Looper.getMainLooper()).post { Assistant.unload { latch.countDown() } }
                    latch.await(60, java.util.concurrent.TimeUnit.SECONDS)
                    try { ImageGen.generate(app, prompt) }
                    catch (t: Throwable) { throw IllegalStateException(first.message ?: t.message) }
                    finally { android.os.Handler(android.os.Looper.getMainLooper()).post { Assistant.load(app) {} } }
                }
                val f = java.io.File(ChatLog.imageDir(app), "gen_${System.currentTimeMillis()}.png")
                f.outputStream().use { bmp.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it) }
                ImageGen.saveToGallery(app, bmp)
                ChatMsg(false, "🎨 畫好了（也存到相簿「離線助理」）\n提示詞：$prompt", f.absolutePath)
            }.getOrElse {
                // 顯示晶片建立不了畫圖引擎（這支手機的 GPU 不支援這個舊引擎）：記住，之後直接交給 Local Dream
                if ((it.message ?: "").contains("context_") || (it.message ?: "").contains("CalculatorGraph")) {
                    sp(app).edit().putBoolean("sd_broken", true).apply()
                    ChatMsg(false, handOff(app, prompt, "⚠️ 內建畫圖引擎（Google MediaPipe）不支援這支手機的顯示晶片，畫不出來。"))
                } else ChatMsg(false, "⚠️ 畫圖失敗：${it.message}")
            }
            running = false
            deliver(app, msg)
        }.start()
        return "🎨 開始畫圖，大約 15–30 秒…"
    }
}


/** 無障礙權限沒開：直接帶使用者去開，並說明常見的卡關原因 */
object A11y {
    /** 系統設定裡是否勾了我們的服務（不代表服務真的在跑） */
    fun switchedOn(ctx: Context): Boolean {
        val list = android.provider.Settings.Secure.getString(ctx.contentResolver,
            android.provider.Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES) ?: return false
        return list.split(':').any { it.startsWith(ctx.packageName + "/") }
    }

    /** 說明現在的狀態：開著在跑／開關開了但服務沒在跑／沒開 */
    fun status(ctx: Context): String = when {
        AutoPlayService.instance != null -> "✅ 無障礙權限已開啟（AI 練功與代為操控）"
        switchedOn(ctx) -> "⚠️ 無障礙開關是開的，但服務沒在跑（系統把它停掉了）。請到無障礙設定把「離線助理・AI 練功與代為操控」關掉再打開一次。"
        else -> "⚠️ 無障礙權限目前未開啟。注意：畫面上那顆浮動的小圓鈕只是「快速鍵」，不等於開啟；" +
            "要進去「離線助理・AI 練功與代為操控」把最上面的「使用」主開關打開（或點一下那顆浮動圓鈕切成開啟）。" +
            "每次更新 App，系統都會自動關掉它，要再開一次。\n" +
            "開關是灰色按不了：到 設定 → 應用程式 → 離線助理 → 右上角 ⋮ → 「允許受限制的設定」，再回來開。"
    }

    fun need(ctx: Context): String {
        runCatching {
            ctx.startActivity(Intent(android.provider.Settings.ACTION_ACCESSIBILITY_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }
        if (switchedOn(ctx)) return "🤖 無障礙開關是開的，但服務沒在跑。已幫你打開設定：把「離線助理・AI 練功與代為操控」關掉再打開一次。"
        return "🤖 無障礙權限沒開（浮動小圓鈕只是快速鍵，要把主開關打開（每次更新 App，系統都會自動關掉它）。已幫你打開設定：找「離線助理・AI 練功與代為操控」打開。" +
            "如果開關是灰色按不了：到 設定 → 應用程式 → 離線助理 → 右上角 ⋮ → 「允許受限制的設定」，再回來開。"
    }
}


/** 調音量：可以大小聲、靜音，或直接設成幾 %；分媒體、鈴聲、鬧鐘、通話 */
object Volume {
    private val AM = android.media.AudioManager::class.java

    private fun streams(kind: String): List<Pair<Int, String>> = when {
        kind.contains("鈴") || kind.contains("通知") -> listOf(android.media.AudioManager.STREAM_RING to "鈴聲")
        kind.contains("鬧") -> listOf(android.media.AudioManager.STREAM_ALARM to "鬧鐘")
        kind.contains("通話") || kind.contains("電話") -> listOf(android.media.AudioManager.STREAM_VOICE_CALL to "通話")
        kind.contains("全") -> listOf(android.media.AudioManager.STREAM_MUSIC to "媒體", android.media.AudioManager.STREAM_RING to "鈴聲",
            android.media.AudioManager.STREAM_ALARM to "鬧鐘")
        else -> listOf(android.media.AudioManager.STREAM_MUSIC to "媒體")
    }

    fun set(ctx: Context, how: String, kind: String): String {
        val am = ctx.getSystemService(AM) ?: return "沒辦法調音量"
        val out = ArrayList<String>()
        for ((st, name) in streams(kind)) {
            val max = am.getStreamMaxVolume(st)
            val r = runCatching {
                val pct = Regex("\\d+").find(how)?.value?.toIntOrNull()
                when {
                    pct != null -> {
                        am.setStreamVolume(st, (max * pct.coerceIn(0, 100) + 50) / 100, android.media.AudioManager.FLAG_SHOW_UI)
                        "$name ${pct.coerceIn(0, 100)}%"
                    }
                    how.contains("取消") || how.contains("恢復") -> { am.adjustStreamVolume(st, android.media.AudioManager.ADJUST_UNMUTE, android.media.AudioManager.FLAG_SHOW_UI); "$name 取消靜音" }
                    how.contains("靜音") || how.contains("關掉") -> { am.adjustStreamVolume(st, android.media.AudioManager.ADJUST_MUTE, android.media.AudioManager.FLAG_SHOW_UI); "$name 靜音" }
                    how.contains("最大") -> { am.setStreamVolume(st, max, android.media.AudioManager.FLAG_SHOW_UI); "$name 最大聲" }
                    how.contains("小") || how.contains("低") || how.contains("降") -> {
                        val v = maxOf(0, am.getStreamVolume(st) - maxOf(1, max / 5))
                        am.setStreamVolume(st, v, android.media.AudioManager.FLAG_SHOW_UI); "$name 調小到 ${v * 100 / max}%"
                    }
                    else -> {
                        am.adjustStreamVolume(st, android.media.AudioManager.ADJUST_UNMUTE, 0)
                        val v = minOf(max, am.getStreamVolume(st) + maxOf(1, max / 5))
                        am.setStreamVolume(st, v, android.media.AudioManager.FLAG_SHOW_UI); "$name 調大到 ${v * 100 / max}%"
                    }
                }
            }.getOrElse { "$name 調不了（可能是勿擾模式，要到設定允許）" }
            out += r
        }
        return "🔊 " + out.joinToString("、")
    }

    /** 不用等 AI 的常見說法：「大聲一點」「小聲點」「音量調到 50」「鈴聲靜音」 */
    fun quick(ctx: Context, text: String): String? {
        val t = text.replace(Regex("[\\s，。！!？?]"), "")
        if (t.length > 20) return null
        val kind = when {
            t.contains("鈴") -> "鈴聲"; t.contains("鬧鐘") -> "鬧鐘"; t.contains("通話") -> "通話"; t.contains("全部") -> "全部"; else -> "媒體"
        }
        val hasVol = Regex("音量|聲音|鈴聲|大聲|小聲|靜音").containsMatchIn(t)
        if (!hasVol || Regex("唱|講|說|唸|念|叫|罵|笑").containsMatchIn(t)) return null
        val num = Regex("(\\d{1,3})(%|％|趴)?").find(t)?.groupValues?.get(1)
        return when {
            num != null && Regex("音量|聲音|鈴聲").containsMatchIn(t) -> set(ctx, num, kind)
            Regex("取消靜音|解除靜音|恢復聲音").containsMatchIn(t) -> set(ctx, "取消靜音", kind)
            t.contains("靜音") -> set(ctx, "靜音", kind)
            Regex("最大聲|開到最大|調到最大").containsMatchIn(t) -> set(ctx, "最大", kind)
            Regex("大聲|調大|大一點|提高|放大").containsMatchIn(t) -> set(ctx, "大", kind)
            Regex("小聲|調小|小一點|降低|關小").containsMatchIn(t) -> set(ctx, "小", kind)
            else -> null
        }
    }
}


/** 叫它關螢幕（像按一下電源鍵：螢幕關掉並鎖定，手機沒有關機，背景喚醒照常在聽） */
object ScreenOff {
    private val RX = Regex("黑屏|熄屏|關螢幕|關掉螢幕|螢幕關掉|螢幕關起來|關閉螢幕|鎖屏|鎖螢幕|鎖定螢幕|螢幕鎖起來|把螢幕關")

    fun quick(ctx: Context, text: String): String? {
        val t = text.replace(Regex("[\\s，。！!？?]"), "")
        if (t.length > 16 || !RX.containsMatchIn(t)) return null
        val svc = AutoPlayService.instance ?: return A11y.need(ctx)
        // 等它把「好」說完再關
        android.os.Handler(android.os.Looper.getMainLooper()).postDelayed({
            svc.performGlobalAction(android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_LOCK_SCREEN)
        }, 1500)
        return "📴 好，關螢幕"
    }
}
