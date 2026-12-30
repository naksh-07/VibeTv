package com.naksh.liteiptv.ui

import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.KeyEvent
import android.view.View
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import androidx.recyclerview.widget.GridLayoutManager
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.naksh.liteiptv.R
import com.naksh.liteiptv.data.ChannelRepository
import com.naksh.liteiptv.data.EpgRepository
import com.naksh.liteiptv.data.model.EpgCatalogueShow
import com.naksh.liteiptv.data.model.EpgShow
import com.naksh.liteiptv.model.Channel
import com.naksh.liteiptv.player.PlayerEngine
import com.naksh.liteiptv.service.TvRemoteKeyService
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

class PlayerActivity : AppCompatActivity() {

    private lateinit var playerEngine: PlayerEngine
    private lateinit var repository: ChannelRepository
    private lateinit var epgRepository: EpgRepository

    private lateinit var playerView: PlayerView
    private lateinit var bufferingProgress: ProgressBar
    private lateinit var channelBanner: LinearLayout
    private lateinit var tvBannerNumber: TextView
    private lateinit var tvBannerName: TextView
    private lateinit var tvBannerCategory: TextView
    private lateinit var tvBannerStatus: TextView
    private lateinit var tvBannerCountry: TextView
    private lateinit var tvBannerSub: TextView
    private lateinit var llBannerShowRow: LinearLayout
    private lateinit var tvBannerShowTitle: TextView
    private lateinit var tvBannerShowTime: TextView
    private lateinit var pbBannerProgress: ProgressBar
    private lateinit var tvDirectChannelNumber: TextView

    // Left Channel Drawer (Legacy Fallback)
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

    // 7. Full Discovery & 24h EPG Modal Overlay Hub
    private lateinit var llTvDiscoveryHub: View
    private lateinit var tvHubNowPlaying: TextView
    private lateinit var tvHubChannelCountBadge: TextView
    private lateinit var btnTvSmartTube: TextView
    private lateinit var rvTvPillars: RecyclerView
    private lateinit var rvTvCategories: RecyclerView
    private lateinit var rvTvChannels: RecyclerView
    private lateinit var llTvEpgPanel: View
    private lateinit var tvTvEpgChannelTitle: TextView
    private lateinit var llTvEpgLiveSection: View
    private lateinit var tvTvEpgNowTime: TextView
    private lateinit var tvTvEpgRemaining: TextView
    private lateinit var tvTvEpgNowTitle: TextView
    private lateinit var pbTvEpgNowProgress: ProgressBar
    private lateinit var rvTvEpgSchedule: RecyclerView
    private lateinit var pbTvEpgScheduleLoading: ProgressBar

    private lateinit var tvPillarAdapter: TvChipAdapter
    private lateinit var tvCategoryAdapter: TvChipAdapter
    private lateinit var tvDiscoveryAdapter: TvChannelDiscoveryAdapter
    private lateinit var tvEpgScheduleAdapter: TvEpgScheduleAdapter

    private var activePillar: String = "ALL"
    private var activeCategory: String = "All"
    private var epgJob: Job? = null

    private var channelList: List<Channel> = emptyList()
    private var currentIndex: Int = 0
    private var previousChannelIndex: Int = -1

    // Multi-digit DTH Channel Direct Dialing
    private val directDialBuffer = StringBuilder()
    private val directDialHandler = Handler(Looper.getMainLooper())
    private val executeDirectDialRunnable = Runnable {
        executeDirectDial()
    }

    // Aspect Ratio Modes
    private val resizeModes = listOf(
        AspectRatioFrameLayout.RESIZE_MODE_FIT,
        AspectRatioFrameLayout.RESIZE_MODE_ZOOM,
        AspectRatioFrameLayout.RESIZE_MODE_FILL
    )
    private var currentResizeModeIndex = 0

    private val bannerHandler = Handler(Looper.getMainLooper())
    private val hideBannerRunnable = Runnable {
        channelBanner.visibility = View.GONE
    }

