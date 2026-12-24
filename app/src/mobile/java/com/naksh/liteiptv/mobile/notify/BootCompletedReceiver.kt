package com.naksh.liteiptv.mobile.notify

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.naksh.liteiptv.mobile.ai.DailyCurationWorker

/**
 * Re-arms the 5:00 AM IST WorkManager job and today's 5-min pre-show AlarmManager timers
 * after device reboot or timezone/clock adjustment.
 */
class BootCompletedReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        if (action == Intent.ACTION_BOOT_COMPLETED ||
            action == Intent.ACTION_TIME_CHANGED ||
            action == Intent.ACTION_TIMEZONE_CHANGED
        ) {
            // Cancel any legacy background AI worker; daily AI runs strictly on app open.
            DailyCurationWorker.cancelScheduled(context)
            ShowNotificationScheduler.rescheduleAllForToday(context)
        }
    }
}
