package com.naksh.liteiptv.mobile

import com.naksh.liteiptv.mobile.ai.DailyCurationOrchestrator
import com.naksh.liteiptv.mobile.ai.DailyEpgCollector
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class CloudflareHighlightsParserTest {

    @Test
    fun testSanitizeTitleStripsNonAsciiPrefix() {
        val raw = "فيل ذا بيرن; Naked and Afraid"
        assertEquals("Naked and Afraid", DailyEpgCollector.sanitizeTitle(raw))
        assertEquals("Planet Earth III", DailyEpgCollector.sanitizeTitle("Planet Earth III"))
        assertEquals("Live Broadcast", DailyEpgCollector.sanitizeTitle("   "))
    }

    @Test
    fun testParsesCloudflareHighlightsAndFiltersEndedShows() {
        val nowMs = 1_798_200_000_000L
        val payload = """
            {
              "generated_at": $nowMs,
              "timezone": "Asia/Kolkata",
              "source": "cloudflare-gemini",
              "ist_date": "2026-12-25",
              "daily_top_5": [
                {
                  "channel_id": 480,
                  "channel_name": "Sony BBC Earth HD",
                  "title": "Planet Earth III",
                  "reason": "Flagship nature cinematography",
                  "start": ${nowMs - 600_000L},
                  "end": ${nowMs + 3_000_000L},
                  "start_time_str": "8:00 PM"
                },
                {
                  "channel_id": 121,
                  "channel_name": "History TV18 HD",
                  "title": "Expired Show",
                  "reason": "Should be filtered out",
                  "start": ${nowMs - 7_200_000L},
                  "end": ${nowMs - 3_600_000L},
                  "start_time_str": "6:00 PM"
                },
                {
                  "channel_id": 506,
                  "channel_name": "Travelxp HD",
                  "title": "City Vibes",
                  "reason": "Calm evening travel episode",
                  "start": ${nowMs + 3_600_000L},
                  "end": ${nowMs + 7_200_000L},
                  "start_time_str": "9:30 PM"
                }
              ]
            }
        """.trimIndent()

        val parsed = DailyCurationOrchestrator.parseCloudflareHighlights(payload, nowMs)
        assertNotNull(parsed)
        parsed!!
        assertEquals("2026-12-25", parsed.istDate)
        assertEquals("cloudflare-gemini", parsed.modelUsed)
        assertEquals(2, parsed.dailyTop5.size)
        assertEquals("Planet Earth III", parsed.dailyTop5[0].title)
        assertEquals("Curated", parsed.dailyTop5[0].badge)
        assertEquals(1, parsed.dailyTop5[0].rank)
        assertEquals("City Vibes", parsed.dailyTop5[1].title)
        assertEquals(2, parsed.dailyTop5[1].rank)
    }

    @Test
    fun testHeuristicSourceGetsPickBadgeAndInvalidJsonReturnsNull() {
        val nowMs = 1_798_200_000_000L
        val payload = """
            {
              "generated_at": $nowMs,
              "source": "cloudflare-heuristic",
              "ist_date": "2026-12-25",
              "daily_top_5": [
                {
                  "channel_id": 100,
                  "channel_name": "WildEarth Live",
                  "title": "Sunset Safari",
                  "reason": "Live wildlife stream",
                  "start": ${nowMs + 1000L},
                  "end": ${nowMs + 3600_000L},
                  "start_time_str": "8:15 PM"
                }
              ]
            }
        """.trimIndent()

        val parsed = DailyCurationOrchestrator.parseCloudflareHighlights(payload, nowMs)
        assertNotNull(parsed)
        assertTrue(parsed!!.modelUsed.startsWith("cloudflare"))
        assertEquals("Pick", parsed.dailyTop5.single().badge)
        assertNull(DailyCurationOrchestrator.parseCloudflareHighlights("{bad json", nowMs))
    }
}