    // Layer 3: 800ms Debounced Ghost-Freezing for 1GB RAM TV
    private val spinnerHandler = Handler(Looper.getMainLooper())
    private val showBufferingSpinnerRunnable = Runnable {
        if (::playerEngine.isInitialized && playerEngine.player.playbackState == Player.STATE_BUFFERING) {
            bufferingProgress.visibility = View.VISIBLE
            tvBannerStatus.text = getString(R.string.status_buffering)
        }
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
        tvBannerCountry = findViewById(R.id.tvBannerCountry)
        tvBannerSub = findViewById(R.id.tvBannerSub)
        llBannerShowRow = findViewById(R.id.llBannerShowRow)
        tvBannerShowTitle = findViewById(R.id.tvBannerShowTitle)
        tvBannerShowTime = findViewById(R.id.tvBannerShowTime)
        pbBannerProgress = findViewById(R.id.pbBannerProgress)
        tvDirectChannelNumber = findViewById(R.id.tvDirectChannelNumber)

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

        // Initialize EPG
        epgRepository = EpgRepository(this)
        lifecycleScope.launch(Dispatchers.IO) {
            try {
                epgRepository.syncNowNextEpg()
            } catch (_: Exception) {}
        }

        // Initialize Discovery & 24h EPG Modal Overlay Hub
        initDiscoveryHub()

        // Background remote catalog sync (Edge SSoT)
        lifecycleScope.launch(Dispatchers.IO) {
            try {
                val syncResult = repository.syncRemoteChannels()
                if (syncResult.isSuccess) {
                    val updated = repository.loadChannels()
                    if (updated.isNotEmpty()) {
                        withContext(Dispatchers.Main) {
                            if (!isFinishing && !isDestroyed) {
                                channelList = updated
                                channelAdapter.updateChannels(channelList)
                                tvDrawerCount.text = "${channelList.size} Channels"
                                filterDiscoveryChannels()
                            }
                        }
                    }
                }
            } catch (_: Exception) {}
        }

        // Initialize Player Engine (clamped buffer for 1GB RAM: 2.5s-5s, 350ms startup)
        playerEngine = PlayerEngine(
            context = this,
            minBufferMs = 2500,
            maxBufferMs = 5000,
            bufferForPlaybackMs = 350,
            bufferForPlaybackAfterRebufferMs = 1200
        )
        playerView.player = playerEngine.player

        setupPlayerCallbacks()
        setupPlayerListener()

        // Boot directly to last watched channel
        val lastChannelId = repository.getLastChannelId(defaultId = 127)
        val initialIdx = channelList.indexOfFirst { it.id == lastChannelId }
        currentIndex = if (initialIdx != -1) initialIdx else 0

        tuneToChannel(currentIndex)
    }

    private fun initDiscoveryHub() {
        llTvDiscoveryHub = findViewById(R.id.llTvDiscoveryHub)
        tvHubNowPlaying = findViewById(R.id.tvHubNowPlaying)
        tvHubChannelCountBadge = findViewById(R.id.tvHubChannelCountBadge)
        btnTvSmartTube = findViewById(R.id.btnTvSmartTube)
        rvTvPillars = findViewById(R.id.rvTvPillars)
        rvTvCategories = findViewById(R.id.rvTvCategories)
        rvTvChannels = findViewById(R.id.rvTvChannels)
        llTvEpgPanel = findViewById(R.id.llTvEpgPanel)
        tvTvEpgChannelTitle = findViewById(R.id.tvTvEpgChannelTitle)
        llTvEpgLiveSection = findViewById(R.id.llTvEpgLiveSection)
        tvTvEpgNowTime = findViewById(R.id.tvTvEpgNowTime)
        tvTvEpgRemaining = findViewById(R.id.tvTvEpgRemaining)
        tvTvEpgNowTitle = findViewById(R.id.tvTvEpgNowTitle)
        pbTvEpgNowProgress = findViewById(R.id.pbTvEpgNowProgress)
        rvTvEpgSchedule = findViewById(R.id.rvTvEpgSchedule)
        pbTvEpgScheduleLoading = findViewById(R.id.pbTvEpgScheduleLoading)

        // SmartTube button click
        btnTvSmartTube.setOnClickListener {
            TvRemoteKeyService.launchSmartTube(this)
        }

        // Linguistic Pillars
        val pillars = listOf("ALL", "HINDI", "ENGLISH", "SUBTITLED")
        tvPillarAdapter = TvChipAdapter(pillars, 0) { selectedPillar ->
            activePillar = selectedPillar
            filterDiscoveryChannels()
        }
        rvTvPillars.layoutManager = LinearLayoutManager(this, LinearLayoutManager.HORIZONTAL, false)
        rvTvPillars.adapter = tvPillarAdapter

        // Category Chips
        val categories = listOf("All", "Movies", "Entertainment", "News", "Music", "Sports", "Infotainment", "Kids")
        tvCategoryAdapter = TvChipAdapter(categories, 0) { selectedCategory ->
            activeCategory = selectedCategory
            filterDiscoveryChannels()
        }
        rvTvCategories.layoutManager = LinearLayoutManager(this, LinearLayoutManager.HORIZONTAL, false)
        rvTvCategories.adapter = tvCategoryAdapter

        // 3-Column Focusable Channels Grid
        tvDiscoveryAdapter = TvChannelDiscoveryAdapter(
            channels = channelList,
            onChannelFocused = { channel ->
                loadEpgForDiscovery(channel)
            },
            onChannelSelected = { channel ->
                val idx = channelList.indexOfFirst { it.id == channel.id }
                if (idx != -1) {
                    tuneToChannel(idx)
                    hideDiscoveryHub()
                }
            }
        )
        rvTvChannels.layoutManager = GridLayoutManager(this, 3)
        rvTvChannels.adapter = tvDiscoveryAdapter

        // 24h EPG Schedule Timetable Recycler
        tvEpgScheduleAdapter = TvEpgScheduleAdapter(emptyList()) { show ->
            val focusedId = tvDiscoveryAdapter.getCurrentlyFocusedId()
            val idx = channelList.indexOfFirst { it.id == focusedId }
            if (idx != -1) {
                tuneToChannel(idx)
                hideDiscoveryHub()
            }
        }
        rvTvEpgSchedule.layoutManager = LinearLayoutManager(this)
        rvTvEpgSchedule.adapter = tvEpgScheduleAdapter
    }

