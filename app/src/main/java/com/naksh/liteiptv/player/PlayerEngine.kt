package com.naksh.liteiptv.player

import android.content.Context
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.mediacodec.MediaCodecSelector
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.exoplayer.trackselection.DefaultTrackSelector
import com.naksh.liteiptv.model.Channel

class PlayerEngine(
    private val context: Context,
    minBufferMs: Int = 4000,
    maxBufferMs: Int = 8000,
    bufferForPlaybackMs: Int = 2500,
    bufferForPlaybackAfterRebufferMs: Int = 3500,
    maxVideoWidth: Int = 1280,
    maxVideoHeight: Int = 720,
    userAgent: String = "VibeTv/1.0"
) {

    val player: ExoPlayer

    init {
        // 1. Clamped LoadControl
        val loadControl = DefaultLoadControl.Builder()
            .setBufferDurationsMs(
                minBufferMs,
                maxBufferMs,
                bufferForPlaybackMs,
                bufferForPlaybackAfterRebufferMs
            )
            .setPrioritizeTimeOverSizeThresholds(true)
            .setBackBuffer(/* backBufferDurationMs = */ 0, /* retainBackBufferFromKeyframe = */ false)
            .build()

        // 2. Hardware Decoder Selection
        val renderersFactory = DefaultRenderersFactory(context).apply {
            setMediaCodecSelector(MediaCodecSelector.DEFAULT)
            setExtensionRendererMode(DefaultRenderersFactory.EXTENSION_RENDERER_MODE_OFF)
        }

        // 3. Track Constraint
        val trackSelector = DefaultTrackSelector(context).apply {
            setParameters(
                buildUponParameters()
                    .setMaxVideoSize(maxVideoWidth, maxVideoHeight)
                    .setForceHighestSupportedBitrate(false)
            )
        }

        // 4. Tuned HTTP DataSource (Socket timeouts & redirect handling)
        val httpDataSourceFactory = DefaultHttpDataSource.Factory()
            .setConnectTimeoutMs(8000)
            .setReadTimeoutMs(8000)
            .setKeepPostFor302Redirects(true)
            .setAllowCrossProtocolRedirects(true)
            .setUserAgent(userAgent)

        val mediaSourceFactory = DefaultMediaSourceFactory(context)
            .setDataSourceFactory(httpDataSourceFactory)

        val audioAttributes = androidx.media3.common.AudioAttributes.Builder()
            .setUsage(androidx.media3.common.C.USAGE_MEDIA)
            .setContentType(androidx.media3.common.C.AUDIO_CONTENT_TYPE_MOVIE)
            .build()

        // 5. Build ExoPlayer instance
        player = ExoPlayer.Builder(context, renderersFactory)
            .setLoadControl(loadControl)
            .setTrackSelector(trackSelector)
            .setMediaSourceFactory(mediaSourceFactory)
            .setAudioAttributes(audioAttributes, /* handleAudioFocus = */ true)
            .build()
            .apply {
                playWhenReady = true
                repeatMode = Player.REPEAT_MODE_OFF
            }
    }

    fun playChannel(channel: Channel) {
        val mediaItem = MediaItem.fromUri(channel.streamUrl)
        player.setMediaItem(mediaItem)
        player.prepare()
        player.play()
    }

    fun getAudioTracks(): List<com.naksh.liteiptv.model.TrackItem> {
        val list = mutableListOf<com.naksh.liteiptv.model.TrackItem>()
        val currentTracks = player.currentTracks

        for (group in currentTracks.groups) {
            if (group.type == androidx.media3.common.C.TRACK_TYPE_AUDIO) {
                for (i in 0 until group.length) {
                    val format = group.getTrackFormat(i)
                    val langCode = format.language ?: ""
                    val langName = if (langCode.isNotBlank()) {
                        try {
                            java.util.Locale(langCode).displayLanguage.replaceFirstChar { it.uppercase() }
                        } catch (e: Exception) {
                            langCode.uppercase()
                        }
                    } else {
                        format.label ?: "Track ${i + 1}"
                    }

                    val title = if (format.label != null && format.label != langName) {
                        "$langName (${format.label})"
                    } else {
                        langName
                    }

                    list.add(
                        com.naksh.liteiptv.model.TrackItem(
                            id = "audio_${group.mediaTrackGroup.id}_$i",
                            title = title,
                            trackGroup = group.mediaTrackGroup,
                            trackIndex = i,
                            isSelected = group.isTrackSelected(i)
                        )
                    )
                }
            }
        }
        return list
    }

    fun getSubtitleTracks(): List<com.naksh.liteiptv.model.TrackItem> {
        val list = mutableListOf<com.naksh.liteiptv.model.TrackItem>()
        val isSubtitleDisabled = player.trackSelectionParameters.disabledTrackTypes
            .contains(androidx.media3.common.C.TRACK_TYPE_TEXT)

        // 1. "Off" option
        list.add(
            com.naksh.liteiptv.model.TrackItem(
                id = "sub_off",
                title = "Off",
                trackGroup = null,
                trackIndex = -1,
                isSelected = isSubtitleDisabled
            )
        )

        val currentTracks = player.currentTracks
        for (group in currentTracks.groups) {
            if (group.type == androidx.media3.common.C.TRACK_TYPE_TEXT) {
                for (i in 0 until group.length) {
                    val format = group.getTrackFormat(i)
                    val langCode = format.language ?: ""
                    val langName = if (langCode.isNotBlank()) {
                        try {
                            java.util.Locale(langCode).displayLanguage.replaceFirstChar { it.uppercase() }
                        } catch (e: Exception) {
                            langCode.uppercase()
                        }
                    } else {
                        format.label ?: "Subtitle ${i + 1}"
                    }

                    list.add(
                        com.naksh.liteiptv.model.TrackItem(
                            id = "sub_${group.mediaTrackGroup.id}_$i",
                            title = langName,
                            trackGroup = group.mediaTrackGroup,
                            trackIndex = i,
                            isSelected = !isSubtitleDisabled && group.isTrackSelected(i)
                        )
                    )
                }
            }
        }
        return list
    }

    fun selectAudioTrack(trackItem: com.naksh.liteiptv.model.TrackItem) {
        val tg = trackItem.trackGroup ?: return
        val override = androidx.media3.common.TrackSelectionOverride(tg, trackItem.trackIndex)
        player.trackSelectionParameters = player.trackSelectionParameters
            .buildUpon()
            .setOverrideForType(override)
            .build()
    }

    fun selectSubtitleTrack(trackItem: com.naksh.liteiptv.model.TrackItem) {
        if (trackItem.trackGroup == null || trackItem.trackIndex == -1) {
            // Disable subtitles
            player.trackSelectionParameters = player.trackSelectionParameters
                .buildUpon()
                .setTrackTypeDisabled(androidx.media3.common.C.TRACK_TYPE_TEXT, true)
                .build()
        } else {
            // Enable specific subtitle track
            val override = androidx.media3.common.TrackSelectionOverride(trackItem.trackGroup, trackItem.trackIndex)
            player.trackSelectionParameters = player.trackSelectionParameters
                .buildUpon()
                .setTrackTypeDisabled(androidx.media3.common.C.TRACK_TYPE_TEXT, false)
                .setOverrideForType(override)
                .build()
        }
    }

    fun setPreferredAudioLanguage(lang: String) {
        player.trackSelectionParameters = player.trackSelectionParameters
            .buildUpon()
            .setPreferredAudioLanguage(lang)
            .build()
    }

    fun release() {
        player.release()
    }
}
