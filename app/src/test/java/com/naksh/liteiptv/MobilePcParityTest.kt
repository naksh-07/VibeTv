package com.naksh.liteiptv

import com.naksh.liteiptv.data.NetworkConfig
import com.naksh.liteiptv.mobile.ai.DailyCurationOrchestrator
import com.naksh.liteiptv.mobile.captions.LowPassBiquad
import com.naksh.liteiptv.mobile.dvr.ScheduledRecordStore
import com.naksh.liteiptv.mobile.dvr.ScheduledRecording
import com.naksh.liteiptv.mobile.sync.CloudSyncManager
import com.naksh.liteiptv.player.timeshift.HlsManifestUtils
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.abs
import kotlin.math.sin
import kotlin.math.sqrt

class MobilePcParityTest {

    @Test
    fun hlsManifestUtils_stripsBomAndEnforcesAttrBoundaries() {
        val raw = "\uFEFF#EXTM3U\n#EXT-X-VERSION:3"
        assertEquals("#EXTM3U\n#EXT-X-VERSION:3", HlsManifestUtils.stripBom(raw))
        assertEquals("#EXTM3U", HlsManifestUtils.stripBom("#EXTM3U"))

        val mediaLine = """#EXT-X-MEDIA:TYPE=AUDIO,MYGROUP-ID="wrong",GROUP-ID="aud_main",LANGUAGE="eng",NAME="English",URI="https://sis-global.prod.samsungtv.plus/v1/audio.m3u8?ads.service_id=IN460000250""""
        assertEquals("aud_main", HlsManifestUtils.extractQuotedAttr(mediaLine, "GROUP-ID"))
        assertEquals("eng", HlsManifestUtils.extractQuotedAttr(mediaLine, "LANGUAGE"))
        assertEquals("English", HlsManifestUtils.extractQuotedAttr(mediaLine, "NAME"))
        assertEquals(
            "https://sis-global.prod.samsungtv.plus/v1/audio.m3u8?ads.service_id=IN460000250",
            HlsManifestUtils.extractQuotedAttr(mediaLine, "URI")
        )

        val streamLine = """#EXT-X-STREAM-INF:BANDWIDTH=3000000,SUB-AUDIO="decoy",RESOLUTION=1280x720"""
        assertNull(HlsManifestUtils.extractQuotedAttr(streamLine, "AUDIO"))

        val streamLineWithAudio = """#EXT-X-STREAM-INF:BANDWIDTH=3000000,SUB-AUDIO="decoy",AUDIO="real_aud""""
        assertEquals("real_aud", HlsManifestUtils.extractQuotedAttr(streamLineWithAudio, "AUDIO"))
    }

    @Test
    fun parseCloudflareHighlights_filtersExpiredAndDeduplicates() {
        val nowMs = 1_766_800_000_000L
        val json = """
            {
              "ist_date": "2026-12-27",
              "generated_at": $nowMs,
              "source": "gemini",
              "daily_top_5": [
                {
                  "channel_id": 506,
                  "channel_name": "Travelxp HD",
                  "title": "Hidden India",
                  "start": ${nowMs + 60_000L},
                  "end": ${nowMs + 3_600_000L},
                  "reason": "Fresh doc"
                },
                {
                  "channel_id": 506,
                  "channel_name": "Travelxp HD",
                  "title": "Hidden India Duplicate Slot",
                  "start": ${nowMs + 60_000L},
                  "end": ${nowMs + 3_600_000L},
                  "reason": "Should drop by slot"
                },
                {
                  "channel_id": 506,
                  "channel_name": "Travelxp HD",
                  "title": "hidden india",
                  "start": ${nowMs + 7_200_000L},
                  "end": ${nowMs + 10_800_000L},
                  "reason": "Should drop by title"
                },
                {
                  "channel_id": 480,
                  "channel_name": "Sony BBC Earth",
                  "title": "Already Ended",
                  "start": ${nowMs - 7_200_000L},
                  "end": ${nowMs - 1_000L},
                  "reason": "Expired"
                },
                {
                  "channel_id": 480,
                  "channel_name": "Sony BBC Earth",
                  "title": "Blue Planet II",
                  "start": ${nowMs + 1_800_000L},
                  "end": ${nowMs + 5_400_000L},
                  "reason": "Classic"
                }
              ]
            }
        """.trimIndent()

        val curation = DailyCurationOrchestrator.parseCloudflareHighlights(json, nowMs)
        assertNotNull(curation)
        assertEquals(2, curation!!.dailyTop5.size)
        assertEquals("Hidden India", curation.dailyTop5[0].title)
        assertEquals(1, curation.dailyTop5[0].rank)
        assertEquals("Curated", curation.dailyTop5[0].badge)
        assertEquals("Blue Planet II", curation.dailyTop5[1].title)
        assertEquals(2, curation.dailyTop5[1].rank)
    }

