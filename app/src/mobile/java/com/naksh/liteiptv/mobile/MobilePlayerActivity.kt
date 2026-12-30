package com.naksh.liteiptv.mobile



import android.app.PictureInPictureParams

import android.content.Context

import android.content.res.Configuration

import android.os.Build

import android.os.Bundle

import android.os.Handler

import android.os.Looper

import android.util.Rational

import android.view.View

import android.view.WindowInsets

import android.view.WindowInsetsController

import android.view.WindowManager

import android.widget.Button

import android.widget.ImageButton

import android.widget.ImageView

import android.widget.LinearLayout

import android.widget.ProgressBar

import android.widget.TextView

import com.naksh.liteiptv.mobile.ui.AppleUi

import androidx.appcompat.app.AppCompatActivity

import androidx.lifecycle.lifecycleScope

import coil.load

import androidx.media3.common.PlaybackException

import androidx.media3.common.Player

import androidx.media3.ui.AspectRatioFrameLayout

import com.naksh.liteiptv.R

import com.naksh.liteiptv.data.ChannelRepository

import com.naksh.liteiptv.data.EpgRepository

import com.naksh.liteiptv.data.model.ChannelSchedule

import com.naksh.liteiptv.data.model.EpgShow

import com.naksh.liteiptv.model.Channel

import com.naksh.liteiptv.player.PlayerEngine

import kotlinx.coroutines.Dispatchers

import kotlinx.coroutines.Job

import kotlinx.coroutines.delay

import kotlinx.coroutines.isActive

import kotlinx.coroutines.launch

import kotlinx.coroutines.withContext



class MobilePlayerActivity : AppCompatActivity() {



    private lateinit var playerEngine: PlayerEngine

    private lateinit var repository: ChannelRepository

    private val epgRepository = EpgRepository()

    private var epgTickerJob: Job? = null

    private var activeSchedule: ChannelSchedule? = null



    private lateinit var tvSubtitleOverlay: TextView

    // Offline On-Device AI English Live Captions (sherpa-onnx 2.0.4: Zipformer Fast / Parakeet TDT v2 Accents)
    private lateinit var captionAudioProcessor: com.naksh.liteiptv.mobile.captions.CaptionAudioProcessor
    private lateinit var captionEngine: com.naksh.liteiptv.mobile.captions.CaptionEngine
    private var aiCaptionsActive = false
    private var aiCaptionMode = com.naksh.liteiptv.mobile.captions.CaptionMode.FAST



    private lateinit var playerView: CustomPlayerView

    private lateinit var gestureOverlay: GestureOverlayView

    private lateinit var bufferingProgress: ProgressBar

    private lateinit var playerTuningBackdrop: LinearLayout

    private lateinit var ivTuningLogo: ImageView

    private lateinit var tvTuningChannelName: TextView



    // Floating HUD

    private lateinit var topControlsHud: LinearLayout

    private lateinit var bottomControlsHud: LinearLayout

    private lateinit var ivPlayerChannelLogo: ImageView

    private lateinit var tvChannelName: TextView

    private lateinit var tvChannelCategory: TextView

    private lateinit var tvPlayerCurrentShow: TextView

    private lateinit var pbPlayerShowProgress: ProgressBar

    private lateinit var tvPlayerNextShow: TextView

    private lateinit var llChannelInfoContainer: LinearLayout



    private lateinit var btnMobileBack: ImageButton

    private lateinit var btnToggleOrientation: ImageButton

    private var isPortraitLocked: Boolean = false

    private lateinit var btnScreenLock: ImageButton

    private lateinit var llBottomLeftTools: LinearLayout

    private lateinit var llBottomRightTools: LinearLayout

    private lateinit var llPortraitToolsRow: LinearLayout

    private lateinit var btnUnlockScreen: LinearLayout

    private var isScreenLocked: Boolean = false

    private val unlockPillHideRunnable = Runnable { btnUnlockScreen.visibility = View.GONE }

    private lateinit var btnAspectRatio: ImageButton

    private lateinit var btnSubtitles: ImageButton

    private lateinit var btnAudioTracks: ImageButton

    private lateinit var btnPip: ImageButton

    private lateinit var btnFavorite: ImageButton

    private lateinit var btnSleepTimer: ImageButton

    private lateinit var favoritesManager: com.naksh.liteiptv.data.FavoritesManager

    private var sleepTimerMinutes: Int = 0
    private var sleepTimerLabel: String = ""
    private var sleepTimerJob: kotlinx.coroutines.Job? = null
    private var previousChannelId: Int = -1
    private var audioOnlyMode: Boolean = false
    private var audioOnlyActionCb: ((String) -> Unit)? = null
    private var autoCcActiveFromMute: Boolean = false
    private var autoCcEnabledEmbedded: Boolean = false
    private var autoCcEnabledAi: Boolean = false
    private var volumeObserver: android.database.ContentObserver? = null

    private lateinit var btnTvGuide: ImageButton

    private lateinit var btnChannelsDrawer: ImageButton



    private lateinit var btnPrevChannel: ImageButton

    private lateinit var btnPlayPause: ImageButton

    private lateinit var btnNextChannel: ImageButton



    // Timeshift & DVR HUD

    private lateinit var timeshiftHudRow: LinearLayout

    private lateinit var tvTimeshiftOffset: TextView

    private lateinit var btnGoLive: Button

    private lateinit var btnRecord: ImageButton

    private lateinit var dvrStatusPill: LinearLayout

    private lateinit var tvDvrStatusText: TextView



    // DVR Non-Blocking Saved Banner

    private lateinit var dvrSavedBanner: LinearLayout

    private lateinit var tvDvrSavedText: TextView

    private lateinit var btnDvrWatchNow: Button

    private lateinit var btnDvrOpenVault: Button

    private val dvrSavedBannerDismissRunnable = Runnable { dvrSavedBanner.visibility = View.GONE }



    // Live Play/Pause State

    private var isPausedByUser = false

    private var pauseStartEpoch = 0L

    private var sbTimeshiftScrubber: android.widget.SeekBar? = null
    private var isUserScrubbing = false
    private var sessionBudgetJob: Job? = null
    private var sessionAccumulatedMs: Long = 0L
    private var sessionResumedAtMs: Long = 0L



    private val timeshiftTrackerRunnable = object : Runnable {

        override fun run() {

            if (isPausedByUser) {
                val elapsedSec = (System.currentTimeMillis() - pauseStartEpoch) / 1000
                val min = elapsedSec / 60
                val sec = elapsedSec % 60
                timeshiftHudRow.visibility = View.VISIBLE
                tvTimeshiftOffset.text = String.format("PAUSED %02d:%02d", min, sec)
                sbTimeshiftScrubber?.visibility = View.GONE
                btnGoLive.visibility = View.VISIBLE
                btnGoLive.text = "LIVE"
            } else if (playerEngine.isPlayingRecording) {
                timeshiftHudRow.visibility = View.VISIBLE
                btnGoLive.visibility = View.VISIBLE
                btnGoLive.text = "LIVE"
                val durMs = playerEngine.player.duration.coerceAtLeast(1L)
                val posMs = playerEngine.player.currentPosition.coerceIn(0L, durMs)
                tvTimeshiftOffset.text = "${formatShortTime(posMs / 1000L)} / ${formatShortTime(durMs / 1000L)}"
                sbTimeshiftScrubber?.visibility = View.VISIBLE
                if (!isUserScrubbing) {
                    sbTimeshiftScrubber?.progress = ((posMs * 1000L) / durMs).toInt().coerceIn(0, 1000)
                }
            } else if (playerEngine.isTimeshiftingMode) {

                val offset = playerEngine.getBehindLiveOffsetSeconds()
                val totalBufMs = (playerEngine.timeshiftRecorder.getTotalBufferedDuration() * 1000.0).toLong().coerceAtLeast(1L)
                val posMs = playerEngine.player.currentPosition.coerceIn(0L, totalBufMs)
                sbTimeshiftScrubber?.visibility = View.VISIBLE
                if (!isUserScrubbing) {
                    sbTimeshiftScrubber?.progress = ((posMs * 1000L) / totalBufMs).toInt().coerceIn(0, 1000)
                }

                if (offset > 0) {

                    timeshiftHudRow.visibility = View.VISIBLE

                    val min = offset / 60

                    val sec = offset % 60

                    tvTimeshiftOffset.text = String.format("-%02d:%02d", min, sec)

                    btnGoLive.visibility = View.VISIBLE

                    btnGoLive.text = "LIVE"

                } else {

                    timeshiftHudRow.visibility = View.GONE

                }

            } else {

                timeshiftHudRow.visibility = View.GONE

            }

            hudHandler.postDelayed(this, 1000L)

        }

    }



    // Self-Healing & Unrecoverable Stream Overlay

    private lateinit var healingHudPill: LinearLayout

    private lateinit var tvHealingStatus: TextView

    private lateinit var unrecoverableOverlay: LinearLayout

    private lateinit var tvUnrecoverableTitle: TextView

    private lateinit var tvUnrecoverableSub: TextView

    private lateinit var btnRetryStream: View

    private lateinit var btnZapNextGenre: View



    private var channelList: List<Channel> = emptyList()

    private var currentIndex: Int = 0



    private val hudHandler = Handler(Looper.getMainLooper())

    private val hideHudRunnable = Runnable {

        hideHud()

    }

    // Layer 3: Psychoacoustic Ghost Debounce UI (800ms debounce on STATE_BUFFERING)

    private val showBufferingSpinnerRunnable = Runnable {
        // Never overlap center buffering ring onto the tuning splash logo
        if (playerTuningBackdrop.visibility != View.VISIBLE) {
            bufferingProgress.visibility = View.VISIBLE
        }
    }

    private var channelTuneJob: kotlinx.coroutines.Job? = null
    private var pendingPlayRunnable: Runnable? = null
    private var lastZapDispatchMs: Long = 0L



    private val resizeModes = listOf(

        AspectRatioFrameLayout.RESIZE_MODE_FIT,

        AspectRatioFrameLayout.RESIZE_MODE_ZOOM,

        AspectRatioFrameLayout.RESIZE_MODE_FILL

    )

    private var currentResizeModeIndex = 0



    override fun onCreate(savedInstanceState: Bundle?) {
        // Keep fullscreen video player & video-overlay sheets permanently cinematic OLED dark
        // even when the user chooses Light Mode for Home/Settings/Guide.
        delegate.localNightMode = androidx.appcompat.app.AppCompatDelegate.MODE_NIGHT_YES
        super.onCreate(savedInstanceState)



        // Seamless edge-to-edge video across full display including camera cutout
        androidx.core.view.WindowCompat.setDecorFitsSystemWindows(window, false)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            window.attributes.layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
        }



        setContentView(R.layout.activity_mobile_player)



        // 1. Initialize Views

        playerView = findViewById(R.id.mobilePlayerView)

        gestureOverlay = findViewById(R.id.gestureOverlay)

        bufferingProgress = findViewById(R.id.bufferingProgress)

        playerTuningBackdrop = findViewById(R.id.playerTuningBackdrop)

        ivTuningLogo = findViewById(R.id.ivTuningLogo)

        tvTuningChannelName = findViewById(R.id.tvTuningChannelName)



        topControlsHud = findViewById(R.id.topControlsHud)

        bottomControlsHud = findViewById(R.id.bottomControlsHud)

        ivPlayerChannelLogo = findViewById(R.id.ivPlayerChannelLogo)

        tvChannelName = findViewById(R.id.tvMobileChannelName)

        tvChannelCategory = findViewById(R.id.tvMobileChannelCategory)

        tvPlayerCurrentShow = findViewById(R.id.tvPlayerCurrentShow)

        pbPlayerShowProgress = findViewById(R.id.pbPlayerShowProgress)

        tvPlayerNextShow = findViewById(R.id.tvPlayerNextShow)

        tvSubtitleOverlay = findViewById(R.id.tvSubtitleOverlay)

        llChannelInfoContainer = findViewById(R.id.llChannelInfoContainer)



        // P0-UX-01: Apply dynamic window insets so top controls never overlap camera punch hole

