package com.naksh.liteiptv.mobile.notify

import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.naksh.liteiptv.R
import com.naksh.liteiptv.mobile.MobilePlayerActivity

/**
 * Fires native Android notification 5 minutes before a Top Recommendation, Favorite Channel,
 * or Followed show begins — with 1-tap "Watch Now" and "Auto-Record" actions so the user
 * can save a show for later directly from the shade when busy.
 */
class ShowReminderReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        if (!ShowNotificationScheduler.hasNotificationPermission(context)) return

        ShowNotificationScheduler.ensureNotificationChannel(context)

        val channelId = intent.getIntExtra(ShowNotificationScheduler.EXTRA_CHANNEL_ID, 0)
        val channelName = intent.getStringExtra(ShowNotificationScheduler.EXTRA_CHANNEL_NAME) ?: "VibeTV"
        val showTitle = intent.getStringExtra(ShowNotificationScheduler.EXTRA_SHOW_TITLE) ?: "Starting Soon"
        val startTimeStr = intent.getStringExtra(ShowNotificationScheduler.EXTRA_START_TIME_STR).orEmpty()
        val startEpoch = intent.getLongExtra(ShowNotificationScheduler.EXTRA_START_EPOCH, 0L)
        val endEpoch = intent.getLongExtra(ShowNotificationScheduler.EXTRA_END_EPOCH, 0L)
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

        val autoRecIntent = Intent(context, ShowActionReceiver::class.java).apply {
            action = ShowActionReceiver.ACTION_AUTO_RECORD
            putExtra(ShowNotificationScheduler.EXTRA_CHANNEL_ID, channelId)
            putExtra(ShowNotificationScheduler.EXTRA_CHANNEL_NAME, channelName)
            putExtra(ShowNotificationScheduler.EXTRA_SHOW_TITLE, showTitle)
            putExtra(ShowNotificationScheduler.EXTRA_START_EPOCH, startEpoch)
            putExtra(ShowNotificationScheduler.EXTRA_END_EPOCH, endEpoch)
            putExtra(ShowNotificationScheduler.EXTRA_NOTIFICATION_ID, notifId)
        }
        val autoRecPi = PendingIntent.getBroadcast(
            context,
            notifId xor 0x20000000,
            autoRecIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val timePrefix = if (startTimeStr.isNotBlank()) "In 5m · $startTimeStr · " else "In 5 min · "
        val title = "$timePrefix$showTitle"
        val subLine = buildString {
            append(channelName)
            if (badge.isNotBlank()) append(" · $badge")
            if (reason.isNotBlank()) append(" — $reason")
        }

        val accent = ContextCompat.getColor(context, R.color.accent_live)
        val notification = NotificationCompat.Builder(context, ShowNotificationScheduler.CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_vibetv)
            .setColor(accent)
            .setContentTitle(title)
            .setContentText(subLine)
            .setStyle(NotificationCompat.BigTextStyle().bigText(subLine))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setGroup(GROUP_KEY)
            .setAutoCancel(true)
            .setContentIntent(tapPendingIntent)
            .addAction(R.drawable.ic_play_arrow, "Watch Now", tapPendingIntent)
            .addAction(R.drawable.ic_vault, "Auto-Record", autoRecPi)
            .build()

        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.notify(notifId, notification)

        // Add subtle summary notification on Android 7+ when multiple reminders are active
        val activeCount = manager.activeNotifications.count { it.notification.group == GROUP_KEY && it.id != SUMMARY_ID }
        if (activeCount >= 2) {
            val summary = NotificationCompat.Builder(context, ShowNotificationScheduler.CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_vibetv)
                .setColor(accent)
                .setContentTitle("VibeTV · $activeCount upcoming shows")
                .setGroup(GROUP_KEY)
                .setGroupSummary(true)
                .setAutoCancel(true)
                .build()
            manager.notify(SUMMARY_ID, summary)
        }
    }

    companion object {
        private const val GROUP_KEY = "vibetv_reminders"
        private const val SUMMARY_ID = 9000
    }
}
