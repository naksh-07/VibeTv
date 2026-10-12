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
import android.widget.ImageButton
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.ui.AspectRatioFrameLayout
import com.naksh.liteiptv.R
import com.naksh.liteiptv.data.ChannelRepository
import com.naksh.liteiptv.model.Channel
import com.naksh.liteiptv.player.PlayerEngine

class MobilePlayerActivity : AppCompatActivity() {

    private lateinit var playerEngine: PlayerEngine
    private lateinit var repository: ChannelRepository

    private lateinit var playerView: CustomPlayerView
    private lateinit var gestureOverlay: GestureOverlayView
    private lateinit var bufferingProgress: ProgressBar

    // Floating HUD
    private lateinit var topControlsHud: LinearLayout
    private lateinit var bottomControlsHud: LinearLayout
    private lateinit var tvChannelName: TextView
    private lateinit var tvChannelCategory: TextView

    private lateinit var btnMobileBack: ImageButton
    private lateinit var btnAspectRatio: ImageButton
    private lateinit var btnAudioTracks: ImageButton
    private lateinit var btnPip: ImageButton
    private lateinit var btnChannelsDrawer: ImageButton

    private lateinit var btnPrevChannel: ImageButton
    private lateinit var btnPlayPause: ImageButton
    private lateinit var btnNextChannel: ImageButton

    private var channelList: List<Channel> = emptyList()
    private var currentIndex: Int = 0

    private val hudHandler = Handler(Looper.getMainLooper())
    private val hideHudRunnable = Runnable {
        hideHud()
    }

