package com.naksh.liteiptv.mobile.notify

import android.Manifest
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.util.Log
import androidx.core.content.ContextCompat
import com.naksh.liteiptv.mobile.ai.RecommendationStore

/**
 * Schedules and manages exact 5-minute pre-show Android alarms via [AlarmManager].
 */
object ShowNotificationScheduler {
    private const val TAG = "ShowNotifScheduler"
    const val CHANNEL_ID = "vibetv_show_reminders"

    const val EXTRA_CHANNEL_ID = "extra_channel_id"
    const val EXTRA_CHANNEL_NAME = "extra_channel_name"
    const val EXTRA_SHOW_TITLE = "extra_show_title"
    const val EXTRA_START_TIME_STR = "extra_start_time_str"
    const val EXTRA_START_EPOCH = "extra_start_epoch"
    const val EXTRA_END_EPOCH = "extra_end_epoch"
    const val EXTRA_BADGE_SUMMARY = "extra_badge_summary"
    const val EXTRA_REASON = "extra_reason"
    const val EXTRA_NOTIFICATION_ID = "extra_notification_id"

    fun ensureNotificationChannel(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (manager.getNotificationChannel(CHANNEL_ID) == null) {
                val ch = NotificationChannel(
                    CHANNEL_ID,
                    "Show Reminders (5 min before)",
                    NotificationManager.IMPORTANCE_HIGH
                ).apply {
                    description = "Alerts 5 minutes before Top 5, favorite channel, or followed shows start."
                    enableVibration(true)
                }
                manager.createNotificationChannel(ch)
            }
        }
    }

    fun hasNotificationPermission(context: Context): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) ==
                PackageManager.PERMISSION_GRANTED
        } else {
            true
        }
    }

    fun rescheduleAllForToday(context: Context, nowMs: Long = System.currentTimeMillis()): Int {
        ensureNotificationChannel(context)
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return 0
        val prefs = NotificationPrefsManager(context)

        // Cancel previously scheduled alarms cleanly
        for (oldReqCode in prefs.getTrackedAlarmIds()) {
            val cancelIntent = Intent(context, ShowReminderReceiver::class.java)
            val pi = PendingIntent.getBroadcast(
                context,
                oldReqCode,
                cancelIntent,
                PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE
            )
            if (pi != null) {
                alarmManager.cancel(pi)
                pi.cancel()
            }
        }

        val store = RecommendationStore(context)
        val queue = NotificationDeduplicator.buildAlarmQueue(
            curation = store.loadCuration(),
            epgSnapshot = store.loadEpgSnapshot(),
            notifyTop5 = prefs.isTop5NotificationsEnabled(),
            notifyChannelIds = prefs.getNotifyChannelIds(),
            followedShowKeys = prefs.getFollowedShows(),
            manualSlotKeys = prefs.getManualSlotKeys(),
            nowMs = nowMs
        )

        val canExact = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            alarmManager.canScheduleExactAlarms()
        } else {
            true
        }

        val trackedIds = mutableSetOf<Int>()
        for (item in queue) {
            val intent = Intent(context, ShowReminderReceiver::class.java).apply {
                putExtra(EXTRA_CHANNEL_ID, item.channelId)
                putExtra(EXTRA_CHANNEL_NAME, item.channelName)
                putExtra(EXTRA_SHOW_TITLE, item.title)
                putExtra(EXTRA_START_TIME_STR, item.startTimeStr)
                putExtra(EXTRA_START_EPOCH, item.startEpoch)
                putExtra(EXTRA_END_EPOCH, item.endEpoch)
                putExtra(EXTRA_BADGE_SUMMARY, item.badgeSummary)
                putExtra(EXTRA_REASON, item.reason)
                putExtra(EXTRA_NOTIFICATION_ID, item.requestCode)
            }
            val pendingIntent = PendingIntent.getBroadcast(
                context,
                item.requestCode,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            try {
                if (canExact) {
                    alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, item.triggerAtMs, pendingIntent)
                } else {
                    alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, item.triggerAtMs, pendingIntent)
                }
                trackedIds.add(item.requestCode)
            } catch (se: SecurityException) {
                alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, item.triggerAtMs, pendingIntent)
                trackedIds.add(item.requestCode)
            } catch (e: Exception) {
                Log.w(TAG, "Failed to schedule alarm for ${item.title}: ${e.message}")
            }
        }

        prefs.saveTrackedAlarmIds(trackedIds)
        Log.i(TAG, "Scheduled ${trackedIds.size} 5-min pre-show reminders (exact=$canExact)")
        return trackedIds.size
    }
}