    private fun filterDiscoveryChannels() {
        var filtered = channelList

        when (activePillar) {
            "HINDI" -> filtered = filtered.filter { it.language.equals("Hindi", ignoreCase = true) || it.language.equals("hin", ignoreCase = true) }
            "ENGLISH" -> filtered = filtered.filter { it.language.equals("English", ignoreCase = true) || it.language.equals("eng", ignoreCase = true) }
            "SUBTITLED" -> filtered = filtered.filter { it.isSubtitled }
        }

        if (!activeCategory.equals("All", ignoreCase = true)) {
            filtered = filtered.filter { it.category.equals(activeCategory, ignoreCase = true) }
        }

        tvDiscoveryAdapter.updateChannels(filtered)
        tvHubChannelCountBadge.text = "${filtered.size} Channels"

        if (filtered.isNotEmpty()) {
            val currentFocusedId = tvDiscoveryAdapter.getCurrentlyFocusedId()
            val target = filtered.find { it.id == currentFocusedId } ?: filtered.first()
            loadEpgForDiscovery(target)
        }
    }

    private fun loadEpgForDiscovery(channel: Channel) {
        tvTvEpgChannelTitle.text = "#${channel.id} ${channel.name} • ${channel.category.uppercase()}"
        pbTvEpgScheduleLoading.visibility = View.VISIBLE

        epgJob?.cancel()
        epgJob = lifecycleScope.launch(Dispatchers.IO) {
            val catalogue = epgRepository.getChannelCatalogue(channel.id, channel.name, channel.category)
            val schedule = epgRepository.getScheduleForChannel(channel.id) ?: epgRepository.fetchLiveChannelSchedule(channel.id, channel.jioId)

            withContext(Dispatchers.Main) {
                if (isFinishing || isDestroyed) return@withContext
                pbTvEpgScheduleLoading.visibility = View.GONE

                // Update current live show section
                val liveCatalogueShow = catalogue?.shows?.find { it.isLive }
                val liveShow = schedule?.current
                if (liveCatalogueShow != null) {
                    llTvEpgLiveSection.visibility = View.VISIBLE
                    tvTvEpgNowTitle.text = liveCatalogueShow.title
                    tvTvEpgNowTime.text = "${liveCatalogueShow.startTimeStr} - ${liveCatalogueShow.endTimeStr}"
                    val progress = liveCatalogueShow.progress.coerceIn(0, 100)
                    pbTvEpgNowProgress.progress = progress
                    val endsInMin = ((liveCatalogueShow.endEpoch - System.currentTimeMillis()) / 60000).coerceAtLeast(0)
                    tvTvEpgRemaining.text = "${endsInMin}m left"
                } else if (liveShow != null) {
                    val sdf = SimpleDateFormat("HH:mm", Locale.getDefault()).apply {
                        timeZone = TimeZone.getTimeZone("Asia/Kolkata")
                    }
                    llTvEpgLiveSection.visibility = View.VISIBLE
                    tvTvEpgNowTitle.text = liveShow.title
                    tvTvEpgNowTime.text = "${sdf.format(Date(liveShow.startEpoch))} - ${sdf.format(Date(liveShow.endEpoch))}"
                    val progress = liveShow.calculateProgress()
                    pbTvEpgNowProgress.progress = progress
                    tvTvEpgRemaining.text = "${liveShow.endsInMinutes}m left"
                } else {
                    llTvEpgLiveSection.visibility = View.GONE
                }

                // Update 24h schedule list
                val shows: List<EpgCatalogueShow> = catalogue?.shows ?: emptyList()
                tvEpgScheduleAdapter.updateShows(shows)

                if (schedule != null) {
                    tvDiscoveryAdapter.updateSchedule(channel.id, schedule)
                }
            }
        }
    }

