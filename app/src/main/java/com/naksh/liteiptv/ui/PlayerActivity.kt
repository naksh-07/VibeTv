package com.naksh.liteiptv.ui

import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.KeyEvent
import android.view.View
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.ui.PlayerView
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.naksh.liteiptv.R
import com.naksh.liteiptv.data.ChannelRepository
import com.naksh.liteiptv.model.Channel
import com.naksh.liteiptv.player.PlayerEngine

class PlayerActivity : AppCompatActivity() {

    private lateinit var playerEngine: PlayerEngine
    private lateinit var repository: ChannelRepository

    private lateinit var playerView: PlayerView
    private lateinit var bufferingProgress: ProgressBar
    private lateinit var channelBanner: LinearLayout
    private lateinit var tvBannerNumber: TextView
    private lateinit var tvBannerName: TextView
    private lateinit var tvBannerCategory: TextView
    private lateinit var tvBannerStatus: TextView

    // Left Channel Drawer
    private lateinit var channelDrawer: LinearLayout
    private lateinit var rvChannels: RecyclerView
    private lateinit var tvDrawerCount: TextView
    private lateinit var channelAdapter: ChannelAdapter

    // Right Audio & Subtitles Drawer
    private lateinit var trackDrawer: LinearLayout
    private lateinit var rvAudioTracks: RecyclerView
    private lateinit var rvSubtitleTracks: RecyclerView
    private lateinit var audioAdapter: TrackAdapter
    private lateinit var subtitleAdapter: TrackAdapter

    private var channelList: List<Channel> = emptyList()
    private var currentIndex: Int = 0

    private val bannerHandler = Handler(Looper.getMainLooper())
    private val hideBannerRunnable = Runnable {
        channelBanner.visibility = View.GONE
    }