    private val resizeModes = listOf(
        AspectRatioFrameLayout.RESIZE_MODE_FIT,
        AspectRatioFrameLayout.RESIZE_MODE_ZOOM,
        AspectRatioFrameLayout.RESIZE_MODE_FILL
    )
    private var currentResizeModeIndex = 0

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_mobile_player)

        // 1. Initialize Views
        playerView = findViewById(R.id.mobilePlayerView)
        gestureOverlay = findViewById(R.id.gestureOverlay)
        bufferingProgress = findViewById(R.id.bufferingProgress)

        topControlsHud = findViewById(R.id.topControlsHud)
        bottomControlsHud = findViewById(R.id.bottomControlsHud)
        tvChannelName = findViewById(R.id.tvMobileChannelName)
        tvChannelCategory = findViewById(R.id.tvMobileChannelCategory)

        btnMobileBack = findViewById(R.id.btnMobileBack)
        btnAspectRatio = findViewById(R.id.btnAspectRatio)
        btnAudioTracks = findViewById(R.id.btnAudioTracks)
        btnPip = findViewById(R.id.btnPip)
        btnChannelsDrawer = findViewById(R.id.btnChannelsDrawer)

        btnPrevChannel = findViewById(R.id.btnPrevChannel)
        btnPlayPause = findViewById(R.id.btnPlayPause)
        btnNextChannel = findViewById(R.id.btnNextChannel)

        btnMobileBack.setOnClickListener {
            finish()
        }

        // 2. Initialize Mobile-Tuned PlayerEngine (Fast 350ms playback start)
        playerEngine = PlayerEngine(
            context = this,
            minBufferMs = 1500,
            maxBufferMs = 3500,
            bufferForPlaybackMs = 350,
            bufferForPlaybackAfterRebufferMs = 1000,
            maxVideoWidth = 1920,
            maxVideoHeight = 1080,
            userAgent = "VibeTv/1.0 (Android Mobile; arm64-v8a)"
        )

        playerView.player = playerEngine.player
        playerView.gestureOverlay = gestureOverlay
        updatePipParams()

        // 3. Load Channels
        repository = ChannelRepository(this)
        channelList = repository.loadChannels()

        if (channelList.isEmpty()) {
            Toast.makeText(this, "No channels found in channels.json", Toast.LENGTH_LONG).show()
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

        // 5. Setup HUD Button Actions
        btnAspectRatio.setOnClickListener {
            cycleAspectRatio()
            scheduleHudHide()
        }

        btnAudioTracks.setOnClickListener {
            showTrackSelectorDialog()
            scheduleHudHide()
        }

        btnPip.setOnClickListener {
            enterPipMode()
        }

        btnChannelsDrawer.setOnClickListener {
            showChannelDrawer()
        }

        btnPrevChannel.setOnClickListener {
            tuneDelta(-1)
            scheduleHudHide()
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
            override fun onPlaybackStateChanged(playbackState: Int) {
                when (playbackState) {
                    Player.STATE_BUFFERING -> {
                        bufferingProgress.visibility = View.VISIBLE
                    }
                    Player.STATE_READY -> {
                        bufferingProgress.visibility = View.GONE
                        updatePlayPauseIcon()
                        updatePipParams()
                    }
                    Player.STATE_ENDED -> {
                        bufferingProgress.visibility = View.GONE
                    }
                    Player.STATE_IDLE -> {
                        bufferingProgress.visibility = View.GONE
                    }
                }
            }

            override fun onIsPlayingChanged(isPlaying: Boolean) {
                updatePlayPauseIcon()
                updatePipParams()
            }

            override fun onPlayerError(error: PlaybackException) {
                bufferingProgress.visibility = View.GONE
                Toast.makeText(
                    this@MobilePlayerActivity,
                    "Playback error on ${channelList[currentIndex].name}: ${error.errorCodeName}",
                    Toast.LENGTH_SHORT
                ).show()
            }
        })

        // 7. Tune to Initial Channel
        tuneToChannel(currentIndex)
        scheduleHudHide(3500L)
    }

    private fun tuneToChannel(index: Int) {
        if (index !in channelList.indices) return
        currentIndex = index
        val channel = channelList[currentIndex]

        tvChannelName.text = channel.name
        tvChannelCategory.text = "${channel.category} • LIVE"

        gestureOverlay.showChannelZap(channel.id, channel.name)
        playerEngine.playChannel(channel)

        // Save last played channel
        getSharedPreferences("vibetv_mobile_prefs", Context.MODE_PRIVATE)
            .edit()
            .putInt("last_channel_id", channel.id)
            .apply()
    }

    private fun tuneDelta(delta: Int) {
        if (channelList.isEmpty()) return
        val newIndex = (currentIndex + delta + channelList.size) % channelList.size
        tuneToChannel(newIndex)
    }

    private fun togglePlayPause() {
        val player = playerEngine.player
        if (player.isPlaying) {
            player.pause()
        } else {
            player.play()
        }
        updatePlayPauseIcon()
    }

    private fun updatePlayPauseIcon() {
        val isPlaying = playerEngine.player.isPlaying
        // Uses simple rotation / alpha feedback
        btnPlayPause.alpha = if (isPlaying) 1.0f else 0.6f
    }

    private fun cycleAspectRatio() {
        currentResizeModeIndex = (currentResizeModeIndex + 1) % resizeModes.size
        val mode = resizeModes[currentResizeModeIndex]
        playerView.resizeMode = mode

        val modeName = when (mode) {
            AspectRatioFrameLayout.RESIZE_MODE_FIT -> "Fit (16:9)"
            AspectRatioFrameLayout.RESIZE_MODE_ZOOM -> "Zoom (Crop)"
            AspectRatioFrameLayout.RESIZE_MODE_FILL -> "Stretch (Fill)"
            else -> "Fit"
        }
        Toast.makeText(this, "Aspect: $modeName", Toast.LENGTH_SHORT).show()
    }

    private fun showChannelDrawer() {
        hudHandler.removeCallbacks(hideHudRunnable)
        val sheet = ChannelBottomSheet(
            context = this,
            allChannels = channelList,
            currentChannelId = channelList[currentIndex].id
        ) { selectedChannel ->
            val idx = channelList.indexOfFirst { it.id == selectedChannel.id }
            if (idx != -1) {
                tuneToChannel(idx)
            }
        }
        sheet.show()
    }

    private fun showTrackSelectorDialog() {
        val audioTracks = playerEngine.getAudioTracks()
        val subtitleTracks = playerEngine.getSubtitleTracks()

        if (audioTracks.isEmpty() && subtitleTracks.isEmpty()) {
            Toast.makeText(this, "No alternate audio or subtitle tracks available", Toast.LENGTH_SHORT).show()
            return
        }

        val items = mutableListOf<String>()
        val actions = mutableListOf<() -> Unit>()

        // Audio Tracks
        if (audioTracks.isNotEmpty()) {
            audioTracks.forEach { track ->
                val prefix = if (track.isSelected) "✓ Audio: " else "Audio: "
                items.add(prefix + track.title)
                actions.add { playerEngine.selectAudioTrack(track) }
            }
        }

        // Subtitle Tracks
        if (subtitleTracks.isNotEmpty()) {
            subtitleTracks.forEach { track ->
                val prefix = if (track.isSelected) "✓ Sub: " else "Sub: "
                items.add(prefix + track.title)
                actions.add { playerEngine.selectSubtitleTrack(track) }
            }
        }

        AlertDialog.Builder(this, R.style.Theme_VibeTv)
            .setTitle("Audio & Subtitles")
            .setItems(items.toTypedArray()) { _, which ->
                actions[which].invoke()
            }
            .setNegativeButton("Cancel", null)
            .show()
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
        val shouldPip = playerEngine.player.playWhenReady || playerEngine.player.isPlaying
        android.util.Log.d("MobilePlayerActivity", "onUserLeaveHint fired, shouldPip=$shouldPip")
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
        } else {
            showHud()
        }
    }

    private fun showHud() {
        hudHandler.removeCallbacks(hideHudRunnable)
        topControlsHud.visibility = View.VISIBLE
        bottomControlsHud.visibility = View.VISIBLE
        scheduleHudHide(4000L)
    }

    private fun hideHud() {
        hudHandler.removeCallbacks(hideHudRunnable)
        topControlsHud.visibility = View.GONE
        bottomControlsHud.visibility = View.GONE
    }

    private fun scheduleHudHide(delayMs: Long = 3000L) {
        hudHandler.removeCallbacks(hideHudRunnable)
        hudHandler.postDelayed(hideHudRunnable, delayMs)
    }

    override fun onResume() {
        super.onResume()
        hideSystemUi()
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
        intent?.getIntExtra(EXTRA_CHANNEL_ID, -1)?.let { channelId ->
            if (channelId != -1) {
                val idx = channelList.indexOfFirst { it.id == channelId }
                if (idx != -1 && idx != currentIndex) {
                    tuneToChannel(idx)
                }
            }
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        playerEngine.release()
    }

    companion object {
        const val EXTRA_CHANNEL_ID = "extra_channel_id"
    }
}
