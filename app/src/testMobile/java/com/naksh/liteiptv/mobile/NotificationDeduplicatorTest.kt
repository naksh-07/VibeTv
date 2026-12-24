package com.naksh.liteiptv.mobile

import com.naksh.liteiptv.mobile.ai.AiChannelPick
import com.naksh.liteiptv.mobile.ai.AiTopPick
import com.naksh.liteiptv.mobile.ai.ChannelEpgBundle
import com.naksh.liteiptv.mobile.ai.DailyAiCuration
import com.naksh.liteiptv.mobile.ai.EpgSlotCandidate
import com.naksh.liteiptv.mobile.notify.NotificationDeduplicator
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class NotificationDeduplicatorTest {

    @Test
    fun testMergesTop5ChannelPicksAndFollowedShowsAt5MinPrior() {
        val now = 1_796_800_000_000L
        val showAStart = now + 30 * 60_000L // 30m from now -> triggers in 25m
        val showBStart = now + 90 * 60_000L
        val tooSoonStart = now + 3 * 60_000L // 3m from now -> 5m lead already passed

        val curation = DailyAiCuration(
            istDate = "2026-12-10",
            generatedAtMs = now,
            modelUsed = "gemini-2.5-flash",
            dailyTop5 = listOf(
                AiTopPick(1, 480, "Sony BBC Earth HD", "Planet Earth III", showAStart, showAStart + 3_600_000L, "9:00 PM", "Epic wildlife", "Must Watch"),
                AiTopPick(2, 121, "History TV18 HD", "Forged In Fire", tooSoonStart, tooSoonStart + 3_600_000L, "8:33 PM", "Too soon", "Hot")
            ),
            channelBestPicks = mapOf(
                480 to listOf(
                    AiChannelPick(480, "Sony BBC Earth HD", "Planet Earth III", showAStart, showAStart + 3_600_000L, "9:00 PM", "Signature BBC", true)
                ),
                121 to listOf(
                    AiChannelPick(121, "History TV18 HD", "Ancient Aliens", showBStart, showBStart + 3_600_000L, "10:00 PM", "Channel pick", false)
                )
            )
        )

        val epg = listOf(
            ChannelEpgBundle(
                channelId = 480,
                channelName = "Sony BBC Earth HD",
                category = "Nature",
                language = "Hindi",
                slots = listOf(
                    EpgSlotCandidate(1, 480, "Sony BBC Earth HD", "Planet Earth III", "Desc", showAStart, showAStart + 3_600_000L, "9:00 PM")
                )
            )
        )

        val queue = NotificationDeduplicator.buildAlarmQueue(
            curation = curation,
            epgSnapshot = epg,
            notifyTop5 = true,
            notifyChannelIds = setOf(480), // 121 NOT opted in
            followedShowKeys = setOf("planet earth"),
            manualSlotKeys = emptySet(),
            nowMs = now
        )

        // Only 1 merged alarm for Planet Earth III (tooSoonStart skipped, channel 121 not opted in)
        assertEquals(1, queue.size)
        val alarm = queue.first()
        assertEquals(480, alarm.channelId)
        assertEquals(showAStart - NotificationDeduplicator.LEAD_TIME_MS, alarm.triggerAtMs)
        assertTrue(alarm.badgeSummary.contains("Top 5"))
        assertTrue(alarm.badgeSummary.contains("Channel Best"))
        assertTrue(alarm.badgeSummary.contains("Followed"))
    }
}
