package com.naksh.liteiptv

import com.naksh.liteiptv.model.ChannelSchedule
import com.naksh.liteiptv.model.EpgProgram
import com.naksh.liteiptv.model.UpcomingShow
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Test

class EpgProgramTest {

    @Test
    fun testProgressPercentMidway() {
        val now = System.currentTimeMillis()
        val start = now - 30 * 60 * 1000L // Started 30 min ago
        val end = now + 30 * 60 * 1000L   // Ends in 30 min (total 60 min)

        val program = EpgProgram(
            title = "Singham",
            startEpoch = start,
            endEpoch = end
        )

        val progress = program.progressPercent
        assertEquals(50, progress)
    }

    @Test
    fun testProgressPercentClamping() {
        val now = System.currentTimeMillis()

        // Ended show
        val pastProgram = EpgProgram(
            title = "Old Movie",
            startEpoch = now - 120 * 60 * 1000L,
            endEpoch = now - 60 * 60 * 1000L
        )
        assertEquals(100, pastProgram.progressPercent)
        assertEquals(0L, pastProgram.endsInMinutes)

        // Future show
        val futureProgram = EpgProgram(
            title = "Future Movie",
            startEpoch = now + 60 * 60 * 1000L,
            endEpoch = now + 120 * 60 * 1000L
        )
        assertEquals(0, futureProgram.progressPercent)
        org.junit.Assert.assertTrue(futureProgram.endsInMinutes in 119L..120L)
    }

    @Test
    fun testChannelScheduleCreation() {
        val now = System.currentTimeMillis()
        val current = EpgProgram(
            title = "Singham",
            description = "Action cop drama",
            startEpoch = now - 15 * 60 * 1000L,
            endEpoch = now + 45 * 60 * 1000L
        )
        val next = UpcomingShow(
            title = "Golmaal 3",
            description = "Comedy movie",
            startEpoch = now + 45 * 60 * 1000L,
            startTimeStr = "04:30 am"
        )

        val schedule = ChannelSchedule(
            channelId = 245,
            currentShow = current,
            nextShow = next
        )

        assertEquals(245, schedule.channelId)
        assertNotNull(schedule.currentShow)
        assertNotNull(schedule.nextShow)
        assertEquals("Singham", schedule.currentShow?.title)
        assertEquals("Golmaal 3", schedule.nextShow?.title)
        assertEquals("04:30 am", schedule.nextShow?.startTimeStr)
    }
}
