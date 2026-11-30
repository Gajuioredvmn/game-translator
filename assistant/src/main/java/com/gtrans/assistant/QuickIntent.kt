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
                Report.say(ctx, Agent.start(ctx, "打開 LINE，在主頁搜尋「$name」，點好友後按「語音通話」打給他，看到通話中才算完成")) }
            else Report.say(ctx, r)
        }.start()
        return "📞 幫你用 LINE 打給$name…"
    }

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
        main.post { Actions.openApp(ctx, "LINE") }
        SystemClock.sleep(2500)
        if (svc.currentPackage()?.contains("line", true) != true) return fail(svc)
        step(svc, "到主頁")
        svc.findNode(Regex("^(主頁|首頁|Home)$"))?.let { svc.tapNode(it); SystemClock.sleep(1200) }
        step(svc, "搜尋 $name")
        val search = svc.findNode(Regex("^(搜尋|Search)|搜尋$|搜尋好友"))
        if (search != null) { svc.tapNode(search); SystemClock.sleep(1000) }
        val box = svc.findEditable() ?: return fail(svc)
        svc.setText(box, name)
        SystemClock.sleep(1800)
        step(svc, "點 $name")
        val friend = svc.findNode(Regex(Regex.escape(name)), exclude = box) ?: return fail(svc)
        svc.tapNode(friend)
        SystemClock.sleep(1800)
        step(svc, "找語音通話按鈕")
        // 好友個人頁面的「語音通話」，或聊天室右上角的電話圖示；絕不碰「視訊」
        val voice = Regex("^(語音通話|免費通話|Voice call|通話)$", RegexOption.IGNORE_CASE)
        val notVideo = Regex("^(?!.*(視訊|Video)).*(通話|Call)", RegexOption.IGNORE_CASE)
        if (svc.findNode(voice, self = true) == null) {
            svc.findNode(notVideo, self = true)?.let { svc.tapNode(it); SystemClock.sleep(1200) }
        }
        if (svc.findNode(voice, self = true) == null) return fail(svc)
        if (!svc.confirm("要用 LINE 打給 $name 嗎？")) return "📞 好，沒有打"
        SystemClock.sleep(600)
        // 確認視窗關掉後重新找，點「語音通話」那幾個字本身的位置
        val btn = svc.findNode(voice, self = true) ?: return fail(svc)
        svc.tapNode(btn)
        SystemClock.sleep(1500)
        // 有些版本會再跳「語音通話／視訊通話」選單
        svc.findNode(Regex("^(語音通話|Voice call)$", RegexOption.IGNORE_CASE), self = true)?.let {
            if (!Regex("通話中|撥號中|呼叫中|Calling", RegexOption.IGNORE_CASE).containsMatchIn(svc.readScreen().text)) {
                svc.tapNode(it); SystemClock.sleep(1200)
            }
        }
        val screen = svc.readScreen().text
        return if (Regex("通話中|撥號中|正在撥打|呼叫中|結束|Calling|End", RegexOption.IGNORE_CASE).containsMatchIn(screen))
            "✅ 已用 LINE 打給$name" else "📞 已按下 LINE 通話，請看一下有沒有接通"
    }
}