    private var lastBackPressTime: Long = 0L

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_player)

        // Initialize Views
        playerView = findViewById(R.id.playerView)
        bufferingProgress = findViewById(R.id.bufferingProgress)
        channelBanner = findViewById(R.id.channelBanner)
        tvBannerNumber = findViewById(R.id.tvBannerNumber)
        tvBannerName = findViewById(R.id.tvBannerName)
        tvBannerCategory = findViewById(R.id.tvBannerCategory)
        tvBannerStatus = findViewById(R.id.tvBannerStatus)

        // Setup Left Channel Drawer
        channelDrawer = findViewById(R.id.channelDrawer)
        rvChannels = findViewById(R.id.rvChannels)
        tvDrawerCount = findViewById(R.id.tvDrawerCount)

        repository = ChannelRepository(this)
        channelList = repository.loadChannels()

        tvDrawerCount.text = "${channelList.size} Channels"

        channelAdapter = ChannelAdapter(channelList) { selectedChannel ->
            val idx = channelList.indexOfFirst { it.id == selectedChannel.id }
            if (idx != -1) {
                tuneToChannel(idx)
                hideDrawer()
            }
        }

        rvChannels.layoutManager = LinearLayoutManager(this)
        rvChannels.adapter = channelAdapter

        // Setup Right Audio & Subtitles Drawer
        trackDrawer = findViewById(R.id.trackDrawer)
        rvAudioTracks = findViewById(R.id.rvAudioTracks)
        rvSubtitleTracks = findViewById(R.id.rvSubtitleTracks)

        audioAdapter = TrackAdapter(emptyList()) { trackItem ->
            playerEngine.selectAudioTrack(trackItem)
            refreshTrackDrawer()
        }
        rvAudioTracks.layoutManager = LinearLayoutManager(this)
        rvAudioTracks.adapter = audioAdapter

        subtitleAdapter = TrackAdapter(emptyList()) { trackItem ->
            playerEngine.selectSubtitleTrack(trackItem)
            refreshTrackDrawer()
        }
        rvSubtitleTracks.layoutManager = LinearLayoutManager(this)
        rvSubtitleTracks.adapter = subtitleAdapter

        // Initialize Player Engine
        playerEngine = PlayerEngine(this)
        playerView.player = playerEngine.player

        setupPlayerListener()

        // Boot directly to last watched channel
        val lastChannelId = repository.getLastChannelId(defaultId = 1)
        val initialIdx = channelList.indexOfFirst { it.id == lastChannelId }
        currentIndex = if (initialIdx != -1) initialIdx else 0

        tuneToChannel(currentIndex)
    }

    private fun setupPlayerListener() {
        playerEngine.player.addListener(object : Player.Listener {
            override fun onPlaybackStateChanged(playbackState: Int) {
                when (playbackState) {
                    Player.STATE_BUFFERING -> {
                        bufferingProgress.visibility = View.VISIBLE
                        tvBannerStatus.text = getString(R.string.status_buffering)
                    }
                    Player.STATE_READY -> {
                        bufferingProgress.visibility = View.GONE
                        tvBannerStatus.text = getString(R.string.status_live)
                        if (trackDrawer.visibility == View.VISIBLE) {
                            refreshTrackDrawer()
                        }
                    }
                    Player.STATE_ENDED, Player.STATE_IDLE -> {
                        bufferingProgress.visibility = View.GONE
                    }
                }
            }

            override fun onPlayerError(error: PlaybackException) {
                bufferingProgress.visibility = View.GONE
                tvBannerStatus.text = "Retrying..."
                bannerHandler.postDelayed({
                    if (!isFinishing && channelList.isNotEmpty()) {
                        playerEngine.playChannel(channelList[currentIndex])
                    }
                }, 2000)
            }
        })
    }

    private fun tuneToChannel(index: Int) {
        if (channelList.isEmpty()) return
        currentIndex = (index + channelList.size) % channelList.size
        val channel = channelList[currentIndex]

        repository.setLastChannelId(channel.id)
        channelAdapter.setCurrentPlayingId(channel.id)

        playerEngine.playChannel(channel)
        showBanner(channel)
    }

    private fun showBanner(channel: Channel) {
        bannerHandler.removeCallbacks(hideBannerRunnable)

        tvBannerNumber.text = String.format("%02d", channel.id)
        tvBannerName.text = channel.name
        tvBannerCategory.text = channel.category.uppercase()
        tvBannerStatus.text = getString(R.string.status_live)

        channelBanner.visibility = View.VISIBLE
        bannerHandler.postDelayed(hideBannerRunnable, 3000)
    }

    private fun showDrawer() {
        bannerHandler.removeCallbacks(hideBannerRunnable)
        channelBanner.visibility = View.GONE
        hideTrackDrawer()

        channelDrawer.visibility = View.VISIBLE
        rvChannels.requestFocus()
        rvChannels.scrollToPosition(currentIndex)
    }

    private fun hideDrawer() {
        channelDrawer.visibility = View.GONE
        playerView.requestFocus()
    }

    private fun showTrackDrawer() {
        bannerHandler.removeCallbacks(hideBannerRunnable)
        channelBanner.visibility = View.GONE
        hideDrawer()

        refreshTrackDrawer()
        trackDrawer.visibility = View.VISIBLE
        rvAudioTracks.requestFocus()
    }

    private fun refreshTrackDrawer() {
        val audioTracks = playerEngine.getAudioTracks()
        val subtitleTracks = playerEngine.getSubtitleTracks()
        audioAdapter.updateTracks(audioTracks)
        subtitleAdapter.updateTracks(subtitleTracks)
    }

    private fun hideTrackDrawer() {
        trackDrawer.visibility = View.GONE
        playerView.requestFocus()
    }

    private fun zapNext() {
        tuneToChannel(currentIndex + 1)
    }

    private fun zapPrevious() {
        tuneToChannel(currentIndex - 1)
    }

    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
        // 1. If Left Channel Drawer is open
        if (channelDrawer.visibility == View.VISIBLE) {
            when (keyCode) {
                KeyEvent.KEYCODE_BACK, KeyEvent.KEYCODE_DPAD_RIGHT -> {
                    hideDrawer()
                    return true
                }
                KeyEvent.KEYCODE_DPAD_LEFT -> {
                    return true
                }
                else -> return super.onKeyDown(keyCode, event)
            }
        }

        // 2. If Right Audio/Subtitle Drawer is open
        if (trackDrawer.visibility == View.VISIBLE) {
            when (keyCode) {
                KeyEvent.KEYCODE_BACK, KeyEvent.KEYCODE_DPAD_LEFT -> {
                    hideTrackDrawer()
                    return true
                }
                KeyEvent.KEYCODE_DPAD_RIGHT -> {
                    return true
                }
                else -> return super.onKeyDown(keyCode, event)
            }
        }

        // 3. When watching fullscreen video
        when (keyCode) {
            KeyEvent.KEYCODE_DPAD_DOWN -> {
                zapNext()
                return true
            }
            KeyEvent.KEYCODE_DPAD_UP -> {
                zapPrevious()
                return true
            }
            KeyEvent.KEYCODE_DPAD_RIGHT -> {
                showTrackDrawer()
                return true
            }
            KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER -> {
                showDrawer()
                return true
            }
            KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE, KeyEvent.KEYCODE_MEDIA_PAUSE, KeyEvent.KEYCODE_MEDIA_PLAY -> {
                val ch = channelList.getOrNull(currentIndex)
                if (ch != null) {
                    if (playerEngine.player.isPlaying) {
                        playerEngine.pauseWithTimeshift()
                        showBanner(ch)
                        tvBannerStatus.text = "⏸ PAUSED (Timeshifting)"
                    } else {
                        playerEngine.resumeWithTimeshift()
                        showBanner(ch)
                        tvBannerStatus.text = if (playerEngine.isTimeshiftingMode) "▶ TIMESHIFT" else "LIVE"
                    }
                }
                return true
            }
            KeyEvent.KEYCODE_MEDIA_RECORD -> {
                if (playerEngine.dvrManager.isRecordingActive()) {
                    val rec = playerEngine.stopDvrRecording()
                    Toast.makeText(this, "Recording saved: ${rec?.channelName} (Auto-purges in 2h)", Toast.LENGTH_SHORT).show()
                } else {
                    val rec = playerEngine.startDvrRecording()
                    if (rec != null) {
                        Toast.makeText(this, "🔴 Recording started for ${rec.channelName}", Toast.LENGTH_SHORT).show()
                    }
                }
                return true
            }
            KeyEvent.KEYCODE_BACK -> {
                val now = System.currentTimeMillis()
                if (now - lastBackPressTime < 2000) {
                    finish()
                } else {
                    lastBackPressTime = now
                    Toast.makeText(this, R.string.exit_prompt, Toast.LENGTH_SHORT).show()
                }
                return true
            }
            in KeyEvent.KEYCODE_0..KeyEvent.KEYCODE_9 -> {
                val digit = keyCode - KeyEvent.KEYCODE_0
                val targetChannelIdx = channelList.indexOfFirst { it.id == digit }
                if (targetChannelIdx != -1) {
                    tuneToChannel(targetChannelIdx)
                }
                return true
            }
        }

        return super.onKeyDown(keyCode, event)
    }

    override fun onResume() {
        super.onResume()
        if (::playerEngine.isInitialized) {
            playerEngine.player.play()
        }
    }

    override fun onPause() {
        super.onPause()
        if (::playerEngine.isInitialized) {
            playerEngine.player.pause()
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        bannerHandler.removeCallbacksAndMessages(null)
        if (::playerEngine.isInitialized) {
            playerEngine.release()
        }
    }
}
