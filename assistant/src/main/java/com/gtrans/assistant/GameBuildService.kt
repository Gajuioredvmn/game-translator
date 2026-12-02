package com.gtrans.assistant

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import java.io.File

/**
 * 做遊戲時的前景服務：讓你切到別的 App、關掉螢幕也會繼續寫，
 * 通知列顯示進度，做好了跳通知，點一下就開始玩。
 */
class GameBuildService : Service() {
    companion object {
        private const val CH = "game_build"
        private const val ID_RUN = 7101
        private const val ID_DONE = 7102
        @Volatile private var lastText = "🎮 做遊戲中…"
        @Volatile private var lastPost = 0L

        private fun channel(ctx: Context) {
            val nm = ctx.getSystemService(NotificationManager::class.java)
            if (nm.getNotificationChannel(CH) == null)
                nm.createNotificationChannel(NotificationChannel(CH, "做遊戲", NotificationManager.IMPORTANCE_LOW))
        }

        private fun build(ctx: Context, text: String, ongoing: Boolean, open: PendingIntent?): Notification {
            channel(ctx)
            return Notification.Builder(ctx, CH)
                .setSmallIcon(android.R.drawable.ic_media_play)
                .setContentTitle(if (ongoing) "離線助理正在做遊戲" else "離線助理")
                .setContentText(text)
                .setStyle(Notification.BigTextStyle().bigText(text))
                .setOngoing(ongoing)
                .setAutoCancel(!ongoing)
                .apply { if (open != null) setContentIntent(open) }
                .build()
        }

        private fun openApp(ctx: Context) = PendingIntent.getActivity(ctx, 0,
            Intent(ctx, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

        fun start(ctx: Context) {
            lastText = "🎮 做遊戲中…"
            runCatching { ctx.startForegroundService(Intent(ctx, GameBuildService::class.java)) }
        }

        /** 更新進度（每 2 秒最多一次） */
        fun update(ctx: Context, text: String) {
            lastText = text
            val now = System.currentTimeMillis()
            if (now - lastPost < 2000) return
            lastPost = now
            runCatching { ctx.getSystemService(NotificationManager::class.java).notify(ID_RUN, build(ctx, text, true, openApp(ctx))) }
        }

        /** 做完：關掉前景服務，跳「做好了」通知 */
        fun finish(ctx: Context, f: File?, err: String?) {
            runCatching { ctx.stopService(Intent(ctx, GameBuildService::class.java)) }
            val nm = ctx.getSystemService(NotificationManager::class.java)
            runCatching { nm.cancel(ID_RUN) }
            val open = if (f != null && !GameMaker.isGodot(f))
                PendingIntent.getActivity(ctx, 1, Intent(ctx, GameActivity::class.java).putExtra("path", f.absolutePath),
                    PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            else openApp(ctx)
            val text = if (f != null) "🎮「${GameMaker.titleOf(f)}」做好了！點這裡開始玩" else "⚠️ 遊戲沒做成功：${err ?: ""}"
            runCatching { nm.notify(ID_DONE, build(ctx, text, false, open)) }
        }
    }

    private var wake: PowerManager.WakeLock? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val n = build(this, lastText, true, openApp(this))
        if (Build.VERSION.SDK_INT >= 34) startForeground(ID_RUN, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        else startForeground(ID_RUN, n)
        // 關螢幕也繼續算（最多 45 分鐘）
        if (wake == null) wake = getSystemService(PowerManager::class.java)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "assistant:game").apply { acquire(45 * 60_000L) }
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        runCatching { if (wake?.isHeld == true) wake?.release() }
        wake = null
        super.onDestroy()
    }
}
