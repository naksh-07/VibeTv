package com.naksh.liteiptv.mobile.notify

import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.naksh.liteiptv.R
import com.naksh.liteiptv.mobile.dvr.DvrRecordingService
import com.naksh.liteiptv.mobile.dvr.ScheduledRecordStore
import com.naksh.liteiptv.mobile.dvr.ScheduledRecording
import com.naksh.liteiptv.player.timeshift.DvrRecording

/**
 * Handles 1-tap notification actions (e.g. "Auto-Record" directly from a 5-min pre-show alert
 * when the user isn't free to watch live).
 */
class ShowActionReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != ACTION_AUTO_RECORD) return

        val channelId = intent.getIntExtra(ShowNotificationScheduler.EXTRA_CHANNEL_ID, 0)
        val channelName = intent.getStringExtra(ShowNotificationScheduler.EXTRA_CHANNEL_NAME) ?: "VibeTV"
        val showTitle = intent.getStringExtra(ShowNotificationScheduler.EXTRA_SHOW_TITLE) ?: "Scheduled Show"
        val startEpoch = intent.getLongExtra(ShowNotificationScheduler.EXTRA_START_EPOCH, 0L)
        val endEpoch = intent.getLongExtra(ShowNotificationScheduler.EXTRA_END_EPOCH, 0L)
        val notifId = intent.getIntExtra(ShowNotificationScheduler.EXTRA_NOTIFICATION_ID, 0)

        val mgr = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (notifId > 0) mgr.cancel(notifId)
        if (channelId <= 0) return

        val now = System.currentTimeMillis()
        val effectiveEnd = if (endEpoch > now + 60_000L) endEpoch else now + 3600_000L

        val durSec = ((effectiveEnd - now) / 1000L).coerceIn(60L, 14400L)
        if (startEpoch <= now + 60_000L) {
            try {
                DvrRecordingService.start(
                    context = context,
                    channelId = channelId,
                    overrideStreamUrl = null,
                    showTitle = showTitle,
                    retentionMode = DvrRecording.RETENTION_WATCH_LATER,
                    maxDurationSec = durSec
                )
            } catch (e: Exception) {
                DvrRecordingService.ensureChannel(context)
                val fail = NotificationCompat.Builder(context, DvrRecordingService.CHANNEL_ID_EVENTS)
                    .setSmallIcon(R.drawable.ic_stat_vibetv)
                    .setColor(ContextCompat.getColor(context, R.color.accent_live))
                    .setContentTitle("Couldn't start recording: $showTitle")
                    .setContentText("Open VibeTV to record manually.")
                    .setAutoCancel(true)
                    .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                    .build()
                mgr.notify((notifId + 5000).coerceAtLeast(100), fail)
            }
        } else {
            val appCtx = context.applicationContext
            val pendingResult = goAsync()
            Thread {
                try {
                    ScheduledRecordStore(appCtx).scheduleShow(
                        channelId = channelId,
                        channelName = channelName,
                        showTitle = showTitle,
                        startEpoch = startEpoch,
                        endEpoch = effectiveEnd,
                        source = ScheduledRecording.SOURCE_AI
                    )
                    DvrRecordingService.ensureChannel(appCtx)
                    val confirm = NotificationCompat.Builder(appCtx, DvrRecordingService.CHANNEL_ID_EVENTS)
                        .setSmallIcon(R.drawable.ic_stat_vibetv)
                        .setColor(ContextCompat.getColor(appCtx, R.color.accent_green))
                        .setContentTitle("Auto-Record armed: $showTitle")
                        .setContentText("Will record $channelName to Watch Later automatically.")
                        .setAutoCancel(true)
                        .setPriority(NotificationCompat.PRIORITY_LOW)
                        .build()
                    mgr.notify((notifId xor 0x40000000).coerceAtLeast(100), confirm)
                } finally {
                    pendingResult.finish()
                }
            }.apply { name = "VibeTV-ShowAction"; isDaemon = true; start() }
        }
    }

    companion object {
        const val ACTION_AUTO_RECORD = "com.naksh.liteiptv.notify.ACTION_AUTO_RECORD"
    }
}
