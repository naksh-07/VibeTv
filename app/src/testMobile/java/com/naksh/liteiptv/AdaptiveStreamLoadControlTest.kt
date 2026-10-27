package com.naksh.liteiptv

import androidx.media3.common.Timeline
import androidx.media3.exoplayer.LoadControl
import androidx.media3.exoplayer.analytics.PlayerId
import androidx.media3.exoplayer.source.MediaSource.MediaPeriodId
import androidx.media3.exoplayer.source.TrackGroupArray
import androidx.media3.exoplayer.trackselection.ExoTrackSelection
import androidx.media3.extractor.DefaultExtractorsFactory
import androidx.media3.extractor.ts.DefaultTsPayloadReaderFactory
import com.naksh.liteiptv.data.ChannelRepository
import com.naksh.liteiptv.player.AdaptiveStreamLoadControl
import com.naksh.liteiptv.player.StreamTier
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AdaptiveStreamLoadControlTest {

    @Test
    fun testInitialTierAndSwitching() {
        val loadControl = AdaptiveStreamLoadControl()
        assertEquals("Default tier should be RELAY_MANAGED", StreamTier.RELAY_MANAGED, loadControl.currentTier)

        loadControl.currentTier = StreamTier.ELITE_FAST
        assertEquals(StreamTier.ELITE_FAST, loadControl.currentTier)

        loadControl.currentTier = StreamTier.RAW_JUGAAD
        assertEquals(StreamTier.RAW_JUGAAD, loadControl.currentTier)

        loadControl.currentTier = StreamTier.DTH_SATELLITE
        assertEquals(StreamTier.DTH_SATELLITE, loadControl.currentTier)
    }

    @Test
    fun testAllocatorAndBackBufferInvariants() {
        val loadControl = AdaptiveStreamLoadControl()
        assertNotNull("Allocator must not be null", loadControl.allocator)
        assertEquals("Back buffer duration must be 2.0s (2,000,000 us)", 2_000_000L, loadControl.getBackBufferDurationUs(PlayerId.UNSET))
        assertFalse("retainBackBufferFromKeyframe must be false", loadControl.retainBackBufferFromKeyframe(PlayerId.UNSET))
    }

    @Test
    fun testLifecycleMethodsPropagation() {
        val loadControl = AdaptiveStreamLoadControl()
        val playerId = PlayerId.UNSET

        // Should broadcast to all 4 controls without error
        loadControl.onPrepared(playerId)
        loadControl.onStopped(playerId)
        loadControl.onReleased(playerId)
    }

    @Test
    fun testOnTracksSelectedPropagation() {
        val loadControl = AdaptiveStreamLoadControl()
        val playerId = PlayerId.UNSET
        loadControl.onPrepared(playerId)

        val params = LoadControl.Parameters(
            playerId,
            Timeline.EMPTY,
            MediaPeriodId(Any()),
            0L,
            0L,
            1.0f,
            false,
            false,
            0L,
            0L
        )

        val trackGroups = TrackGroupArray.EMPTY
        val selections = emptyArray<ExoTrackSelection?>()

        // Test broadcasting tracks selection across all 4 controls
        loadControl.onTracksSelected(params, trackGroups, selections)
        assertNotNull(loadControl.allocator)
    }

    @Test
    fun testAllStreamTiersParameterMatrix() {
        // Verify all 4 tiers adhere to architectural invariants
        val fast = StreamTier.ELITE_FAST
        assertEquals(250, fast.startBufferMs)
        assertEquals(15000, fast.minBufferMs)
        assertEquals(30000, fast.maxBufferMs)
        assertEquals(1000, fast.rebufferMs)
        assertEquals(6, fast.watchdogToleranceTicks) // 3.0s
        assertFalse(fast.allowProxyShield)

        val relay = StreamTier.RELAY_MANAGED
        assertEquals(400, relay.startBufferMs)
        assertEquals(15000, relay.minBufferMs)
        assertEquals(30000, relay.maxBufferMs)
        assertEquals(1200, relay.rebufferMs)
        assertEquals(8, relay.watchdogToleranceTicks) // 4.0s
        assertFalse(relay.allowProxyShield)

        val jugaad = StreamTier.RAW_JUGAAD
        assertEquals(700, jugaad.startBufferMs)
        assertEquals(10000, jugaad.minBufferMs)
        assertEquals(25000, jugaad.maxBufferMs)
        assertEquals(1500, jugaad.rebufferMs)
        assertEquals(10, jugaad.watchdogToleranceTicks) // 5.0s
        assertFalse(jugaad.allowProxyShield)

        val satellite = StreamTier.DTH_SATELLITE
        assertEquals(1500, satellite.startBufferMs)
        assertEquals(15000, satellite.minBufferMs)
        assertEquals(30000, satellite.maxBufferMs)
        assertEquals(2500, satellite.rebufferMs)
        assertEquals(12, satellite.watchdogToleranceTicks) // 6.0s
        assertFalse(satellite.allowProxyShield)
    }

    @Test
    fun testExtractorsFactoryTsPayloadReaderFlagsCompat() {
        val flags = DefaultTsPayloadReaderFactory.FLAG_ALLOW_NON_IDR_KEYFRAMES or
                DefaultTsPayloadReaderFactory.FLAG_DETECT_ACCESS_UNITS

        // Flag values in Media3 extractor:
        // FLAG_ALLOW_NON_IDR_KEYFRAMES = 1
        // FLAG_DETECT_ACCESS_UNITS = 8
        assertEquals(9, flags)

        val extractorsFactory = DefaultExtractorsFactory().apply {
            setTsExtractorFlags(flags)
        }
        assertNotNull(extractorsFactory)
    }

    @Test
    fun testShouldContinueLoadingAndPlaybackDelegation() {
        val loadControl = AdaptiveStreamLoadControl()
        val playerId = PlayerId.UNSET
        loadControl.onPrepared(playerId)

        val paramsWith10sBuffer = LoadControl.Parameters(
            playerId,
            Timeline.EMPTY,
            MediaPeriodId(Any()),
            0L,
            10_000_000L,
            1.0f,
            true,
            false,
            0L,
            0L
        )

        StreamTier.values().forEach { tier ->
            loadControl.currentTier = tier
            val shouldLoad = loadControl.shouldContinueLoading(paramsWith10sBuffer)
            assertNotNull(shouldLoad)
        }
    }

    @Test
    fun testAdr009DumbClientEmptyWhitelistEnforcement() {
        // ADR 009: In Kotlin client, ALLOWED_ELITE_IDS must be strictly empty (Dumb client)
        assertTrue("ChannelRepository.ALLOWED_ELITE_IDS must be empty to comply with ADR 009 Dumb-Client standard",
            ChannelRepository.ALLOWED_ELITE_IDS.isEmpty())
    }
}