    private fun showDiscoveryHub() {
        bannerHandler.removeCallbacks(hideBannerRunnable)
        channelBanner.visibility = View.GONE
        hideTrackDrawer()
        hideDrawer()

        val currentCh = channelList.getOrNull(currentIndex)
        if (currentCh != null) {
            tvHubNowPlaying.text = "● Playing: #${currentCh.id} ${currentCh.name}"
            loadEpgForDiscovery(currentCh)
        }

        llTvDiscoveryHub.visibility = View.VISIBLE
        filterDiscoveryChannels()

        // Focus the currently playing channel
        val idx = channelList.indexOfFirst { it.id == currentCh?.id }
        if (idx != -1) {
            rvTvChannels.scrollToPosition(idx)
        }
        rvTvChannels.requestFocus()
    }

    private fun hideDiscoveryHub() {
        llTvDiscoveryHub.visibility = View.GONE
        epgJob?.cancel()
        playerView.requestFocus()
    }

    private fun setupPlayerCallbacks() {
        playerEngine.onStreamPlaybackReady = { _, isProxied ->
            tvBannerStatus.text = if (isProxied) "LIVE (Shield)" else getString(R.string.status_live)
        }
        playerEngine.onHealingProgress = { _, stageDesc, attempt, total ->
            tvBannerStatus.text = if (attempt > 1) "$stageDesc ($attempt/$total)" else "Connecting..."
        }
        playerEngine.onProxyFallbackActivated = { _, _ ->
            tvBannerStatus.text = "Shield Proxying..."
        }
        playerEngine.onStreamUnrecoverable = { channel, _ ->
            tvBannerStatus.text = "${channel.name} Offline"
        }
    }

    private fun setupPlayerListener() {
        playerEngine.player.addListener(object : Player.Listener {
            override fun onPlaybackStateChanged(playbackState: Int) {
                when (playbackState) {
                    Player.STATE_BUFFERING -> {
                        // 800ms Ghost-Freezing Debounce (Perception Engine for 1GB RAM TV)
                        spinnerHandler.removeCallbacks(showBufferingSpinnerRunnable)
                        spinnerHandler.postDelayed(showBufferingSpinnerRunnable, 800)
                    }
                    Player.STATE_READY -> {
                        spinnerHandler.removeCallbacks(showBufferingSpinnerRunnable)
                        bufferingProgress.visibility = View.GONE
                        if (trackDrawer.visibility == View.VISIBLE) {
                            refreshTrackDrawer()
                        }
                    }
                    Player.STATE_ENDED, Player.STATE_IDLE -> {
                        spinnerHandler.removeCallbacks(showBufferingSpinnerRunnable)
                        bufferingProgress.visibility = View.GONE
                    }
                }
            }

            override fun onPlayerError(error: PlaybackException) {
                spinnerHandler.removeCallbacks(showBufferingSpinnerRunnable)
                bufferingProgress.visibility = View.GONE
                tvBannerStatus.text = "Healing Stream..."
            }
        })
    }

    private fun tuneToChannel(index: Int) {
        if (channelList.isEmpty()) return
        val newIndex = (index + channelList.size) % channelList.size
        if (currentIndex != newIndex) {
            previousChannelIndex = currentIndex
        }

        // Auto-save active DVR recording to prevent orphan background worker
        if (::playerEngine.isInitialized && playerEngine.dvrManager.isRecordingActive() && currentIndex != newIndex) {
            val prevChannel = channelList.getOrNull(currentIndex)
            playerEngine.stopDvrRecording()
            if (prevChannel != null) {
                Toast.makeText(this, "💾 Recording saved: ${prevChannel.name}", Toast.LENGTH_SHORT).show()
            }
        }

        spinnerHandler.removeCallbacks(showBufferingSpinnerRunnable)
        bufferingProgress.visibility = View.GONE

        currentIndex = newIndex
        val channel = channelList[currentIndex]

        repository.setLastChannelId(channel.id)
        channelAdapter.setCurrentPlayingId(channel.id)

        if (::tvHubNowPlaying.isInitialized) {
            tvHubNowPlaying.text = "● Playing: #${channel.id} ${channel.name}"
        }

        playerEngine.playChannel(channel)
        showBanner(channel)
    }

