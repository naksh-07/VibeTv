package com.naksh.liteiptv.mobile.notify

import android.app.AlarmManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.naksh.liteiptv.mobile.ai.DailyCurationWorker
import com.naksh.liteiptv.mobile.dvr.ScheduledRecordStore

/**
 * Re-arms pre-show reminders & scheduled auto-records after reboot, time/timezone changes,
 * or exact-alarm permission grants.
 */
class BootCompletedReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        if (action == Intent.ACTION_BOOT_COMPLETED ||
            action == Intent.ACTION_TIME_CHANGED ||
            action == Intent.ACTION_TIMEZONE_CHANGED ||
            action == AlarmManager.ACTION_SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED
        ) {
            DailyCurationWorker.cancelScheduled(context)
            ShowNotificationScheduler.rescheduleAllForToday(context)
            ScheduledRecordStore(context).rescheduleAllPending()
        }
    }
}
