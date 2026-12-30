package com.naksh.liteiptv.player

import androidx.media3.common.C
import androidx.media3.common.Timeline
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.LoadControl
import androidx.media3.exoplayer.Renderer
import androidx.media3.exoplayer.source.MediaSource.MediaPeriodId
import androidx.media3.exoplayer.source.TrackGroupArray
import androidx.media3.exoplayer.trackselection.ExoTrackSelection
import androidx.media3.exoplayer.upstream.Allocator
import androidx.media3.exoplayer.upstream.DefaultAllocator

/**
 * AdaptiveStreamLoadControl: Dynamic LoadControl that switches buffering thresholds
 * instantly based on the active StreamTier (ELITE_FAST, RELAY_MANAGED, RAW_JUGAAD).
 */
class AdaptiveStreamLoadControl(
    private val allocator: DefaultAllocator = DefaultAllocator(true, C.DEFAULT_BUFFER_SEGMENT_SIZE)
) : LoadControl {

    @Volatile
    var currentTier: StreamTier = StreamTier.RELAY_MANAGED

    private val fastControl: DefaultLoadControl = DefaultLoadControl.Builder()
        .setAllocator(allocator)
        .setBufferDurationsMs(
            StreamTier.ELITE_FAST.minBufferMs,
            StreamTier.ELITE_FAST.maxBufferMs,
            StreamTier.ELITE_FAST.startBufferMs,
            StreamTier.ELITE_FAST.rebufferMs
        )
        .setPrioritizeTimeOverSizeThresholds(true)
        .setBackBuffer(2000, false)
        .build()

    private val relayControl: DefaultLoadControl = DefaultLoadControl.Builder()
        .setAllocator(allocator)
        .setBufferDurationsMs(
            StreamTier.RELAY_MANAGED.minBufferMs,
            StreamTier.RELAY_MANAGED.maxBufferMs,
            StreamTier.RELAY_MANAGED.startBufferMs,
            StreamTier.RELAY_MANAGED.rebufferMs
        )
        .setPrioritizeTimeOverSizeThresholds(true)
        .setBackBuffer(2000, false)
        .build()

    private val jugaadControl: DefaultLoadControl = DefaultLoadControl.Builder()
        .setAllocator(allocator)
        .setBufferDurationsMs(
            StreamTier.RAW_JUGAAD.minBufferMs,
            StreamTier.RAW_JUGAAD.maxBufferMs,
            StreamTier.RAW_JUGAAD.startBufferMs,
            StreamTier.RAW_JUGAAD.rebufferMs
        )
        .setPrioritizeTimeOverSizeThresholds(true)
        .setBackBuffer(2000, false)
        .build()

    private val satelliteControl: DefaultLoadControl = DefaultLoadControl.Builder()
        .setAllocator(allocator)
        .setBufferDurationsMs(
            StreamTier.DTH_SATELLITE.minBufferMs,
            StreamTier.DTH_SATELLITE.maxBufferMs,
            StreamTier.DTH_SATELLITE.startBufferMs,
            StreamTier.DTH_SATELLITE.rebufferMs
        )
        .setPrioritizeTimeOverSizeThresholds(true)
        .setBackBuffer(2000, false)
        .build()

    private val allControls = listOf(fastControl, relayControl, jugaadControl, satelliteControl)

    private fun getActive(): LoadControl = when (currentTier) {
        StreamTier.ELITE_FAST -> fastControl
        StreamTier.RELAY_MANAGED -> relayControl
        StreamTier.RAW_JUGAAD -> jugaadControl
        StreamTier.DTH_SATELLITE -> satelliteControl
    }

    override fun onPrepared(playerId: androidx.media3.exoplayer.analytics.PlayerId) {
        // Media3 1.7.1 DefaultLoadControl tracks per-PlayerId state initialized in onPrepared()
        allControls.forEach { it.onPrepared(playerId) }
    }

    override fun onTracksSelected(
        parameters: LoadControl.Parameters,
        trackGroups: TrackGroupArray,
        trackSelections: Array<out ExoTrackSelection?>
    ) {
        // Update all tier controls so mid-session StreamTier switches have fresh targetBufferBytes
        allControls.forEach { it.onTracksSelected(parameters, trackGroups, trackSelections) }
    }

    override fun onStopped(playerId: androidx.media3.exoplayer.analytics.PlayerId) {
        allControls.forEach { it.onStopped(playerId) }
    }

    override fun onReleased(playerId: androidx.media3.exoplayer.analytics.PlayerId) {
        allControls.forEach { it.onReleased(playerId) }
    }

    override fun getAllocator(): Allocator = allocator

    override fun getBackBufferDurationUs(playerId: androidx.media3.exoplayer.analytics.PlayerId): Long = 2_000_000L

    override fun retainBackBufferFromKeyframe(playerId: androidx.media3.exoplayer.analytics.PlayerId): Boolean = false

    override fun shouldContinueLoading(parameters: LoadControl.Parameters): Boolean {
        return getActive().shouldContinueLoading(parameters)
    }

    override fun shouldStartPlayback(parameters: LoadControl.Parameters): Boolean {
        return getActive().shouldStartPlayback(parameters)
    }
}
