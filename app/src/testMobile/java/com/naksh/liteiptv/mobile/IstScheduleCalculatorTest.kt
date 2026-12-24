package com.naksh.liteiptv.mobile

import com.naksh.liteiptv.mobile.ai.IstScheduleCalculator
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Calendar
import java.util.TimeZone

class IstScheduleCalculatorTest {

    private fun istEpoch(year: Int, monthZeroBased: Int, day: Int, hour: Int, minute: Int): Long {
        return Calendar.getInstance(TimeZone.getTimeZone("Asia/Kolkata")).apply {
            set(year, monthZeroBased, day, hour, minute, 0)
            set(Calendar.MILLISECOND, 0)
        }.timeInMillis
    }

    @Test
    fun testBefore5AmIstTargetsSameDay5Am() {
        val now = istEpoch(2026, Calendar.DECEMBER, 10, 4, 45)
        assertFalse(IstScheduleCalculator.isPastToday5AmIst(now))
        val delayMs = IstScheduleCalculator.millisUntilNext5AmIst(now)
        assertEquals(15 * 60_000L, delayMs)
    }

    @Test
    fun testAfter5AmIstTargetsNextDay5Am() {
        val now = istEpoch(2026, Calendar.DECEMBER, 10, 5, 10)
        assertTrue(IstScheduleCalculator.isPastToday5AmIst(now))
        val delayMs = IstScheduleCalculator.millisUntilNext5AmIst(now)
        assertEquals((23 * 60 + 50) * 60_000L, delayMs)
    }

    @Test
    fun testCurrentIstDateString() {
        // 2026-12-10 23:45 IST
        val now = istEpoch(2026, Calendar.DECEMBER, 10, 23, 45)
        assertEquals("2026-12-10", IstScheduleCalculator.currentIstDateString(now))
    }
}