    private fun showBanner(channel: Channel) {
        bannerHandler.removeCallbacks(hideBannerRunnable)

        tvBannerNumber.text = channel.id.toString()
        tvBannerName.text = channel.name
        tvBannerCategory.text = channel.category.uppercase()
        val country = channel.country?.uppercase() ?: if (channel.language == "hin" || channel.target_lang == "Hindi") "IN" else "GL"
        tvBannerCountry.text = country
        tvBannerSub.visibility = if (channel.isSubtitled) View.VISIBLE else View.GONE
        tvBannerStatus.text = getString(R.string.status_live)

        // Asynchronously fetch current live schedule and display on banner
        lifecycleScope.launch {
            val liveSchedule = withContext(Dispatchers.IO) {
                epgRepository.fetchLiveChannelSchedule(channel.id, channel.jioId)
            }
            if (currentIndex < channelList.size && channelList[currentIndex].id == channel.id) {
                if (liveSchedule != null && liveSchedule.current != null) {
                    val program = liveSchedule.current
                    val sdf = SimpleDateFormat("HH:mm", Locale.getDefault()).apply {
                        timeZone = TimeZone.getTimeZone("Asia/Kolkata")
                    }
                    llBannerShowRow.visibility = View.VISIBLE
                    tvBannerShowTitle.text = program.title
                    tvBannerShowTime.text = "${sdf.format(Date(program.startEpoch))} - ${sdf.format(Date(program.endEpoch))}"

                    val progress = program.calculateProgress()
                    pbBannerProgress.progress = progress
                    pbBannerProgress.visibility = View.VISIBLE
                } else {
                    llBannerShowRow.visibility = View.GONE
                    pbBannerProgress.visibility = View.GONE
                }
            }
        }

        channelBanner.visibility = View.VISIBLE
        bannerHandler.postDelayed(hideBannerRunnable, 4000)
    }

    private fun toggleRecallChannel() {
        if (previousChannelIndex in channelList.indices && previousChannelIndex != currentIndex) {
            val target = previousChannelIndex
            tuneToChannel(target)
        } else {
            Toast.makeText(this, "No previous channel", Toast.LENGTH_SHORT).show()
        }
    }

    private fun handleDigitInput(digit: Int) {
        directDialHandler.removeCallbacks(executeDirectDialRunnable)

        if (directDialBuffer.length >= 4) {
            directDialBuffer.clear()
        }
        directDialBuffer.append(digit)

        tvDirectChannelNumber.text = "[ ${directDialBuffer} ]"
        tvDirectChannelNumber.visibility = View.VISIBLE

        directDialHandler.postDelayed(executeDirectDialRunnable, 1500)
    }

    private fun executeDirectDial() {
        if (directDialBuffer.isEmpty()) return
        val channelNumStr = directDialBuffer.toString()
        val channelNum = channelNumStr.toIntOrNull()
        directDialBuffer.clear()
        tvDirectChannelNumber.visibility = View.GONE

        if (channelNum != null) {
            val targetIndex = channelList.indexOfFirst { it.id == channelNum }
            if (targetIndex != -1) {
                tuneToChannel(targetIndex)
            } else {
                Toast.makeText(this, "Channel #$channelNum not found", Toast.LENGTH_SHORT).show()
            }
        }
    }

