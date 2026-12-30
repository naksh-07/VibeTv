package com.naksh.liteiptv.player



import android.content.Context

import androidx.media3.common.MediaItem

import androidx.media3.common.Player

import androidx.media3.datasource.DefaultHttpDataSource

import androidx.media3.exoplayer.DefaultLoadControl

import androidx.media3.exoplayer.DefaultRenderersFactory
import io.github.anilbeesetti.nextlib.media3ext.ffdecoder.NextRenderersFactory
import androidx.media3.extractor.DefaultExtractorsFactory
import androidx.media3.extractor.ts.DefaultTsPayloadReaderFactory
import androidx.media3.extractor.ts.TsExtractor
import com.naksh.liteiptv.player.audio.AudioDspMaster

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

    val bufferForPlaybackMs: Int = 350,

    val bufferForPlaybackAfterRebufferMs: Int = 1200,

    private val maxVideoWidth: Int = 1920,

    private val maxVideoHeight: Int = 1080,

    userAgent: String = com.naksh.liteiptv.data.NetworkConfig.USER_AGENT,

    val workerBaseUrl: String = com.naksh.liteiptv.data.NetworkConfig.getWorkerBaseUrl(context),

    sharedCipherEngine: com.naksh.liteiptv.player.crypto.StreamCipherEngine? = null,

    sharedDvrManager: com.naksh.liteiptv.player.timeshift.DvrManager? = null,

    extraAudioProcessor: androidx.media3.common.audio.AudioProcessor? = null

) {



    val player: ExoPlayer

    val adaptiveLoadControl = AdaptiveStreamLoadControl()

    var proxyShieldMode: ProxyShieldMode = runCatching {
        ProxyShieldMode.valueOf(com.naksh.liteiptv.data.NetworkConfig.getProxyShieldModeName(context))
    }.getOrDefault(ProxyShieldMode.AUTO)

    var onProxyFallbackActivated: ((channel: Channel, proxiedUrl: String) -> Unit)? = null

    var onHealingProgress: ((channel: Channel, stageDescription: String, currentAttempt: Int, totalAttempts: Int) -> Unit)? = null

    var onStreamPlaybackReady: ((channel: Channel, isProxied: Boolean) -> Unit)? = null

    var onStreamFailed: ((channel: Channel, error: androidx.media3.common.PlaybackException) -> Unit)? = null

    var onStreamUnrecoverable: ((channel: Channel, error: androidx.media3.common.PlaybackException) -> Unit)? = null

    var onRecordingPlaybackEnded: ((recording: com.naksh.liteiptv.player.timeshift.DvrRecording) -> Unit)? = null



    // Timeshift & DVR Engine (mobile injects process-wide VibeDvrEngine so recordings survive exit/zap)

    private val ownsDvrManager: Boolean = sharedDvrManager == null
    private var dvrProgressCb: ((com.naksh.liteiptv.player.timeshift.DvrRecording, Long) -> Unit)? = null

    val cipherEngine = sharedCipherEngine ?: com.naksh.liteiptv.player.crypto.StreamCipherEngine(context)

    val timeshiftRecorder = com.naksh.liteiptv.player.timeshift.TimeshiftRecorder(context, cipherEngine)

    val dvrManager = sharedDvrManager ?: com.naksh.liteiptv.player.timeshift.DvrManager(context, cipherEngine)
    val audioDspMaster = AudioDspMaster()



    var isTimeshiftingMode: Boolean = false
        private set

    var isAudioOnlyMode: Boolean = false
        private set

    private var savedDataSaverHeight: Int = 0

    var isPlayingRecording: Boolean = false

        private set

    var activeRecording: com.naksh.liteiptv.player.timeshift.DvrRecording? = null

        private set

    var pauseTimestampMs: Long = 0L

        private set



    var onTimeshiftOffsetChanged: ((offsetSeconds: Long, isBehindLive: Boolean) -> Unit)? = null

    var onDvrStateChanged: ((isRecording: Boolean, elapsedSec: Long, ttlSec: Long) -> Unit)? = null



    // Track Selection State Latches (User Preference vs Auto-Detection)

    var userSelectedAudioTrack: Boolean = false

    var userSelectedSubtitleTrack: Boolean = false



    private var currentChannel: Channel? = null

    private var isCurrentlyProxied: Boolean = false

    private var failoverStages: List<HealingStage> = emptyList()

    private var currentStageIndex: Int = 0

    private var currentSessionId: Long = 0L



    // Layer 4 & Shield 3: Proactive Head-of-Line Watchdog (Failover Before Death)

    private val watchdogHandler = android.os.Handler(android.os.Looper.getMainLooper())

    private var consecutiveStarvationTicks: Int = 0

    private var consecutiveServerErrorRetries: Int = 0

    private var consecutiveLiveWindowRetries: Int = 0

    private var consecutiveWatchdogResyncs: Int = 0

    private val resetServerErrorRetriesRunnable = Runnable {
        consecutiveServerErrorRetries = 0
        consecutiveLiveWindowRetries = 0
        consecutiveWatchdogResyncs = 0
    }

    private var hasPlaybackStartedForCurrentChannel: Boolean = false

    private val watchdogRunnable: Runnable



    init {

        // 1. Clamped Adaptive LoadControl with 2s BackBuffer

        // Buffers dynamically switch per stream profile: ELITE_FAST (3-8s), RELAY_MANAGED (8-18s), RAW_JUGAAD (20-45s)

        val loadControl = adaptiveLoadControl



        // 2. Hardware Decoder Selection with Safe Software Fallback

        val renderersFactory = object : NextRenderersFactory(context) {
            override fun buildAudioSink(
                context: Context,
                enableFloatOutput: Boolean,
                enableAudioTrackPlaybackParams: Boolean
            ): androidx.media3.exoplayer.audio.AudioSink? {
                val sinkBuilder = androidx.media3.exoplayer.audio.DefaultAudioSink.Builder(context)
                    .setEnableFloatOutput(enableFloatOutput)
                    .setEnableAudioTrackPlaybackParams(enableAudioTrackPlaybackParams)
                if (extraAudioProcessor != null) {
                    sinkBuilder.setAudioProcessors(arrayOf(extraAudioProcessor))
                }
                return sinkBuilder.build()
            }
        }.apply {

            setMediaCodecSelector(MediaCodecSelector.DEFAULT)

            setEnableDecoderFallback(true) // Fallback to software decoders if hardware decoder fails

            setExtensionRendererMode(DefaultRenderersFactory.EXTENSION_RENDERER_MODE_ON)

        }



        // 3. Track Constraint & Native CaptioningManager Integration

        val trackSelector = DefaultTrackSelector(context).apply {

            setParameters(

                buildUponParameters()

                    .setMinVideoSize(640, 360)

                    .setMaxVideoSize(maxVideoWidth, maxVideoHeight)

                    .setExceedVideoConstraintsIfNecessary(false)

                    .setForceHighestSupportedBitrate(false)

                    .setPreferredAudioLanguages("hin", "hi", "eng", "en")

                    .setPreferredTextLanguageAndRoleFlagsToCaptioningManagerSettings(this@PlayerEngine.context)

                    .setSelectUndeterminedTextLanguage(true)

            )

        }



        // 4. Tuned HTTP & Encrypted Local DataSource (Zero Plaintext on Disk)

        // Faster 5s connect timeout skips dead mirrors promptly; 12s read timeout holds 6s chunks safely

        val httpDataSourceFactory = DefaultHttpDataSource.Factory()

            .setConnectTimeoutMs(5000)

            .setReadTimeoutMs(12000)

            .setKeepPostFor302Redirects(true)

            .setAllowCrossProtocolRedirects(true)

            .setUserAgent(userAgent)

        val normalizedWorkerBase = workerBaseUrl.trimEnd('/')
        val apiAwareHttpFactory = androidx.media3.datasource.DataSource.Factory {
            val ds = httpDataSourceFactory.createDataSource()
            val apiKey = com.naksh.liteiptv.data.NetworkConfig.getWorkerApiKey(context)
            if (apiKey.isNotBlank() && normalizedWorkerBase.isNotBlank()) {
                object : androidx.media3.datasource.DataSource by ds {
                    override fun open(dataSpec: androidx.media3.datasource.DataSpec): Long {
                        val targetSpec = if (com.naksh.liteiptv.data.NetworkConfig.isSameOrigin(dataSpec.uri.toString(), normalizedWorkerBase)) {
                            dataSpec.buildUpon()
                                .setHttpRequestHeaders(dataSpec.httpRequestHeaders + mapOf("X-Vibe-Key" to apiKey))
                                .build()
                        } else {
                            dataSpec
                        }
                        return ds.open(targetSpec)
                    }
                }
            } else {
                ds
            }
        }

        val universalDataSourceFactory = com.naksh.liteiptv.player.timeshift.EncryptedMediaDataSource.Factory(

            context,

            cipherEngine,

            apiAwareHttpFactory

        )



        // Open-GOP satellite video optimization: instant non-IDR I-frame decoding, slice AUD detection & Multi-PMT transponder support
        val extractorsFactory = DefaultExtractorsFactory()
            .setTsExtractorFlags(
                DefaultTsPayloadReaderFactory.FLAG_ALLOW_NON_IDR_KEYFRAMES or
                DefaultTsPayloadReaderFactory.FLAG_DETECT_ACCESS_UNITS
            )
            .setTsExtractorMode(TsExtractor.MODE_MULTI_PMT)

        // Chunkless HLS preparation skips waiting for full media segments before starting decode (-1.0s to -2.0s startup!)
        val hlsMediaSourceFactory = androidx.media3.exoplayer.hls.HlsMediaSource.Factory(universalDataSourceFactory)
            .setAllowChunklessPreparation(true)
        val fallbackMediaSourceFactory = DefaultMediaSourceFactory(context, extractorsFactory)
            .setDataSourceFactory(universalDataSourceFactory)
        val smartMediaSourceFactory = object : androidx.media3.exoplayer.source.MediaSource.Factory {
            override fun setDrmSessionManagerProvider(drmSessionManagerProvider: androidx.media3.exoplayer.drm.DrmSessionManagerProvider) = apply {
                hlsMediaSourceFactory.setDrmSessionManagerProvider(drmSessionManagerProvider)
                fallbackMediaSourceFactory.setDrmSessionManagerProvider(drmSessionManagerProvider)
            }
            override fun setLoadErrorHandlingPolicy(loadErrorHandlingPolicy: androidx.media3.exoplayer.upstream.LoadErrorHandlingPolicy) = apply {
                hlsMediaSourceFactory.setLoadErrorHandlingPolicy(loadErrorHandlingPolicy)
                fallbackMediaSourceFactory.setLoadErrorHandlingPolicy(loadErrorHandlingPolicy)
            }
            override fun getSupportedTypes(): IntArray {
                return (hlsMediaSourceFactory.supportedTypes.toSet() + fallbackMediaSourceFactory.supportedTypes.toSet()).toIntArray()
            }
            override fun createMediaSource(mediaItem: MediaItem): androidx.media3.exoplayer.source.MediaSource {
                val uriStr = mediaItem.localConfiguration?.uri?.toString().orEmpty().lowercase()
                val mime = mediaItem.localConfiguration?.mimeType
                val isHls = mime == androidx.media3.common.MimeTypes.APPLICATION_M3U8 || uriStr.contains(".m3u8") || uriStr.contains("jmp2.uk")
                return if (isHls) hlsMediaSourceFactory.createMediaSource(mediaItem)
                else fallbackMediaSourceFactory.createMediaSource(mediaItem)
            }
        }
        val mediaSourceFactory = smartMediaSourceFactory



        val audioAttributes = androidx.media3.common.AudioAttributes.Builder()

            .setUsage(androidx.media3.common.C.USAGE_MEDIA)

            .setContentType(androidx.media3.common.C.AUDIO_CONTENT_TYPE_MOVIE)

            .build()



        // Layer 2: Natural micro-rate live edge control (0.97x - 1.03x) with wider error tolerance
        // prevents audible wobble and automatically steps back +1.5s behind live edge on any rebuffer
        val livePlaybackSpeedControl = androidx.media3.exoplayer.DefaultLivePlaybackSpeedControl.Builder()

            .setFallbackMinPlaybackSpeed(0.97f)

            .setFallbackMaxPlaybackSpeed(1.03f)

            .setMinUpdateIntervalMs(1500L)

            .setMaxLiveOffsetErrorMsForUnitSpeed(2000L)

            .setTargetLiveOffsetIncrementOnRebufferMs(1500L)

            .build()



        // 5. Build ExoPlayer instance with Elastic LoadControl & SpeedControl

        player = ExoPlayer.Builder(context, renderersFactory)

            .setLoadControl(loadControl)

            .setLivePlaybackSpeedControl(livePlaybackSpeedControl)

            .setTrackSelector(trackSelector)

            .setMediaSourceFactory(mediaSourceFactory)

            .setAudioAttributes(audioAttributes, /* handleAudioFocus = */ true)
            .setHandleAudioBecomingNoisy(true)
            .setWakeMode(androidx.media3.common.C.WAKE_MODE_NETWORK)
            .build()

            .apply {

                playWhenReady = true

                repeatMode = Player.REPEAT_MODE_OFF

            }



        // 6. Anti-ISP Censorship, Behind-Live-Window Recovery & Multi-Mirror Failover Listener

        player.addListener(object : Player.Listener {

            override fun onVideoSizeChanged(videoSize: androidx.media3.common.VideoSize) {

                android.util.Log.i("PlayerEngine", ">>> onVideoSizeChanged: ${videoSize.width}x${videoSize.height} (ratio=${videoSize.pixelWidthHeightRatio})")

            }

            override fun onAudioSessionIdChanged(audioSessionId: Int) {
                audioDspMaster.attach(audioSessionId)
            }



            override fun onPlaybackStateChanged(playbackState: Int) {

                if (playbackState == Player.STATE_READY) {

                    hasPlaybackStartedForCurrentChannel = true

                    // Require 10s of continuous STATE_READY before resetting retry caps (blocks flapping loops)
                    watchdogHandler.removeCallbacks(resetServerErrorRetriesRunnable)
                    watchdogHandler.postDelayed(resetServerErrorRetriesRunnable, 10_000L)

                    val ch = currentChannel ?: return

                    onStreamPlaybackReady?.invoke(ch, isCurrentlyProxied)

                } else if (playbackState == Player.STATE_BUFFERING || playbackState == Player.STATE_IDLE) {
                    watchdogHandler.removeCallbacks(resetServerErrorRetriesRunnable)
                } else if (playbackState == Player.STATE_ENDED) {
                    if (isPlayingRecording) {
                        val finished = activeRecording
                        if (finished != null) {
                            dvrManager.markWatched(finished.id)
                        }
                        val cb = onRecordingPlaybackEnded
                        if (cb != null && finished != null) {
                            android.util.Log.i("PlayerEngine", "DVR recording finished. Showing calm stopping cue.")
                            cb.invoke(finished)
                        } else {
                            android.util.Log.i("PlayerEngine", "DVR recording finished. Returning to live broadcast.")
                            returnToLiveStream()
                        }
                    }
                }

            }



            override fun onTracksChanged(tracks: androidx.media3.common.Tracks) {

                val channel = currentChannel ?: return

                for (group in tracks.groups) {

                    for (i in 0 until group.length) {

                        if (group.isTrackSelected(i)) {

                            val f = group.getTrackFormat(i)

                            val typeStr = when (group.type) {

                                androidx.media3.common.C.TRACK_TYPE_VIDEO -> "VIDEO"

                                androidx.media3.common.C.TRACK_TYPE_AUDIO -> "AUDIO"

                                androidx.media3.common.C.TRACK_TYPE_TEXT -> "TEXT"

                                else -> "OTHER"

                            }

                            android.util.Log.i("PlayerEngine", ">>> Selected Track: [$typeStr] id=${f.id}, res=${f.width}x${f.height}, lang=${f.language}, mime=${f.sampleMimeType}, label=${f.label}, br=${f.bitrate}")

                        }

                    }

                }

                // Layer 1.9: Auto-promote to HD audio group if low-quality thumbnail group (e.g. audio-aacl-33) is selected
                if (!userSelectedAudioTrack) {
                    val lowAudioRegex = Regex("""(^|[-_])(33|180|low)([-_]|$)|aacl-33""")
                    val audioGroups = tracks.groups.filter { it.type == androidx.media3.common.C.TRACK_TYPE_AUDIO }
                    val selectedAudio = audioGroups.firstOrNull { it.isSelected }
                    var promoted = false
                    if (selectedAudio != null) {
                        val selectedGroupId = selectedAudio.mediaTrackGroup.id.lowercase()
                        val selFormat = (0 until selectedAudio.length).firstOrNull { selectedAudio.isTrackSelected(it) }?.let { selectedAudio.getTrackFormat(it) }
                        val isLowGroup = lowAudioRegex.containsMatchIn(selectedGroupId) || (selFormat != null && selFormat.bitrate in 1..48_000)
                        if (isLowGroup) {
                            val targetLang = selFormat?.language?.lowercase() ?: "hi"
                            outer@ for (group in audioGroups) {
                                val gId = group.mediaTrackGroup.id.lowercase()
                                if (!lowAudioRegex.containsMatchIn(gId)) {
                                    for (i in 0 until group.length) {
                                        val f = group.getTrackFormat(i)
                                        if (f.language?.lowercase() == targetLang && (f.bitrate <= 0 || f.bitrate > 48_000)) {
                                            android.util.Log.i("PlayerEngine", "Auto-promoting audio track to HD group: ${group.mediaTrackGroup.id} (index $i, lang $targetLang)")
                                            val override = androidx.media3.common.TrackSelectionOverride(group.mediaTrackGroup, i)
                                            player.trackSelectionParameters = player.trackSelectionParameters
                                                .buildUpon()
                                                .clearOverridesOfType(androidx.media3.common.C.TRACK_TYPE_AUDIO)
                                                .setOverrideForType(override)
                                                .build()
                                            promoted = true
                                            break@outer
                                        }
                                    }
                                }
                            }
                        }
                    }
                    if (!promoted) {
                        autoSelectAudioTrackForChannel(channel)
                    }
                }

                if (!isPlayingRecording && channel.isSubtitled && !userSelectedSubtitleTrack) {
                    autoSelectSubtitlesIfAvailable()
                }

                // Check if video track exists in stream but is NOT supported (e.g. MPEG-2 on devices without MPEG-2 decoder)
                if (isPlayingRecording) return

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
                if (isPlayingRecording) {
                    android.util.Log.e("PlayerEngine", "PlayerError while playing DVR recording: ${error.message}", error)
                    currentChannel?.let { onStreamFailed?.invoke(it, error) }
                    returnToLiveStream()
                    return
                }

                val channel = currentChannel ?: return

                android.util.Log.e("PlayerEngine", "PlayerError on ${channel.name}: ${error.message} (code: ${error.errorCode})", error)

                val activeMediaId = player.currentMediaItem?.mediaId ?: ""

                val expectedPrefix = "$currentSessionId:"

                if (!activeMediaId.startsWith(expectedPrefix)) {

                    // Discard stale error from previously zapped channel

                    return

                }



                // Check 1: Behind Live Window & Playlist Reset recovery

                val isLiveWindowIssue = error.errorCode == androidx.media3.common.PlaybackException.ERROR_CODE_BEHIND_LIVE_WINDOW ||

                        error.cause is androidx.media3.exoplayer.source.BehindLiveWindowException ||

                        error.cause is androidx.media3.exoplayer.hls.playlist.HlsPlaylistTracker.PlaylistResetException

                if (isLiveWindowIssue && consecutiveLiveWindowRetries < 2) {
                    consecutiveLiveWindowRetries++
                    android.util.Log.w("PlayerEngine", "Live window reset on ${channel.name}! Seeking to live edge ($consecutiveLiveWindowRetries/2)...")
                    hasPlaybackStartedForCurrentChannel = false
                    consecutiveStarvationTicks = 0
                    player.seekToDefaultPosition()
                    player.prepare()
                    player.play()
                    return
                }



                // Check 1.2: SampleQueueMappingException on initial audio packet delay
                val isSampleQueueIssue = error.cause is androidx.media3.exoplayer.hls.SampleQueueMappingException ||
                        error.message?.contains("SampleQueueMappingException") == true
                if (isSampleQueueIssue && consecutiveServerErrorRetries < 2) {
                    consecutiveServerErrorRetries++
                    android.util.Log.w("PlayerEngine", "SampleQueueMappingException on ${channel.name}! Re-syncing live edge ($consecutiveServerErrorRetries/2)...")
                    hasPlaybackStartedForCurrentChannel = false
                    consecutiveStarvationTicks = 0
                    player.seekToDefaultPosition()
                    player.prepare()
                    player.play()
                    return
                }

                // Check 1.3: Rolling chunk eviction / transient HTTP 404 on live HLS window
                val isChunkEviction = error.errorCode == androidx.media3.common.PlaybackException.ERROR_CODE_IO_FILE_NOT_FOUND ||
                        (error.cause is androidx.media3.datasource.HttpDataSource.InvalidResponseCodeException &&
                        (error.cause as androidx.media3.datasource.HttpDataSource.InvalidResponseCodeException).responseCode == 404)
                if (isChunkEviction && consecutiveServerErrorRetries < 2) {
                    consecutiveServerErrorRetries++
                    android.util.Log.w("PlayerEngine", "Live chunk 404/eviction on ${channel.name}! Seeking forward to live edge ($consecutiveServerErrorRetries/2)...")
                    hasPlaybackStartedForCurrentChannel = false
                    consecutiveStarvationTicks = 0
                    player.seekToDefaultPosition()
                    player.prepare()
                    player.play()
                    return
                }

                // Check 1.5: Transient HTTP 5xx Server Jitter recovery (e.g. Balaji Broadband packager brief 500)

                val isTransientServerJitter = error.cause is androidx.media3.datasource.HttpDataSource.InvalidResponseCodeException &&

                        (error.cause as androidx.media3.datasource.HttpDataSource.InvalidResponseCodeException).responseCode in 500..504

                if (isTransientServerJitter && consecutiveServerErrorRetries < 3) {

                    consecutiveServerErrorRetries++

                    val code = (error.cause as androidx.media3.datasource.HttpDataSource.InvalidResponseCodeException).responseCode

                    android.util.Log.w("PlayerEngine", "Transient HTTP 5xx error ($code) on ${channel.name}! Retrying live edge ($consecutiveServerErrorRetries/3)...")

                    hasPlaybackStartedForCurrentChannel = false

                    consecutiveStarvationTicks = 0

                    player.seekToDefaultPosition()

                    player.prepare()

                    player.play()

                    return

                }



                // Fast-fail immediately when the device has no active internet connection
                // instead of wasting 15-25s cycling through 6-8 mirrors and blaming the channel.
                if (!com.naksh.liteiptv.data.NetworkConfig.hasActiveInternet(context)) {
                    android.util.Log.w("PlayerEngine", "Device has no active internet connection — skipping failover cascade for ${channel.name}")
                    onStreamFailed?.invoke(channel, error)
                    onStreamUnrecoverable?.invoke(channel, error)
                    return
                }

                // Check 2: Multi-stage failover cascade

                advanceToNextFailoverStage(channel, error)

            }

        })



        // 7. Wire DVR live recording progress ticker to UI listener (owner-safe for singleton DvrManager)
        dvrProgressCb = { rec, elapsedSeconds ->
            onDvrStateChanged?.invoke(true, elapsedSeconds, rec.getRemainingTtlSeconds())
        }
        dvrManager.onRecordingProgress = dvrProgressCb



        // 8. Head-of-Line Watchdog Decommissioned:
        // Native ExoPlayer AdaptiveStreamLoadControl & 8s socket timeout manage playback buffering.
        // False-positive artificial starvation kills eliminated; streams buffer naturally.
        watchdogRunnable = object : Runnable {
            override fun run() {
                val ch = currentChannel
                if (ch != null && !isPlayingRecording && hasPlaybackStartedForCurrentChannel) {
                    val bufferedPos = player.bufferedPosition
                    val currentPos = player.currentPosition
                    val remainingBufferMs = maxOf(0L, bufferedPos - currentPos)
                    if (player.playbackState == Player.STATE_BUFFERING && remainingBufferMs < 300L) {
                        consecutiveStarvationTicks++
                        if (consecutiveStarvationTicks >= 20) { // 10s freeze
                            consecutiveStarvationTicks = 0
                            if (consecutiveWatchdogResyncs < 2) {
                                consecutiveWatchdogResyncs++
                                android.util.Log.w("PlayerEngine", "Mid-stream stall on ${ch.name}! Re-syncing live edge ($consecutiveWatchdogResyncs/2)...")
                                player.seekToDefaultPosition()
                                player.prepare()
                                player.play()
                            } else {
                                android.util.Log.w("PlayerEngine", "Watchdog stall persisted on ${ch.name}! Advancing failover...")
                                val stallErr = androidx.media3.common.PlaybackException(
                                    "Sustained playback stall",
                                    null,
                                    androidx.media3.common.PlaybackException.ERROR_CODE_TIMEOUT
                                )
                                advanceToNextFailoverStage(ch, stallErr)
                            }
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
    }



    private fun buildFailoverStages(channel: Channel, forceProxy: Boolean): List<HealingStage> {
        return buildFailoverStagesFor(
            channel = channel,
            mode = proxyShieldMode,
            forceProxy = forceProxy,
            workerBaseUrl = workerBaseUrl
        )
    }



    private fun createMediaItem(url: String, sessionId: Long = currentSessionId, channelId: Int = currentChannel?.id ?: 0): MediaItem {

        val builder = MediaItem.Builder()

            .setMediaId("$sessionId:$channelId")

            .setUri(url)



        val cleanUrl = url.lowercase().substringBefore("?")

        if (cleanUrl.contains(".m3u8") || cleanUrl.contains("playouts.now.amagi.tv") || cleanUrl.contains("stvp-") || cleanUrl.contains("jmp2.uk")) {

            builder.setMimeType(androidx.media3.common.MimeTypes.APPLICATION_M3U8)

        } else if (cleanUrl.endsWith(".ts") || cleanUrl.contains(":2122") || cleanUrl.contains("/play/a0")) {

            builder.setMimeType(androidx.media3.common.MimeTypes.VIDEO_MP2T)

        }

        // Note: For raw IP streams without extension (e.g. :2122/play/a01k), omit setMimeType

        // to allow Media3's default content-type sniffer to identify raw MPEG-TS or TS streams.

        // Safe live edge cushion prevents ERROR_CODE_BEHIND_LIVE_WINDOW (1002) resets on live HLS/TS.
        // Never attach to local file:// DVR recordings or timeshift VOD playlists.
        if (url.startsWith("http", ignoreCase = true)) {
            val isUnstableTier = adaptiveLoadControl.currentTier == StreamTier.RAW_JUGAAD ||
                adaptiveLoadControl.currentTier == StreamTier.DTH_SATELLITE
            val liveConfig = MediaItem.LiveConfiguration.Builder()
                .setTargetOffsetMs(if (isUnstableTier) 9_000L else 5_000L)
                .setMinOffsetMs(if (isUnstableTier) 3_000L else 1_500L)
                .setMaxOffsetMs(if (isUnstableTier) 32_000L else 28_000L)
                .setMinPlaybackSpeed(0.97f)
                .setMaxPlaybackSpeed(1.03f)
                .build()
            builder.setLiveConfiguration(liveConfig)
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



    private fun encodeUrlSafe(url: String): String {

        return try {

            java.net.URLEncoder.encode(url, "UTF-8")

        } catch (_: Exception) {

            url

        }

    }



    fun isUsingProxy(): Boolean = isCurrentlyProxied



    fun getCurrentChannel(): Channel? = currentChannel



    fun getActiveStreamTier(): StreamTier = adaptiveLoadControl.currentTier



    fun getCurrentStage(): HealingStage? {

        return if (currentStageIndex in failoverStages.indices) failoverStages[currentStageIndex] else null

    }



    private fun advanceToNextFailoverStage(channel: Channel, error: androidx.media3.common.PlaybackException) {

        val httpRespCode = (error.cause as? androidx.media3.datasource.HttpDataSource.InvalidResponseCodeException)?.responseCode
        val isHardDead = error.errorCode == androidx.media3.common.PlaybackException.ERROR_CODE_IO_FILE_NOT_FOUND ||
            httpRespCode == 404 ||
            httpRespCode == 410 ||
            httpRespCode in 500..504 ||
            error.cause is java.net.ConnectException ||
            error.cause is java.net.SocketTimeoutException



        if (isHardDead) {

            // P0-STREAM-FASTTRACK: Skip redundant direct attempts and jump immediately to Edge Shield or Backup Mirror

            val primaryTrimmed = channel.streamUrl.trim()

            val firstAltIdx = failoverStages.indexOfFirst {

                (it.isProxied || it.url != primaryTrimmed) && !it.url.equals(primaryTrimmed)

            }

            if (firstAltIdx != -1 && firstAltIdx > currentStageIndex) {

                android.util.Log.w("PlayerEngine", "Stream returned failure (${error.message})! Fast-tracking to alternate stage ${firstAltIdx + 1}")

                currentStageIndex = firstAltIdx

            } else {

                currentStageIndex++

            }

        } else {

            currentStageIndex++

        }



        if (currentStageIndex < failoverStages.size) {

            val nextStage = failoverStages[currentStageIndex]

            isCurrentlyProxied = nextStage.isProxied

            val stageTier = if (nextStage.isProxied || !nextStage.url.equals(channel.streamUrl.trim(), ignoreCase = true)) {
                StreamTier.resolve(nextStage.url)
            } else {
                StreamTier.resolveForChannel(channel)
            }

            adaptiveLoadControl.currentTier = stageTier

            android.util.Log.i("PlayerEngine", "Failing over #${channel.id} to stage ${nextStage.stageNumber}/${nextStage.totalStages}: ${nextStage.url.substringBefore('?')} (proxied=${nextStage.isProxied})")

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
            player.seekToDefaultPosition()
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

        val wasLocalOrTimeshift = isPlayingRecording || isTimeshiftingMode || timeshiftRecorder.isCapturing.get()

        isPlayingRecording = false

        activeRecording = null

        dvrManager.activePlaybackRecordingId = null

        watchdogHandler.removeCallbacks(resetServerErrorRetriesRunnable)
        consecutiveLiveWindowRetries = 0
        consecutiveWatchdogResyncs = 0

        currentSessionId++

        val sessionId = currentSessionId

        userSelectedAudioTrack = false

        userSelectedSubtitleTrack = false

        // Set preferred audio language upfront so ExoPlayer picks the right rendition on the
        // first manifest parse (avoids discarding buffered audio & re-fetching mid-startup!).
        val isHindiTarget = channel.language.equals("hin", ignoreCase = true) ||
            channel.target_lang.equals("Hindi", ignoreCase = true)
        val chLang = channel.language?.trim()?.lowercase().orEmpty()
        val preferredAudioLangs = when {
            channel.id == 506 && isHindiTarget -> arrayOf("en", "eng")
            channel.id == 480 && isHindiTarget -> arrayOf("en", "eng")
            channel.id == 506 -> arrayOf("hi", "hin")
            channel.id == 480 -> arrayOf("te", "tel")
            isHindiTarget -> arrayOf("hin", "hi", "eng", "en")
            chLang.isNotBlank() && chLang != "eng" && chLang != "en" -> arrayOf(chLang, "eng", "en")
            else -> arrayOf("eng", "en", "hin", "hi")
        }

        (player.trackSelector as? DefaultTrackSelector)?.let { ts ->
            ts.parameters = ts.buildUponParameters()
                .setExceedVideoConstraintsIfNecessary(false)
                .clearOverridesOfType(androidx.media3.common.C.TRACK_TYPE_AUDIO)
                .clearOverridesOfType(androidx.media3.common.C.TRACK_TYPE_TEXT)
                .setPreferredAudioLanguages(*preferredAudioLangs)
                .setPreferredTextLanguage(if (channel.isSubtitled) "en" else null)
                .build()
        }



        // P0-MED-03: Stop zombie timeshift capture if running

        if (isTimeshiftingMode || timeshiftRecorder.isCapturing.get()) {

            isTimeshiftingMode = false

            timeshiftRecorder.stopCapture()

            timeshiftRecorder.clearStorage()

            onTimeshiftOffsetChanged?.invoke(0L, false)

        }



        // Warm decoder reuse: skip stop()/clearMediaItems() on live->live zaps so MediaCodec
        // hardware decoders stay warm instead of tearing down & reallocating (+400-1200ms).
        if (wasLocalOrTimeshift || player.playbackState == Player.STATE_IDLE) {
            player.stop()
            player.clearMediaItems()
        }



        currentChannel = channel

        val streamTier = StreamTier.resolveForChannel(channel)

        adaptiveLoadControl.currentTier = streamTier

        android.util.Log.i(

            "PlayerEngine",

            "playChannel: #${channel.id} ${channel.name} -> Tier: ${streamTier.tierLabel} (${streamTier.name}) [Buffer: ${streamTier.minBufferMs}-${streamTier.maxBufferMs}ms, Start: ${streamTier.startBufferMs}ms, Watchdog: Decommissioned, ProxyAllowed: ${streamTier.allowProxyShield}]"

        )



        failoverStages = buildFailoverStages(channel, forceProxy)
        currentStageIndex = 0
        hasPlaybackStartedForCurrentChannel = false
        consecutiveStarvationTicks = 0
        consecutiveServerErrorRetries = 0



        val firstStage = failoverStages.firstOrNull() ?: run {

            onStreamFailed?.invoke(channel, androidx.media3.common.PlaybackException("No valid stream URLs", null, androidx.media3.common.PlaybackException.ERROR_CODE_IO_UNSPECIFIED))

            return

        }



        android.util.Log.i("PlayerEngine", "playChannel: #${channel.id} ${channel.name} -> ${firstStage.url.substringBefore('?')} (proxied=${firstStage.isProxied})")

        isCurrentlyProxied = firstStage.isProxied

        onHealingProgress?.invoke(channel, firstStage.description, 1, failoverStages.size)



        if (firstStage.isProxied) {

            onProxyFallbackActivated?.invoke(channel, firstStage.url)

        }



        val mediaItem = createMediaItem(firstStage.url, sessionId, channel.id)

        player.setMediaItem(mediaItem, /* resetPosition = */ true)

        player.prepare()

        player.play()

        watchdogHandler.removeCallbacks(watchdogRunnable)
        watchdogHandler.postDelayed(watchdogRunnable, 500L)

    }



    fun getAudioTracks(): List<com.naksh.liteiptv.model.TrackItem> {

        val rawList = mutableListOf<com.naksh.liteiptv.model.TrackItem>()

        val currentTracks = player.currentTracks



        for (group in currentTracks.groups) {

            if (group.type == androidx.media3.common.C.TRACK_TYPE_AUDIO) {

                val groupId = group.mediaTrackGroup.id.lowercase()

                for (i in 0 until group.length) {

                    val format = group.getTrackFormat(i)

                    val rawLangCode = format.language?.trim()?.lowercase() ?: ""



                    // Layer 1.8: Dynamic Audio Track Normalization (Generic Edge SSoT & Transponder Normalization)
                    val isSingleAudioFeed = currentTracks.groups.count { it.type == androidx.media3.common.C.TRACK_TYPE_AUDIO } <= 1 && currentChannel?.isSubtitled != true
                    val (normalizedLangCode, cleanTitle) = when {
                        // Broadpeak Inverted Transponder PID Normalization (ADR 012 / ADR 021)
                        // #506 Travelxp HD: upstream manifest 'hi' is English, 'en' is authentic Hindi
                        currentChannel?.id == 506 && rawLangCode == "en" -> Pair("hi", "Hindi (Original)")
                        currentChannel?.id == 506 && rawLangCode == "hi" -> Pair("eng", "English")
                        // #480 Sony BBC Earth HD: upstream manifest 'en' is Hindi, 'te' is English, 'hi' is Tamil, 'ta' is Telugu
                        currentChannel?.id == 480 && rawLangCode == "en" -> Pair("hi", "Hindi (Original)")
                        currentChannel?.id == 480 && rawLangCode == "te" -> Pair("eng", "English")
                        currentChannel?.id == 480 && rawLangCode == "hi" -> Pair("ta", "Tamil")
                        currentChannel?.id == 480 && rawLangCode == "ta" -> Pair("te", "Telugu")
                        isSingleAudioFeed && (currentChannel?.language == "hin" || currentChannel?.target_lang.equals("Hindi", ignoreCase = true)) -> {
                            Pair("hi", "Hindi")
                        }
                        isSingleAudioFeed && (currentChannel?.language == "eng" || currentChannel?.target_lang.equals("English", ignoreCase = true)) -> {
                            Pair("eng", "English")
                        }
                        rawLangCode.isBlank() || rawLangCode == "und" -> {
                            val chLang = currentChannel?.language?.lowercase() ?: ""
                            val chTarget = currentChannel?.target_lang ?: ""
                            if (chLang == "hin" || chTarget.equals("Hindi", ignoreCase = true)) {
                                Pair("hi", "Hindi")
                            } else if (chLang == "eng" || chTarget.equals("English", ignoreCase = true)) {
                                Pair("eng", "English")
                            } else if (chTarget.isNotBlank()) {
                                Pair(chLang, chTarget)
                            } else {
                                Pair(rawLangCode, null)
                            }
                        }
                        else -> Pair(rawLangCode, null)
                    }

                    val langName = if (cleanTitle != null) {
                        cleanTitle
                    } else if (normalizedLangCode.isNotBlank()) {
                        when (normalizedLangCode.lowercase()) {
                            "hi", "hin" -> "Hindi"
                            "en", "eng" -> "English"
                            "ta", "tam" -> "Tamil"
                            "te", "tel" -> "Telugu"
                            "ja", "jpn" -> "Japanese"
                            "es", "spa" -> "Spanish"
                            else -> try {
                                java.util.Locale(normalizedLangCode).displayLanguage.replaceFirstChar { it.uppercase() }
                            } catch (e: Exception) {
                                normalizedLangCode.uppercase()
                            }
                        }
                    } else {
                        format.label ?: "Track ${i + 1}"
                    }



                    val title = if (cleanTitle != null) {

                        cleanTitle

                    } else if (format.label != null && format.label != langName) {

                        "$langName (${format.label})"

                    } else {

                        langName

                    }



                    // Score quality: Give high score to HD/98k groups; penalize low-res thumbnail groups (e.g. 33kbps or group-id containing "33", "low", "180")

                    val isLowQualityGroup = groupId.contains("33") || groupId.contains("low") || groupId.contains("180")

                    val bitrateScore = if (format.bitrate > 0) format.bitrate else if (isLowQualityGroup) 32000 else 96000



                    rawList.add(

                        com.naksh.liteiptv.model.TrackItem(

                            id = "audio_${group.mediaTrackGroup.id}_$i",

                            title = title,

                            trackGroup = group.mediaTrackGroup,

                            trackIndex = i,

                            isSelected = group.isTrackSelected(i),

                            language = normalizedLangCode.ifBlank { null },

                            bitrate = bitrateScore

                        )

                    )

                }

            }

        }



        // Deduplicate: Group by language (or title) and keep the highest bitrate track
        val highestQualityByLang = mutableMapOf<String, com.naksh.liteiptv.model.TrackItem>()
        val selectedLanguages = mutableSetOf<String>()

        for (track in rawList) {
            val key = track.language ?: track.title.lowercase()
            if (track.isSelected) {
                selectedLanguages.add(key)
            }
            val existing = highestQualityByLang[key]
            if (existing == null || track.bitrate > existing.bitrate) {
                highestQualityByLang[key] = track
            }
        }

        val deduplicated = highestQualityByLang.values.map { track ->
            val key = track.language ?: track.title.lowercase()
            track.copy(isSelected = selectedLanguages.contains(key))
        }.sortedWith(
            compareByDescending<com.naksh.liteiptv.model.TrackItem> { it.isSelected }
                .thenByDescending { it.bitrate }
        )

        return deduplicated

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

                isSelected = isSubtitleDisabled,

                language = null

            )

        )



        val rawList = mutableListOf<com.naksh.liteiptv.model.TrackItem>()

        val currentTracks = player.currentTracks

        for (group in currentTracks.groups) {

            if (group.type == androidx.media3.common.C.TRACK_TYPE_TEXT) {

                for (i in 0 until group.length) {

                    val format = group.getTrackFormat(i)

                    val langCode = format.language?.trim()?.lowercase() ?: ""

                    val langName = if (langCode.isNotBlank()) {

                        try {

                            java.util.Locale(langCode).displayLanguage.replaceFirstChar { it.uppercase() }

                        } catch (e: Exception) {

                            langCode.uppercase()

                        }

                    } else {

                        format.label ?: "Subtitle ${i + 1}"

                    }



                    rawList.add(

                        com.naksh.liteiptv.model.TrackItem(

                            id = "sub_${group.mediaTrackGroup.id}_$i",

                            title = langName,

                            trackGroup = group.mediaTrackGroup,

                            trackIndex = i,

                            isSelected = !isSubtitleDisabled && group.isTrackSelected(i),

                            language = langCode.ifBlank { null }

                        )

                    )

                }

            }

        }



        val seenKeys = mutableSetOf<String>()

        rawList.filter { it.isSelected }.forEach { track ->

            val key = track.language ?: track.title.lowercase()

            if (seenKeys.add(key)) {

                list.add(track)

            }

        }

        rawList.filter { !it.isSelected }.forEach { track ->

            val key = track.language ?: track.title.lowercase()

            if (seenKeys.add(key)) {

                list.add(track)

            }

        }

        return list

    }



    fun selectAudioTrack(trackItem: com.naksh.liteiptv.model.TrackItem) {

        userSelectedAudioTrack = true

        player.videoScalingMode = androidx.media3.common.C.VIDEO_SCALING_MODE_SCALE_TO_FIT

        val tg = trackItem.trackGroup ?: return

        val override = androidx.media3.common.TrackSelectionOverride(tg, trackItem.trackIndex)

        val rawFormat = try { tg.getFormat(trackItem.trackIndex) } catch (e: Exception) { null }

        val builder = player.trackSelectionParameters

            .buildUpon()

            .clearOverridesOfType(androidx.media3.common.C.TRACK_TYPE_AUDIO)

            .setOverrideForType(override)



        // Do not poison global preferredAudioLanguage with inverted transponder PID tags (#480/#506)
        val chId = currentChannel?.id
        val rawLang = rawFormat?.language
        if (!rawLang.isNullOrBlank() && chId != 480 && chId != 506) {
            builder.setPreferredAudioLanguage(rawLang)
        }

        player.trackSelectionParameters = builder.build()

        android.util.Log.i("PlayerEngine", "User manually selected audio track: ${trackItem.title} in group ${tg.id} (index ${trackItem.trackIndex}, rawLang=${rawFormat?.language})")

    }



    fun selectSubtitleTrack(
        trackItem: com.naksh.liteiptv.model.TrackItem,
        markUserPreference: Boolean = true
    ) {

        if (markUserPreference) {
            userSelectedSubtitleTrack = true
        }

        if (trackItem.trackGroup == null || trackItem.trackIndex == -1) {

            // Disable subtitles

            player.trackSelectionParameters = player.trackSelectionParameters

                .buildUpon()

                .setTrackTypeDisabled(androidx.media3.common.C.TRACK_TYPE_TEXT, true)

                .clearOverridesOfType(androidx.media3.common.C.TRACK_TYPE_TEXT)

                .build()

            android.util.Log.i("PlayerEngine", "User manually disabled subtitles")

        } else {

            val lang = trackItem.language

            if (!lang.isNullOrBlank()) {

                player.trackSelectionParameters = player.trackSelectionParameters

                    .buildUpon()

                    .setTrackTypeDisabled(androidx.media3.common.C.TRACK_TYPE_TEXT, false)

                    .clearOverridesOfType(androidx.media3.common.C.TRACK_TYPE_TEXT)

                    .setPreferredTextLanguage(lang)

                    .build()

                android.util.Log.i("PlayerEngine", "User manually selected subtitle language: $lang (${trackItem.title})")

            } else {

                val override = androidx.media3.common.TrackSelectionOverride(trackItem.trackGroup, trackItem.trackIndex)

                player.trackSelectionParameters = player.trackSelectionParameters

                    .buildUpon()

                    .setTrackTypeDisabled(androidx.media3.common.C.TRACK_TYPE_TEXT, false)

                    .clearOverridesOfType(androidx.media3.common.C.TRACK_TYPE_TEXT)

                    .setOverrideForType(override)

                    .build()

                android.util.Log.i("PlayerEngine", "User manually selected subtitle track override: ${trackItem.title}")

            }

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

        if (userSelectedSubtitleTrack) return

        val subTracks = getSubtitleTracks().filter { it.trackIndex != -1 }

        val englishSub = subTracks.find {

            it.title.contains("eng", ignoreCase = true) ||

            it.title.contains("english", ignoreCase = true)

        } ?: subTracks.firstOrNull()



        if (englishSub != null && englishSub.trackGroup != null && !englishSub.isSelected) {

            val override = androidx.media3.common.TrackSelectionOverride(englishSub.trackGroup, englishSub.trackIndex)

            player.trackSelectionParameters = player.trackSelectionParameters

                .buildUpon()

                .setTrackTypeDisabled(androidx.media3.common.C.TRACK_TYPE_TEXT, false)

                .clearOverridesOfType(androidx.media3.common.C.TRACK_TYPE_TEXT)

                .setOverrideForType(override)

                .build()

        }

    }



    fun autoSelectAudioTrackForChannel(channel: Channel) {

        if (userSelectedAudioTrack) return

        val audioTracks = getAudioTracks()

        if (audioTracks.size <= 1) return



        val isHindiTarget = channel.language == "hin" || channel.target_lang?.equals("Hindi", ignoreCase = true) == true

        if (isHindiTarget) {

            val hindiTrack = audioTracks.find {

                it.language?.startsWith("hi", ignoreCase = true) == true ||

                it.title.contains("hin", ignoreCase = true) ||

                it.title.contains("hindi", ignoreCase = true)

            }

            if (hindiTrack != null && !hindiTrack.isSelected) {

                android.util.Log.i("PlayerEngine", "Auto-locking audio track to Hindi: ${hindiTrack.title} for ${channel.name}")

                selectAudioTrack(hindiTrack)

                // Keep manual override flag false so this is treated as auto-default, not user lock

                userSelectedAudioTrack = false

            }

        }

    }



    // --- Live TV Timeshifting & DVR Recording Engine ---



    fun pausePlayback() {
        pauseTimestampMs = System.currentTimeMillis()
        // Measure exact offset behind live edge BEFORE pausing so TimeshiftRecorder anchors on the SAME frame!
        val liveOffsetMs = try {
            val raw = player.currentLiveOffset
            if (raw != androidx.media3.common.C.TIME_UNSET && raw >= 0L) raw else 15_000L
        } catch (_: Exception) {
            15_000L
        }
        player.pause()
        // Automatically start rolling 15-min encrypted timeshift capture anchored right at this frame
        // (zero manual Record tap required; auto-cleaned on LIVE / channel switch / exit).
        if (!isPlayingRecording && !isTimeshiftingMode) {
            val activeUrl = player.currentMediaItem?.localConfiguration?.uri?.toString()
                ?.takeIf { it.startsWith("http") }
                ?: currentChannel?.streamUrl
            if (!activeUrl.isNullOrBlank() && activeUrl.startsWith("http")) {
                timeshiftRecorder.startCapture(activeUrl, pauseLiveOffsetMs = liveOffsetMs)
            }
        }
    }

    fun pauseWithTimeshift() {
        pausePlayback()
    }

    fun resumePlayback() {
        if (isPlayingRecording) {
            player.play()
            return
        }

        // If already playing from local encrypted timeshift buffer, just unpause in-place!
        if (isTimeshiftingMode) {
            player.play()
            onTimeshiftOffsetChanged?.invoke(getBehindLiveOffsetSeconds(), true)
            return
        }

        val pausedDurationMs = System.currentTimeMillis() - pauseTimestampMs
        if (pausedDurationMs <= 15_000L) {
            // Short pause (<= 15s): resume ExoPlayer's exact paused RAM frame with 0ms reload/jump!
            timeshiftRecorder.stopCapture()
            timeshiftRecorder.clearStorage()
            player.play()
            onTimeshiftOffsetChanged?.invoke(0L, false)
            return
        }

        // Extended pause (> 15s): seamlessly switch to anchored local encrypted buffer at EXACT paused offset!
        if (timeshiftRecorder.hasPlayableBuffer()) {
            try {
                isTimeshiftingMode = true
                timeshiftRecorder.isPlaybackActive = true
                currentSessionId = System.currentTimeMillis()
                val seekOffsetMs = timeshiftRecorder.resumeSeekOffsetMs.coerceAtLeast(0L)
                val mediaItem = MediaItem.Builder()
                    .setUri(android.net.Uri.fromFile(timeshiftRecorder.playlistFile))
                    .setMediaId("$currentSessionId:timeshift_${currentChannel?.id ?: 0}")
                    .setMimeType(androidx.media3.common.MimeTypes.APPLICATION_M3U8)
                    .build()
                (player.trackSelector as? DefaultTrackSelector)?.let { ts ->
                    ts.parameters = ts.buildUponParameters()
                        .setExceedVideoConstraintsIfNecessary(true)
                        .build()
                }
                player.setMediaItem(mediaItem, seekOffsetMs)
                player.prepare()
                player.play()
                val offset = getBehindLiveOffsetSeconds().coerceAtLeast((pausedDurationMs / 1000L).coerceAtLeast(1L))
                onTimeshiftOffsetChanged?.invoke(offset, true)
                return
            } catch (e: Exception) {
                android.util.Log.w("PlayerEngine", "Timeshift resume fallback to live: ${e.message}")
            }
        }

        // Fallback if stream didn't support HLS segment capture (e.g., raw TS or zero segments yet)
        jumpToLive()
    }



    fun resumeWithTimeshift() {

        resumePlayback()

    }



    fun jumpToLive() {
        if (isPlayingRecording) {
            returnToLiveStream()
            return
        }
        val wasCapturing = timeshiftRecorder.isCapturing.get() || isTimeshiftingMode
        isTimeshiftingMode = false
        if (wasCapturing) {
            timeshiftRecorder.stopCapture()
            timeshiftRecorder.clearStorage()
        }
        onTimeshiftOffsetChanged?.invoke(0L, false)
        val ch = currentChannel
        if (wasCapturing && ch != null) {
            playChannel(ch)
        } else {
            player.seekToDefaultPosition()
            player.play()
        }
    }



    fun playRecording(recording: com.naksh.liteiptv.player.timeshift.DvrRecording) {
        val playlistFile = java.io.File(recording.directoryPath, "playlist.m3u8")
        if (!playlistFile.exists()) {
            throw java.io.FileNotFoundException("Recording playlist not found: ${playlistFile.absolutePath}")
        }

        // Guarantee VOD media playlist(s) terminate with #EXT-X-ENDLIST without corrupting local master playlists
        val dir = java.io.File(recording.directoryPath)
        val playlistContent = playlistFile.readText(Charsets.UTF_8).trim()
        if (playlistContent.contains("#EXT-X-STREAM-INF")) {
            listOf("video.m3u8", "audio.m3u8").forEach { name ->
                val f = java.io.File(dir, name)
                if (f.exists()) {
                    val txt = f.readText(Charsets.UTF_8).trim()
                    if (!txt.contains("#EXT-X-ENDLIST")) f.writeText("$txt\n#EXT-X-ENDLIST\n", Charsets.UTF_8)
                }
            }
        } else if (!playlistContent.contains("#EXT-X-ENDLIST")) {
            playlistFile.writeText("$playlistContent\n#EXT-X-ENDLIST\n", Charsets.UTF_8)
        }

        if (timeshiftRecorder.isCapturing.get()) {

            timeshiftRecorder.stopCapture()

            timeshiftRecorder.clearStorage()

        }



        isPlayingRecording = true

        isTimeshiftingMode = false

        activeRecording = recording

        dvrManager.activePlaybackRecordingId = recording.id



        currentSessionId = System.currentTimeMillis()

        val mediaItem = MediaItem.Builder()

            .setUri(android.net.Uri.fromFile(playlistFile))

            .setMediaId("$currentSessionId:dvr:${recording.id}")

            .setMimeType(androidx.media3.common.MimeTypes.APPLICATION_M3U8)

            .build()



        (player.trackSelector as? DefaultTrackSelector)?.let { ts ->
            ts.parameters = ts.buildUponParameters()
                .setExceedVideoConstraintsIfNecessary(true)
                .build()
        }
        player.setMediaItem(mediaItem)

        player.prepare()

        player.play()

    }



    fun returnToLiveStream() {

        isPlayingRecording = false

        activeRecording = null

        dvrManager.activePlaybackRecordingId = null

        val channel = currentChannel ?: return

        playChannel(channel)

    }



    fun startDvrRecording(showTitle: String? = null, retentionMode: String = com.naksh.liteiptv.player.timeshift.DvrRecording.RETENTION_WATCH_LATER): com.naksh.liteiptv.player.timeshift.DvrRecording? {

        val ch = currentChannel ?: return null

        val resolvedUrl = getCurrentStage()?.url ?: ch.streamUrl

        val rec = dvrManager.startRecording(ch, overrideStreamUrl = resolvedUrl, showTitle = showTitle, retentionMode = retentionMode)

        onDvrStateChanged?.invoke(true, 0L, rec.getRemainingTtlSeconds())

        return rec

    }



    fun stopDvrRecording(): com.naksh.liteiptv.player.timeshift.DvrRecording? {

        val rec = dvrManager.stopRecording()

        onDvrStateChanged?.invoke(false, 0L, 0L)

        return rec

    }



    fun setDspMode(mode: AudioDspMaster.DspMode) {
        audioDspMaster.mode = mode
    }

    /**
     * Applies a cellular/metered-network resolution cap (e.g. 480 / 720 / 1080)
     * while keeping full HD on Wi-Fi. Streams remain 100% direct from channels!
     */
    fun applyVideoQualityCap(maxHeight: Int, meteredOnly: Boolean = true) {
        savedDataSaverHeight = maxHeight
        val ts = player.trackSelector as? DefaultTrackSelector ?: return
        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? android.net.ConnectivityManager
        val isMetered = cm?.isActiveNetworkMetered == true
        val effectiveHeight = if (maxHeight > 0 && (!meteredOnly || isMetered)) {
            maxHeight
        } else {
            maxVideoHeight
        }
        val effectiveWidth = when (effectiveHeight) {
            480 -> 854
            720 -> 1280
            else -> maxVideoWidth
        }
        ts.setParameters(
            ts.buildUponParameters()
                .setMaxVideoSize(effectiveWidth, effectiveHeight)
                .setExceedVideoConstraintsIfNecessary(false)
        )
    }

    /** Disables video track rendering so only audio streams & plays (saves ~90% battery/data). */
    fun setAudioOnlyMode(enabled: Boolean) {
        isAudioOnlyMode = enabled
        val ts = player.trackSelector as? DefaultTrackSelector ?: return
        ts.setParameters(
            ts.buildUponParameters()
                .setTrackTypeDisabled(androidx.media3.common.C.TRACK_TYPE_VIDEO, enabled)
        )
    }

    fun isOnMeteredNetwork(): Boolean {
        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? android.net.ConnectivityManager
        return cm?.isActiveNetworkMetered == true
    }

    fun getBehindLiveOffsetSeconds(): Long {
        if (!isTimeshiftingMode) return 0L
        val bufferedSec = timeshiftRecorder.getTotalBufferedDuration()
        val currentPosSec = player.currentPosition.coerceAtLeast(0L) / 1000.0
        val rawBehind = bufferedSec - currentPosSec
        return rawBehind.coerceAtLeast(1.0).toLong()
    }



    fun pauseWatchdog() {
        watchdogHandler.removeCallbacks(watchdogRunnable)
    }

    fun resumeWatchdog() {
        watchdogHandler.removeCallbacks(watchdogRunnable)
        if (currentChannel != null && !isPlayingRecording) {
            watchdogHandler.postDelayed(watchdogRunnable, 1000L)
        }
    }

    // Apply saved DSP mode immediately on init
    init {
        audioDspMaster.mode = AudioDspMaster.DspMode.fromKey(
            com.naksh.liteiptv.data.NetworkConfig.getAudioDspMode(context)
        )
    }

    fun release() {
        try {
            watchdogHandler.removeCallbacks(watchdogRunnable)
            timeshiftRecorder.release()
            dvrManager.activePlaybackRecordingId = null
            if (dvrManager.onRecordingProgress === dvrProgressCb) {
                dvrManager.onRecordingProgress = null
            }
            dvrProgressCb = null
            if (ownsDvrManager) {
                dvrManager.release()
            }
            audioDspMaster.release()
        } catch (_: Exception) {}
        onProxyFallbackActivated = null
        onHealingProgress = null
        onStreamPlaybackReady = null
        onStreamFailed = null
        onStreamUnrecoverable = null
        onRecordingPlaybackEnded = null
        onTimeshiftOffsetChanged = null
        onDvrStateChanged = null
        player.release()
    }

    companion object {
        fun buildProxyUrl(rawUrl: String, workerBaseUrl: String, country: String?): String {
            val base = workerBaseUrl.trimEnd('/')
            val encoded = java.net.URLEncoder.encode(rawUrl, "UTF-8")
            val c = country?.takeIf { it.isNotBlank() } ?: "IN"
            return "$base/v1/proxy?url=$encoded&country=$c"
        }

        fun buildFailoverStagesFor(
            channel: Channel,
            mode: ProxyShieldMode,
            forceProxy: Boolean = false,
            workerBaseUrl: String = com.naksh.liteiptv.data.NetworkConfig.DEFAULT_WORKER_URL
        ): List<HealingStage> {
            val stages = mutableListOf<HealingStage>()
            val primaryUrl = channel.streamUrl.trim()
            if (primaryUrl.isBlank()) return emptyList()

            val primaryTier = StreamTier.resolveForChannel(channel)
            val cleanBackups = channel.backupUrls
                .map { it.trim() }
                .filter { it.isNotBlank() && it != primaryUrl }
                .distinct()

            val hasWorker = workerBaseUrl.isNotBlank()
            val shouldForceProxy = forceProxy || mode == ProxyShieldMode.FORCE_PROXY

            if (shouldForceProxy && hasWorker) {
                stages.add(
                    HealingStage(
                        url = buildProxyUrl(primaryUrl, workerBaseUrl, channel.country),
                        isProxied = true,
                        description = "Connecting via Edge Proxy (${channel.name})...",
                        stageNumber = 0,
                        totalStages = 0
                    )
                )
                cleanBackups.forEachIndexed { idx, bUrl ->
                    stages.add(
                        HealingStage(
                            url = buildProxyUrl(bUrl, workerBaseUrl, channel.country),
                            isProxied = true,
                            description = "Proxy backup mirror ${idx + 1} for ${channel.name}...",
                            stageNumber = 0,
                            totalStages = 0
                        )
                    )
                }
                // Last-resort direct fallback if worker is unreachable
                stages.add(
                    HealingStage(
                        url = primaryUrl,
                        isProxied = false,
                        description = "Direct fallback for ${channel.name}...",
                        stageNumber = 0,
                        totalStages = 0
                    )
                )
            } else {
                stages.add(
                    HealingStage(
                        url = primaryUrl,
                        isProxied = false,
                        description = "Connecting to ${channel.name} (${primaryTier.tierLabel})...",
                        stageNumber = 0,
                        totalStages = 0
                    )
                )
                cleanBackups.forEachIndexed { bIdx, bUrl ->
                    stages.add(
                        HealingStage(
                            url = bUrl,
                            isProxied = false,
                            description = "Switching to backup mirror ${bIdx + 1} for ${channel.name}...",
                            stageNumber = 0,
                            totalStages = 0
                        )
                    )
                }
                if (mode == ProxyShieldMode.AUTO && hasWorker) {
                    stages.add(
                        HealingStage(
                            url = buildProxyUrl(primaryUrl, workerBaseUrl, channel.country),
                            isProxied = true,
                            description = "Edge Proxy failover for ${channel.name}...",
                            stageNumber = 0,
                            totalStages = 0
                        )
                    )
                    cleanBackups.forEachIndexed { idx, bUrl ->
                        stages.add(
                            HealingStage(
                                url = buildProxyUrl(bUrl, workerBaseUrl, channel.country),
                                isProxied = true,
                                description = "Edge Proxy mirror ${idx + 1} for ${channel.name}...",
                                stageNumber = 0,
                                totalStages = 0
                            )
                        )
                    }
                }
            }

            val total = stages.size
            return stages.mapIndexed { idx, stage ->
                stage.copy(stageNumber = idx + 1, totalStages = total)
            }
        }
    }

}

