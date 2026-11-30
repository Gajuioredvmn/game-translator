package com.gtrans.assistant

import android.app.Notification
import android.app.PendingIntent
import android.app.RemoteInput
import android.content.Intent
import android.os.Bundle
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

/**
 * 讀通知：收到 LINE 等訊息時記下來，讓助理可以唸給你聽、幫你回覆；
 * 來電時告訴背景喚醒「誰打來」，讓你用說的接聽或拒接。
 * 內容只存在手機記憶體裡，不會傳出去。
 */
class MessageListener : NotificationListenerService() {

    class Msg(
        val app: String,
        val sender: String,
        val text: String,
        val time: Long,
        val reply: Notification.Action?,
        var read: Boolean = false,
    )

    override fun onListenerConnected() { instance = this }
    override fun onListenerDisconnected() { if (instance === this) instance = null }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        val s = sbn ?: return
        if (s.packageName == packageName) return
        val n = s.notification ?: return
        val ex = n.extras ?: return
        // 來電
        if (n.category == Notification.CATEGORY_CALL) {
            val who = (ex.getCharSequence(Notification.EXTRA_TITLE) ?: "有人").toString()
            ringing = Call(who, n.actions?.toList().orEmpty(), s.key)
            WakeService.instance?.onIncomingCall(who)
            return
        }
        if (Safety.isMoneyApp(s.packageName)) return // 銀行、付款的通知不讀
        if (n.flags and Notification.FLAG_GROUP_SUMMARY != 0) return
        val isMsg = n.category == Notification.CATEGORY_MESSAGE || ex.containsKey(Notification.EXTRA_MESSAGES) ||
            n.actions?.any { a -> a.remoteInputs?.isNotEmpty() == true } == true
        if (!isMsg) return
        val app = appLabel(s.packageName)
        val reply = n.actions?.firstOrNull { a -> a.remoteInputs?.any { it.allowFreeFormInput } == true }
        val title = ex.getCharSequence(Notification.EXTRA_CONVERSATION_TITLE)
            ?: ex.getCharSequence(Notification.EXTRA_TITLE) ?: app
        // 多則訊息（MessagingStyle）就取最後一則
        val messages = ex.getParcelableArray(Notification.EXTRA_MESSAGES, Bundle::class.java)
        val last = messages?.lastOrNull()
        val sender = last?.getCharSequence("sender")?.toString() ?: title.toString()
        val text = (last?.getCharSequence("text") ?: ex.getCharSequence(Notification.EXTRA_BIG_TEXT)
            ?: ex.getCharSequence(Notification.EXTRA_TEXT))?.toString()?.trim().orEmpty()
        if (text.isEmpty()) return
        val m = Msg(app, if (title.toString() != sender && messages != null) "$title／$sender" else sender,
            Safety.maskCards(text), s.postTime, reply)
        synchronized(recent) {
            // 同一則通知更新時不要重複記
            recent.removeAll { it.sender == m.sender && it.text == m.text }
            recent.add(m)
            while (recent.size > 40) recent.removeAt(0)
        }
    }

    override fun onNotificationRemoved(sbn: StatusBarNotification?) {
        if (sbn?.key != null && sbn.key == ringing?.key) ringing = null
    }

    private fun appLabel(pkg: String) = runCatching {
        packageManager.getApplicationLabel(packageManager.getApplicationInfo(pkg, 0)).toString()
    }.getOrDefault(pkg)

    class Call(val who: String, val actions: List<Notification.Action>, val key: String)

    companion object {
        @Volatile var instance: MessageListener? = null
        @Volatile var ringing: Call? = null
        val recent = ArrayList<Msg>()

        /** 唸新訊息用：回傳還沒唸過的訊息（app 為空 = 全部） */
        fun unread(app: String?): List<Msg> = synchronized(recent) {
            val list = recent.filter { !it.read && (app.isNullOrBlank() || it.app.contains(app, true) || app.contains(it.app, true)) }
            list.forEach { it.read = true }
            list
        }

        /** 找最近一則可以回覆的對象 */
        fun findReplyable(who: String): Msg? = synchronized(recent) {
            val key = who.trim()
            recent.lastOrNull { it.reply != null && (it.sender.contains(key) || key.contains(it.sender.substringBefore('／'))) }
        }

        /** 用通知上的「回覆」直接送出（不用打開 App） */
        fun sendReply(m: Msg, text: String): Boolean {
            val svc = instance ?: return false
            val action = m.reply ?: return false
            val inputs = action.remoteInputs ?: return false
            val intent = Intent()
            val results = Bundle()
            for (ri in inputs) results.putCharSequence(ri.resultKey, text)
            RemoteInput.addResultsToIntent(inputs, intent, results)
            return runCatching { action.actionIntent.send(svc, 0, intent); true }.getOrDefault(false)
        }

        /** 按來電通知上的「接聽」或「拒接」 */
        fun pressCallAction(answer: Boolean): Boolean {
            val c = ringing ?: return false
            val words = if (answer) Regex("接聽|接听|Answer|接受", RegexOption.IGNORE_CASE)
            else Regex("拒接|拒絕|掛斷|Decline|Reject|Hang", RegexOption.IGNORE_CASE)
            val a = c.actions.firstOrNull { words.containsMatchIn(it.title?.toString().orEmpty()) } ?: return false
            return runCatching { a.actionIntent.send(); true }.getOrElse { e -> e is PendingIntent.CanceledException && false }
        }
    }
}
