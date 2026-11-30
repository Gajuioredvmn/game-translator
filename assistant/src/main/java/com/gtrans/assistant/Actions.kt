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

    /** 給 AI 看的說明。 */
    const val GUIDE = """
你可以幫使用者操作手機。需要時，在回答最後另起一行寫動作，格式固定是：
<動作>{"做":"種類", ...}</動作>
可以用的動作：
- 設鬧鐘：<動作>{"做":"鬧鐘","時":7,"分":30,"說明":"起床"}</動作>（時用 0–23）
- 計時／幾分鐘後提醒：<動作>{"做":"計時","秒":600,"說明":"泡麵好了"}</動作>
- 加行程到行事曆：<動作>{"做":"行程","年":2026,"月":12,"日":24,"時":19,"分":0,"標題":"聖誕晚餐"}</動作>
- 記住使用者的事（使用者說「記住…」或透露長期喜好時）：<動作>{"做":"記住","內容":"喜歡吃辣"}</動作>
- 忘記某件事：<動作>{"做":"忘記","內容":"喜歡吃辣"}</動作>
- 存筆記：<動作>{"做":"筆記","內容":"..."}</動作>
- 打開 App：<動作>{"做":"開啟","名稱":"相機"}</動作>
- 自動練功：<動作>{"做":"練功","開關":"開始"}</動作> 或 "停止"
- 代為操控其他 App（要在別的 App 裡幫使用者點按、打字，例如傳訊息、找設定）：<動作>{"做":"操控","目標":"打開 LINE，傳「我晚點到」給媽媽"}</動作>（目標要寫完整、具體）
規則：只有使用者要求或明顯需要時才寫動作；不確定時間就先問清楚，不要亂猜；動作行之外，用一句話說明你做了什麼。
"""

    private val TAG = Regex("<動作>([\\s\\S]*?)</動作>")

    /** 把回答切成「要顯示的文字」和「要執行的動作」。 */
    fun split(reply: String): Pair<String, List<JSONObject>> {
        val actions = TAG.findAll(reply).mapNotNull { m ->
            runCatching { JSONObject(m.groupValues[1].trim()) }.getOrNull()
        }.toList()
        // 還沒寫完的 <動作> 也先藏起來，避免畫面出現半截 JSON
        var text = TAG.replace(reply, "")
        val open = text.indexOf("<動作>")
        if (open >= 0) text = text.substring(0, open)
        val partial = text.lastIndexOf('<')
        if (partial >= 0 && "<動作>".startsWith(text.substring(partial))) text = text.substring(0, partial)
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
            "練功" -> {
                val on = a.optString("開關") != "停止"
                val svc = AutoPlayService.instance
                when {
                    svc == null -> "🎮 請先到「設定 → 自動練功」開啟無障礙權限"
                    on -> { svc.startPlay(); "🎮 開始自動練功（點畫面上的 ■ 可停止）" }
                    else -> { svc.stopPlay(); "🎮 已停止練功" }
                }
            }
            else -> "（看不懂的動作：${a.optString("做")}）"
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