        androidx.core.view.ViewCompat.setOnApplyWindowInsetsListener(findViewById(android.R.id.content)) { _, insets ->

            val cutoutInsets = insets.getInsets(

                androidx.core.view.WindowInsetsCompat.Type.displayCutout() or androidx.core.view.WindowInsetsCompat.Type.systemBars()

            )

            val land = com.naksh.liteiptv.mobile.ui.AppleUi.isLandscape(this)
            val fadePx = dpToPx(if (land) 18 else 36)
            topControlsHud.setPadding(
                maxOf(cutoutInsets.left, dpToPx(16)),
                maxOf(cutoutInsets.top, dpToPx(if (land) 10 else 28)),
                maxOf(cutoutInsets.right, dpToPx(16)),
                fadePx
            )

            bottomControlsHud.setPadding(
                maxOf(cutoutInsets.left, dpToPx(20)),
                fadePx,
                maxOf(cutoutInsets.right, dpToPx(20)),
                maxOf(cutoutInsets.bottom, dpToPx(if (land) 10 else 16))
            )

            // Keep floating pills & banners safely inside display cutouts and non-overlapping
            (dvrStatusPill.layoutParams as? android.widget.FrameLayout.LayoutParams)?.let { lp ->
                lp.topMargin = maxOf(cutoutInsets.top, dpToPx(10)) + dpToPx(if (land) 60 else 72)
                lp.marginEnd = maxOf(cutoutInsets.right, dpToPx(16))
                dvrStatusPill.layoutParams = lp
            }
            (healingHudPill.layoutParams as? android.widget.FrameLayout.LayoutParams)?.let { lp ->
                lp.topMargin = maxOf(cutoutInsets.top, dpToPx(10)) + dpToPx(if (land) 12 else 28)
                lp.marginStart = maxOf(cutoutInsets.left, dpToPx(16))
                lp.marginEnd = maxOf(cutoutInsets.right, dpToPx(16))
                healingHudPill.layoutParams = lp
            }
            (btnUnlockScreen.layoutParams as? android.widget.FrameLayout.LayoutParams)?.let { lp ->
                lp.bottomMargin = maxOf(cutoutInsets.bottom, dpToPx(16)) + dpToPx(20)
                btnUnlockScreen.layoutParams = lp
            }
            (tvSubtitleOverlay.layoutParams as? android.widget.FrameLayout.LayoutParams)?.let { lp ->
                lp.bottomMargin = maxOf(cutoutInsets.bottom, dpToPx(12)) + dpToPx(if (land) 72 else 96)
                tvSubtitleOverlay.layoutParams = lp
            }
            (dvrSavedBanner.layoutParams as? android.widget.FrameLayout.LayoutParams)?.let { lp ->
                lp.bottomMargin = maxOf(cutoutInsets.bottom, dpToPx(12)) + dpToPx(if (land) 120 else 148)
                dvrSavedBanner.layoutParams = lp
            }

            insets

        }



        btnMobileBack = findViewById(R.id.btnMobileBack)

        btnToggleOrientation = findViewById(R.id.btnToggleOrientation)

        btnScreenLock = findViewById(R.id.btnScreenLock)

        llBottomLeftTools = findViewById(R.id.llBottomLeftTools)

        llBottomRightTools = findViewById(R.id.llBottomRightTools)

        llPortraitToolsRow = findViewById(R.id.llPortraitToolsRow)

        btnUnlockScreen = findViewById(R.id.btnUnlockScreen)

        btnAspectRatio = findViewById(R.id.btnAspectRatio)

        btnSubtitles = findViewById(R.id.btnSubtitles)

        btnAudioTracks = findViewById(R.id.btnAudioTracks)

        btnPip = findViewById(R.id.btnPip)

        favoritesManager = com.naksh.liteiptv.data.FavoritesManager(this)

        btnFavorite = findViewById(R.id.btnFavorite)

        btnSleepTimer = findViewById(R.id.btnSleepTimer)



        btnFavorite.setOnClickListener {
            if (playerEngine.isPlayingRecording) {
                val rec = playerEngine.activeRecording ?: return@setOnClickListener
                val posMs = playerEngine.player.currentPosition.coerceAtLeast(0L)
                val timeStr = formatShortTime(posMs / 1000L)
                com.naksh.liteiptv.mobile.dvr.DvrBookmarkStore.addBookmark(this, rec.id, posMs, "Moment @ $timeStr")
                AppleUi.hapticConfirm(it)
                AppleUi.showBanner(this, "Bookmarked moment @ $timeStr", actionLabel = "Moments", durationMs = 2600L) {
                    showDvrBookmarksSheet(rec)
                }
                scheduleHudHide()
                return@setOnClickListener
            }
            val channel = channelList.getOrNull(currentIndex) ?: return@setOnClickListener
            val isNowFav = favoritesManager.toggleFavorite(channel.id)
            updateFavoriteButtonState(isNowFav)
            val msg = if (isNowFav) "Added ${channel.name} to Favorites" else "Removed ${channel.name} from Favorites"
            AppleUi.showBanner(this, msg)
            scheduleHudHide()
        }

        btnFavorite.setOnLongClickListener {
            if (playerEngine.isPlayingRecording) {
                playerEngine.activeRecording?.let { rec -> showDvrBookmarksSheet(rec) }
                true
            } else false
        }

        btnSleepTimer.setOnClickListener {
            showSleepTimerSheet()
            scheduleHudHide()
        }

        btnTvGuide = findViewById(R.id.btnTvGuide)

        btnChannelsDrawer = findViewById(R.id.btnChannelsDrawer)



        btnPrevChannel = findViewById(R.id.btnPrevChannel)

        btnPlayPause = findViewById(R.id.btnPlayPause)

        btnNextChannel = findViewById(R.id.btnNextChannel)



        // Timeshift & DVR Views

        timeshiftHudRow = findViewById(R.id.timeshiftHudRow)

        tvTimeshiftOffset = findViewById(R.id.tvTimeshiftOffset)

        btnGoLive = findViewById(R.id.btnGoLive)

        btnRecord = findViewById(R.id.btnRecord)

        dvrStatusPill = findViewById(R.id.dvrStatusPill)

        tvDvrStatusText = findViewById(R.id.tvDvrStatusText)



        // DVR Non-Blocking Saved Banner Views

        dvrSavedBanner = findViewById(R.id.dvrSavedBanner)

        tvDvrSavedText = findViewById(R.id.tvDvrSavedText)

        btnDvrWatchNow = findViewById(R.id.btnDvrWatchNow)

        btnDvrOpenVault = findViewById(R.id.btnDvrOpenVault)



        btnGoLive.setOnClickListener {

            isPausedByUser = false

            if (playerEngine.isPlayingRecording) {

                playerEngine.returnToLiveStream()

                val ch = channelList[currentIndex]

                tvChannelName.text = ch.name

                val country = ch.country?.uppercase() ?: if (ch.language == "hin" || ch.target_lang == "Hindi") "IN" else "GL"

                tvChannelCategory.text = "${ch.category} • $country • LIVE"

                val chLogo = HomeChannelAdapter.resolveLogoModel(this, ch)
                if (chLogo != null) {
                    ivPlayerChannelLogo.visibility = View.VISIBLE
                    ivPlayerChannelLogo.load(chLogo) { crossfade(true) }
                } else {
                    ivPlayerChannelLogo.visibility = View.GONE
                }

                timeshiftHudRow.visibility = View.GONE

                btnGoLive.text = "LIVE"
                btnRecord.visibility = View.VISIBLE
                btnFavorite.visibility = View.VISIBLE
                btnPrevChannel.visibility = View.VISIBLE
                btnNextChannel.visibility = View.VISIBLE

                btnPlayPause.setImageResource(R.drawable.ic_pause)

                btnPlayPause.contentDescription = "Pause"

                AppleUi.showBanner(this, "Returned to Live Broadcast: ${ch.name}")

            } else {

                playerEngine.jumpToLive()

                timeshiftHudRow.visibility = View.GONE

                btnPlayPause.setImageResource(R.drawable.ic_pause)

                btnPlayPause.contentDescription = "Pause"

                AppleUi.showBanner(this, "Synced to Live")

            }

            scheduleHudHide()

        }



        btnRecord.setOnClickListener {

            toggleDvrRecording()

            scheduleHudHide()

        }



        btnRecord.setOnLongClickListener {

            showDvrVaultBottomSheet()

            true

        }



        dvrStatusPill.setOnClickListener {

            if (playerEngine.dvrManager.isRecordingActive()) {

                toggleDvrRecording()

            } else {

                showDvrVaultBottomSheet()

            }

        }



        // Self-Healing Views

        healingHudPill = findViewById(R.id.healingHudPill)

        tvHealingStatus = findViewById(R.id.tvHealingStatus)

        unrecoverableOverlay = findViewById(R.id.unrecoverableOverlay)

        tvUnrecoverableTitle = findViewById(R.id.tvUnrecoverableTitle)

        tvUnrecoverableSub = findViewById(R.id.tvUnrecoverableSub)

        btnRetryStream = findViewById(R.id.btnRetryStream)

        btnZapNextGenre = findViewById(R.id.btnZapNextGenre)



        btnRetryStream.setOnClickListener {

            unrecoverableOverlay.visibility = View.GONE

            tuneToChannel(currentIndex)

        }



        btnZapNextGenre.setOnClickListener {

            unrecoverableOverlay.visibility = View.GONE

            tuneDelta(1)

        }



        btnMobileBack.setOnClickListener {
            finish()
        }

        btnToggleOrientation.setOnClickListener {
            it.performHapticFeedback(android.view.HapticFeedbackConstants.KEYBOARD_TAP)
            isPortraitLocked = !isPortraitLocked
            requestedOrientation = if (isPortraitLocked) {
                android.content.pm.ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT
            } else {
                android.content.pm.ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
            }
            scheduleHudHide()
        }



        // 2. Initialize Mobile-Tuned PlayerEngine with process-wide DVR engine + offline AI Caption PCM tap!
        aiCaptionMode = com.naksh.liteiptv.mobile.captions.CaptionPrefs.getMode(this)
        aiCaptionsActive = com.naksh.liteiptv.mobile.captions.CaptionPrefs.isEnabled(this)
        captionEngine = com.naksh.liteiptv.mobile.captions.CaptionEngine(
            context = this,
            onCaption = { confirmed, live ->
                runOnUiThread {
                    if (isDestroyed || !aiCaptionsActive) return@runOnUiThread
                    val sb = android.text.SpannableStringBuilder()
                    if (confirmed.isNotEmpty()) {
                        val s0 = sb.length
                        sb.append(confirmed)
                        sb.setSpan(
                            android.text.style.ForegroundColorSpan(android.graphics.Color.WHITE),
                            s0,
                            sb.length,
                            android.text.Spanned.SPAN_EXCLUSIVE_EXCLUSIVE
                        )
                    }
                    if (confirmed.isNotEmpty() && live.isNotEmpty()) sb.append(" ")
                    if (live.isNotEmpty()) {
                        val s1 = sb.length
                        sb.append(live)
                        sb.setSpan(
                            android.text.style.ForegroundColorSpan(android.graphics.Color.argb(200, 255, 255, 255)),
                            s1,
                            sb.length,
                            android.text.Spanned.SPAN_EXCLUSIVE_EXCLUSIVE
                        )
                    }
                    if (sb.isNotEmpty()) {
                        tvSubtitleOverlay.text = sb
                        tvSubtitleOverlay.visibility = View.VISIBLE
                    }
                }
            },
            onStatus = { statusMsg ->
                runOnUiThread {
                    if (isDestroyed) return@runOnUiThread
                    if (statusMsg != null) {
                        tvSubtitleOverlay.text = statusMsg
                        tvSubtitleOverlay.visibility = View.VISIBLE
                    } else if (tvSubtitleOverlay.text?.contains("Loading") == true) {
                        tvSubtitleOverlay.visibility = View.GONE
                    }
                }
            },
            onClear = {
                runOnUiThread {
                    if (isDestroyed) return@runOnUiThread
                    if (aiCaptionsActive) {
                        tvSubtitleOverlay.visibility = View.GONE
                        tvSubtitleOverlay.text = ""
                    }
                }
            }
        )
        captionAudioProcessor = com.naksh.liteiptv.mobile.captions.CaptionAudioProcessor { pcm ->
            captionEngine.feedPcm(pcm)
        }

