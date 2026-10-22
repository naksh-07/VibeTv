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
    val minBufferMs: Int = 15000,
    val maxBufferMs: Int = 30000,
    val bufferForPlaybackMs: Int = 400,
    val bufferForPlaybackAfterRebufferMs: Int = 1200,
    maxVideoWidth: Int = 1920,
    maxVideoHeight: Int = 1080,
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

    // Timeshift & DVR Engine
    val cipherEngine = com.naksh.liteiptv.player.crypto.StreamCipherEngine(context)
    val timeshiftRecorder = com.naksh.liteiptv.player.timeshift.TimeshiftRecorder(context, cipherEngine)
    val dvrManager = com.naksh.liteiptv.player.timeshift.DvrManager(context, cipherEngine)

    var isTimeshiftingMode: Boolean = false
        private set
    var isPlayingRecording: Boolean = false
        private set
    var activeRecording: com.naksh.liteiptv.player.timeshift.DvrRecording? = null
        private set
    var pauseTimestampMs: Long = 0L
        private set

    var onTimeshiftOffsetChanged: ((offsetSeconds: Long, isBehindLive: Boolean) -> Unit)? = null
    var onDvrStateChanged: ((isRecording: Boolean, elapsedSec: Long, ttlSec: Long) -> Unit)? = null

    private var currentChannel: Channel? = null
    private var isCurrentlyProxied: Boolean = false
    private var failoverStages: List<HealingStage> = emptyList()
    private var currentStageIndex: Int = 0
    private var currentSessionId: Long = 0L

    // Layer 4 & Shield 3: Proactive Head-of-Line Watchdog (Failover Before Death)
    private val watchdogHandler = android.os.Handler(android.os.Looper.getMainLooper())
    private var consecutiveStarvationTicks: Int = 0
    private var hasPlaybackStartedForCurrentChannel: Boolean = false
    private val watchdogRunnable: Runnable

    init {
        // 1. Clamped LoadControl with 2s BackBuffer for Stable Rendition/Audio Switching
        val loadControl = DefaultLoadControl.Builder()
            .setBufferDurationsMs(
                minBufferMs,
                maxBufferMs,
                bufferForPlaybackMs,
                bufferForPlaybackAfterRebufferMs
            )
            .setPrioritizeTimeOverSizeThresholds(true)
            .setBackBuffer(/* backBufferDurationMs = */ 2000, /* retainBackBufferFromKeyframe = */ false)
            .build()

        // 2. Hardware Decoder Selection with Safe Software Fallback
        val renderersFactory = DefaultRenderersFactory(context).apply {
            setMediaCodecSelector(MediaCodecSelector.DEFAULT)
            setEnableDecoderFallback(true) // Fallback to software decoders if hardware decoder fails
            setExtensionRendererMode(DefaultRenderersFactory.EXTENSION_RENDERER_MODE_OFF)
        }

        // 3. Track Constraint & Native CaptioningManager Integration
        val trackSelector = DefaultTrackSelector(context).apply {
            setParameters(
                buildUponParameters()
                    .setMaxVideoSize(maxOf(maxVideoWidth, 3840), maxOf(maxVideoHeight, 2160))
                    .setForceHighestSupportedBitrate(false)
                    .setPreferredAudioLanguages("hin", "hi", "eng", "en")
                    .setPreferredTextLanguageAndRoleFlagsToCaptioningManagerSettings(this@PlayerEngine.context)
                    .setSelectUndeterminedTextLanguage(true)
            )
        }

        // 4. Tuned HTTP & Encrypted Local DataSource (Zero Plaintext on Disk)
        // Jugaad Shield 2: 8s connect timeout, 6s read timeout for fast TCP reset on hung sockets
        val httpDataSourceFactory = DefaultHttpDataSource.Factory()
            .setConnectTimeoutMs(8000)
            .setReadTimeoutMs(6000)
            .setKeepPostFor302Redirects(true)
            .setAllowCrossProtocolRedirects(true)
            .setUserAgent(userAgent)

        val universalDataSourceFactory = com.naksh.liteiptv.player.timeshift.EncryptedMediaDataSource.Factory(
            context,
            cipherEngine,
            httpDataSourceFactory
        )

        val mediaSourceFactory = DefaultMediaSourceFactory(context)
            .setDataSourceFactory(universalDataSourceFactory)

        val audioAttributes = androidx.media3.common.AudioAttributes.Builder()
            .setUsage(androidx.media3.common.C.USAGE_MEDIA)
            .setContentType(androidx.media3.common.C.AUDIO_CONTENT_TYPE_MOVIE)
            .build()

        // Layer 2: Sonic WSOLA Elastic Micro-Rate Time-Warping (0.95x - 1.05x)
        val livePlaybackSpeedControl = androidx.media3.exoplayer.DefaultLivePlaybackSpeedControl.Builder()
            .setFallbackMinPlaybackSpeed(0.95f)
            .setFallbackMaxPlaybackSpeed(1.05f)
            .setMinUpdateIntervalMs(1000L)
            .setMaxLiveOffsetErrorMsForUnitSpeed(1000L)
            .setTargetLiveOffsetIncrementOnRebufferMs(1000L)
            .build()

        // 5. Build ExoPlayer instance with Elastic LoadControl & SpeedControl
        player = ExoPlayer.Builder(context, renderersFactory)
            .setLoadControl(loadControl)
            .setLivePlaybackSpeedControl(livePlaybackSpeedControl)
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
                    hasPlaybackStartedForCurrentChannel = true
                    val ch = currentChannel ?: return
                    onStreamPlaybackReady?.invoke(ch, isCurrentlyProxied)
                }
            }

            override fun onTracksChanged(tracks: androidx.media3.common.Tracks) {
                val channel = currentChannel ?: return
                // Check if video track exists in stream but is NOT supported (e.g. MPEG-2 on devices without MPEG-2 decoder)
                val videoGroups = tracks.groups.filter { it.type == androidx.media3.common.C.TRACK_TYPE_VIDEO }
                if (videoGroups.isNotEmpty()) {
                    val anyVideoSupported = videoGroups.any { it.isSupported }
                    if (!anyVideoSupported) {
                        android.util.Log.w("PlayerEngine", "Channel ${channel.name} video track is unsupported by hardware/software decoder! Advancing failover...")
                        val unsupportedException = androidx.media3.common.PlaybackException(
                            "Video codec unsupported by platform MediaCodec",
                            null,
                            androidx.media3.common.PlaybackException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED
                        )
                        advanceToNextFailoverStage(channel, unsupportedException)
                    }
                }
            }

            override fun onPlayerError(error: androidx.media3.common.PlaybackException) {
                val channel = currentChannel ?: return
                android.util.Log.e("PlayerEngine", "PlayerError on ${channel.name}: ${error.message} (code: ${error.errorCode})", error)
                val activeMediaId = player.currentMediaItem?.mediaId ?: ""
                val expectedPrefix = "$currentSessionId:"
                if (!activeMediaId.startsWith(expectedPrefix)) {
                    // Discard stale error from previously zapped channel
                    return
                }

                // Check 1: Behind Live Window recovery
                if (error.errorCode == androidx.media3.common.PlaybackException.ERROR_CODE_BEHIND_LIVE_WINDOW) {
                    player.seekToDefaultPosition()
                    player.prepare()
                    player.play()
                    return
                }

                // Check 2: Multi-stage failover cascade
                advanceToNextFailoverStage(channel, error)
            }
        })

        // 7. Wire DVR live recording progress ticker to UI listener
        dvrManager.onRecordingProgress = { rec, elapsedSeconds ->
            onDvrStateChanged?.invoke(true, elapsedSeconds, rec.getRemainingTtlSeconds())
        }

        // 8. Start Proactive Head-of-Line Watchdog Ticker (500ms cadence)
        watchdogRunnable = object : Runnable {
            override fun run() {
                val ch = currentChannel
                if (ch != null && !isPlayingRecording && hasPlaybackStartedForCurrentChannel && (currentStageIndex + 1 < failoverStages.size)) {
                    val bufferedPos = player.bufferedPosition
                    val currentPos = player.currentPosition
                    val remainingBufferMs = maxOf(0L, bufferedPos - currentPos)

                    // Trigger proactive failover if buffer drops below 800ms during buffering state for 1.5s
                    if (player.playbackState == Player.STATE_BUFFERING && remainingBufferMs < 800L) {
                        consecutiveStarvationTicks++
                        if (consecutiveStarvationTicks >= 3) { // 3 * 500ms = 1.5s persistent starvation
                            android.util.Log.w("PlayerEngine", "Proactive Watchdog: Stream starving (<800ms for 1.5s). Triggering proactive failover...")
                            consecutiveStarvationTicks = 0
                            hasPlaybackStartedForCurrentChannel = false
                            val proactiveException = androidx.media3.common.PlaybackException(
                                "Proactive failover: buffer starved",
                                null,
                                androidx.media3.common.PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT
                            )
                            advanceToNextFailoverStage(ch, proactiveException)
                        }
                    } else {
                        consecutiveStarvationTicks = 0
                    }
                } else {
                    consecutiveStarvationTicks = 0
                }
                watchdogHandler.postDelayed(this, 500L)
            }
        }
        watchdogHandler.postDelayed(watchdogRunnable, 500L)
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

    private fun createMediaItem(url: String, sessionId: Long = currentSessionId, channelId: Int = currentChannel?.id ?: 0): MediaItem {
        val builder = MediaItem.Builder()
            .setMediaId("$sessionId:$channelId")
            .setUri(url)

        val cleanUrl = url.lowercase().substringBefore("?")
        if (cleanUrl.contains(".mpd")) {
            builder.setMimeType(androidx.media3.common.MimeTypes.APPLICATION_MPD)
        } else if (cleanUrl.endsWith(".ts") && !cleanUrl.contains(".m3u8")) {
            builder.setMimeType(androidx.media3.common.MimeTypes.VIDEO_MP2T)
        } else {
            // Default all live broadcast IPTV feeds (HLS .m3u8, jmp2.uk, CloudFront, FAST relays) to HLS
            builder.setMimeType(androidx.media3.common.MimeTypes.APPLICATION_M3U8)
        }
        return builder.build()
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

    private fun advanceToNextFailoverStage(channel: Channel, error: androidx.media3.common.PlaybackException) {
        currentStageIndex++
        if (currentStageIndex < failoverStages.size) {
            val nextStage = failoverStages[currentStageIndex]
            isCurrentlyProxied = nextStage.isProxied
            android.util.Log.i("PlayerEngine", "Failing over #${channel.id} to stage ${nextStage.stageNumber}/${nextStage.totalStages}: ${nextStage.url} (proxied=${nextStage.isProxied})")
            onHealingProgress?.invoke(
                channel,
                nextStage.description,
                nextStage.stageNumber,
                nextStage.totalStages
            )

            if (nextStage.isProxied) {
                onProxyFallbackActivated?.invoke(channel, nextStage.url)
            }

            val mediaItem = createMediaItem(nextStage.url, currentSessionId, channel.id)
            player.setMediaItem(mediaItem)
            player.prepare()
            player.play()
        } else {
            // All direct & edge proxy mirrors exhausted
            android.util.Log.e("PlayerEngine", "All mirrors exhausted for ${channel.name}: ${error.message}")
            onStreamFailed?.invoke(channel, error)
            onStreamUnrecoverable?.invoke(channel, error)
        }
    }

    fun playChannel(channel: Channel, forceProxy: Boolean = false) {
        isPlayingRecording = false
        activeRecording = null
        currentSessionId++
        val sessionId = currentSessionId

        // P0-MED-03: Stop zombie timeshift capture if running
        if (isTimeshiftingMode || timeshiftRecorder.isCapturing.get()) {
            isTimeshiftingMode = false
            timeshiftRecorder.stopCapture()
            timeshiftRecorder.clearStorage()
            onTimeshiftOffsetChanged?.invoke(0L, false)
        }

        // P0-MED-01: Stop existing playback pipeline and immediately release decoders
        player.stop()
        player.clearMediaItems()

        currentChannel = channel
        failoverStages = buildFailoverStages(channel, forceProxy)
        currentStageIndex = 0
        hasPlaybackStartedForCurrentChannel = false
        consecutiveStarvationTicks = 0

        val firstStage = failoverStages.firstOrNull() ?: run {
            onStreamFailed?.invoke(channel, androidx.media3.common.PlaybackException("No valid stream URLs", null, androidx.media3.common.PlaybackException.ERROR_CODE_IO_UNSPECIFIED))
            return
        }

        android.util.Log.i("PlayerEngine", "playChannel: #${channel.id} ${channel.name} -> ${firstStage.url} (proxied=${firstStage.isProxied})")
        isCurrentlyProxied = firstStage.isProxied
        onHealingProgress?.invoke(channel, firstStage.description, 1, failoverStages.size)

        if (firstStage.isProxied) {
            onProxyFallbackActivated?.invoke(channel, firstStage.url)
        }

        val mediaItem = createMediaItem(firstStage.url, sessionId, channel.id)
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

    // --- Live TV Timeshifting & DVR Recording Engine ---

    fun pauseWithTimeshift() {
        pauseTimestampMs = System.currentTimeMillis()
        player.pause()
        if (isPlayingRecording || isTimeshiftingMode) {
            return
        }
        val channel = currentChannel ?: return
        if (!timeshiftRecorder.isCapturing.get()) {
            val stage = getCurrentStage()
            val activeUrl = stage?.url ?: channel.streamUrl
            timeshiftRecorder.startCapture(activeUrl)
        }
    }

    fun resumeWithTimeshift() {
        if (isPlayingRecording) {
            player.play()
            return
        }

        if (isTimeshiftingMode) {
            player.play()
            onTimeshiftOffsetChanged?.invoke(getBehindLiveOffsetSeconds(), true)
            return
        }

        val pausedDurationMs = System.currentTimeMillis() - pauseTimestampMs
        if (pausedDurationMs < 15_000L) {
            // Short pause (< 15 seconds): resume normal playback directly
            player.play()
            onTimeshiftOffsetChanged?.invoke(0L, false)
            return
        }

        // Extended pause (>= 15 seconds): switch to local encrypted timeshift playlist if segments captured
        val playlist = timeshiftRecorder.playlistFile
        if (playlist.exists() && timeshiftRecorder.getTotalBufferedDuration() > 0) {
            isTimeshiftingMode = true
            currentSessionId = System.currentTimeMillis()
            val mediaItem = MediaItem.Builder()
                .setUri(android.net.Uri.fromFile(playlist))
                .setMediaId("$currentSessionId:timeshift")
                .setMimeType(androidx.media3.common.MimeTypes.APPLICATION_M3U8)
                .build()
            player.setMediaItem(mediaItem)
            player.prepare()
            player.play()
            onTimeshiftOffsetChanged?.invoke(getBehindLiveOffsetSeconds(), true)
        } else {
            // Fallback to normal live playback
            player.play()
            onTimeshiftOffsetChanged?.invoke(0L, false)
        }
    }

    fun jumpToLive() {
        if (isPlayingRecording) {
            returnToLiveStream()
            return
        }
        if (isTimeshiftingMode) {
            isTimeshiftingMode = false
            timeshiftRecorder.stopCapture()
            timeshiftRecorder.clearStorage()
            onTimeshiftOffsetChanged?.invoke(0L, false)
            val ch = currentChannel ?: return
            playChannel(ch)
        } else {
            player.seekToDefaultPosition()
            player.play()
            onTimeshiftOffsetChanged?.invoke(0L, false)
        }
    }

    fun playRecording(recording: com.naksh.liteiptv.player.timeshift.DvrRecording) {
        val playlistFile = java.io.File(recording.directoryPath, "playlist.m3u8")
        if (!playlistFile.exists()) {
            throw java.io.FileNotFoundException("Recording playlist not found: ${playlistFile.absolutePath}")
        }

        if (timeshiftRecorder.isCapturing.get()) {
            timeshiftRecorder.stopCapture()
            timeshiftRecorder.clearStorage()
        }

        isPlayingRecording = true
        isTimeshiftingMode = false
        activeRecording = recording

        currentSessionId = System.currentTimeMillis()
        val mediaItem = MediaItem.Builder()
            .setUri(android.net.Uri.fromFile(playlistFile))
            .setMediaId("$currentSessionId:dvr:${recording.id}")
            .setMimeType(androidx.media3.common.MimeTypes.APPLICATION_M3U8)
            .build()

        player.setMediaItem(mediaItem)
        player.prepare()
        player.play()
    }

    fun returnToLiveStream() {
        isPlayingRecording = false
        activeRecording = null
        val channel = currentChannel ?: return
        playChannel(channel)
    }

    fun startDvrRecording(): com.naksh.liteiptv.player.timeshift.DvrRecording? {
        val ch = currentChannel ?: return null
        val rec = dvrManager.startRecording(ch)
        onDvrStateChanged?.invoke(true, 0L, rec.getRemainingTtlSeconds())
        return rec
    }

    fun stopDvrRecording(): com.naksh.liteiptv.player.timeshift.DvrRecording? {
        val rec = dvrManager.stopRecording()
        onDvrStateChanged?.invoke(false, 0L, 0L)
        return rec
    }

    fun getBehindLiveOffsetSeconds(): Long {
        if (!isTimeshiftingMode) return 0L
        val totalBufferedSec = timeshiftRecorder.getTotalBufferedDuration()
        val currentPosSec = player.currentPosition / 1000.0
        return Math.max(0.0, totalBufferedSec - currentPosSec).toLong()
    }

    fun release() {
        try {
            watchdogHandler.removeCallbacks(watchdogRunnable)
            timeshiftRecorder.stopCapture()
            timeshiftRecorder.clearStorage()
            dvrManager.release()
        } catch (_: Exception) {}
        player.release()
    }
}
