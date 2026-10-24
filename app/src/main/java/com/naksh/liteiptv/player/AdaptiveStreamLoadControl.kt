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

    private val allControls = listOf(fastControl, relayControl, jugaadControl)

    private fun getActive(): LoadControl = when (currentTier) {
        StreamTier.ELITE_FAST -> fastControl
        StreamTier.RELAY_MANAGED -> relayControl
        StreamTier.RAW_JUGAAD -> jugaadControl
    }

    override fun onPrepared() {
        allControls.forEach { it.onPrepared() }
    }

    override fun onTracksSelected(
        renderers: Array<out Renderer>,
        trackGroups: TrackGroupArray,
        trackSelections: Array<out ExoTrackSelection>
    ) {
        allControls.forEach { it.onTracksSelected(renderers, trackGroups, trackSelections) }
    }

    override fun onStopped() {
        allControls.forEach { it.onStopped() }
    }

    override fun onReleased() {
        allControls.forEach { it.onReleased() }
    }

    override fun getAllocator(): Allocator = allocator

    override fun getBackBufferDurationUs(): Long = 2_000_000L

    override fun retainBackBufferFromKeyframe(): Boolean = false

    override fun shouldContinueLoading(
        playbackPositionUs: Long,
        bufferedDurationUs: Long,
        playbackSpeed: Float
    ): Boolean {
        return getActive().shouldContinueLoading(playbackPositionUs, bufferedDurationUs, playbackSpeed)
    }

    override fun shouldStartPlayback(
        timeline: Timeline,
        mediaPeriodId: MediaPeriodId,
        bufferedDurationUs: Long,
        playbackSpeed: Float,
        rebuffering: Boolean,
        targetLiveOffsetUs: Long
    ): Boolean {
        return getActive().shouldStartPlayback(
            timeline,
            mediaPeriodId,
            bufferedDurationUs,
            playbackSpeed,
            rebuffering,
            targetLiveOffsetUs
        )
    }
}
