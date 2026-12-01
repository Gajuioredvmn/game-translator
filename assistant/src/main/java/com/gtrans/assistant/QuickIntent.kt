package com.gtrans.assistant

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.os.SystemClock

/**
 * 常用指令直接照固定步驟做，不讓 AI 猜（快、穩）：
 * 「打 LINE 給某某」「打電話給某某」「傳 LINE 給某某說…」
 */
object QuickIntent {
    private val LINE = Regex("LINE|line|Line|賴")
    private val CALL = Regex("打|撥|通話|電話|call", RegexOption.IGNORE_CASE)
    private val main = Handler(Looper.getMainLooper())

    private fun nameAfterGei(text: String): String? =
        Regex("給([^，。,.!?！？\\s說講]+)").find(text)?.groupValues?.get(1)
            ?.removeSuffix("的電話")?.removeSuffix("電話")?.removeSuffix("的LINE")?.removeSuffix("LINE")
            ?.removeSuffix("的")?.trim()?.takeIf { it.isNotEmpty() && it.length <= 12 }

    /** 符合就直接做，回傳要告訴使用者的話；不符合回傳 null（交給 AI） */
    fun run(ctx: Context, raw: String): String? {
        val text = raw.trim()
        val name = nameAfterGei(text) ?: return null
        val isLine = LINE.containsMatchIn(text)
        // 傳 LINE 給某某說…
        val say = Regex("[說講][：:，,]?\\s*(.+)$").find(text)?.groupValues?.get(1)?.trim()
        if (say != null && say.isNotEmpty() && Regex("傳|回|訊息|跟").containsMatchIn(text)) {
            val m = MessageListener.findReplyable(name)
            if (m != null) {
                Confirm.ask(ctx, "要回覆${m.sender}：「$say」嗎？") { ok ->
                    Report.say(ctx, if (!ok) "好，沒有傳" else if (MessageListener.sendReply(m, say)) "✅ 已傳給${m.sender}" else "⚠️ 傳送失敗")
                }
                return "✉️ 等你確認要不要傳給${m.sender}"
            }
            return Agent.start(ctx, "打開 LINE，找到「$name」的聊天，輸入「$say」後傳送")
        }
        if (!CALL.containsMatchIn(text)) return null
        if (!isLine) return Phone.call(ctx, name)
        // LINE 通話：照固定步驟，失敗再交給 AI 看畫面
        val svc = AutoPlayService.instance ?: return A11y.need(ctx)
        if (Agent.running || Assistant.busy) return "🤖 我還在忙上一件事"
        Assistant.busy = true
        Thread {
            val r = runCatching { lineCall(ctx, svc, name) }.getOrElse { null }
            Assistant.busy = false
            svc.hideBanner()
            if (r == null) main.post {
                // 記下卡在哪一步、當時畫面上有什麼字，方便找原因
                runCatching {
                    val log = ChatLog.load(ctx)
                    log.add(ChatMsg(false, "🔧 LINE 固定步驟卡在「$failStep」，當時畫面上的字：\n" + failScreen.take(600)))
                    ChatLog.save(ctx, log)
                }
                Report.say(ctx, "📞 沒打成：LINE 的步驟卡在「$failStep」。為了不按錯成視訊，我先停下來，請你自己按一下；上面那則 🔧 訊息可以截圖拿來除錯")
                AutoPlayService.instance?.hideBanner() }
            else Report.say(ctx, r)
        }.start()
        return "📞 幫你用 LINE 打給$name…"
    }

    /** LINE 下面的「主頁」分頁（無障礙名稱可能是「主頁分頁」「主頁 分頁」「Home tab」） */
    private val HOME_TAB = Regex("^(主頁|首頁|Home)\\s*(分頁|標籤|頁籤|tab)?$", RegexOption.IGNORE_CASE)

    @Volatile private var failStep = ""
    @Volatile private var failScreen = ""

    private fun step(svc: AutoPlayService, msg: String) {
        failStep = msg
        svc.showBanner("📞 $msg")
    }

    /** 這一步失敗：記下畫面 */
    private fun fail(svc: AutoPlayService): String? {
        failScreen = runCatching { svc.readScreen().text }.getOrDefault("（讀不到畫面）")
        return null
    }

