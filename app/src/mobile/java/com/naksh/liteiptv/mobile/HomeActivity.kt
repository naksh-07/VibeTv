package com.naksh.liteiptv.mobile

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.os.Build
import android.os.Bundle
import android.text.Editable
import android.text.TextWatcher
import android.view.Gravity
import android.view.View
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.GridLayoutManager
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout
import coil.load
import com.naksh.liteiptv.R
import com.naksh.liteiptv.data.ChannelRepository
import com.naksh.liteiptv.data.EpgRepository
import com.naksh.liteiptv.data.NetworkConfig
import com.naksh.liteiptv.data.model.ChannelSchedule
import com.naksh.liteiptv.mobile.ai.AiChannelPick
import com.naksh.liteiptv.mobile.ai.AiTopPick
import com.naksh.liteiptv.mobile.ai.DailyCurationOrchestrator
import com.naksh.liteiptv.mobile.ai.DailyCurationWorker
import com.naksh.liteiptv.mobile.ai.DailyEpgCollector
import com.naksh.liteiptv.mobile.ai.GeminiRecommendationEngine
import com.naksh.liteiptv.mobile.ai.IstScheduleCalculator
import com.naksh.liteiptv.mobile.ai.RecommendationStore
import com.naksh.liteiptv.mobile.notify.NotificationPrefsManager
import com.naksh.liteiptv.mobile.notify.ShowNotificationScheduler
import com.naksh.liteiptv.model.Channel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class HomeActivity : AppCompatActivity() {

    private lateinit var repository: ChannelRepository
    private val epgRepository = EpgRepository()
    private var allChannels: List<Channel> = emptyList()

    private lateinit var tvHomeTotalCount: TextView
    private lateinit var ivHomeSync: ImageView
    private lateinit var ivHomeTvGuide: ImageView
    private lateinit var ivHomeSettings: ImageView
    private lateinit var etHomeSearch: EditText
    private lateinit var ivHomeClearSearch: ImageView
    private lateinit var rvHomePillars: RecyclerView
    private lateinit var rvHomeCategories: RecyclerView
    private lateinit var cardResumeLastWatched: LinearLayout
    private lateinit var tvResumeChannelName: TextView
    private var ivResumeLogo: ImageView? = null
    private var tvResumeBadge: TextView? = null
    private var tvResumeShowTitle: TextView? = null
    private var pbResumeProgress: ProgressBar? = null
    private var tvResumeShowMeta: TextView? = null
    private lateinit var swipeHomeRefresh: SwipeRefreshLayout
    private lateinit var llHomeEmptyState: LinearLayout
    private lateinit var rvHomeChannels: RecyclerView

    private lateinit var channelAdapter: HomeChannelAdapter
    private lateinit var pillarAdapter: PillarChipAdapter
    private lateinit var categoryAdapter: CategoryChipAdapter

    private var activePillar: String = "all" // Show all 22 curated channels in minimal Live tab
    private var activeCategory: String = "All"
    private var searchQuery: String = ""
    private var lastWatchedChannel: Channel? = null
    private lateinit var favoritesManager: com.naksh.liteiptv.data.FavoritesManager

    private lateinit var tabLiveChannels: TextView
    private lateinit var tabDailyTop5: TextView
    private lateinit var llHomeLiveFilterBar: LinearLayout
    private lateinit var chipFilterFavorites: TextView
    private lateinit var chipFilterAll: TextView
    private lateinit var tvFavoritesHint: TextView
    private lateinit var svHomeTop5: android.widget.ScrollView
    private lateinit var tvAiPicksBannerText: TextView
    private lateinit var btnAiPicksRefresh: TextView
    private lateinit var llTop5List: LinearLayout
    private lateinit var chipPicksFavOnly: TextView
    private lateinit var chipPicksAllChannels: TextView
    private lateinit var llChannelPicksList: LinearLayout
    private var cachedFallbackHighlights: List<org.json.JSONObject>? = null
    private lateinit var btnOpenFullGuideFromTop5: TextView

    private lateinit var notifyPrefs: NotificationPrefsManager
    private lateinit var recommendationStore: RecommendationStore
    private var picksFavoritesOnly: Boolean = false
    private var showingTop5Tab: Boolean = false

    private val notificationPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) {
            ShowNotificationScheduler.rescheduleAllForToday(this)
            Toast.makeText(this, "5-min show alerts enabled!", Toast.LENGTH_SHORT).show()
        } else {
            Toast.makeText(this, "Notification permission denied — alerts won't appear", Toast.LENGTH_SHORT).show()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_home)

        // 1. Initialize Views
        tvHomeTotalCount = findViewById(R.id.tvHomeTotalCount)
        ivHomeSync = findViewById(R.id.ivHomeSync)
        ivHomeTvGuide = findViewById(R.id.ivHomeTvGuide)
        ivHomeSettings = findViewById(R.id.ivHomeSettings)
        etHomeSearch = findViewById(R.id.etHomeSearch)
        ivHomeClearSearch = findViewById(R.id.ivHomeClearSearch)
        rvHomePillars = findViewById(R.id.rvHomePillars)
        rvHomeCategories = findViewById(R.id.rvHomeCategories)
        cardResumeLastWatched = findViewById(R.id.cardResumeLastWatched)
        tvResumeChannelName = findViewById(R.id.tvResumeChannelName)
        ivResumeLogo = findViewById(R.id.ivResumeLogo)
        tvResumeBadge = findViewById(R.id.tvResumeBadge)
        tvResumeShowTitle = findViewById(R.id.tvResumeShowTitle)
        pbResumeProgress = findViewById(R.id.pbResumeProgress)
        tvResumeShowMeta = findViewById(R.id.tvResumeShowMeta)
        swipeHomeRefresh = findViewById(R.id.swipeHomeRefresh)
        llHomeEmptyState = findViewById(R.id.llHomeEmptyState)
        rvHomeChannels = findViewById(R.id.rvHomeChannels)
        tabLiveChannels = findViewById(R.id.tabLiveChannels)
        tabDailyTop5 = findViewById(R.id.tabDailyTop5)
        llHomeLiveFilterBar = findViewById(R.id.llHomeLiveFilterBar)
        chipFilterFavorites = findViewById(R.id.chipFilterFavorites)
        chipFilterAll = findViewById(R.id.chipFilterAll)
        tvFavoritesHint = findViewById(R.id.tvFavoritesHint)
        svHomeTop5 = findViewById(R.id.svHomeTop5)
        tvAiPicksBannerText = findViewById(R.id.tvAiPicksBannerText)
        btnAiPicksRefresh = findViewById(R.id.btnAiPicksRefresh)
        llTop5List = findViewById(R.id.llTop5List)
        chipPicksFavOnly = findViewById(R.id.chipPicksFavOnly)
        chipPicksAllChannels = findViewById(R.id.chipPicksAllChannels)
        llChannelPicksList = findViewById(R.id.llChannelPicksList)
        btnOpenFullGuideFromTop5 = findViewById(R.id.btnOpenFullGuideFromTop5)

        tabLiveChannels.setOnClickListener { switchHomeTab(showTop5 = false) }
        tabDailyTop5.setOnClickListener { switchHomeTab(showTop5 = true) }
        btnOpenFullGuideFromTop5.setOnClickListener { showEpgCatalogue() }

        chipFilterFavorites.setOnClickListener {
            activePillar = "favorites"
            updateLiveFilterChips()
            filterChannels()
        }
        chipFilterAll.setOnClickListener {
            activePillar = "all"
            updateLiveFilterChips()
            filterChannels()
        }
        chipPicksFavOnly.setOnClickListener {
            picksFavoritesOnly = true
            updatePicksFilterChips()
            renderTodayPicksTab()
        }
        chipPicksAllChannels.setOnClickListener {
            picksFavoritesOnly = false
            updatePicksFilterChips()
            renderTodayPicksTab()
        }
        btnAiPicksRefresh.setOnClickListener {
            val apiKey = NetworkConfig.getGeminiApiKey(this)
            if (apiKey.isBlank()) {
                showSettingsSheet()
            } else {
                triggerManualAiCurationFromTab()
            }
        }

        // Android 15 Edge-to-Edge: Apply window insets for status & navigation bars
        val rootLayout = findViewById<View>(R.id.llHomeRoot)
        ViewCompat.setOnApplyWindowInsetsListener(rootLayout) { _, insets ->
            val systemBars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            rootLayout.setPadding(systemBars.left, systemBars.top, systemBars.right, 0)
            val bottomPadding = systemBars.bottom + (16 * resources.displayMetrics.density).toInt()
        // Apply bottom inset to both Live grid and Today's Picks scroll view
            svHomeTop5.setPadding(
                svHomeTop5.paddingLeft,
                svHomeTop5.paddingTop,
                svHomeTop5.paddingRight,
                bottomPadding
            )
            rvHomeChannels.setPadding(
                rvHomeChannels.paddingLeft,
                rvHomeChannels.paddingTop,
                rvHomeChannels.paddingRight,
                bottomPadding
            )
            insets
        }

        // Setup SwipeRefreshLayout colors
        swipeHomeRefresh.setColorSchemeResources(
            R.color.apple_blue,
            R.color.apple_live_red
        )
        swipeHomeRefresh.setOnRefreshListener {
            syncChannelsFromCloud(showToast = true)
            syncEpgData()
        }

        ivHomeSync.setOnClickListener {
            ivHomeSync.animate().rotationBy(360f).setDuration(600).start()
            swipeHomeRefresh.isRefreshing = true
            syncChannelsFromCloud(showToast = true)
            syncEpgData()
        }

        ivHomeTvGuide.setOnClickListener {
            showEpgCatalogue()
        }

        ivHomeSettings.setOnClickListener {
            showSettingsSheet()
        }

        // 2. Load Channels (Local Cache / Bundled Assets)
        favoritesManager = com.naksh.liteiptv.data.FavoritesManager(this)
        notifyPrefs = NotificationPrefsManager(this)
        recommendationStore = RecommendationStore(this)
        repository = ChannelRepository(this)
        allChannels = repository.loadChannels()

        if (allChannels.isEmpty()) {
            Toast.makeText(this, "No channels found in channels.json", Toast.LENGTH_LONG).show()
            finish()
            return
        }

        val favCount = favoritesManager.getFavoriteCount(allChannels)
        activePillar = if (favCount > 0) "favorites" else "all"
        picksFavoritesOnly = favCount > 0
        updateLiveFilterChips()
        updatePicksFilterChips()

        // 3. Setup Linguistic Pillars Bar
        val pillars = buildPillarList()
        pillarAdapter = PillarChipAdapter(pillars, selectedKey = activePillar) { selectedPillar ->
            activePillar = selectedPillar.key
            activeCategory = "All"
            rebuildCategoryChips()
            filterChannels()
        }
        rvHomePillars.layoutManager = LinearLayoutManager(this, LinearLayoutManager.HORIZONTAL, false)
        rvHomePillars.adapter = pillarAdapter

        // 4. Setup Category Chips
        rebuildCategoryChips()

        // 5. Setup Channel Grid (2 Columns, Vertical)
        channelAdapter = HomeChannelAdapter(
            channels = emptyList(),
            onChannelClick = { channel -> openPlayer(channel.id) },
            onGuideClick = { channel -> showEpgCatalogue(channel.id) },
            isFavorite = { id -> favoritesManager.isFavorite(id) },
            onFavoriteClick = { channel ->
                val isFav = favoritesManager.toggleFavorite(channel.id)
                channelAdapter.refreshChannel(channel.id)
                rebuildPillarChips()
                updateLiveFilterChips()
                ShowNotificationScheduler.rescheduleAllForToday(this)
                if (activePillar == "favorites") {
                    filterChannels()
                }
                val msg = if (isFav) "⭐ Added ${channel.name} to Favorites" else "Removed from Favorites"
                Toast.makeText(this, msg, Toast.LENGTH_SHORT).show()
            }
        )
        rvHomeChannels.layoutManager = GridLayoutManager(this, calculateGridSpanCount())
        rvHomeChannels.adapter = channelAdapter
        rvHomeChannels.setHasFixedSize(true)
        rvHomeChannels.isNestedScrollingEnabled = true

        // 6. Setup Search Filter
        etHomeSearch.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
            override fun onTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {
                searchQuery = s?.toString()?.trim() ?: ""
                ivHomeClearSearch.visibility = if (searchQuery.isNotEmpty()) View.VISIBLE else View.GONE
                filterChannels()
            }
            override fun afterTextChanged(s: Editable?) {}
        })

        ivHomeClearSearch.setOnClickListener {
            etHomeSearch.setText("")
        }

        // 7. Resume Last Watched Card Click
        cardResumeLastWatched.setOnClickListener {
            lastWatchedChannel?.let { channel ->
                openPlayer(channel.id)
            }
        }

        epgRepository.init(this)

        // Apply initial filter (Favorites if set, else All 22)
        filterChannels()
        syncEpgData()

        // 8. Stale-While-Revalidate Cloud Playlist Sync + 5 AM IST AI Catch-Up
        syncChannelsFromCloud(showToast = false)
        // Cancel any legacy 5 AM background WorkManager job; daily AI runs ONLY when user opens app.
        DailyCurationWorker.cancelScheduled(this)
        runCatchUpAiCurationIfNeeded()
    }

    private fun buildPillarList(): List<PillarItem> {
        var hindiCount = 0
        var englishCount = 0
        var subtitledCount = 0

        for (c in allChannels) {
            if (isHindiChannel(c)) hindiCount++
            if (isEnglishChannel(c)) englishCount++
            if (c.isSubtitled) subtitledCount++
        }

        val favCount = favoritesManager.getFavoriteCount(allChannels)
        val list = mutableListOf<PillarItem>()
        if (favCount > 0) {
            list.add(PillarItem("favorites", "⭐ Favorites", favCount))
        }
        list.add(PillarItem("hindi", "🇮🇳 Hindi", hindiCount))
        list.add(PillarItem("english", "🌍 English", englishCount))
        list.add(PillarItem("subtitled", "💬 Subtitled", subtitledCount))
        list.add(PillarItem("all", "🌟 All", allChannels.size))
        return list
    }

    private fun rebuildPillarChips() {
        if (::pillarAdapter.isInitialized) {
            pillarAdapter.updatePillars(buildPillarList(), activePillar)
        }
    }

    private fun isHindiChannel(channel: Channel): Boolean {
        return channel.language == "hin" ||
                channel.target_lang.equals("Hindi", ignoreCase = true)
    }

    private fun isEnglishChannel(channel: Channel): Boolean {
        return channel.language == "eng" ||
                channel.target_lang.equals("English", ignoreCase = true)
    }

    private fun getChannelsForActivePillar(): List<Channel> {
        return when (activePillar) {
            "favorites" -> allChannels.filter { favoritesManager.isFavorite(it.id) }
            "hindi" -> allChannels.filter { isHindiChannel(it) }
            "english" -> allChannels.filter { isEnglishChannel(it) }
            "subtitled" -> allChannels.filter { it.isSubtitled }
            else -> allChannels
        }
    }

    private fun rebuildCategoryChips() {
        val pillarChannels = getChannelsForActivePillar()
        val categories = mutableListOf("All")
        categories.addAll(pillarChannels.map { it.category }.distinct().sorted())

        categoryAdapter = CategoryChipAdapter(categories, selectedCategory = activeCategory) { selectedCategory ->
            activeCategory = selectedCategory
            filterChannels()
        }
        rvHomeCategories.layoutManager = LinearLayoutManager(this, LinearLayoutManager.HORIZONTAL, false)
        rvHomeCategories.adapter = categoryAdapter
    }

    private fun syncChannelsFromCloud(showToast: Boolean = false) {
        lifecycleScope.launch(Dispatchers.IO) {
            val result = repository.syncRemoteChannels()
            withContext(Dispatchers.Main) {
                swipeHomeRefresh.isRefreshing = false
            }
            result.onSuccess { updatedList ->
                withContext(Dispatchers.Main) {
                    if (updatedList.size != allChannels.size || updatedList != allChannels) {
                        allChannels = updatedList
                        pillarAdapter.updatePillars(buildPillarList(), activePillar)
                        rebuildCategoryChips()
                        updateLiveFilterChips()
                        filterChannels()

                        if (showToast) {
                            Toast.makeText(
                                this@HomeActivity,
                                "Synced ${allChannels.size} channels from cloud!",
                                Toast.LENGTH_SHORT
                            ).show()
                        }
                        syncEpgData()
                    } else if (showToast) {
                        Toast.makeText(
                            this@HomeActivity,
                            "Playlist is up to date (${allChannels.size} channels)",
                            Toast.LENGTH_SHORT
                        ).show()
                    }
                }
            }.onFailure { err ->
                if (showToast) {
                    withContext(Dispatchers.Main) {
                        Toast.makeText(this@HomeActivity, "Sync failed: ${err.message}", Toast.LENGTH_SHORT).show()
                    }
                }
            }
        }
    }

    private var epgTickerJob: Job? = null

    private fun syncEpgData() {
        lifecycleScope.launch(Dispatchers.IO) {
            epgRepository.syncNowNextEpg()
            withContext(Dispatchers.Main) {
                if (lifecycle.currentState.isAtLeast(androidx.lifecycle.Lifecycle.State.RESUMED)) {
                    refreshEpgProgressOnUi()
                    startEpgTicker()
                }
            }
        }
    }

    private suspend fun refreshEpgProgressOnUi() {
        val scheduleMap = mutableMapOf<Int, ChannelSchedule>()
        for (ch in allChannels) {
            val sched = epgRepository.getScheduleForChannel(ch.id)
            if (sched != null) {
                scheduleMap[ch.id] = sched
            }
        }
        withContext(Dispatchers.Main) {
            channelAdapter.setSchedules(scheduleMap)
        }
    }

    private fun startEpgTicker() {
        epgTickerJob?.cancel()
        epgTickerJob = lifecycleScope.launch(Dispatchers.IO) {
            while (isActive) {
                delay(15000L) // Refresh progress interpolation every 15 seconds
                if (!lifecycle.currentState.isAtLeast(androidx.lifecycle.Lifecycle.State.RESUMED)) {
                    break
                }
                val scheduleMap = mutableMapOf<Int, ChannelSchedule>()
                for (ch in allChannels) {
                    val sched = epgRepository.getScheduleForChannel(ch.id)
                    if (sched != null) {
                        scheduleMap[ch.id] = sched
                    }
                }
                withContext(Dispatchers.Main) {
                    channelAdapter.setSchedules(scheduleMap)
                }
            }
        }
    }

    private fun calculateGridSpanCount(): Int {
        val widthDp = resources.configuration.screenWidthDp
        return when {
            widthDp >= 900 -> 4
            widthDp >= 600 -> 3
            else -> 2
        }
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        (rvHomeChannels.layoutManager as? GridLayoutManager)?.spanCount = calculateGridSpanCount()
    }

    override fun onResume() {
        super.onResume()
        updateResumeCard()
        rebuildPillarChips()
        updateLiveFilterChips()
        if (activePillar == "favorites" && !showingTop5Tab) {
            filterChannels()
        }
        if (showingTop5Tab) {
            renderTodayPicksTab()
        }
        startEpgTicker()
    }

    override fun onPause() {
        super.onPause()
        epgTickerJob?.cancel()
    }

    override fun onDestroy() {
        super.onDestroy()
        epgTickerJob?.cancel()
        findViewById<View>(R.id.llHomeRoot)?.let { ViewCompat.setOnApplyWindowInsetsListener(it, null) }
    }

    private fun updateResumeCard() {
        cardResumeLastWatched.visibility = View.GONE
    }

    private fun filterChannels() {
        if (showingTop5Tab) {
            renderTodayPicksTab()
            return
        }
        val pillarChannels = getChannelsForActivePillar()

        val filtered = pillarChannels.filter { channel ->
            val matchesCategory = (activeCategory == "All" || channel.category.equals(activeCategory, ignoreCase = true))
            val matchesQuery = (searchQuery.isEmpty() ||
                    channel.name.contains(searchQuery, ignoreCase = true) ||
                    channel.category.contains(searchQuery, ignoreCase = true) ||
                    channel.id.toString() == searchQuery)
            matchesCategory && matchesQuery
        }

        channelAdapter.updateList(filtered)
        updateCount(filtered.size)

        if (filtered.isEmpty()) {
            llHomeEmptyState.visibility = View.VISIBLE
            rvHomeChannels.visibility = View.GONE
            val ivEmpty = findViewById<ImageView>(R.id.ivEmptyStateIcon)
            val tvTitle = findViewById<TextView>(R.id.tvEmptyStateTitle)
            val tvSub = findViewById<TextView>(R.id.tvEmptyStateSub)
            val btnBrowse = findViewById<android.widget.Button>(R.id.btnEmptyBrowseAll)
            if (activePillar == "favorites" && searchQuery.isEmpty()) {
                ivEmpty?.setImageResource(R.drawable.ic_star_outline)
                tvTitle?.text = "No favorites pinned yet"
                tvSub?.text = "Tap ☆ on any channel card to pin your go-to lineup here."
                btnBrowse?.visibility = View.VISIBLE
                btnBrowse?.text = "Browse All (${allChannels.size})"
                btnBrowse?.setOnClickListener {
                    activePillar = "all"
                    updateLiveFilterChips()
                    filterChannels()
                }
            } else {
                ivEmpty?.setImageResource(R.drawable.ic_search)
                tvTitle?.text = "No channels found"
                tvSub?.text = "Try searching for another name or category."
                btnBrowse?.visibility = View.GONE
            }
        } else {
            llHomeEmptyState.visibility = View.GONE
            rvHomeChannels.visibility = View.VISIBLE
        }

        cardResumeLastWatched.visibility = View.GONE
    }

    private fun updateCount(count: Int) {
        tvHomeTotalCount.text = "$count Channels"
    }

    private fun openPlayer(channelId: Int) {
        val intent = Intent(this, MobilePlayerActivity::class.java).apply {
            putExtra(MobilePlayerActivity.EXTRA_CHANNEL_ID, channelId)
        }
        startActivity(intent)
    }

    private fun showSettingsSheet() {
        val sheet = SettingsBottomSheet(
            context = this,
            allChannels = allChannels,
            onRequestNotificationPermission = { requestNotificationPermissionIfNeeded() },
            onAiCuratedUpdated = {
                if (showingTop5Tab) {
                    renderTodayPicksTab()
                }
            },
            onSaveAndSync = {
                swipeHomeRefresh.isRefreshing = true
                syncChannelsFromCloud(showToast = true)
            },
            onClearCache = {
                allChannels = repository.clearCacheAndReload()
                rebuildPillarChips()
                rebuildCategoryChips()
                updateLiveFilterChips()
                filterChannels()
                Toast.makeText(this, "Cache cleared. Reloading from cloud...", Toast.LENGTH_SHORT).show()
                swipeHomeRefresh.isRefreshing = true
                syncChannelsFromCloud(showToast = true)
            }
        )
        sheet.show()
    }

    private fun requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            !ShowNotificationScheduler.hasNotificationPermission(this)
        ) {
            notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
    }

    private fun updateLiveFilterChips() {
        val favCount = if (::favoritesManager.isInitialized) favoritesManager.getFavoriteCount(allChannels) else 0
        val totalCount = allChannels.size
        chipFilterFavorites.text = "⭐ Favorites ($favCount)"
        chipFilterAll.text = "All ($totalCount)"

        val isFavActive = (activePillar == "favorites")
        chipFilterFavorites.setBackgroundResource(
            if (isFavActive) R.drawable.bg_chip_selected_light else R.drawable.bg_chip_unselected_light
        )
        chipFilterFavorites.setTextColor(getColor(if (isFavActive) R.color.black else R.color.text_primary))

        chipFilterAll.setBackgroundResource(
            if (!isFavActive) R.drawable.bg_chip_selected_light else R.drawable.bg_chip_unselected_light
        )
        chipFilterAll.setTextColor(getColor(if (!isFavActive) R.color.black else R.color.text_primary))

        tvFavoritesHint.visibility = if (favCount in 1..6) View.GONE else View.VISIBLE
        tvFavoritesHint.text = if (favCount == 0) "Tap ☆ to pin 4–6" else "$favCount pinned"
    }

    private fun updatePicksFilterChips() {
        chipPicksFavOnly.setBackgroundResource(
            if (picksFavoritesOnly) R.drawable.bg_chip_selected_light else R.drawable.bg_chip_unselected_light
        )
        chipPicksFavOnly.setTextColor(getColor(if (picksFavoritesOnly) R.color.black else R.color.text_secondary))

        chipPicksAllChannels.setBackgroundResource(
            if (!picksFavoritesOnly) R.drawable.bg_chip_selected_light else R.drawable.bg_chip_unselected_light
        )
        chipPicksAllChannels.setTextColor(getColor(if (!picksFavoritesOnly) R.color.black else R.color.text_secondary))
    }

    private fun showEpgCatalogue(channelId: Int? = null) {
        if (allChannels.isEmpty()) return
        val targetId = channelId ?: lastWatchedChannel?.id ?: allChannels.first().id
        val sheet = EpgCatalogueBottomSheet(
            context = this,
            allChannels = allChannels,
            selectedChannelId = targetId,
            epgRepository = epgRepository,
            onChannelTuneRequested = { channel ->
                openPlayer(channel.id)
            }
        )
        sheet.show()
    }

    private fun switchHomeTab(showTop5: Boolean) {
        showingTop5Tab = showTop5
        if (showTop5) {
            tabDailyTop5.setBackgroundResource(R.drawable.bg_pill_light)
            tabDailyTop5.backgroundTintList = android.content.res.ColorStateList.valueOf(getColor(R.color.white))
            tabDailyTop5.setTextColor(getColor(R.color.black))
            tabLiveChannels.background = null
            tabLiveChannels.setTextColor(getColor(R.color.text_secondary))
            llHomeLiveFilterBar.visibility = View.GONE
            rvHomeChannels.visibility = View.GONE
            llHomeEmptyState.visibility = View.GONE
            svHomeTop5.visibility = View.VISIBLE
            renderTodayPicksTab()
        } else {
            tabLiveChannels.setBackgroundResource(R.drawable.bg_pill_light)
            tabLiveChannels.backgroundTintList = android.content.res.ColorStateList.valueOf(getColor(R.color.white))
            tabLiveChannels.setTextColor(getColor(R.color.black))
            tabDailyTop5.background = null
            tabDailyTop5.setTextColor(getColor(R.color.text_secondary))
            llHomeLiveFilterBar.visibility = View.VISIBLE
            svHomeTop5.visibility = View.GONE
            updateLiveFilterChips()
            filterChannels()
        }
    }

    private fun runCatchUpAiCurationIfNeeded() {
        lifecycleScope.launch(Dispatchers.IO) {
            val aiEnabled = NetworkConfig.isAiRecommendationsEnabled(this@HomeActivity)
            val apiKey = NetworkConfig.getGeminiApiKey(this@HomeActivity)
            val todayIst = IstScheduleCalculator.currentIstDateString()
            val cached = recommendationStore.loadCuration()

            val needsAiToday = aiEnabled && apiKey.isNotBlank() &&
                (cached == null || (IstScheduleCalculator.isPastToday5AmIst() && cached.istDate != todayIst))

            if (needsAiToday) {
                val res = DailyCurationOrchestrator.runOnce(this@HomeActivity, forceAiRequest = false)
                if (res is GeminiRecommendationEngine.CurationResult.Success) {
                    withContext(Dispatchers.Main) {
                        if (showingTop5Tab) {
                            renderTodayPicksTab()
                        }
                    }
                }
            } else {
                // Keep 24h snapshot warm for Followed Show alarms even if AI already ran today
                if (recommendationStore.loadEpgSnapshot().isEmpty()) {
                    val bundles = DailyEpgCollector(this@HomeActivity, epgRepository).collectAllChannels24h(allChannels)
                    if (bundles.isNotEmpty()) {
                        recommendationStore.saveEpgSnapshot(bundles)
                        ShowNotificationScheduler.rescheduleAllForToday(this@HomeActivity)
                    }
                }
            }
        }
    }

    private fun triggerManualAiCurationFromTab() {
        tvAiPicksBannerText.text = "Refreshing ${allChannels.size}-channel EPG & Gemini curation..."
        btnAiPicksRefresh.isEnabled = false
        lifecycleScope.launch {
            val res = DailyCurationOrchestrator.runOnce(this@HomeActivity, forceAiRequest = true)
            btnAiPicksRefresh.isEnabled = true
            when (res) {
                is GeminiRecommendationEngine.CurationResult.Success -> {
                    Toast.makeText(this@HomeActivity, "Curated today's picks!", Toast.LENGTH_SHORT).show()
                    renderTodayPicksTab()
                }
                is GeminiRecommendationEngine.CurationResult.Failure -> {
                    Toast.makeText(this@HomeActivity, res.message, Toast.LENGTH_LONG).show()
                    renderTodayPicksTab()
                }
            }
        }
    }

    private fun renderTodayPicksTab() {
        val curation = recommendationStore.loadCuration()
        val apiKeyConfigured = NetworkConfig.getGeminiApiKey(this).isNotBlank()
        val aiEnabled = NetworkConfig.isAiRecommendationsEnabled(this)

        if (curation != null && curation.dailyTop5.isNotEmpty()) {
            val statusMsg = NetworkConfig.getLastAiSyncStatus(this).ifBlank {
                "AI Curated (${curation.istDate}) · ${curation.modelUsed}"
            }
            tvAiPicksBannerText.text = "✨ $statusMsg"
            btnAiPicksRefresh.text = if (apiKeyConfigured) "Refresh" else "Setup"

            renderAiTop5Cards(curation.dailyTop5)
            renderChannelBestPicks(curation.channelBestPicks)
        } else {
            tvAiPicksBannerText.text = if (!apiKeyConfigured || !aiEnabled) {
                "Add Google AI Studio key in Settings for daily on-open Top 5 + Per-Channel Picks"
            } else {
                "No AI picks cached yet — tap Sync to curate today's ${allChannels.size} channels"
            }
            btnAiPicksRefresh.text = if (!apiKeyConfigured) "Setup" else "Sync Now"
            loadFallbackHighlightsAndChannels()
        }
    }

    private fun renderAiTop5Cards(picks: List<AiTopPick>) {
        llTop5List.removeAllViews()
        val q = searchQuery.lowercase()
        val visible = if (q.isEmpty()) picks else picks.filter {
            it.title.lowercase().contains(q) ||
                it.channelName.lowercase().contains(q) ||
                it.reason.lowercase().contains(q)
        }
        if (visible.isEmpty() && q.isNotEmpty()) {
            val empty = TextView(this).apply {
                text = "No Top 5 picks match \"$searchQuery\""
                setTextColor(getColor(R.color.text_secondary))
                textSize = 12.5f
                setPadding(4, 16, 4, 16)
            }
            llTop5List.addView(empty)
            return
        }
        for (pick in visible) {
            llTop5List.addView(
                buildPickCardView(
                    channelId = pick.channelId,
                    channelName = pick.channelName,
                    title = pick.title,
                    timeStr = pick.startTimeStr,
                    reason = pick.reason,
                    badgeText = "#${pick.rank} · ${pick.badge}"
                )
            )
        }
    }

    private fun renderChannelBestPicks(picksMap: Map<Int, List<AiChannelPick>>) {
        llChannelPicksList.removeAllViews()
        val dp = resources.displayMetrics.density

        val targetChannels = if (picksFavoritesOnly) {
            val favs = allChannels.filter { favoritesManager.isFavorite(it.id) }
            if (favs.isEmpty()) {
                val hint = TextView(this).apply {
                    text = "No Favorite channels starred yet — tap ☆ on 4–6 channels in Live tab or switch to All ${allChannels.size}."
                    setTextColor(getColor(R.color.text_secondary))
                    textSize = 12f
                    setPadding(4, 12, 4, 12)
                }
                llChannelPicksList.addView(hint)
                return
            }
            favs
        } else {
            allChannels
        }

        var renderedAny = false
        val q = searchQuery.lowercase()
        for (ch in targetChannels) {
            val rawPicks = picksMap[ch.id]
            if (rawPicks.isNullOrEmpty()) continue
            val picks = if (q.isEmpty()) rawPicks else {
                val chMatch = ch.name.lowercase().contains(q) || ch.category.lowercase().contains(q)
                if (chMatch) rawPicks else rawPicks.filter {
                    it.title.lowercase().contains(q) || it.reason.lowercase().contains(q)
                }
            }
            if (picks.isEmpty()) continue
            renderedAny = true

            val container = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setBackgroundResource(R.drawable.bg_card_light)
                val p = (13 * dp).toInt()
                setPadding(p, p, p, p)
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                ).apply { bottomMargin = (10 * dp).toInt() }
            }

            // Channel Header with Bell Toggle & 24h Guide shortcut
            val headerRow = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                setPadding(0, 0, 0, (6 * dp).toInt())
            }
            val chTitle = TextView(this).apply {
                text = "${ch.name} · ${ch.category}"
                setTextColor(getColor(R.color.text_secondary))
                textSize = 12f
                setTypeface(null, android.graphics.Typeface.BOLD)
                layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
            }
            val bellBtn = ImageView(this).apply {
                val bellSize = (40 * dp).toInt()
                layoutParams = LinearLayout.LayoutParams(bellSize, bellSize).apply { marginEnd = (4 * dp).toInt() }
                val pad = (10 * dp).toInt()
                setPadding(pad, pad, pad, pad)
                val isNotifOn = notifyPrefs.isChannelNotifyEnabled(ch.id)
                setImageResource(if (isNotifOn) R.drawable.ic_notifications else R.drawable.ic_notifications_off)
                setOnClickListener {
                    requestNotificationPermissionIfNeeded()
                    val nowOn = notifyPrefs.toggleNotifyChannel(ch.id)
                    ShowNotificationScheduler.rescheduleAllForToday(this@HomeActivity)
                    setImageResource(if (nowOn) R.drawable.ic_notifications else R.drawable.ic_notifications_off)
                    Toast.makeText(
                        this@HomeActivity,
                        if (nowOn) "🔔 5-min alerts ON for ${ch.name} picks" else "Alerts OFF for ${ch.name}",
                        Toast.LENGTH_SHORT
                    ).show()
                }
            }
            val guideLink = TextView(this).apply {
                text = "24h Guide"
                setTextColor(getColor(R.color.accent_amber))
                textSize = 11.5f
                setTypeface(null, android.graphics.Typeface.BOLD)
                setPadding((8 * dp).toInt(), (8 * dp).toInt(), (4 * dp).toInt(), (8 * dp).toInt())
                setOnClickListener { showEpgCatalogue(ch.id) }
            }
            headerRow.addView(chTitle)
            headerRow.addView(bellBtn)
            headerRow.addView(guideLink)
            container.addView(headerRow)

            // 1-2 Signature Picks for this channel
            picks.forEachIndexed { idx, pick ->
                val showRow = LinearLayout(this).apply {
                    orientation = LinearLayout.VERTICAL
                    setPadding(0, if (idx > 0) (8 * dp).toInt() else (2 * dp).toInt(), 0, (2 * dp).toInt())
                    isClickable = true
                    isFocusable = true
                    setOnClickListener { openPlayer(ch.id) }
                }
                val topMeta = LinearLayout(this).apply {
                    orientation = LinearLayout.HORIZONTAL
                    gravity = Gravity.CENTER_VERTICAL
                }
                val sigLabel = if (pick.isSignature) "★ Signature · " else ""
                val timeTv = TextView(this).apply {
                    text = "$sigLabel${pick.startTimeStr}"
                    setTextColor(getColor(if (pick.isSignature) R.color.accent_amber else R.color.text_secondary))
                    textSize = 11f
                    setTypeface(null, android.graphics.Typeface.BOLD)
                    layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
                }
                val followPill = createFollowPill(pick.title)
                topMeta.addView(timeTv)
                topMeta.addView(followPill)

                val showTitleTv = TextView(this).apply {
                    text = pick.title
                    setTextColor(getColor(R.color.text_primary))
                    textSize = 14f
                    setTypeface(null, android.graphics.Typeface.BOLD)
                    setPadding(0, (2 * dp).toInt(), 0, (2 * dp).toInt())
                }
                val reasonTv = TextView(this).apply {
                    text = pick.reason
                    setTextColor(getColor(R.color.text_tertiary))
                    textSize = 11.5f
                }

                showRow.addView(topMeta)
                showRow.addView(showTitleTv)
                if (pick.reason.isNotBlank()) showRow.addView(reasonTv)
                container.addView(showRow)
            }

            llChannelPicksList.addView(container)
        }

        if (!renderedAny) {
            val empty = TextView(this).apply {
                text = "Tap Sync Now above to generate 1–2 daily standout picks for every channel."
                setTextColor(getColor(R.color.text_secondary))
                textSize = 12f
                setPadding(4, 12, 4, 12)
            }
            llChannelPicksList.addView(empty)
        }
    }

    private fun buildPickCardView(
        channelId: Int,
        channelName: String,
        title: String,
        timeStr: String,
        reason: String,
        badgeText: String
    ): LinearLayout {
        val dp = resources.displayMetrics.density
        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundResource(R.drawable.bg_card_light)
            val p = (14 * dp).toInt()
            setPadding(p, p, p, p)
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply { bottomMargin = (10 * dp).toInt() }
            isClickable = true
            isFocusable = true
            setOnClickListener { if (channelId > 0) openPlayer(channelId) }
        }

        val topRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val meta = TextView(this).apply {
            val prefix = if (badgeText.isNotBlank()) "$badgeText · " else ""
            text = if (timeStr.isNotBlank()) "$prefix$timeStr · $channelName" else "$prefix$channelName"
            setTextColor(getColor(R.color.accent_amber))
            textSize = 11.5f
            setTypeface(null, android.graphics.Typeface.BOLD)
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        }
        val followPill = createFollowPill(title)
        topRow.addView(meta)
        topRow.addView(followPill)

        val showTv = TextView(this).apply {
            text = title
            setTextColor(getColor(R.color.text_primary))
            textSize = 15f
            setTypeface(null, android.graphics.Typeface.BOLD)
            setPadding(0, (4 * dp).toInt(), 0, (2 * dp).toInt())
        }
        val reasonTv = TextView(this).apply {
            text = reason
            setTextColor(getColor(R.color.text_secondary))
            textSize = 12f
        }
        card.addView(topRow)
        card.addView(showTv)
        if (reason.isNotBlank()) card.addView(reasonTv)
        return card
    }

    private fun createFollowPill(showTitle: String): TextView {
        val dp = resources.displayMetrics.density
        val pill = TextView(this).apply {
            setBackgroundResource(R.drawable.bg_pill_light)
            textSize = 10.5f
            setTypeface(null, android.graphics.Typeface.BOLD)
            setPadding((8 * dp).toInt(), (3 * dp).toInt(), (8 * dp).toInt(), (3 * dp).toInt())
            isClickable = true
            isFocusable = true
        }
        fun bindState() {
            val followed = notifyPrefs.isShowFollowed(showTitle)
            pill.text = if (followed) "🔔 Following" else "☆ Follow"
            pill.setTextColor(getColor(if (followed) R.color.accent_amber else R.color.text_secondary))
        }
        bindState()
        pill.setOnClickListener {
            requestNotificationPermissionIfNeeded()
            val nowFollowed = notifyPrefs.toggleFollowShow(showTitle)
            ShowNotificationScheduler.rescheduleAllForToday(this)
            bindState()
            Toast.makeText(
                this,
                if (nowFollowed) "🔔 5-min alerts ON for \"$showTitle\"" else "Unfollowed \"$showTitle\"",
                Toast.LENGTH_SHORT
            ).show()
        }
        return pill
    }

    private fun loadFallbackHighlightsAndChannels() {
        val cached = cachedFallbackHighlights
        if (cached != null) {
            renderFallbackHighlights(cached)
            return
        }
        llTop5List.removeAllViews()
        llChannelPicksList.removeAllViews()

        val loading = TextView(this).apply {
            text = "Loading Today's Picks..."
            setTextColor(getColor(R.color.text_secondary))
            textSize = 13f
            setPadding(4, 16, 4, 16)
        }
        llTop5List.addView(loading)

        lifecycleScope.launch(Dispatchers.IO) {
            val picks = mutableListOf<org.json.JSONObject>()
            try {
                val workerBase = NetworkConfig.getWorkerBaseUrl(this@HomeActivity)
                val url = java.net.URL("$workerBase/v1/epg/highlights")
                val conn = (url.openConnection() as java.net.HttpURLConnection).apply {
                    connectTimeout = 8000
                    readTimeout = 8000
                    setRequestProperty("User-Agent", NetworkConfig.USER_AGENT)
                }
                if (conn.responseCode == 200) {
                    val body = conn.inputStream.bufferedReader().readText()
                    val arr = org.json.JSONObject(body).optJSONArray("daily_top_5")
                    if (arr != null) {
                        for (i in 0 until arr.length()) {
                            picks.add(arr.getJSONObject(i))
                        }
                    }
                }
                conn.disconnect()
            } catch (_: Exception) {}

            withContext(Dispatchers.Main) {
                if (picks.isNotEmpty()) {
                    cachedFallbackHighlights = picks
                }
                renderFallbackHighlights(picks)
            }
        }
    }

    private fun renderFallbackHighlights(picks: List<org.json.JSONObject>) {
        llTop5List.removeAllViews()
        llChannelPicksList.removeAllViews()
        val q = searchQuery.lowercase()
        val filteredPicks = if (q.isEmpty()) picks else picks.filter { item ->
            item.optString("title", "").lowercase().contains(q) ||
                item.optString("channel_name", "").lowercase().contains(q) ||
                item.optString("reason", "").lowercase().contains(q)
        }
        if (filteredPicks.isEmpty()) {
            val empty = TextView(this@HomeActivity).apply {
                text = if (q.isNotEmpty()) {
                    "No Top 5 picks match \"$searchQuery\"."
                } else {
                    "Unable to load Top 5 right now. Add your Google AI Studio key in Settings or open 24h Schedule below."
                }
                setTextColor(getColor(R.color.text_secondary))
                textSize = 13f
                setPadding(4, 16, 4, 16)
            }
            llTop5List.addView(empty)
        } else {
            filteredPicks.forEachIndexed { idx, item ->
                val chId = item.optInt("channel_id", 0)
                val chName = item.optString("channel_name", "VibeTV")
                val title = DailyEpgCollector.sanitizeTitle(item.optString("title", ""))
                val timeStr = item.optString("start_time_str", "")
                val reason = item.optString("reason", "")
                llTop5List.addView(
                    buildPickCardView(
                        channelId = chId,
                        channelName = chName,
                        title = title,
                        timeStr = timeStr,
                        reason = reason,
                        badgeText = "#${idx + 1}"
                    )
                )
            }
        }

        val hint = TextView(this@HomeActivity).apply {
            text = "Enable Google AI Studio in Settings to unlock 1–2 signature picks per channel across all ${allChannels.size} channels."
            setTextColor(getColor(R.color.text_tertiary))
            textSize = 12f
            setPadding(4, 8, 4, 12)
        }
        llChannelPicksList.addView(hint)
    }
}
