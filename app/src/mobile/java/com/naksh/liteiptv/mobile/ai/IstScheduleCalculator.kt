package com.naksh.liteiptv.mobile.ai

import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale
import java.util.TimeZone

/**
 * Pure JVM helper for Asia/Kolkata (IST) calendar calculations and 5:00 AM IST scheduling.
 */
object IstScheduleCalculator {
    private val IST_TZ: TimeZone = TimeZone.getTimeZone("Asia/Kolkata")
    const val DAILY_CURATION_HOUR_IST = 5
    const val DAILY_CURATION_MINUTE_IST = 0

    fun currentIstDateString(nowMs: Long = System.currentTimeMillis()): String {
        val sdf = SimpleDateFormat("yyyy-MM-dd", Locale.ENGLISH).apply {
            timeZone = IST_TZ
        }
        return sdf.format(nowMs)
    }

    /**
     * Returns the "broadcast day" IST date key: between 00:00-04:59 IST belongs to previous day
     * if checking whether the 5:00 AM cycle has fired yet, or current day after 05:00 IST.
     */
    fun isPastToday5AmIst(nowMs: Long = System.currentTimeMillis()): Boolean {
        val cal = Calendar.getInstance(IST_TZ).apply { timeInMillis = nowMs }
        val hour = cal.get(Calendar.HOUR_OF_DAY)
        return hour >= DAILY_CURATION_HOUR_IST
    }

    /**
     * Computes exact milliseconds from [nowMs] until the next 05:00:00 AM IST.
     * If it is currently 05:00:00 IST or later today, targets tomorrow 05:00:00 IST.
     */
    fun millisUntilNext5AmIst(nowMs: Long = System.currentTimeMillis()): Long {
        val target = Calendar.getInstance(IST_TZ).apply {
            timeInMillis = nowMs
            set(Calendar.HOUR_OF_DAY, DAILY_CURATION_HOUR_IST)
            set(Calendar.MINUTE, DAILY_CURATION_MINUTE_IST)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
            if (timeInMillis <= nowMs) {
                add(Calendar.DAY_OF_YEAR, 1)
            }
        }
        return (target.timeInMillis - nowMs).coerceAtLeast(60_000L)
    }

    fun formatTimeIst(epochMs: Long): String {
        if (epochMs <= 0L) return ""
        val sdf = SimpleDateFormat("h:mm a", Locale.ENGLISH).apply {
            timeZone = IST_TZ
        }
        return sdf.format(epochMs)
    }
}
