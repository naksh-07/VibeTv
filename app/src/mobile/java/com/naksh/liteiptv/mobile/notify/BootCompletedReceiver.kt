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
            val appCtx = context.applicationContext
            val pendingResult = goAsync()
            Thread {
                try {
                    DailyCurationWorker.cancelScheduled(appCtx)
                    ShowNotificationScheduler.rescheduleAllForToday(appCtx)
                    val store = ScheduledRecordStore(appCtx)
                    store.recoverStaleRecordings()
                    store.rescheduleAllPending()
                } finally {
                    pendingResult.finish()
                }
            }.apply { name = "VibeTV-BootReschedule"; isDaemon = true; start() }
        }
    }
}
