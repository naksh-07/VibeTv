package com.naksh.liteiptv.mobile.notify

import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import com.naksh.liteiptv.R
import com.naksh.liteiptv.mobile.MobilePlayerActivity

/**
 * Fires native Android notification 5 minutes before a Top 5, Favorite Channel, or Followed show begins.
 * Tapping launches [MobilePlayerActivity] directly on that channel.
 */
class ShowReminderReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        if (!ShowNotificationScheduler.hasNotificationPermission(context)) return

        ShowNotificationScheduler.ensureNotificationChannel(context)

        val channelId = intent.getIntExtra(ShowNotificationScheduler.EXTRA_CHANNEL_ID, 0)
        val channelName = intent.getStringExtra(ShowNotificationScheduler.EXTRA_CHANNEL_NAME) ?: "VibeTV"
        val showTitle = intent.getStringExtra(ShowNotificationScheduler.EXTRA_SHOW_TITLE) ?: "Starting Soon"
        val startTimeStr = intent.getStringExtra(ShowNotificationScheduler.EXTRA_START_TIME_STR).orEmpty()
        val badge = intent.getStringExtra(ShowNotificationScheduler.EXTRA_BADGE_SUMMARY).orEmpty()
        val reason = intent.getStringExtra(ShowNotificationScheduler.EXTRA_REASON).orEmpty()
        val notifId = intent.getIntExtra(
            ShowNotificationScheduler.EXTRA_NOTIFICATION_ID,
            (System.currentTimeMillis() and 0x7FFFFFFF).toInt()
        )

        val tapIntent = Intent(context, MobilePlayerActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            if (channelId > 0) {
                putExtra(MobilePlayerActivity.EXTRA_CHANNEL_ID, channelId)
            }
        }
        val tapPendingIntent = PendingIntent.getActivity(
            context,
            notifId,
            tapIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val timePrefix = if (startTimeStr.isNotBlank()) "In 5m · $startTimeStr · " else "Starts in 5 min · "
        val title = "$timePrefix$showTitle"
        val subLine = buildString {
            append(channelName)
            if (badge.isNotBlank()) append(" [$badge]")
            if (reason.isNotBlank()) append(" — $reason")
        }

        val notification = NotificationCompat.Builder(context, ShowNotificationScheduler.CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_play_arrow)
            .setContentTitle(title)
            .setContentText(subLine)
            .setStyle(NotificationCompat.BigTextStyle().bigText(subLine))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_RECOMMENDATION)
            .setAutoCancel(true)
            .setContentIntent(tapPendingIntent)
            .build()

        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.notify(notifId, notification)
    }
}