    private fun cycleAspectRatio() {
        currentResizeModeIndex = (currentResizeModeIndex + 1) % resizeModes.size
        val newMode = resizeModes[currentResizeModeIndex]
        playerView.resizeMode = newMode

        val modeName = when (newMode) {
            AspectRatioFrameLayout.RESIZE_MODE_FIT -> "Fit (Default)"
            AspectRatioFrameLayout.RESIZE_MODE_ZOOM -> "Crop / Zoom (16:9 Fill)"
            AspectRatioFrameLayout.RESIZE_MODE_FILL -> "Stretch (Full Screen)"
            else -> "Standard"
        }
        Toast.makeText(this, "Aspect Ratio: $modeName", Toast.LENGTH_SHORT).show()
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
        if (::llTvDiscoveryHub.isInitialized) {
            llTvDiscoveryHub.visibility = View.GONE
        }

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
        Log.d("PlayerActivity", "Remote onKeyDown: keyCode=$keyCode")

        // 0. If Direct Dialing is currently active
        if (directDialBuffer.isNotEmpty()) {
            when (keyCode) {
                KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER -> {
                    executeDirectDial()
                    return true
                }
                KeyEvent.KEYCODE_BACK -> {
                    directDialHandler.removeCallbacks(executeDirectDialRunnable)
                    directDialBuffer.clear()
                    tvDirectChannelNumber.visibility = View.GONE
                    return true
                }
            }
        }

        // Dedicated Remote Shortcut Keys:
        when (keyCode) {
            // YouTube Remote Button -> Launch SmartTube (org.smarttube.stable)
            KeyEvent.KEYCODE_BUTTON_4, 290 /* KEYCODE_VIDEO_APP_2 */, 294 /* KEYCODE_FEATURED_APP_2 */, 218, KeyEvent.KEYCODE_EXPLORER -> {
                TvRemoteKeyService.launchSmartTube(this)
                return true
            }

            // Netflix Remote Button -> Toggle Discovery Hub (or return to VibeTV)
            KeyEvent.KEYCODE_BUTTON_3, 289 /* KEYCODE_VIDEO_APP_1 */, 293 /* KEYCODE_FEATURED_APP_1 */, KeyEvent.KEYCODE_PROG_RED -> {
                if (::llTvDiscoveryHub.isInitialized && llTvDiscoveryHub.visibility == View.VISIBLE) {
                    hideDiscoveryHub()
                } else {
                    showDiscoveryHub()
                }
                return true
            }
        }

        // 1. If Discovery & EPG Hub is open
        if (::llTvDiscoveryHub.isInitialized && llTvDiscoveryHub.visibility == View.VISIBLE) {
            when (keyCode) {
                KeyEvent.KEYCODE_BACK, KeyEvent.KEYCODE_GUIDE, KeyEvent.KEYCODE_MENU -> {
                    hideDiscoveryHub()
                    return true
                }
                KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER -> {
                    val focusedView = currentFocus
                    if (focusedView?.id == R.id.btnTvSmartTube) {
                        TvRemoteKeyService.launchSmartTube(this)
                        return true
                    }
                    val focusedId = tvDiscoveryAdapter.getCurrentlyFocusedId()
                    if (focusedId != -1) {
                        val idx = channelList.indexOfFirst { it.id == focusedId }
                        if (idx != -1) {
                            tuneToChannel(idx)
                            hideDiscoveryHub()
                            return true
                        }
                    }
                }
            }
            return super.onKeyDown(keyCode, event)
        }

        // 2. If Left Channel Drawer is open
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

        // 3. If Right Audio/Subtitle Drawer is open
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

        // 4. When watching fullscreen video
        when (keyCode) {
            KeyEvent.KEYCODE_DPAD_DOWN, KeyEvent.KEYCODE_CHANNEL_DOWN -> {
                zapNext()
                return true
            }
            KeyEvent.KEYCODE_DPAD_UP, KeyEvent.KEYCODE_CHANNEL_UP -> {
                zapPrevious()
                return true
            }
            KeyEvent.KEYCODE_DPAD_LEFT, KeyEvent.KEYCODE_LAST_CHANNEL -> {
                toggleRecallChannel()
                return true
            }
            KeyEvent.KEYCODE_DPAD_RIGHT -> {
                showTrackDrawer()
                return true
            }
            KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER,
            KeyEvent.KEYCODE_GUIDE, KeyEvent.KEYCODE_MENU -> {
                showDiscoveryHub()
                return true
            }
            KeyEvent.KEYCODE_INFO -> {
                val ch = channelList.getOrNull(currentIndex)
                if (ch != null) showBanner(ch)
                return true
            }
            KeyEvent.KEYCODE_MEDIA_FAST_FORWARD, KeyEvent.KEYCODE_PROG_GREEN -> {
                cycleAspectRatio()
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
                handleDigitInput(digit)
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
        directDialHandler.removeCallbacksAndMessages(null)
        bannerHandler.removeCallbacksAndMessages(null)
        spinnerHandler.removeCallbacksAndMessages(null)
        epgJob?.cancel()
        if (::playerEngine.isInitialized) {
            playerEngine.release()
        }
    }
}
