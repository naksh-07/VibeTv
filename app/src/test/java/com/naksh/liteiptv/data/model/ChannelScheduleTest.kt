package com.naksh.liteiptv.data.model

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ChannelScheduleTest {

    @Test
    fun testEpgShowMidwayProgress() {
        val now = 1700000000000L
        val start = now - (15 * 60 * 1000L) // 15 mins ago
        val end = now + (15 * 60 * 1000L)   // 15 mins later (total 30 min)

        val show = EpgShow(
            title = "Taarak Mehta Ka Ooltah Chashmah",
            startEpoch = start,
            endEpoch = end
        )

        val progress = show.calculateProgress(now)
        assertEquals(50, progress)
    }

    @Test
    fun testEpgShowBoundaryConditions() {
        val now = 1700000000000L

        // Show hasn't started yet
        val futureShow = EpgShow(
            title = "Wagle Ki Duniya",
            startEpoch = now + (10 * 60 * 1000L),
            endEpoch = now + (40 * 60 * 1000L)
        )
        assertEquals(0, futureShow.calculateProgress(now))

        // Show has already finished
        val pastShow = EpgShow(
            title = "Crime Patrol",
            startEpoch = now - (60 * 60 * 1000L),
            endEpoch = now - (10 * 60 * 1000L)
        )
        assertEquals(100, pastShow.calculateProgress(now))

        // Malformed / zero duration show
        val zeroDurationShow = EpgShow(
            title = "Test",
            startEpoch = now,
            endEpoch = now
        )
        assertEquals(100, zeroDurationShow.calculateProgress(now))
    }

    @Test
    fun testChannelScheduleIntegrity() {
        val now = System.currentTimeMillis()
        val current = EpgShow(
            title = "Singham Returns",
            startEpoch = now - (30 * 60 * 1000L),
            endEpoch = now + (90 * 60 * 1000L),
            progress = 25
        )
        val next = EpgShow(
            title = "Bhool Bhulaiyaa 2",
            startEpoch = now + (90 * 60 * 1000L),
            endEpoch = now + (210 * 60 * 1000L),
            progress = 0
        )

        val schedule = ChannelSchedule(
            channelId = 32,
            current = current,
            next = next
        )

        assertEquals(32, schedule.channelId)
        assertNotNull(schedule.current)
        assertNotNull(schedule.next)
        assertEquals("Singham Returns", schedule.current?.title)
        assertEquals("Bhool Bhulaiyaa 2", schedule.next?.title)
        assertEquals(25, schedule.current?.progress)
    }

    @Test
    fun testNullShowsInSchedule() {
        val schedule = ChannelSchedule(
            channelId = 999,
            current = null,
            next = null
        )

        assertEquals(999, schedule.channelId)
        assertNull(schedule.current)
        assertNull(schedule.next)
    }

    @Test
    fun testEpgCatalogueModels() {
        val show = EpgCatalogueShow(
            title = "Secrets of the Zoo",
            description = "Wildlife rescue and emergency clinic",
            durationMinutes = 60,
            startEpoch = 1700000000000L,
            endEpoch = 1700003600000L,
            startTimeStr = "06:00 am",
            endTimeStr = "07:00 am",
            isLive = true,
            progress = 45
        )
        val catalogue = EpgChannelCatalogue(
            channelId = 127,
            channelName = "National Geographic Wild HD",
            category = "Wildlife & Nature",
            shows = listOf(show)
        )
        assertEquals(127, catalogue.channelId)
        assertEquals("National Geographic Wild HD", catalogue.channelName)
        assertEquals(1, catalogue.shows.size)
        assertTrue(catalogue.shows[0].isLive)
        assertEquals(45, catalogue.shows[0].progress)
        assertEquals("06:00 am", catalogue.shows[0].startTimeStr)
        assertEquals("07:00 am", catalogue.shows[0].endTimeStr)
    }
}

