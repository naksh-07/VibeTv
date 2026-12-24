package com.naksh.liteiptv.mobile

import com.naksh.liteiptv.mobile.ai.ChannelEpgBundle
import com.naksh.liteiptv.mobile.ai.DailyEpgCollector
import com.naksh.liteiptv.mobile.ai.EpgSlotCandidate
import com.naksh.liteiptv.mobile.ai.GeminiRecommendationEngine
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class GeminiRecommendationParserTest {

    @Test
    fun testSanitizeTitleStripsNonAsciiPrefix() {
        val raw = "فيل ذا بيرن; Naked and Afraid"
        assertEquals("Naked and Afraid", DailyEpgCollector.sanitizeTitle(raw))
        assertEquals("Planet Earth III", DailyEpgCollector.sanitizeTitle("Planet Earth III"))
        assertEquals("Live Broadcast", DailyEpgCollector.sanitizeTitle("   "))
    }

    @Test
    fun testPromptAndStrictGroundingFromGeminiJson() {
        val baseEpoch = 1_796_800_000_000L
        val channels = listOf(
            ChannelEpgBundle(
                channelId = 480,
                channelName = "Sony BBC Earth HD",
                category = "Nature & Science",
                language = "Hindi",
                slots = listOf(
                    EpgSlotCandidate(
                        slotId = 1,
                        channelId = 480,
                        channelName = "Sony BBC Earth HD",
                        title = "Planet Earth III",
                        description = "Deep ocean wonders",
                        startEpoch = baseEpoch + 3_600_000L,
                        endEpoch = baseEpoch + 7_200_000L,
                        startTimeStr = "9:00 PM"
                    ),
                    EpgSlotCandidate(
                        slotId = 2,
                        channelId = 480,
                        channelName = "Sony BBC Earth HD",
                        title = "Generic Filler",
                        description = "Repeat clip",
                        startEpoch = baseEpoch + 10_800_000L,
                        endEpoch = baseEpoch + 12_600_000L,
                        startTimeStr = "11:00 PM"
                    )
                )
            ),
            ChannelEpgBundle(
                channelId = 121,
                channelName = "History TV18 HD",
                category = "History & Society",
                language = "Hindi",
                slots = listOf(
                    EpgSlotCandidate(
                        slotId = 1,
                        channelId = 121,
                        channelName = "History TV18 HD",
                        title = "Forged In Fire",
                        description = "Master bladesmith duel",
                        startEpoch = baseEpoch + 1_800_000L,
                        endEpoch = baseEpoch + 5_400_000L,
                        startTimeStr = "8:30 PM"
                    )
                )
            )
        )

        val prompt = GeminiRecommendationEngine.buildPrompt(channels, "2026-12-10")
        assertTrue(prompt.contains("CHANNEL id=480"))
        assertTrue(prompt.contains("slot=1 | 9:00 PM | Planet Earth III"))

        // Include a hallucinated slot_id=999 and markdown code fences to test resilience
        val mockResponse = """
            ```json
            {
              "daily_top_5": [
                {"channel_id": 480, "slot_id": 1, "badge": "Must Watch", "reason": "Attenborough landmark"},
                {"channel_id": 121, "slot_id": 1, "badge": "Fan Favorite", "reason": "Top smithing challenge"},
                {"channel_id": 999, "slot_id": 99, "badge": "Fake", "reason": "Should be ignored"}
              ],
              "channel_best_picks": [
                {
                  "channel_id": 480,
                  "picks": [
                    {"slot_id": 1, "reason": "Flagship wildlife series", "is_signature": true},
                    {"slot_id": 99, "reason": "Hallucinated slot", "is_signature": false}
                  ]
                }
              ]
            }
            ```
        """.trimIndent()

        val curation = GeminiRecommendationEngine.parseAndGroundResponse(
            rawJsonText = mockResponse,
            channels = channels,
            istDate = "2026-12-10",
            modelUsed = "gemini-2.5-flash",
            nowMs = baseEpoch
        )

        assertEquals(2, curation.dailyTop5.size)
        // Sorted chronologically: 8:30 PM (#121) comes before 9:00 PM (#480)
        assertEquals(121, curation.dailyTop5[0].channelId)
        assertEquals(1, curation.dailyTop5[0].rank)
        assertEquals("Forged In Fire", curation.dailyTop5[0].title)
        assertEquals(480, curation.dailyTop5[1].channelId)
        assertEquals(2, curation.dailyTop5[1].rank)

        // Channel 480 keeps only valid grounded slot; Channel 121 gets deterministic fallback pick
        assertEquals(1, curation.channelBestPicks[480]?.size)
        assertTrue(curation.channelBestPicks[480]?.first()?.isSignature == true)
        assertEquals(1, curation.channelBestPicks[121]?.size)
        assertFalse(curation.channelBestPicks.containsKey(999))
    }
}
