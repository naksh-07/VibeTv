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

enum class ProxyShieldMode {
    AUTO,
    FORCE_PROXY,
    DIRECT_ONLY
}

data class HealingStage(
    val url: String,
    val isProxied: Boolean,
    val description: String,
    val stageNumber: Int,
    val totalStages: Int
)

class PlayerEngine(
    private val context: Context,
    minBufferMs: Int = 4000,
    maxBufferMs: Int = 8000,
    bufferForPlaybackMs: Int = 2500,
    bufferForPlaybackAfterRebufferMs: Int = 3500,
    maxVideoWidth: Int = 1280,
    maxVideoHeight: Int = 720,
    userAgent: String = com.naksh.liteiptv.data.NetworkConfig.USER_AGENT,
    val workerBaseUrl: String = com.naksh.liteiptv.data.NetworkConfig.DEFAULT_WORKER_URL
) {

    val player: ExoPlayer
    var proxyShieldMode: ProxyShieldMode = ProxyShieldMode.AUTO
    var onProxyFallbackActivated: ((channel: Channel, proxiedUrl: String) -> Unit)? = null
    var onHealingProgress: ((channel: Channel, stageDescription: String, currentAttempt: Int, totalAttempts: Int) -> Unit)? = null
    var onStreamPlaybackReady: ((channel: Channel, isProxied: Boolean) -> Unit)? = null
    var onStreamFailed: ((channel: Channel, error: androidx.media3.common.PlaybackException) -> Unit)? = null
    var onStreamUnrecoverable: ((channel: Channel, error: androidx.media3.common.PlaybackException) -> Unit)? = null

    private var currentChannel: Channel? = null
    private var isCurrentlyProxied: Boolean = false
    private var failoverStages: List<HealingStage> = emptyList()
    private var currentStageIndex: Int = 0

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

        // 2. Hardware Decoder Selection with Safe Software Fallback
        val renderersFactory = DefaultRenderersFactory(context).apply {
            setMediaCodecSelector(MediaCodecSelector.DEFAULT)
            setEnableDecoderFallback(true) // Fallback to software decoders if hardware decoder fails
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

        // 4. Tuned HTTP DataSource (Fast socket timeouts & redirect handling)
        val httpDataSourceFactory = DefaultHttpDataSource.Factory()
            .setConnectTimeoutMs(5000)
            .setReadTimeoutMs(5000)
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

        // 6. Anti-ISP Censorship, Behind-Live-Window Recovery & Multi-Mirror Failover Listener
        player.addListener(object : Player.Listener {
            override fun onPlaybackStateChanged(playbackState: Int) {
                if (playbackState == Player.STATE_READY) {
                    val ch = currentChannel ?: return
                    onStreamPlaybackReady?.invoke(ch, isCurrentlyProxied)
                }
            }

            override fun onPlayerError(error: androidx.media3.common.PlaybackException) {
                val channel = currentChannel ?: return

                // Check 1: Behind Live Window recovery
                if (error.errorCode == androidx.media3.common.PlaybackException.ERROR_CODE_BEHIND_LIVE_WINDOW) {
                    player.seekToDefaultPosition()
                    player.prepare()
                    player.play()
                    return
                }

                // Check 2: Multi-stage failover cascade
                currentStageIndex++
                if (currentStageIndex < failoverStages.size) {
                    val nextStage = failoverStages[currentStageIndex]
                    isCurrentlyProxied = nextStage.isProxied
                    onHealingProgress?.invoke(
                        channel,
                        nextStage.description,
                        nextStage.stageNumber,
                        nextStage.totalStages
                    )

                    if (nextStage.isProxied) {
                        onProxyFallbackActivated?.invoke(channel, nextStage.url)
                    }

                    val mediaItem = createMediaItem(nextStage.url)
                    player.setMediaItem(mediaItem)
                    player.prepare()
                    player.play()
                } else {
                    // All direct & edge proxy mirrors exhausted
                    onStreamFailed?.invoke(channel, error)
                    onStreamUnrecoverable?.invoke(channel, error)
                }
            }
        })
    }

    private fun buildFailoverStages(channel: Channel, forceProxy: Boolean): List<HealingStage> {
        val stages = mutableListOf<HealingStage>()
        val directUrls = (listOf(channel.streamUrl) + channel.backupUrls)
            .filter { it.isNotBlank() }
            .distinct()

        val shouldOnlyProxy = forceProxy || (proxyShieldMode == ProxyShieldMode.FORCE_PROXY)
        val shouldAllowProxy = proxyShieldMode != ProxyShieldMode.DIRECT_ONLY

        if (!shouldOnlyProxy) {
            // Tier 1 & 2: Direct connections
            directUrls.forEachIndexed { index, url ->
                val desc = if (index == 0) {
                    "Connecting to Primary CDN..."
                } else {
                    "Failing over to Backup Mirror $index..."
                }
                stages.add(
                    HealingStage(
                        url = url,
                        isProxied = false,
                        description = desc,
                        stageNumber = 0, // Assigned later
                        totalStages = 0
                    )
                )
            }
        }

        if (shouldAllowProxy) {
            // Tier 3: Cloudflare Edge Proxy connections
            directUrls.forEachIndexed { index, url ->
                val proxiedUrl = getProxiedStreamUrl(url, channel.country)
                val desc = if (index == 0) {
                    "Routing via Cloudflare Edge Shield..."
                } else {
                    "Routing Backup Mirror $index via Edge Shield..."
                }
                stages.add(
                    HealingStage(
                        url = proxiedUrl,
                        isProxied = true,
                        description = desc,
                        stageNumber = 0,
                        totalStages = 0
                    )
                )
            }
        }

        val total = stages.size
        return stages.mapIndexed { idx, stage ->
            stage.copy(stageNumber = idx + 1, totalStages = total)
        }
    }

    private fun createMediaItem(url: String): MediaItem {
        return MediaItem.Builder()
            .setUri(url)
            .setMimeType(androidx.media3.common.MimeTypes.APPLICATION_M3U8)
            .build()
    }

    fun getProxiedStreamUrl(originalUrl: String, country: String? = null): String {
        return try {
            val encoded = java.net.URLEncoder.encode(originalUrl, "UTF-8")
            val countryParam = if (!country.isNullOrBlank()) "&country=${country.uppercase()}" else ""
            "$workerBaseUrl/v1/proxy/playlist.m3u8?url=$encoded$countryParam"
        } catch (e: Exception) {
            originalUrl
        }
    }

    fun isUsingProxy(): Boolean = isCurrentlyProxied

    fun getCurrentChannel(): Channel? = currentChannel

    fun getCurrentStage(): HealingStage? {
        return if (currentStageIndex in failoverStages.indices) failoverStages[currentStageIndex] else null
    }

    fun playChannel(channel: Channel, forceProxy: Boolean = false) {
        currentChannel = channel
        failoverStages = buildFailoverStages(channel, forceProxy)
        currentStageIndex = 0

        val firstStage = failoverStages.firstOrNull() ?: run {
            onStreamFailed?.invoke(channel, androidx.media3.common.PlaybackException("No valid stream URLs", null, androidx.media3.common.PlaybackException.ERROR_CODE_IO_UNSPECIFIED))
            return
        }

        isCurrentlyProxied = firstStage.isProxied
        onHealingProgress?.invoke(channel, firstStage.description, 1, failoverStages.size)

        if (firstStage.isProxied) {
            onProxyFallbackActivated?.invoke(channel, firstStage.url)
        }

        val mediaItem = createMediaItem(firstStage.url)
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

    fun setPreferredSubtitleLanguage(lang: String) {
        player.trackSelectionParameters = player.trackSelectionParameters
            .buildUpon()
            .setPreferredTextLanguage(lang)
            .setTrackTypeDisabled(androidx.media3.common.C.TRACK_TYPE_TEXT, false)
            .build()
    }

    fun autoSelectSubtitlesIfAvailable() {
        val subTracks = getSubtitleTracks().filter { it.trackIndex != -1 }
        val englishSub = subTracks.find {
            it.title.contains("eng", ignoreCase = true) ||
            it.title.contains("english", ignoreCase = true)
        } ?: subTracks.firstOrNull()

        if (englishSub != null) {
            selectSubtitleTrack(englishSub)
        }
    }

    fun release() {
        player.release()
    }
}