    /** 回傳結果文字；回傳 null 代表固定步驟走不下去 */
    private fun lineCall(ctx: Context, svc: AutoPlayService, name: String): String? {
        step(svc, "打開 LINE")
        svc.closeShade()
        // 從頭開 LINE（不要停在上次的聊天室或別的畫面）
        val launch = ctx.packageManager.getLaunchIntentForPackage("jp.naver.line.android")
        if (launch != null) main.post {
            runCatching { ctx.startActivity(launch.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK or android.content.Intent.FLAG_ACTIVITY_CLEAR_TASK)) }
        } else main.post { Actions.openApp(ctx, "LINE") }
        SystemClock.sleep(3000)
        if (svc.currentPackage()?.contains("line", true) != true) return fail(svc)
        step(svc, "到主頁")
        // 還不在有「主頁」分頁的畫面就按返回，最多 4 次
        repeat(4) {
            if (svc.findNode(HOME_TAB) != null) return@repeat
            svc.back(); SystemClock.sleep(900)
            if (svc.currentPackage()?.contains("line", true) != true) {
                main.post { launch?.let { ctx.startActivity(it.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)) } }
                SystemClock.sleep(2000)
            }
        }
        svc.findNode(HOME_TAB, self = true)?.let { svc.clickNode(it); SystemClock.sleep(1500) } ?: return fail(svc)
        step(svc, "搜尋 $name")
        val search = svc.findNode(Regex("^(搜尋|Search)|搜尋$|搜尋好友"), self = true)
        if (search != null) { svc.clickNode(search); SystemClock.sleep(1200) }
        val box = svc.findEditable() ?: return fail(svc)
        svc.setText(box, name)
        SystemClock.sleep(1800)
        step(svc, "點 $name")
        val friend = svc.findNode(Regex(Regex.escape(name)), exclude = box, self = true) ?: return fail(svc)
        svc.clickNode(friend)
        SystemClock.sleep(2000)
        step(svc, "找語音通話按鈕")
        // 好友個人頁面直接有「語音通話」；聊天室要先按右上角電話圖示，再從選單選「語音通話」。絕不碰「視訊」
        val voice = Regex("^(語音通話|免費通話|Voice call)$", RegexOption.IGNORE_CASE)
        val phoneIcon = Regex("^(?!.*(視訊|Video|紀錄|記錄|History)).*(通話|Call)", RegexOption.IGNORE_CASE)
        if (svc.findNode(voice, self = true) == null && svc.findNode(phoneIcon) == null) return fail(svc)
        if (!svc.confirm("要用 LINE 打給 $name 嗎？")) return "📞 好，沒有打"
        SystemClock.sleep(600)
        var btn = svc.findNode(voice, self = true)
        if (btn == null) {
            step(svc, "打開通話選單")
            val icon = svc.findNode(phoneIcon) ?: return fail(svc)
            svc.tapNode(icon)
            SystemClock.sleep(1300)
            step(svc, "選語音通話")
            btn = svc.findNode(voice, self = true) ?: return fail(svc)
        }
        svc.tapNode(btn)
        SystemClock.sleep(1500)
        // LINE 會再跳「與某某進行語音通話？ 取消／通話」：你剛剛已經說好了，直接按「通話」
        repeat(3) {
            val dlg = svc.readScreen().text
            if (Regex("進行語音通話|語音通話？|voice call\\?", RegexOption.IGNORE_CASE).containsMatchIn(dlg)) {
                step(svc, "按 LINE 的「通話」")
                svc.findNode(Regex("^(通話|撥打|Call|Start)$", RegexOption.IGNORE_CASE), self = true)?.let { svc.clickNode(it) }
                SystemClock.sleep(1500)
            }
        }
        val screen = svc.readScreen().text
        return if (Regex("通話中|撥號中|正在撥打|呼叫中|結束|Calling|End", RegexOption.IGNORE_CASE).containsMatchIn(screen))
            "✅ 已用 LINE 打給$name" else "📞 已按下 LINE 通話，請看一下有沒有接通"
    }
}
