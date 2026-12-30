package com.naksh.liteiptv.mobile.dvr

import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.naksh.liteiptv.R
import com.naksh.liteiptv.player.timeshift.DvrRecording

/**
 * Triggered by AlarmManager at a scheduled show's startEpoch.
 * Launches DvrRecordingService for the exact (endEpoch - now) window.
 */
class ScheduledRecordReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        val schedId = intent.getStringExtra(ScheduledRecordStore.EXTRA_SCHEDULE_ID) ?: return
        val channelId = intent.getIntExtra(ScheduledRecordStore.EXTRA_CHANNEL_ID, -1)
        val showTitle = intent.getStringExtra(ScheduledRecordStore.EXTRA_SHOW_TITLE) ?: "Scheduled Show"
        val endEpoch = intent.getLongExtra(ScheduledRecordStore.EXTRA_END_EPOCH, 0L)
        if (channelId <= 0) return

        val appCtx = context.applicationContext
        val pendingResult = goAsync()
        Thread {
            try {
                val now = System.currentTimeMillis()
                if (endEpoch <= 0L) {
                    ScheduledRecordStore(appCtx).markFailed(schedId, "Invalid schedule window")
                    return@Thread
                }
                if (now > endEpoch) {
                    ScheduledRecordStore(appCtx).markFailed(schedId, "Missed window")
                    return@Thread
                }
                val remainingSec = ((endEpoch - now) / 1000L).coerceIn(60L, 14400L)

                Log.i("ScheduledRecReceiver", "Starting scheduled DVR for #$channelId '$showTitle' (${remainingSec}s)")
                ScheduledRecordStore(appCtx).markRecording(schedId)
                try {
                    DvrRecordingService.start(
                        context = appCtx,
                        channelId = channelId,
                        overrideStreamUrl = null,
                        showTitle = showTitle,
                        retentionMode = DvrRecording.RETENTION_WATCH_LATER,
                        maxDurationSec = remainingSec,
                        scheduleId = schedId
                    )
                } catch (e: Exception) {
                    Log.e("ScheduledRecReceiver", "Failed launching DvrRecordingService: ${e.message}")
                    ScheduledRecordStore(appCtx).markFailed(schedId, e.message ?: "Blocked by OS")
                    postManualStartFallbackNotification(appCtx, schedId, channelId, showTitle, remainingSec)
                }
            } finally {
                pendingResult.finish()
            }
        }.apply { name = "VibeTV-ScheduledRec"; isDaemon = true; start() }
    }

    private fun postManualStartFallbackNotification(
        context: Context,
        schedId: String,
        channelId: Int,
        showTitle: String,
        remainingSec: Long
    ) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(context, android.Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            return
        }
        DvrRecordingService.ensureChannel(context)
        val startIntent = Intent(context, DvrRecordingService::class.java).apply {
            action = DvrRecordingService.ACTION_START
            putExtra(DvrRecordingService.EXTRA_CHANNEL_ID, channelId)
            putExtra(DvrRecordingService.EXTRA_SHOW_TITLE, showTitle)
            putExtra(DvrRecordingService.EXTRA_RETENTION_MODE, DvrRecording.RETENTION_WATCH_LATER)
            putExtra(DvrRecordingService.EXTRA_MAX_DURATION_SEC, remainingSec)
            putExtra(DvrRecordingService.EXTRA_SCHEDULE_ID, schedId)
        }
        val pi = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            PendingIntent.getForegroundService(
                context,
                (schedId.hashCode() and 0x3FFFFFFF) + 50000,
                startIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
        } else {
            PendingIntent.getService(
                context,
                (schedId.hashCode() and 0x3FFFFFFF) + 50000,
                startIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
        }
        val notif = NotificationCompat.Builder(context, DvrRecordingService.CHANNEL_ID_EVENTS)
            .setSmallIcon(R.drawable.ic_stat_vibetv)
            .setColor(ContextCompat.getColor(context, R.color.accent_live))
            .setContentTitle("Tap to record: $showTitle")
            .setContentText("Android paused auto-start (allow Alarms & reminders to automate).")
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .addAction(R.drawable.ic_play_arrow, "Start Recording", pi)
            .build()
        val mgr = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        runCatching { mgr.notify((schedId.hashCode() and 0x3FFFFFFF) + 50000, notif) }
    }
}