        playerEngine = PlayerEngine(
            context = this,
            minBufferMs = 15000,
            maxBufferMs = 30000,
            bufferForPlaybackMs = 600,
            bufferForPlaybackAfterRebufferMs = 1500,
            maxVideoWidth = 1920,
            maxVideoHeight = 1080,
            userAgent = com.naksh.liteiptv.data.NetworkConfig.USER_AGENT,
            workerBaseUrl = com.naksh.liteiptv.data.NetworkConfig.getWorkerBaseUrl(this),
            sharedCipherEngine = com.naksh.liteiptv.mobile.dvr.VibeDvrEngine.getCipher(this),
            sharedDvrManager = com.naksh.liteiptv.mobile.dvr.VibeDvrEngine.getDvrManager(this),
            extraAudioProcessor = captionAudioProcessor
        )
        // Apply cellular-only data saver cap (Wi-Fi stays full HD; streams stay 100% direct!)
        playerEngine.applyVideoQualityCap(com.naksh.liteiptv.data.NetworkConfig.getDataSaverHeight(this), meteredOnly = true)
        val audioCb: (String) -> Unit = { action ->
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                when (action) {
                    com.naksh.liteiptv.mobile.audio.AudioOnlyNotifier.ACTION_TOGGLE_PLAY -> {
                        if (playerEngine.player.isPlaying) {
                            playerEngine.player.pause()
                        } else {
                            playerEngine.player.play()
                        }
                        updateAudioOnlyNotification()
                    }
                    com.naksh.liteiptv.mobile.audio.AudioOnlyNotifier.ACTION_STOP -> {
                        setAudioOnlyMode(false)
                        playerEngine.player.pause()
                        finish()
                    }
                }
            }
        }
        audioOnlyActionCb = audioCb
        com.naksh.liteiptv.mobile.audio.AudioOnlyNotifier.onActionCallback = audioCb
        registerVolumeMuteObserver()

        if (aiCaptionsActive) {
            if (captionEngine.start(aiCaptionMode)) {
                captionAudioProcessor.enabled = true
            } else {
                aiCaptionsActive = false
            }
        }
        updateSubtitleButtonState()
        updateAudioButtonState()

        sbTimeshiftScrubber = findViewById(R.id.sbTimeshiftScrubber)
        sbTimeshiftScrubber?.setOnSeekBarChangeListener(object : android.widget.SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(seekBar: android.widget.SeekBar?, progress: Int, fromUser: Boolean) {
                if (!fromUser) return
                val durMs = if (playerEngine.isPlayingRecording) {
                    playerEngine.player.duration.coerceAtLeast(1L)
                } else {
                    (playerEngine.timeshiftRecorder.getTotalBufferedDuration() * 1000.0).toLong().coerceAtLeast(1L)
                }
                val targetMs = (durMs * progress) / 1000L
                tvTimeshiftOffset.text = "${formatShortTime(targetMs / 1000L)} / ${formatShortTime(durMs / 1000L)}"
            }
            override fun onStartTrackingTouch(seekBar: android.widget.SeekBar?) {
                isUserScrubbing = true
                hudHandler.removeCallbacks(hideHudRunnable)
            }
            override fun onStopTrackingTouch(seekBar: android.widget.SeekBar?) {
                isUserScrubbing = false
                val prog = seekBar?.progress ?: return
                val durMs = if (playerEngine.isPlayingRecording) {
                    playerEngine.player.duration.coerceAtLeast(1L)
                } else {
                    (playerEngine.timeshiftRecorder.getTotalBufferedDuration() * 1000.0).toLong().coerceAtLeast(1L)
                }
                playerEngine.player.seekTo((durMs * prog) / 1000L)
                scheduleHudHide()
            }
        })

        // Calm stopping cue when a saved recording finishes (zero forced autoplay back to live TV!)
        playerEngine.onRecordingPlaybackEnded = { rec ->
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                playerEngine.player.pause()
                showHud()
                com.naksh.liteiptv.mobile.ui.AppleUi.showBanner(
                    this,
                    "Finished \"${rec.showTitle ?: rec.channelName}\"",
                    actionLabel = "Library",
                    durationMs = 6000L
                ) { finish() }
            }
        }

        startSessionBudgetTimer()



        playerView.player = playerEngine.player

        playerView.gestureOverlay = gestureOverlay

        playerView.subtitleView?.setUserDefaultStyle()

        playerView.subtitleView?.setUserDefaultTextSize()

        updatePipParams()



        // 3. Load Channels

        epgRepository.init(this)

        repository = ChannelRepository(this)

        channelList = repository.loadChannels()



        if (channelList.isEmpty()) {

            AppleUi.showBanner(this, "No channels found in catalog")

            finish()

            return

        }



        // Select channel from intent if provided, otherwise restore last played channel

        val intentChannelId = intent.getIntExtra(EXTRA_CHANNEL_ID, -1)

        if (intentChannelId != -1) {

            val idx = channelList.indexOfFirst { it.id == intentChannelId }

            currentIndex = if (idx != -1) idx else 0

        } else {

            val lastChannelId = getSharedPreferences("vibetv_mobile_prefs", Context.MODE_PRIVATE)

                .getInt("last_channel_id", channelList.first().id)

            currentIndex = channelList.indexOfFirst { it.id == lastChannelId }.coerceAtLeast(0)

        }



        // 4. Setup Gestures & Callbacks

        playerView.onToggleHud = {

            if (topControlsHud.visibility == View.VISIBLE) {

                hideHud()

            } else {

                showHud()

            }

        }



        playerView.onToggleAspectRatio = {

            cycleAspectRatio()

        }



        playerView.onChannelZap = { delta ->

            tuneDelta(delta)

        }

        playerView.onLockedTap = {
            showUnlockPillTemporarily()
        }

        onBackPressedDispatcher.addCallback(this, object : androidx.activity.OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (isScreenLocked) {
                    showUnlockPillTemporarily()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })



        // 5. Setup HUD Button Actions

        btnScreenLock.setOnClickListener {
            it.performHapticFeedback(android.view.HapticFeedbackConstants.KEYBOARD_TAP)
            lockScreen()
        }

        btnUnlockScreen.setOnClickListener {
            it.performHapticFeedback(android.view.HapticFeedbackConstants.KEYBOARD_TAP)
            unlockScreen()
        }

        btnAspectRatio.setOnClickListener {
            it.performHapticFeedback(android.view.HapticFeedbackConstants.KEYBOARD_TAP)
            cycleAspectRatio()
            scheduleHudHide()
        }



        btnSubtitles.setOnClickListener {

            showSubtitleSelectorDialog()

            scheduleHudHide()

        }



        btnAudioTracks.setOnClickListener {

            showTrackSelectorDialog()

            scheduleHudHide()

        }



        btnPip.setOnClickListener {

            enterPipMode()

        }



        btnTvGuide.setOnClickListener {

            showEpgCatalogue()

        }



        llChannelInfoContainer.setOnClickListener {

            showEpgCatalogue()

        }



        tvPlayerCurrentShow.setOnClickListener {

            showEpgCatalogue()

        }



        tvPlayerNextShow.setOnClickListener {

            showEpgCatalogue()

        }



        btnChannelsDrawer.setOnClickListener {

            showChannelDrawer()

        }



        btnPrevChannel.setOnClickListener {
            tuneDelta(-1)
            scheduleHudHide()
        }

        btnPrevChannel.setOnLongClickListener {
            val prevId = previousChannelId
            val prevIdx = if (prevId > 0) channelList.indexOfFirst { it.id == prevId } else -1
            if (prevIdx != -1 && prevIdx != currentIndex) {
                AppleUi.hapticConfirm(it)
                val targetName = channelList[prevIdx].name
                tuneToChannel(prevIdx)
                AppleUi.showBanner(this, "Back to $targetName", durationMs = 1400L)
                true
            } else {
                AppleUi.showBanner(this, "No previous channel yet", durationMs = 1200L)
                true
            }
        }



        btnNextChannel.setOnClickListener {

            tuneDelta(1)

            scheduleHudHide()

        }



        btnPlayPause.setOnClickListener {

            togglePlayPause()

            scheduleHudHide()

        }



        // 6. Setup Player Event Listener

        playerEngine.player.addListener(object : Player.Listener {

            override fun onRenderedFirstFrame() {
                dismissTuningBackdrop()
            }

            override fun onPlayWhenReadyChanged(playWhenReady: Boolean, reason: Int) {
                if (!playWhenReady && reason == Player.PLAY_WHEN_READY_CHANGE_REASON_AUDIO_BECOMING_NOISY) {
                    isPausedByUser = true
                    pauseStartEpoch = System.currentTimeMillis()
                    updatePlayPauseIcon()
                    showHud()
                    AppleUi.showBanner(this@MobilePlayerActivity, "Headphones disconnected · paused", durationMs = 2400L)
                }
                if (audioOnlyMode) updateAudioOnlyNotification()
            }

            override fun onPlaybackStateChanged(playbackState: Int) {

                when (playbackState) {

                    Player.STATE_BUFFERING -> {

                        // Layer 3: Psychoacoustic Ghost Debounce UI

                        // Do not display spinner immediately. Post an 800ms delayed runnable.

                        // 80% of micro-jitters (<800ms) resolve invisibly with last frame held and zero spinner.

                        hudHandler.removeCallbacks(showBufferingSpinnerRunnable)

                        hudHandler.postDelayed(showBufferingSpinnerRunnable, 800L)

                    }

                    Player.STATE_READY -> {

                        hudHandler.removeCallbacks(showBufferingSpinnerRunnable)

                        bufferingProgress.visibility = View.GONE

                        updatePlayPauseIcon()

                        updatePipParams()

                        // Safety net for warm decoder reuse where onRenderedFirstFrame may fire early
                        val current = channelList.getOrNull(currentIndex)
                        val activeMediaId = playerEngine.player.currentMediaItem?.mediaId ?: ""
                        if (current != null &&
                            !audioOnlyMode &&
                            playerTuningBackdrop.visibility == View.VISIBLE &&
                            activeMediaId.substringAfter(":") == current.id.toString() &&
                            playerEngine.player.videoSize.width > 0
                        ) {
                            dismissTuningBackdrop()
                        }

                    }

                    Player.STATE_ENDED -> {

                        hudHandler.removeCallbacks(showBufferingSpinnerRunnable)

                        bufferingProgress.visibility = View.GONE

                    }

                    Player.STATE_IDLE -> {

                        hudHandler.removeCallbacks(showBufferingSpinnerRunnable)

                        bufferingProgress.visibility = View.GONE

                    }

                }

            }



            override fun onIsPlayingChanged(isPlaying: Boolean) {

                updatePlayPauseIcon()

                updatePipParams()

            }



            override fun onTracksChanged(tracks: androidx.media3.common.Tracks) {
                // Track auto-selection runs once inside PlayerEngine.onTracksChanged (no duplicate flush).
                updateSubtitleButtonState()
            }

        })



        // Self-Healing Multi-Mirror & Edge Shield Callbacks

        playerEngine.onHealingProgress = { channel, stageDesc, attempt, total ->
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                unrecoverableOverlay.visibility = View.GONE
                if (attempt > 1) {
                    tvHealingStatus.text = "$stageDesc ($attempt/$total)"
                    healingHudPill.visibility = View.VISIBLE
                }
            }
        }

        playerEngine.onStreamPlaybackReady = { channel, isProxied ->
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                healingHudPill.visibility = View.GONE
                unrecoverableOverlay.visibility = View.GONE
                val shieldBadge = if (isProxied) " · Edge" else ""
                val country = channel.country?.uppercase() ?: if (channel.language == "hin" || channel.target_lang == "Hindi") "IN" else "GL"
                tvChannelCategory.text = "${channel.category} • $country • LIVE$shieldBadge"
            }
        }

        playerEngine.onProxyFallbackActivated = { channel, _ ->
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                val country = channel.country?.uppercase() ?: if (channel.language == "hin" || channel.target_lang == "Hindi") "IN" else "GL"
                tvChannelCategory.text = "${channel.category} · $country · Edge"
            }
        }



        playerEngine.onStreamUnrecoverable = { channel, error ->
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                hudHandler.removeCallbacks(showBufferingSpinnerRunnable)
                bufferingProgress.visibility = View.GONE
                healingHudPill.visibility = View.GONE
                playerTuningBackdrop.visibility = View.GONE
                unrecoverableOverlay.visibility = View.VISIBLE
                val noInternet = !com.naksh.liteiptv.data.NetworkConfig.hasActiveInternet(this)
                if (noInternet) {
                    tvUnrecoverableTitle.text = "No Internet Connection"
                    tvUnrecoverableSub.text = "Turn on Wi-Fi or mobile data, then tap Retry."
                } else {
                    tvUnrecoverableTitle.text = "${channel.name} Offline"
                    tvUnrecoverableSub.text = "Broadcast unreachable across direct mirrors & Cloudflare Edge."
                }
            }
        }

        playerEngine.onStreamFailed = { channel, error ->
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                hudHandler.removeCallbacks(showBufferingSpinnerRunnable)
                bufferingProgress.visibility = View.GONE
            }
        }



        // Timeshift & DVR Event Listeners

        playerEngine.onTimeshiftOffsetChanged = { offsetSec, isBehind ->
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                if (isBehind && offsetSec > 0) {
                    timeshiftHudRow.visibility = View.VISIBLE
                    val min = offsetSec / 60
                    val sec = offsetSec % 60
                    tvTimeshiftOffset.text = String.format("-%02d:%02d", min, sec)
                } else {
                    timeshiftHudRow.visibility = View.GONE
                }
            }
        }

        playerEngine.onDvrStateChanged = { isRecording, elapsedSec, ttlSec ->
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                if (isRecording) {

                    val inPip = Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && isInPictureInPictureMode

                    if (!inPip) {

                        dvrStatusPill.visibility = View.VISIBLE

                    }

                    btnRecord.setImageResource(R.drawable.ic_stop)

                    btnRecord.contentDescription = "Stop Recording"

                    val elapsedMin = elapsedSec / 60

                    val elapsedS = elapsedSec % 60

                    val ttlHours = ttlSec / 3600

                    val ttlMin = (ttlSec % 3600) / 60

                    val ttlLabel = if (ttlHours >= 24) "${ttlHours / 24}d" else "${ttlHours}h ${ttlMin}m"
                    tvDvrStatusText.text = String.format("REC %02d:%02d · %s", elapsedMin, elapsedS, ttlLabel)

                } else {

                    dvrStatusPill.visibility = View.GONE

                    btnRecord.setImageResource(R.drawable.ic_record)

                    btnRecord.contentDescription = "Record Live TV (Tap to Record, Long-press for Saved Vault)"

                }

            }

        }



        // 7. Apply orientation-responsive HUD layout & launch recording or live channel
        applyHudLayoutForOrientation(resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE)

        val playRecId = intent.getStringExtra(EXTRA_PLAY_RECORDING_ID)
        val recToPlay = if (!playRecId.isNullOrBlank()) {
            playerEngine.dvrManager.getAllRecordings().find { it.id == playRecId }
        } else null
        if (recToPlay != null) {
            playerTuningBackdrop.visibility = View.GONE
            playDvrRecording(recToPlay)
        } else {
            tuneToChannel(currentIndex)
        }

        scheduleHudHide(3500L)

    }



    private fun dismissTuningBackdrop() {
        if (playerTuningBackdrop.visibility != View.VISIBLE || audioOnlyMode) return
        playerTuningBackdrop.animate().cancel()
        playerTuningBackdrop.animate().alpha(0f).setDuration(90L).withEndAction {
            playerTuningBackdrop.visibility = View.GONE
            playerTuningBackdrop.alpha = 1f
        }.start()
    }

    private fun tuneToChannel(index: Int, debounceIfRapid: Boolean = false) {

        if (index !in channelList.indices) return
        if (::captionEngine.isInitialized) captionEngine.resetForChannelChange()



        // Active DVR recording continues independently in VibeDvrEngine while zapping channels!
        if (playerEngine.dvrManager.isRecordingActive()) {
            val active = playerEngine.dvrManager.getActiveRecording()
            dvrStatusPill.visibility = View.VISIBLE
            btnRecord.setImageResource(R.drawable.ic_stop)
            if (active != null && currentIndex != index) {
                com.naksh.liteiptv.mobile.ui.AppleUi.showBanner(
                    this,
                    "Still recording ${active.showTitle ?: active.channelName} in background"
                )
            }
        }



        val oldCh = channelList.getOrNull(currentIndex)
        if (oldCh != null && currentIndex != index && !playerEngine.isPlayingRecording) {
            previousChannelId = oldCh.id
        }
        currentIndex = index
        btnFavorite.visibility = View.VISIBLE
        btnFavorite.setImageResource(if (favoritesManager.isFavorite(channelList[currentIndex].id)) R.drawable.ic_star_filled else R.drawable.ic_star_outline)
        btnFavorite.contentDescription = "Favorite"
        val channel = channelList[currentIndex]



        tvChannelName.text = channel.name

        val country = channel.country?.uppercase() ?: if (channel.language == "hin" || channel.target_lang == "Hindi") "IN" else "GL"

        tvChannelCategory.text = "${channel.category} • $country • LIVE"



        val logoModel = HomeChannelAdapter.resolveLogoModel(this, channel)
        if (logoModel != null) {
            ivPlayerChannelLogo.visibility = View.VISIBLE
            ivPlayerChannelLogo.load(logoModel) {
                crossfade(true)
            }
            ivTuningLogo.load(logoModel) {
                crossfade(false)
            }
        } else {
            ivPlayerChannelLogo.visibility = View.GONE
            ivTuningLogo.setImageDrawable(HomeChannelAdapter.createMonogram(resources, channel.name, channel.id))
        }
        tvTuningChannelName.text = channel.name
        bufferingProgress.visibility = View.GONE
        playerTuningBackdrop.animate().cancel()
        playerTuningBackdrop.alpha = 1f
        playerTuningBackdrop.visibility = View.VISIBLE



        // Reset Healing, Unrecoverable, Timeshift, Zoom, and DVR Saved overlays

        playerView.resetZoom()

        isPausedByUser = false

        healingHudPill.visibility = View.GONE

        unrecoverableOverlay.visibility = View.GONE

        timeshiftHudRow.visibility = View.GONE

        dvrSavedBanner.visibility = View.GONE

        hudHandler.removeCallbacks(dvrSavedBannerDismissRunnable)

        hudHandler.removeCallbacks(showBufferingSpinnerRunnable)

        bufferingProgress.visibility = View.GONE



        // Reset previous EPG HUD elements while tuning

        epgTickerJob?.cancel()

        channelTuneJob?.cancel()

        tvSubtitleOverlay.visibility = View.GONE

        tvSubtitleOverlay.text = ""



        tvPlayerCurrentShow.visibility = View.GONE

        pbPlayerShowProgress.visibility = View.GONE

        tvPlayerNextShow.visibility = View.GONE

        activeSchedule = null



        // playerTuningBackdrop already displays the crisp logo + channel name on channel open/zap;
        // skipping redundant center zap pill prevents visual overlap.

        updateFavoriteButtonState(favoritesManager.isFavorite(channel.id))

        pendingPlayRunnable?.let { hudHandler.removeCallbacks(it) }
        val nowMs = android.os.SystemClock.elapsedRealtime()
        val isRapidZap = debounceIfRapid && (nowMs - lastZapDispatchMs) < 250L
        val playRunnable = Runnable {
            pendingPlayRunnable = null
            if (!isFinishing && !isDestroyed && channelList.getOrNull(currentIndex)?.id == channel.id) {
                lastZapDispatchMs = android.os.SystemClock.elapsedRealtime()
                playerEngine.playChannel(channel)
            }
        }
        if (isRapidZap) {
            pendingPlayRunnable = playRunnable
            hudHandler.postDelayed(playRunnable, 140L)
        } else {
            lastZapDispatchMs = nowMs
            playerEngine.playChannel(channel)
        }

        tvSubtitleOverlay.visibility = View.GONE



        // Asynchronously load real-time broadcast EPG with TV-level precision on IO thread

        channelTuneJob = lifecycleScope.launch {

            val liveSchedule = withContext(Dispatchers.IO) {

                epgRepository.fetchLiveChannelSchedule(channel.id, channel.jioId)

            }

            var schedule = liveSchedule ?: withContext(Dispatchers.IO) {

                epgRepository.getScheduleForChannel(channel.id)

            }

            if (schedule == null) {

                withContext(Dispatchers.IO) {

                    epgRepository.syncNowNextEpg()

                }

                schedule = withContext(Dispatchers.IO) {

                    epgRepository.getScheduleForChannel(channel.id)

                }

            }

            if (currentIndex == index && schedule != null) {

                activeSchedule = schedule

                renderEpgHud(schedule)

                startEpgTicker(channel.id)

            }

        }



        // Save last played channel

        getSharedPreferences("vibetv_mobile_prefs", Context.MODE_PRIVATE)

            .edit()

            .putInt("last_channel_id", channel.id)

            .apply()

    }



    private fun renderEpgHud(schedule: ChannelSchedule) {

        val current = schedule.current

        val isGenericTitle: (String?) -> Boolean = { raw ->
            val t = raw?.trim().orEmpty()
            t.isBlank() ||
                t.equals("Live Broadcast", ignoreCase = true) ||
                t.startsWith("Upcoming Program", ignoreCase = true) ||
                t.startsWith("Upcoming Broadcast", ignoreCase = true) ||
                t.equals(channelList.getOrNull(currentIndex)?.name, ignoreCase = true)
        }

        if (current != null && !isGenericTitle(current.title)) {
            val progress = current.calculateProgress()
            tvPlayerCurrentShow.text = "${current.title} (${current.endsInMinutes}m left)"
            tvPlayerCurrentShow.visibility = View.VISIBLE
            pbPlayerShowProgress.progress = progress
            pbPlayerShowProgress.visibility = View.VISIBLE
        } else {
            tvPlayerCurrentShow.visibility = View.GONE
            pbPlayerShowProgress.visibility = View.GONE
        }

        val next = schedule.next
        if (next != null && !isGenericTitle(next.title)) {
            val startTimeStr = formatTimeIST(next.startEpoch)
            tvPlayerNextShow.text = if (startTimeStr.isNotBlank()) {
                "Up next: ${next.title} @ $startTimeStr"
            } else {
                "Up next: ${next.title}"
            }
            tvPlayerNextShow.visibility = View.VISIBLE
        } else {
            tvPlayerNextShow.visibility = View.GONE
        }

    }



    private fun startEpgTicker(channelId: Int) {

        epgTickerJob?.cancel()

        epgTickerJob = lifecycleScope.launch {

            while (isActive) {

                delay(15000L) // Refresh every 15s (matches HomeActivity, avoids constant SQLite polling)

                val schedule = withContext(Dispatchers.IO) {

                    epgRepository.getScheduleForChannel(channelId)

                }

                if (schedule != null) {
                    activeSchedule = schedule
                    val chName = channelList.getOrNull(currentIndex)?.name
                    val isGeneric: (String?) -> Boolean = { raw ->
                        val t = raw?.trim().orEmpty()
                        t.isBlank() ||
                            t.equals("Live Broadcast", ignoreCase = true) ||
                            t.startsWith("Upcoming Program", ignoreCase = true) ||
                            t.startsWith("Upcoming Broadcast", ignoreCase = true) ||
                            t.equals(chName, ignoreCase = true)
                    }
                    val current = schedule.current
                    if (current != null && !isGeneric(current.title)) {
                        tvPlayerCurrentShow.text = "${current.title} (${current.endsInMinutes}m left)"
                        pbPlayerShowProgress.progress = current.calculateProgress()
                        tvPlayerCurrentShow.visibility = View.VISIBLE
                        pbPlayerShowProgress.visibility = View.VISIBLE
                    } else {
                        tvPlayerCurrentShow.visibility = View.GONE
                        pbPlayerShowProgress.visibility = View.GONE
                    }

                    val next = schedule.next
                    if (next != null && !isGeneric(next.title)) {
                        val startTimeStr = formatTimeIST(next.startEpoch)
                        tvPlayerNextShow.text = if (startTimeStr.isNotBlank()) {
                            "Up next: ${next.title} @ $startTimeStr"
                        } else {
                            "Up next: ${next.title}"
                        }
                        tvPlayerNextShow.visibility = View.VISIBLE
                    } else {
                        tvPlayerNextShow.visibility = View.GONE
                    }
                }

            }

        }

    }



    private fun formatTimeIST(epoch: Long): String {

        if (epoch <= 0) return ""

        return try {

            val sdf = java.text.SimpleDateFormat("hh:mm a", java.util.Locale.ENGLISH).apply {

                timeZone = java.util.TimeZone.getTimeZone("Asia/Kolkata")

            }

            sdf.format(epoch).lowercase()

        } catch (_: Exception) {

            ""

        }

    }



    private fun tuneDelta(delta: Int) {

        if (channelList.isEmpty()) return

        val newIndex = (currentIndex + delta + channelList.size) % channelList.size

        tuneToChannel(newIndex, debounceIfRapid = true)

    }



    private fun togglePlayPause() {

        val player = playerEngine.player
        if (playerEngine.isPlayingRecording) {
            if (player.isPlaying) {
                player.pause()
                btnPlayPause.setImageResource(R.drawable.ic_play_arrow)
                btnPlayPause.contentDescription = "Play"
                tvTimeshiftOffset.text = "PAUSED"
            } else {
                player.play()
                btnPlayPause.setImageResource(R.drawable.ic_pause)
                btnPlayPause.contentDescription = "Pause"
                val rec = playerEngine.activeRecording
                val dur = rec?.durationSeconds ?: 0L
                tvTimeshiftOffset.text = "${formatShortTime(player.currentPosition / 1000L)} / ${formatShortTime(dur)}"
            }
            updatePlayPauseIcon()
            showHud()
            scheduleHudHide()
            return
        }

        // Check playWhenReady so Pause responds instantly even during transient rebuffering
        if (player.isPlaying || (player.playWhenReady && !isPausedByUser)) {
            isPausedByUser = true
            pauseStartEpoch = System.currentTimeMillis()
            playerEngine.pausePlayback()
            btnPlayPause.setImageResource(R.drawable.ic_play_arrow)
            btnPlayPause.contentDescription = "Play"
            timeshiftHudRow.visibility = View.VISIBLE
            tvTimeshiftOffset.text = "PAUSED 00:00"
            btnGoLive.visibility = View.VISIBLE
            btnGoLive.text = "LIVE"
            showHud()
        } else {
            isPausedByUser = false
            playerEngine.resumePlayback()
            if (playerEngine.isTimeshiftingMode) {
                val offset = playerEngine.getBehindLiveOffsetSeconds()
                val min = offset / 60
                val sec = offset % 60
                timeshiftHudRow.visibility = View.VISIBLE
                tvTimeshiftOffset.text = String.format("-%02d:%02d", min, sec)
                btnGoLive.visibility = View.VISIBLE
                btnGoLive.text = "LIVE"
                AppleUi.showBanner(this, "Resumed from pause (15m auto-buffer)")
            } else {
                timeshiftHudRow.visibility = View.GONE
            }
            btnPlayPause.setImageResource(R.drawable.ic_pause)
            btnPlayPause.contentDescription = "Pause"
            scheduleHudHide()
        }

        updatePlayPauseIcon()

    }



    private fun toggleDvrRecording() {
        if (playerEngine.isPlayingRecording) {
            AppleUi.showBanner(this, "Stop playback before recording live TV")
            return
        }

        if (playerEngine.dvrManager.isRecordingActive()) {
            val active = playerEngine.dvrManager.getActiveRecording()
            // Delegate stopping exclusively to DvrRecordingService so ioExecutor handles finalization
            // off the main thread without double-stop races.
            com.naksh.liteiptv.mobile.dvr.DvrRecordingService.stop(this)
            btnRecord.setImageResource(R.drawable.ic_record)
            dvrStatusPill.visibility = View.GONE
            if (active != null) showDvrSavedBanner(active)
        } else {
            val ch = channelList.getOrNull(currentIndex) ?: return
            val showTitle = activeSchedule?.current?.title?.takeIf { !it.equals("Live Broadcast", true) }
            val resolvedUrl = playerEngine.getCurrentStage()?.url ?: ch.streamUrl
            com.naksh.liteiptv.mobile.dvr.DvrRecordingService.start(
                context = this,
                channelId = ch.id,
                overrideStreamUrl = resolvedUrl,
                showTitle = showTitle,
                retentionMode = com.naksh.liteiptv.player.timeshift.DvrRecording.RETENTION_WATCH_LATER,
                maxDurationSec = 7200L
            )
            AppleUi.hapticConfirm(btnRecord)
            btnRecord.setImageResource(R.drawable.ic_stop)
            dvrStatusPill.visibility = View.VISIBLE
            tvDvrStatusText.text = "REC 00:00"
            AppleUi.showBanner(this, "Recording \"${showTitle ?: ch.name}\" in background")
        }
    }




    private fun showDvrSavedBanner(rec: com.naksh.liteiptv.player.timeshift.DvrRecording) {

        val durationMin = rec.durationSeconds / 60

        val durationSec = rec.durationSeconds % 60

        tvDvrSavedText.text = "Saved to Library (${durationMin}m ${durationSec}s)"



        btnDvrWatchNow.setOnClickListener {

            dvrSavedBanner.visibility = View.GONE

            hudHandler.removeCallbacks(dvrSavedBannerDismissRunnable)

            playDvrRecording(rec)

        }



        btnDvrOpenVault.setOnClickListener {

            dvrSavedBanner.visibility = View.GONE

            hudHandler.removeCallbacks(dvrSavedBannerDismissRunnable)

            showDvrVaultBottomSheet()

        }



        // Make DVR Saved banner swipe/tap dismissible immediately (reset translation/alpha when re-shown)
        dvrSavedBanner.translationX = 0f
        dvrSavedBanner.translationY = 0f
        dvrSavedBanner.alpha = 1f
        AppleUi.attachSwipeToDismiss(dvrSavedBanner, allowTapToDismiss = true) {
            hudHandler.removeCallbacks(dvrSavedBannerDismissRunnable)
            dvrSavedBanner.visibility = View.GONE
            dvrSavedBanner.translationX = 0f
            dvrSavedBanner.translationY = 0f
            dvrSavedBanner.alpha = 1f
        }
        dvrSavedBanner.visibility = View.VISIBLE
        hudHandler.removeCallbacks(dvrSavedBannerDismissRunnable)
        hudHandler.postDelayed(dvrSavedBannerDismissRunnable, 4500L)

    }



    private var activeSheetDialog: android.app.Dialog? = null

    private fun showSheetGuarded(sheet: android.app.Dialog) {
        if (isFinishing || isDestroyed || activeSheetDialog?.isShowing == true) return
        activeSheetDialog = sheet
        com.naksh.liteiptv.mobile.ui.AppleUi.setViewBlur(playerView, 26f)
        sheet.setOnDismissListener {
            com.naksh.liteiptv.mobile.ui.AppleUi.setViewBlur(playerView, 0f)
            if (activeSheetDialog === sheet) activeSheetDialog = null
        }
        sheet.show()
    }

    private fun showDvrVaultBottomSheet() {

        val bottomSheet = DvrVaultBottomSheet(this, playerEngine.dvrManager, forceDark = false) { rec ->

            playDvrRecording(rec)

        }

        showSheetGuarded(bottomSheet)

    }



    private fun updatePlayPauseIcon() {

        val isPlaying = playerEngine.player.isPlaying

        if (isPlaying) {

            btnPlayPause.setImageResource(R.drawable.ic_pause)

            btnPlayPause.contentDescription = "Pause"

        } else {

            btnPlayPause.setImageResource(R.drawable.ic_play_arrow)

            btnPlayPause.contentDescription = "Play"

        }

        btnPlayPause.alpha = 1.0f

    }



    private fun playDvrRecording(rec: com.naksh.liteiptv.player.timeshift.DvrRecording) {

        try {

            playerEngine.playRecording(rec)

            ivPlayerChannelLogo.visibility = View.GONE

            tvChannelName.text = rec.showTitle?.takeIf { it.isNotBlank() } ?: rec.channelName

            val ttlSec = rec.getRemainingTtlSeconds()
            val retentionText = when {
                rec.retentionMode == com.naksh.liteiptv.player.timeshift.DvrRecording.RETENTION_PINNED -> "Saved · Pinned"
                ttlSec >= 86_400L -> "Saved · ${(ttlSec / 86_400L)}d left"
                ttlSec >= 3_600L -> "Saved · ${(ttlSec / 3_600L)}h left"
                else -> "Saved · ${(ttlSec / 60L).coerceAtLeast(1L)}m left"
            }

            tvChannelCategory.text = "${rec.channelName} · $retentionText"

            timeshiftHudRow.visibility = View.VISIBLE

            tvTimeshiftOffset.text = "00:00 / ${formatShortTime(rec.durationSeconds)}"

            btnGoLive.text = "LIVE"

            // Keep DVR playback controls focused & calm; reuse Star button as 1-tap Bookmark ("Moments")
            btnRecord.visibility = View.GONE
            btnFavorite.visibility = View.VISIBLE
            btnFavorite.setImageResource(R.drawable.ic_star_outline)
            btnFavorite.contentDescription = "Bookmark moment (long-press for list)"
            btnPrevChannel.visibility = View.GONE
            btnNextChannel.visibility = View.GONE

            // Hide live EPG progress since this is a recorded show

            tvPlayerCurrentShow.visibility = View.GONE

            pbPlayerShowProgress.visibility = View.GONE

            tvPlayerNextShow.visibility = View.GONE

            showHud()

            scheduleHudHide(4000L)

            AppleUi.showBanner(this, "Playing recorded show: ${rec.channelName}")

        } catch (e: Exception) {

            AppleUi.showBanner(this, "Failed to play recording: ${e.message}")

        }

    }



    private fun cycleAspectRatio() {

        playerView.resetZoom()

        currentResizeModeIndex = (currentResizeModeIndex + 1) % resizeModes.size

        val mode = resizeModes[currentResizeModeIndex]

        playerView.resizeMode = mode



        val modeName = when (mode) {

            AspectRatioFrameLayout.RESIZE_MODE_FIT -> "Fit (16:9)"

            AspectRatioFrameLayout.RESIZE_MODE_ZOOM -> "Zoom (Crop)"

            AspectRatioFrameLayout.RESIZE_MODE_FILL -> "Stretch (Fill)"

            else -> "Fit"

        }

        AppleUi.showBanner(this, "Aspect: $modeName")

    }



    private fun showChannelDrawer() {

        hudHandler.removeCallbacks(hideHudRunnable)

        val sheet = ChannelBottomSheet(

            context = this,

            allChannels = channelList,

            currentChannelId = channelList[currentIndex].id,

            forceDark = false

        ) { selectedChannel ->

            val idx = channelList.indexOfFirst { it.id == selectedChannel.id }

            if (idx != -1) {

                tuneToChannel(idx)

            }

        }

        showSheetGuarded(sheet)

    }



    private fun showEpgCatalogue() {

        hudHandler.removeCallbacks(hideHudRunnable)

        if (channelList.isEmpty()) return

        val currentChannel = channelList[currentIndex]

        val sheet = EpgCatalogueBottomSheet(

            context = this,

            allChannels = channelList,

            selectedChannelId = currentChannel.id,

            epgRepository = epgRepository,

            forceDark = false,

            onChannelTuneRequested = { targetChannel ->

                val targetIndex = channelList.indexOfFirst { it.id == targetChannel.id }

                if (targetIndex != -1 && targetIndex != currentIndex) {

                    tuneToChannel(targetIndex)

                }

            }

        )

        showSheetGuarded(sheet)

    }



    private fun showObsidianSelectorSheet(
        title: String,
        subtitle: String? = null,
        options: List<Pair<String, Boolean>>,
        onSelect: (Int) -> Unit
    ) {
        val sheet = com.naksh.liteiptv.mobile.ui.AppleUi.createSheet(this, forceDark = false)
        val themedCtx = com.naksh.liteiptv.mobile.ui.AppleUi.themedOverlayContext(this)
        val view = android.view.LayoutInflater.from(themedCtx).inflate(R.layout.dialog_selector_sheet, null)
        sheet.setContentView(view)
        com.naksh.liteiptv.mobile.ui.AppleUi.applySheetInsets(view, 20)
        view.findViewById<TextView>(R.id.tvSelectorTitle).text = title
        val subTv = view.findViewById<TextView>(R.id.tvSelectorSubtitle)
        if (!subtitle.isNullOrBlank()) {
            subTv.text = subtitle
            subTv.visibility = View.VISIBLE
        }
        val container = view.findViewById<LinearLayout>(R.id.llSelectorOptions)
        val dp = resources.displayMetrics.density
        options.forEachIndexed { idx, (label, isSelected) ->
            // Theme-aware elevated pill row + crisp right checkmark (Light / Dark / AMOLED)
            val row = LinearLayout(themedCtx).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = android.view.Gravity.CENTER_VERTICAL
                setBackgroundResource(if (isSelected) R.drawable.bg_selector_active else R.drawable.bg_selector_row)
                setPadding((16 * dp).toInt(), (13 * dp).toInt(), (16 * dp).toInt(), (13 * dp).toInt())
                minimumHeight = (48 * dp).toInt()
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                ).apply { bottomMargin = (8 * dp).toInt() }
                isClickable = true
                isFocusable = true
                setOnClickListener {
                    com.naksh.liteiptv.mobile.ui.AppleUi.hapticTap(it)
                    sheet.dismiss()
                    onSelect(idx)
                }
            }
            val tvLabel = TextView(themedCtx).apply {
                text = label
                textSize = 14f
                typeface = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.NORMAL)
                setTextColor(com.naksh.liteiptv.mobile.ui.AppleUi.resolveColor(themedCtx, if (isSelected) R.attr.vibeTextPrimary else R.attr.vibeTextSecondary))
                layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
            }
            row.addView(tvLabel)
            if (isSelected) {
                val ivCheck = ImageView(themedCtx).apply {
                    setImageResource(R.drawable.ic_check)
                    setColorFilter(com.naksh.liteiptv.mobile.ui.AppleUi.resolveColor(themedCtx, R.attr.vibeTextPrimary))
                    val sz = (18 * dp).toInt()
                    layoutParams = LinearLayout.LayoutParams(sz, sz).apply { marginStart = (12 * dp).toInt() }
                }
                row.addView(ivCheck)
            }
            container.addView(row)
        }
        showSheetGuarded(sheet)
    }

    private fun buildSectionLabel(ctx: Context, text: String, topMarginDp: Int = 0): TextView {
        val dp = resources.displayMetrics.density
        return TextView(ctx).apply {
            this.text = text
            textSize = 11f
            letterSpacing = 0.06f
            typeface = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.NORMAL)
            setTextColor(AppleUi.resolveColor(ctx, R.attr.vibeTextTertiary))
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply {
                topMargin = (topMarginDp * dp).toInt()
                bottomMargin = (8 * dp).toInt()
                marginStart = (4 * dp).toInt()
            }
        }
    }

    private fun buildOptionRow(
        ctx: Context,
        label: String,
        isSelected: Boolean,
        onClick: () -> Unit
    ): LinearLayout {
        val dp = resources.displayMetrics.density
        val row = LinearLayout(ctx).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = android.view.Gravity.CENTER_VERTICAL
            setBackgroundResource(if (isSelected) R.drawable.bg_selector_active else R.drawable.bg_selector_row)
            setPadding((16 * dp).toInt(), (12 * dp).toInt(), (16 * dp).toInt(), (12 * dp).toInt())
            minimumHeight = (48 * dp).toInt()
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply { bottomMargin = (8 * dp).toInt() }
            isClickable = true
            isFocusable = true
            setOnClickListener {
                AppleUi.hapticTap(it)
                onClick()
            }
        }
        val tvLabel = TextView(ctx).apply {
            text = label
            textSize = 14f
            typeface = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.NORMAL)
            setTextColor(AppleUi.resolveColor(ctx, if (isSelected) R.attr.vibeTextPrimary else R.attr.vibeTextSecondary))
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        }
        row.addView(tvLabel)
        if (isSelected) {
            val ivCheck = ImageView(ctx).apply {
                setImageResource(R.drawable.ic_check)
                setColorFilter(AppleUi.resolveColor(ctx, R.attr.vibeTextPrimary))
                val sz = (18 * dp).toInt()
                layoutParams = LinearLayout.LayoutParams(sz, sz).apply { marginStart = (12 * dp).toInt() }
            }
            row.addView(ivCheck)
        }
        return row
    }

    private fun buildSwitchRow(
        ctx: Context,
        title: String,
        subtitle: String,
        checked: Boolean,
        onToggle: (Boolean) -> Unit
    ): LinearLayout {
        val dp = resources.displayMetrics.density
        val switchView = androidx.appcompat.widget.SwitchCompat(ctx).apply {
            isChecked = checked
            thumbTintList = androidx.core.content.ContextCompat.getColorStateList(ctx, R.color.switch_thumb_obsidian)
            trackTintList = androidx.core.content.ContextCompat.getColorStateList(ctx, R.color.switch_track_obsidian)
            setOnCheckedChangeListener { _, isChecked ->
                AppleUi.hapticTap(this)
                onToggle(isChecked)
            }
        }
        return LinearLayout(ctx).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = android.view.Gravity.CENTER_VERTICAL
            setPadding((16 * dp).toInt(), (12 * dp).toInt(), (14 * dp).toInt(), (12 * dp).toInt())
            isClickable = true
            isFocusable = true
            setOnClickListener { switchView.toggle() }
            addView(LinearLayout(ctx).apply {
                orientation = LinearLayout.VERTICAL
                layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f).apply {
                    marginEnd = (12 * dp).toInt()
                }
                addView(TextView(ctx).apply {
                    text = title
                    textSize = 14f
                    typeface = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.NORMAL)
                    setTextColor(AppleUi.resolveColor(ctx, R.attr.vibeTextPrimary))
                })
                addView(TextView(ctx).apply {
                    text = subtitle
                    textSize = 12f
                    setTextColor(AppleUi.resolveColor(ctx, R.attr.vibeTextSecondary))
                })
            })
            addView(switchView)
        }
    }

    private fun createSectionedPlayerSheet(
        title: String,
        subtitle: String?
    ): Triple<com.google.android.material.bottomsheet.BottomSheetDialog, Context, LinearLayout> {
        val sheet = AppleUi.createSheet(this, forceDark = false)
        val themedCtx = AppleUi.themedOverlayContext(this)
        val view = android.view.LayoutInflater.from(themedCtx).inflate(R.layout.dialog_selector_sheet, null)
        sheet.setContentView(view)
        AppleUi.applySheetInsets(view, 20)
        view.findViewById<TextView>(R.id.tvSelectorTitle).text = title
        val subTv = view.findViewById<TextView>(R.id.tvSelectorSubtitle)
        if (!subtitle.isNullOrBlank()) {
            subTv.text = subtitle
            subTv.visibility = View.VISIBLE
        }
        val container = view.findViewById<LinearLayout>(R.id.llSelectorOptions)
        AppleUi.setViewBlur(playerView, 26f)
        sheet.setOnDismissListener {
            AppleUi.setViewBlur(playerView, 0f)
        }
        return Triple(sheet, themedCtx, container)
    }

    private fun showTrackSelectorDialog() {
        val (sheet, ctx, container) = createSectionedPlayerSheet(
            title = "Audio",
            subtitle = channelList.getOrNull(currentIndex)?.name
        )
        val dp = resources.displayMetrics.density

        // 1. Audio Language tracks (clean list — no "Audio:" prefix, no video quality clutter)
        container.addView(buildSectionLabel(ctx, "LANGUAGE", topMarginDp = 4))
        val audioTracks = playerEngine.getAudioTracks()
        if (audioTracks.isEmpty()) {
            container.addView(TextView(ctx).apply {
                text = "Loading audio tracks…"
                textSize = 13f
                setTextColor(AppleUi.resolveColor(ctx, R.attr.vibeTextTertiary))
                setPadding((4 * dp).toInt(), (4 * dp).toInt(), (4 * dp).toInt(), (10 * dp).toInt())
            })
        } else {
            audioTracks.forEach { track ->
                container.addView(buildOptionRow(ctx, track.title, track.isSelected) {
                    playerEngine.selectAudioTrack(track)
                    sheet.dismiss()
                    AppleUi.showBanner(this, "Audio: ${track.title}", durationMs = 1200L)
                })
            }
        }

        // 2. Compact 3-up Sound Mode segmented control (Off | Dialogue | Night)
        container.addView(buildSectionLabel(ctx, "SOUND", topMarginDp = 12))
        val segTrack = LinearLayout(ctx).apply {
            orientation = LinearLayout.HORIZONTAL
            setBackgroundResource(R.drawable.bg_segmented_track)
            setPadding((4 * dp).toInt(), (4 * dp).toInt(), (4 * dp).toInt(), (4 * dp).toInt())
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
        }
        val modes = com.naksh.liteiptv.player.audio.AudioDspMaster.DspMode.values().toList()
        var curDsp = com.naksh.liteiptv.player.audio.AudioDspMaster.DspMode.fromKey(
            com.naksh.liteiptv.data.NetworkConfig.getAudioDspMode(this)
        )
        fun renderDspSegments() {
            segTrack.removeAllViews()
            modes.forEachIndexed { idx, mode ->
                val isSel = curDsp == mode
                val shortLabel = when (mode) {
                    com.naksh.liteiptv.player.audio.AudioDspMaster.DspMode.OFF -> "Off"
                    com.naksh.liteiptv.player.audio.AudioDspMaster.DspMode.DIALOGUE -> "Dialogue"
                    com.naksh.liteiptv.player.audio.AudioDspMaster.DspMode.NIGHT -> "Night"
                }
                segTrack.addView(TextView(ctx).apply {
                    text = shortLabel
                    textSize = 13f
                    gravity = android.view.Gravity.CENTER
                    isSingleLine = true
                    typeface = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.NORMAL)
                    setTextColor(AppleUi.resolveColor(ctx, if (isSel) R.attr.vibeChipSelectedText else R.attr.vibeTextSecondary))
                    if (isSel) setBackgroundResource(R.drawable.bg_chip_selected_light)
                    layoutParams = LinearLayout.LayoutParams(0, (38 * dp).toInt(), 1f).apply {
                        if (idx < modes.lastIndex) marginEnd = (4 * dp).toInt()
                    }
                    setOnClickListener {
                        AppleUi.hapticTap(it)
                        curDsp = mode
                        com.naksh.liteiptv.data.NetworkConfig.setAudioDspMode(this@MobilePlayerActivity, mode.key)
                        playerEngine.setDspMode(mode)
                        renderDspSegments()
                    }
                })
            }
        }
        renderDspSegments()
        container.addView(segTrack)

        // 3. Audio-Only toggle (video data saver lives in Settings → Network)
        container.addView(buildSectionLabel(ctx, "LISTENING", topMarginDp = 16))
        container.addView(LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundResource(R.drawable.bg_inset_group)
            addView(buildSwitchRow(
                ctx = ctx,
                title = "Audio-Only Mode",
                subtitle = "Keep listening with screen off",
                checked = audioOnlyMode
            ) { enabled ->
                setAudioOnlyMode(enabled)
                updateAudioButtonState()
                sheet.dismiss()
            })
        })

        sheet.show()
    }

    private fun showSubtitleSelectorDialog() {
        val (sheet, ctx, container) = createSectionedPlayerSheet(
            title = "Subtitles",
            subtitle = channelList.getOrNull(currentIndex)?.name
        )
        val dp = resources.displayMetrics.density

        val subtitleTracks = playerEngine.getSubtitleTracks()
        val offTrack = subtitleTracks.firstOrNull { it.trackIndex == -1 }
        val actualTracks = subtitleTracks.filter { it.trackIndex != -1 }
        val hasEmbeddedSelected = actualTracks.any { it.isSelected }
        val hasFast = com.naksh.liteiptv.mobile.captions.CaptionEngine.hasFastModel(this)
        val hasAccents = com.naksh.liteiptv.mobile.captions.CaptionEngine.hasAccentsModel(this)

        // 1. Unified Captions list (Off + embedded broadcast CC + only installed AI caption models)
        container.addView(buildSectionLabel(ctx, "CAPTIONS", topMarginDp = 4))
        val isAllOff = !aiCaptionsActive && !hasEmbeddedSelected
        container.addView(buildOptionRow(ctx, "Off", isAllOff) {
            disableAiCaptions()
            if (offTrack != null) playerEngine.selectSubtitleTrack(offTrack)
            updateSubtitleButtonState()
            sheet.dismiss()
            AppleUi.showBanner(this, "Subtitles off", durationMs = 1100L)
        })

        actualTracks.forEach { track ->
            container.addView(buildOptionRow(ctx, track.title, track.isSelected && !aiCaptionsActive) {
                disableAiCaptions()
                playerEngine.selectSubtitleTrack(track)
                updateSubtitleButtonState()
                sheet.dismiss()
                AppleUi.showBanner(this, "Subtitles: ${track.title}", durationMs = 1200L)
            })
        }

        if (hasFast) {
            container.addView(
                buildOptionRow(
                    ctx,
                    "Live English · Fast",
                    aiCaptionsActive && aiCaptionMode == com.naksh.liteiptv.mobile.captions.CaptionMode.FAST
                ) {
                    if (offTrack != null) playerEngine.selectSubtitleTrack(offTrack, markUserPreference = false)
                    enableAiCaptions(com.naksh.liteiptv.mobile.captions.CaptionMode.FAST)
                    sheet.dismiss()
                }
            )
        }
        if (hasAccents) {
            container.addView(
                buildOptionRow(
                    ctx,
                    "Live English · Accurate",
                    aiCaptionsActive && aiCaptionMode == com.naksh.liteiptv.mobile.captions.CaptionMode.ACCENTS
                ) {
                    if (offTrack != null) playerEngine.selectSubtitleTrack(offTrack, markUserPreference = false)
                    enableAiCaptions(com.naksh.liteiptv.mobile.captions.CaptionMode.ACCENTS)
                    sheet.dismiss()
                }
            )
        }
        if (!hasFast && !hasAccents) {
            container.addView(TextView(ctx).apply {
                text = "Offline AI English models not installed on this device."
                textSize = 12f
                setTextColor(AppleUi.resolveColor(ctx, R.attr.vibeTextTertiary))
                setPadding((4 * dp).toInt(), (2 * dp).toInt(), (4 * dp).toInt(), (4 * dp).toInt())
            })
        }

        // 2. Options card (Auto-CC switch + inline System Live Caption tip)
        container.addView(buildSectionLabel(ctx, "OPTIONS", topMarginDp = 14))
        val optionsCard = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundResource(R.drawable.bg_inset_group)
        }
        optionsCard.addView(buildSwitchRow(
            ctx = ctx,
            title = "Auto-CC on Mute",
            subtitle = "Turn on captions when volume is zero",
            checked = com.naksh.liteiptv.data.NetworkConfig.isAutoCcOnMuteEnabled(this)
        ) { next ->
            com.naksh.liteiptv.data.NetworkConfig.setAutoCcOnMuteEnabled(this, next)
            if (next) checkVolumeForAutoCc()
        })
        optionsCard.addView(View(ctx).apply {
            setBackgroundColor(AppleUi.resolveColor(ctx, R.attr.vibeBorderSubtle))
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                maxOf(1, (0.5f * dp).toInt())
            ).apply {
                marginStart = (16 * dp).toInt()
                marginEnd = (16 * dp).toInt()
            }
        })
        optionsCard.addView(LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            setPadding((16 * dp).toInt(), (12 * dp).toInt(), (16 * dp).toInt(), (12 * dp).toInt())
            isClickable = true
            isFocusable = true
            setOnClickListener {
                AppleUi.hapticTap(it)
                sheet.dismiss()
                AppleUi.showBanner(
                    this@MobilePlayerActivity,
                    "Press Volume, then tap the Live Caption icon below the slider",
                    durationMs = 3000L
                )
            }
            addView(TextView(ctx).apply {
                text = "Android Live Caption"
                textSize = 14f
                typeface = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.NORMAL)
                setTextColor(AppleUi.resolveColor(ctx, R.attr.vibeTextPrimary))
            })
            addView(TextView(ctx).apply {
                text = "Volume button → Live Caption icon"
                textSize = 12f
                setTextColor(AppleUi.resolveColor(ctx, R.attr.vibeTextSecondary))
            })
        })
        container.addView(optionsCard)

        sheet.show()
    }

    private fun enableAiCaptions(mode: com.naksh.liteiptv.mobile.captions.CaptionMode) {
        aiCaptionMode = mode
        com.naksh.liteiptv.mobile.captions.CaptionPrefs.setMode(this, mode)
        val ok = captionEngine.start(mode)
        if (ok) {
            aiCaptionsActive = true
            captionAudioProcessor.enabled = true
            com.naksh.liteiptv.mobile.captions.CaptionPrefs.setEnabled(this, true)
            AppleUi.showBanner(this, "AI English Captions ON (${mode.shortLabel})", durationMs = 1400L)
        } else {
            aiCaptionsActive = false
            captionAudioProcessor.enabled = false
            AppleUi.showBanner(this, "Model not found in Android/data/com.naksh.liteiptv/files/captions")
        }
        updateSubtitleButtonState()
    }

    private fun disableAiCaptions() {
        aiCaptionsActive = false
        if (::captionAudioProcessor.isInitialized) captionAudioProcessor.enabled = false
        if (::captionEngine.isInitialized) captionEngine.stop()
        com.naksh.liteiptv.mobile.captions.CaptionPrefs.setEnabled(this, false)
        tvSubtitleOverlay.visibility = View.GONE
        tvSubtitleOverlay.text = ""
        updateSubtitleButtonState()
    }

    private fun updateAudioButtonState() {
        if (!::btnAudioTracks.isInitialized) return
        if (audioOnlyMode) {
            btnAudioTracks.setColorFilter(
                androidx.core.content.ContextCompat.getColor(this, R.color.accent_green)
            )
            btnAudioTracks.contentDescription = "Audio (Audio-Only active)"
        } else {
            btnAudioTracks.clearColorFilter()
            btnAudioTracks.contentDescription = "Audio"
        }
    }

    private fun updateSubtitleButtonState() {
        if (!::btnSubtitles.isInitialized) return
        val embeddedActive = if (::playerEngine.isInitialized) {
            playerEngine.getSubtitleTracks().any { it.trackIndex != -1 && it.isSelected }
        } else {
            false
        }
        val active = aiCaptionsActive || embeddedActive
        if (active) {
            btnSubtitles.setColorFilter(
                androidx.core.content.ContextCompat.getColor(this, R.color.accent_green)
            )
            btnSubtitles.contentDescription = when {
                autoCcActiveFromMute -> "Subtitles (Auto-CC active)"
                aiCaptionsActive -> "Subtitles (AI English active)"
                else -> "Subtitles (active)"
            }
        } else {
            btnSubtitles.clearColorFilter()
            btnSubtitles.contentDescription = "Subtitles"
        }
    }





    private fun updatePipParams() {

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {

            val builder = PictureInPictureParams.Builder()

                .setAspectRatio(Rational(16, 9))

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {

                builder.setAutoEnterEnabled(playerEngine.player.playWhenReady)

            }

            try {

                setPictureInPictureParams(builder.build())

            } catch (_: Exception) {}

        }

    }



    private fun enterPipMode() {

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {

            hideHud()

            dvrStatusPill.visibility = View.GONE

            btnUnlockScreen.visibility = View.GONE

            tvSubtitleOverlay.visibility = View.GONE

            val builder = PictureInPictureParams.Builder()

                .setAspectRatio(Rational(16, 9))

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {

                builder.setAutoEnterEnabled(true)

            }

            try {

                val entered = enterPictureInPictureMode(builder.build())

                android.util.Log.d("MobilePlayerActivity", "enterPictureInPictureMode result: $entered")

            } catch (e: Exception) {

                android.util.Log.e("MobilePlayerActivity", "enterPipMode failed", e)

            }

        }

    }



    override fun onUserLeaveHint() {

        super.onUserLeaveHint()

        val shouldPip = !audioOnlyMode && (playerEngine.player.playWhenReady || playerEngine.player.isPlaying)

        android.util.Log.d("MobilePlayerActivity", "onUserLeaveHint fired, shouldPip=$shouldPip, audioOnly=$audioOnlyMode")

        if (shouldPip) {

            enterPipMode()

        }

    }



    override fun onPictureInPictureModeChanged(

        isInPictureInPictureMode: Boolean,

        newConfig: Configuration

    ) {

        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)

        if (isInPictureInPictureMode) {

            hideHud()

            dvrStatusPill.visibility = View.GONE

            btnUnlockScreen.visibility = View.GONE

            tvSubtitleOverlay.visibility = View.GONE

            timeshiftHudRow.visibility = View.GONE

            bufferingProgress.visibility = View.GONE

            healingHudPill.visibility = View.GONE

            unrecoverableOverlay.visibility = View.GONE

        } else {

            if (isScreenLocked) {
                hideHud()
            } else {
                showHud()
            }

            if (playerEngine.dvrManager.isRecordingActive()) {

                dvrStatusPill.visibility = View.VISIBLE

            }

        }

    }



    private fun lockScreen() {
        isScreenLocked = true
        playerView.isTouchLocked = true
        hideHud()
        showUnlockPillTemporarily()
    }

    private fun unlockScreen() {
        isScreenLocked = false
        playerView.isTouchLocked = false
        hudHandler.removeCallbacks(unlockPillHideRunnable)
        btnUnlockScreen.visibility = View.GONE
        showHud()
    }

    private fun showUnlockPillTemporarily() {
        hudHandler.removeCallbacks(unlockPillHideRunnable)
        btnUnlockScreen.visibility = View.VISIBLE
        hudHandler.postDelayed(unlockPillHideRunnable, 2200L)
    }

    private fun showHud() {
        if (isScreenLocked) {
            showUnlockPillTemporarily()
            return
        }

        hudHandler.removeCallbacks(hideHudRunnable)

        topControlsHud.animate().cancel()
        bottomControlsHud.animate().cancel()
        tvSubtitleOverlay.animate().cancel()
        if (topControlsHud.visibility != View.VISIBLE) {
            topControlsHud.alpha = 0f
            topControlsHud.visibility = View.VISIBLE
        }
        if (bottomControlsHud.visibility != View.VISIBLE) {
            bottomControlsHud.alpha = 0f
            bottomControlsHud.visibility = View.VISIBLE
        }
        topControlsHud.animate().alpha(1f).setDuration(180L).start()
        bottomControlsHud.animate().alpha(1f).setDuration(180L).start()
        // Smoothly glide subtitle pill up above the visible bottom HUD controls
        val subLiftPx = -AppleUi.dp(this, 68).toFloat()
        if (AppleUi.shouldReduceMotion(this)) {
            tvSubtitleOverlay.translationY = subLiftPx
        } else {
            tvSubtitleOverlay.animate().translationY(subLiftPx).setDuration(180L).start()
        }

        scheduleHudHide(4200L)
    }

    private fun hideHud() {
        hudHandler.removeCallbacks(hideHudRunnable)
        topControlsHud.animate().cancel()
        bottomControlsHud.animate().cancel()
        tvSubtitleOverlay.animate().cancel()
        if (topControlsHud.visibility == View.VISIBLE) {
            topControlsHud.animate().alpha(0f).setDuration(180L)
                .withEndAction { topControlsHud.visibility = View.GONE; topControlsHud.alpha = 1f }.start()
        }
        if (bottomControlsHud.visibility == View.VISIBLE) {
            bottomControlsHud.animate().alpha(0f).setDuration(180L)
                .withEndAction { bottomControlsHud.visibility = View.GONE; bottomControlsHud.alpha = 1f }.start()
        }
        if (AppleUi.shouldReduceMotion(this)) {
            tvSubtitleOverlay.translationY = 0f
        } else {
            tvSubtitleOverlay.animate().translationY(0f).setDuration(180L).start()
        }
    }



    private fun scheduleHudHide(delayMs: Long = 3000L) {

        hudHandler.removeCallbacks(hideHudRunnable)

        hudHandler.postDelayed(hideHudRunnable, delayMs)

    }



    override fun onResume() {

        super.onResume()

        playerEngine.proxyShieldMode = runCatching {
            com.naksh.liteiptv.player.ProxyShieldMode.valueOf(
                com.naksh.liteiptv.data.NetworkConfig.getProxyShieldModeName(this)
            )
        }.getOrDefault(com.naksh.liteiptv.player.ProxyShieldMode.AUTO)

        hideSystemUi()

        hudHandler.post(timeshiftTrackerRunnable)

        // Respect explicit user pause on resume and avoid restarting IDLE/failed players
        val st = playerEngine.player.playbackState
        if (!playerEngine.player.isPlaying && !playerEngine.isPlayingRecording && !isPausedByUser && st != androidx.media3.common.Player.STATE_IDLE) {
            playerEngine.player.play()
        }
        if (!isPausedByUser && !playerEngine.isPlayingRecording) {
            playerEngine.resumeWatchdog()
        }
        startSessionBudgetTimer()
        channelList.getOrNull(currentIndex)?.let { startEpgTicker(it.id) }

    }



    override fun onConfigurationChanged(newConfig: Configuration) {

        super.onConfigurationChanged(newConfig)

        applyHudLayoutForOrientation(newConfig.orientation == Configuration.ORIENTATION_LANDSCAPE)

        hideSystemUi()

    }

    private fun applyHudLayoutForOrientation(isLandscape: Boolean) {
        val toolButtons = listOf(btnScreenLock, btnAspectRatio, btnSubtitles, btnAudioTracks, btnRecord)
        val primaryRow = findViewById<LinearLayout>(R.id.llBottomPrimaryRow)
        // Detach from current parent before placing into target row
        toolButtons.forEach { btn -> (btn.parent as? android.view.ViewGroup)?.removeView(btn) }
        if (isLandscape) {
            llPortraitToolsRow.visibility = View.GONE
            llBottomLeftTools.visibility = View.VISIBLE
            llBottomRightTools.visibility = View.VISIBLE
            primaryRow?.gravity = android.view.Gravity.CENTER_VERTICAL
            tvChannelCategory.visibility = View.VISIBLE
            val sz = dpToPx(48)
            val gap = dpToPx(4)
            toolButtons.forEachIndexed { idx, btn ->
                val needsGap = idx == 1 || idx == 3 || idx == 4
                btn.layoutParams = LinearLayout.LayoutParams(sz, sz).apply {
                    marginStart = if (needsGap) gap else 0
                }
            }
            llBottomLeftTools.addView(btnScreenLock)
            llBottomLeftTools.addView(btnAspectRatio)
            llBottomRightTools.addView(btnSubtitles)
            llBottomRightTools.addView(btnAudioTracks)
            llBottomRightTools.addView(btnRecord)
            btnSleepTimer.visibility = View.VISIBLE
            btnPip.visibility = View.VISIBLE
            btnTvGuide.visibility = View.VISIBLE
        } else {
            // Hide side containers + truly center transport cluster in portrait!
            llBottomLeftTools.visibility = View.GONE
            llBottomRightTools.visibility = View.GONE
            primaryRow?.gravity = android.view.Gravity.CENTER
            // Give channel name & show title 100% width in narrow portrait (prevents 0px truncation!)
            tvChannelCategory.visibility = View.GONE
            llPortraitToolsRow.visibility = View.VISIBLE
            // Evenly distribute 5 utility icons across full portrait width (zero uneven margin carry-over!)
            val h = dpToPx(48)
            toolButtons.forEach { btn ->
                btn.layoutParams = LinearLayout.LayoutParams(0, h, 1f).apply {
                    marginStart = 0
                    marginEnd = 0
                }
                llPortraitToolsRow.addView(btn)
            }
            btnSleepTimer.visibility = View.GONE
            btnPip.visibility = View.GONE
            btnTvGuide.visibility = View.GONE
        }
        // Reset pinch-zoom scale cleanly on orientation switch so aspect ratio stays honest
        playerView.resetZoom()
    }



    override fun onPause() {
        super.onPause()
        epgTickerJob?.cancel()
        hudHandler.removeCallbacks(timeshiftTrackerRunnable)

    }



    private fun hideSystemUi() {

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {

            window.insetsController?.let { controller ->

                controller.hide(WindowInsets.Type.statusBars() or WindowInsets.Type.navigationBars())

                controller.systemBarsBehavior =

                    WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE

            }

        } else {

            @Suppress("DEPRECATION")

            window.decorView.systemUiVisibility = (

                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY

                            or View.SYSTEM_UI_FLAG_LAYOUT_STABLE

                            or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION

                            or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN

                            or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION

                            or View.SYSTEM_UI_FLAG_FULLSCREEN

                    )

        }

    }



    override fun onNewIntent(intent: android.content.Intent?) {
        super.onNewIntent(intent)
        if (intent != null) setIntent(intent)

        val playRecId = intent?.getStringExtra(EXTRA_PLAY_RECORDING_ID)
        if (!playRecId.isNullOrBlank()) {
            val rec = playerEngine.dvrManager.getAllRecordings().find { it.id == playRecId }
            if (rec != null) {
                playerTuningBackdrop.visibility = View.GONE
                playDvrRecording(rec)
                return
            }
        }

        intent?.getIntExtra(EXTRA_CHANNEL_ID, -1)?.let { channelId ->
            if (channelId != -1) {
                val idx = channelList.indexOfFirst { it.id == channelId }
                if (idx != -1 && (idx != currentIndex || playerEngine.isPlayingRecording)) {
                    tuneToChannel(idx)
                }
            }
        }
    }



    override fun onStop() {
        super.onStop()
        if (sessionResumedAtMs > 0L) {
            sessionAccumulatedMs += (android.os.SystemClock.elapsedRealtime() - sessionResumedAtMs).coerceAtLeast(0L)
            sessionResumedAtMs = 0L
        }
        sessionBudgetJob?.cancel()
        playerEngine.pauseWatchdog()
        // Zero-waste background: pause cleanly unless PiP or Audio-Only Mode is active!
        if (audioOnlyMode && playerEngine.player.playWhenReady) {
            updateAudioOnlyNotification()
        } else if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N || !isInPictureInPictureMode) {
            playerEngine.player.pause()
        }
    }

    private fun startSessionBudgetTimer() {
        sessionBudgetJob?.cancel()
        val budgetMin = com.naksh.liteiptv.data.NetworkConfig.getSessionBudgetMinutes(this)
        if (budgetMin <= 0) {
            sessionResumedAtMs = 0L
            return
        }
        val now = android.os.SystemClock.elapsedRealtime()
        if (sessionResumedAtMs > 0L) {
            sessionAccumulatedMs += (now - sessionResumedAtMs).coerceAtLeast(0L)
        }
        sessionResumedAtMs = now
        val remainingMs = (budgetMin * 60_000L - sessionAccumulatedMs).coerceAtLeast(0L)
        sessionBudgetJob = lifecycleScope.launch {
            if (remainingMs > 0L) kotlinx.coroutines.delay(remainingMs)
            if (isFinishing || isDestroyed) return@launch
            sessionAccumulatedMs = 0L
            sessionResumedAtMs = 0L
            if (!isPausedByUser) {
                playerEngine.pausePlayback()
                isPausedByUser = true
                pauseStartEpoch = System.currentTimeMillis()
            }
            showHud()
            com.naksh.liteiptv.mobile.ui.AppleUi.showBanner(
                this@MobilePlayerActivity,
                "${budgetMin}m complete — good time to step away",
                actionLabel = "Close",
                durationMs = 8000L
            ) { finish() }
        }
    }

    private fun formatShortTime(sec: Long): String {
        val s = sec.coerceAtLeast(0L)
        val m = s / 60L
        val r = s % 60L
        return String.format(java.util.Locale.US, "%02d:%02d", m, r)
    }



        private fun updateFavoriteButtonState(isFav: Boolean) {

        if (::btnFavorite.isInitialized) {

            btnFavorite.setImageResource(if (isFav) R.drawable.ic_star_filled else R.drawable.ic_star_outline)

        }

    }



    private fun showSleepTimerSheet() {
        val opts = mutableListOf<Triple<String, Long, Int>>() // label, durationMs, minutesTag
        opts.add(Triple("Off", 0L, 0))
        opts.add(Triple("15 minutes", 15 * 60_000L, 15))
        opts.add(Triple("30 minutes", 30 * 60_000L, 30))
        opts.add(Triple("60 minutes", 60 * 60_000L, 60))
        opts.add(Triple("90 minutes", 90 * 60_000L, 90))
        val curShow = activeSchedule?.current
        if (curShow != null && curShow.endEpoch > System.currentTimeMillis() + 60_000L) {
            val remMs = curShow.endEpoch - System.currentTimeMillis()
            val remMin = (remMs / 60_000L).coerceAtLeast(1L)
            opts.add(Triple("End of Show (${remMin}m left)", remMs, -1))
        }
        showObsidianSelectorSheet(
            title = "Sleep Timer",
            subtitle = "Fades audio smoothly over the last 15 seconds",
            options = opts.map { (label, _, tag) -> label to (sleepTimerLabel == label || (tag == 0 && sleepTimerMinutes == 0 && sleepTimerLabel.isEmpty())) }
        ) { idx ->
            val (label, durationMs, tag) = opts[idx]
            startSleepTimer(label, durationMs, tag)
        }
    }

    private fun startSleepTimer(label: String, durationMs: Long, minutesTag: Int) {
        sleepTimerJob?.cancel()
        playerEngine.player.volume = 1.0f
        if (durationMs <= 0L) {
            sleepTimerMinutes = 0
            sleepTimerLabel = ""
            btnSleepTimer.clearColorFilter()
            AppleUi.showBanner(this, "Sleep timer off", durationMs = 1200L)
            return
        }
        sleepTimerMinutes = minutesTag
        sleepTimerLabel = label
        btnSleepTimer.setColorFilter(androidx.core.content.ContextCompat.getColor(this, R.color.accent_amber))
        AppleUi.showBanner(this, "Sleep timer: $label", durationMs = 1600L)
        sleepTimerJob = lifecycleScope.launch {
            val fadeMs = 15_000L.coerceAtMost(durationMs)
            val waitBeforeFade = (durationMs - fadeMs).coerceAtLeast(0L)
            if (waitBeforeFade > 0L) kotlinx.coroutines.delay(waitBeforeFade)
            val steps = 15
            for (i in steps downTo 1) {
                playerEngine.player.volume = i.toFloat() / steps.toFloat()
                kotlinx.coroutines.delay((fadeMs / steps).coerceAtLeast(100L))
            }
            playerEngine.player.pause()
            playerEngine.player.volume = 1.0f
            sleepTimerMinutes = 0
            sleepTimerLabel = ""
            btnSleepTimer.clearColorFilter()
            setAudioOnlyMode(false)
            AppleUi.showBanner(this@MobilePlayerActivity, "Sleep timer finished · Goodnight")
            finish()
        }
    }

    private fun setAudioOnlyMode(enabled: Boolean) {
        audioOnlyMode = enabled
        playerEngine.setAudioOnlyMode(enabled)
        updateAudioButtonState()
        if (enabled) {
            updateAudioOnlyNotification()
            tvTuningChannelName.text = "${channelList.getOrNull(currentIndex)?.name ?: "VibeTV"}\nAudio Only"
            playerTuningBackdrop.alpha = 1f
            playerTuningBackdrop.visibility = View.VISIBLE
            AppleUi.showBanner(this, "Audio-Only ON · lock screen to keep listening", durationMs = 2200L)
        } else {
            com.naksh.liteiptv.mobile.audio.AudioOnlyNotifier.cancel(this)
            playerTuningBackdrop.visibility = View.GONE
            AppleUi.showBanner(this, "Video restored", durationMs = 1200L)
        }
    }

    private fun updateAudioOnlyNotification() {
        if (!audioOnlyMode) return
        val ch = channelList.getOrNull(currentIndex)
        val showTitle = activeSchedule?.current?.title?.takeIf { it.isNotBlank() } ?: (ch?.category ?: "Live Stream")
        com.naksh.liteiptv.mobile.audio.AudioOnlyNotifier.show(
            this,
            title = ch?.name ?: "VibeTV",
            subtitle = showTitle,
            isPlaying = playerEngine.player.playWhenReady
        )
    }

    private fun registerVolumeMuteObserver() {
        unregisterVolumeMuteObserver()
        val obs = object : android.database.ContentObserver(hudHandler) {
            override fun onChange(selfChange: Boolean) {
                checkVolumeForAutoCc()
            }
        }
        volumeObserver = obs
        runCatching {
            val musicVolUri = android.provider.Settings.System.getUriFor("volume_music_speaker")
                ?: android.provider.Settings.System.CONTENT_URI
            contentResolver.registerContentObserver(musicVolUri, false, obs)
        }
    }

    private fun unregisterVolumeMuteObserver() {
        volumeObserver?.let { obs -> runCatching { contentResolver.unregisterContentObserver(obs) } }
        volumeObserver = null
    }

    private fun checkVolumeForAutoCc() {
        if (!com.naksh.liteiptv.data.NetworkConfig.isAutoCcOnMuteEnabled(this)) return
        val am = getSystemService(Context.AUDIO_SERVICE) as? android.media.AudioManager ?: return
        val vol = am.getStreamVolume(android.media.AudioManager.STREAM_MUSIC)
        if (vol == 0 && !autoCcActiveFromMute) {
            val subtitleTracks = playerEngine.getSubtitleTracks()
            val alreadyEmbedded = subtitleTracks.any { it.trackIndex != -1 && it.isSelected }
            if (aiCaptionsActive || alreadyEmbedded) {
                return
            }
            val embedded = subtitleTracks.firstOrNull { it.trackIndex != -1 }
            if (embedded != null) {
                playerEngine.selectSubtitleTrack(embedded, markUserPreference = false)
                autoCcActiveFromMute = true
                autoCcEnabledEmbedded = true
                autoCcEnabledAi = false
                updateSubtitleButtonState()
                AppleUi.showBanner(this, "Muted · Auto-CC ON", durationMs = 1200L)
            } else if (com.naksh.liteiptv.mobile.captions.CaptionEngine.hasFastModel(this)) {
                autoCcActiveFromMute = true
                autoCcEnabledEmbedded = false
                autoCcEnabledAi = true
                enableAiCaptions(com.naksh.liteiptv.mobile.captions.CaptionMode.FAST)
            }
        } else if (vol > 0 && autoCcActiveFromMute) {
            val disableEmb = autoCcEnabledEmbedded
            val disableAi = autoCcEnabledAi
            autoCcActiveFromMute = false
            autoCcEnabledEmbedded = false
            autoCcEnabledAi = false
            if (disableEmb) {
                val offTrack = playerEngine.getSubtitleTracks().firstOrNull { it.trackIndex == -1 }
                if (offTrack != null) playerEngine.selectSubtitleTrack(offTrack, markUserPreference = false)
            }
            if (disableAi && aiCaptionsActive) {
                disableAiCaptions()
            } else {
                updateSubtitleButtonState()
            }
            AppleUi.showBanner(this, "Unmuted · Auto-CC OFF", durationMs = 1000L)
        }
    }

    private fun showDvrBookmarksSheet(rec: com.naksh.liteiptv.player.timeshift.DvrRecording) {
        val bms = com.naksh.liteiptv.mobile.dvr.DvrBookmarkStore.getBookmarks(this, rec.id)
        if (bms.isEmpty()) {
            AppleUi.showBanner(this, "Tap the ★ button while watching to bookmark a moment", durationMs = 2000L)
            return
        }
        val opts = bms.map { "${formatShortTime(it.positionMs / 1000L)}  ·  ${it.label}" to false }
        showObsidianSelectorSheet(
            title = "Saved Moments",
            subtitle = rec.showTitle ?: rec.channelName,
            options = opts
        ) { idx ->
            val target = bms[idx]
            playerEngine.player.seekTo(target.positionMs)
            AppleUi.showBanner(this, "Jumped to ${formatShortTime(target.positionMs / 1000L)}", durationMs = 1200L)
        }
    }



    override fun onDestroy() {
        sleepTimerJob?.cancel()
        sessionBudgetJob?.cancel()
        unregisterVolumeMuteObserver()
        com.naksh.liteiptv.mobile.audio.AudioOnlyNotifier.cancel(this)
        if (com.naksh.liteiptv.mobile.audio.AudioOnlyNotifier.onActionCallback === audioOnlyActionCb) {
            com.naksh.liteiptv.mobile.audio.AudioOnlyNotifier.onActionCallback = null
        }
        audioOnlyActionCb = null
        if (::captionAudioProcessor.isInitialized) captionAudioProcessor.enabled = false
        if (::captionEngine.isInitialized) captionEngine.stop()
        super.onDestroy()

        // P0-MEM-01: Sever DecorView insets listener to prevent Activity & View hierarchy leak
        androidx.core.view.ViewCompat.setOnApplyWindowInsetsListener(findViewById(android.R.id.content), null)

        // P0-MEM-02: Unlink PlayerView callbacks & media player instance
        playerView.player = null
        playerView.gestureOverlay = null
        playerView.onToggleHud = null
        playerView.onToggleAspectRatio = null
        playerView.onChannelZap = null
        playerView.onLockedTap = null

        // P0-CON-03: Remove all pending Handler runnables to prevent activity context leaks
        pendingPlayRunnable = null
        hudHandler.removeCallbacksAndMessages(null)
        epgTickerJob?.cancel()
        channelTuneJob?.cancel()

        // P0-MEM-03: Sever circular callback graph before releasing player
        playerEngine.onStreamPlaybackReady = null
        playerEngine.onStreamUnrecoverable = null
        playerEngine.onStreamFailed = null
        playerEngine.onHealingProgress = null
        playerEngine.onProxyFallbackActivated = null
        playerEngine.onTimeshiftOffsetChanged = null
        playerEngine.onDvrStateChanged = null
        playerEngine.release()
    }



    private fun dpToPx(dp: Int): Int {

        return (dp * resources.displayMetrics.density).toInt()

    }



    companion object {

        const val EXTRA_CHANNEL_ID = "extra_channel_id"

        const val EXTRA_PLAY_RECORDING_ID = "extra_play_recording_id"

    }

}