    @Test
    fun parseCloudflareHighlights_usesPickBadgeForHeuristicSource() {
        val nowMs = 1_766_800_000_000L
        val json = """
            {
              "source": "heuristic",
              "daily_top_5": [
                {
                  "channel_id": 127,
                  "channel_name": "beIN Sports",
                  "title": "Champions Highlights",
                  "start": ${nowMs + 60_000L},
                  "end": ${nowMs + 3_600_000L}
                }
              ]
            }
        """.trimIndent()

        val curation = DailyCurationOrchestrator.parseCloudflareHighlights(json, nowMs)
        assertNotNull(curation)
        assertEquals("Pick", curation!!.dailyTop5.single().badge)
    }

    @Test
    fun scheduledRecordHelpers_guardRearmAndFollowCancellation() {
        val now = 1_000_000L
        assertTrue(ScheduledRecordStore.shouldRearmPending(ScheduledRecording.STATUS_PENDING, now + 60_000L, now))
        assertFalse(ScheduledRecordStore.shouldRearmPending(ScheduledRecording.STATUS_PENDING, now - 1L, now))
        assertFalse(ScheduledRecordStore.shouldRearmPending(ScheduledRecording.STATUS_RECORDING, now + 60_000L, now))
        assertFalse(ScheduledRecordStore.shouldRearmPending(ScheduledRecording.STATUS_CANCELLED, now + 60_000L, now))

        assertTrue(
            ScheduledRecordStore.shouldCancelFollowRule(
                ScheduledRecording.SOURCE_FOLLOW,
                ScheduledRecording.STATUS_PENDING,
                "Planet Earth: Frozen Worlds",
                "planet earth"
            )
        )
        assertFalse(
            ScheduledRecordStore.shouldCancelFollowRule(
                ScheduledRecording.SOURCE_MANUAL,
                ScheduledRecording.STATUS_PENDING,
                "Planet Earth: Frozen Worlds",
                "planet earth"
            )
        )
        assertFalse(
            ScheduledRecordStore.shouldCancelFollowRule(
                ScheduledRecording.SOURCE_FOLLOW,
                ScheduledRecording.STATUS_RECORDING,
                "Planet Earth: Frozen Worlds",
                "planet earth"
            )
        )
    }

    @Test
    fun dismissedShows_normalizesMixedCaseAndKeepsMaxExpiry() {
        val now = 1_000L
        val raw = """{"Planet Earth": 5000, "planet earth": 9000, "Expired Show": 500, "  Cosmos ": 7000}"""
        val (kept, changed) = NetworkConfig.normalizeDismissedShowMap(raw, now)
        assertTrue(changed)
        assertEquals(mapOf("planet earth" to 9000L, "cosmos" to 7000L), kept)
    }

    @Test
    fun syncPayloadLimit_matches16KbContract() {
        assertEquals(16 * 1024, CloudSyncManager.MAX_PAYLOAD_BYTES)
    }

    @Test
    fun lowPassBiquad_passesDcAndAttenuatesHighFrequency() {
        val dcFilter = LowPassBiquad(sampleRateHz = 48_000.0, cutoffHz = 7_200.0)
        var dcOut = 0f
        repeat(400) { dcOut = dcFilter.process(0.5f) }
        assertTrue("Expected near-unity DC gain, got $dcOut", abs(dcOut - 0.5f) < 0.01f)

        val hfFilter = LowPassBiquad(sampleRateHz = 48_000.0, cutoffHz = 7_200.0)
        val freq = 18_000.0
        var sumSq = 0.0
        val measureCount = 400
        for (i in 0 until 600) {
            val sample = sin(2.0 * Math.PI * freq * i / 48_000.0).toFloat()
            val out = hfFilter.process(sample)
            if (i >= 200) sumSq += out * out
        }
        val rmsOut = sqrt(sumSq / measureCount)
        assertTrue("Expected strong attenuation at 18 kHz, got rms=$rmsOut", rmsOut < 0.15)
    }
}
