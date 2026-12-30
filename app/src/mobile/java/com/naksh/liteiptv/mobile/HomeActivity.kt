package com.naksh.liteiptv.mobile

import android.Manifest
import android.content.Intent
import android.content.res.ColorStateList
import android.content.res.Configuration
import android.graphics.Typeface
import android.os.Build
import android.os.Bundle
import android.text.Editable
import android.text.TextWatcher
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.widget.NestedScrollView
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.GridLayoutManager
import androidx.recyclerview.widget.RecyclerView
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout
import com.naksh.liteiptv.R
import com.naksh.liteiptv.data.ChannelRepository
import com.naksh.liteiptv.data.EpgRepository
import com.naksh.liteiptv.data.FavoritesManager
import com.naksh.liteiptv.data.NetworkConfig
import com.naksh.liteiptv.data.model.ChannelSchedule
import com.naksh.liteiptv.mobile.ai.DailyCurationOrchestrator
import com.naksh.liteiptv.mobile.ai.DailyCurationWorker
import com.naksh.liteiptv.mobile.ai.DailyEpgCollector
import com.naksh.liteiptv.mobile.ai.IstScheduleCalculator
import com.naksh.liteiptv.mobile.ai.RecommendationStore
import com.naksh.liteiptv.mobile.dvr.DvrRecordingService
import com.naksh.liteiptv.mobile.dvr.ScheduledRecordStore
import com.naksh.liteiptv.mobile.dvr.ScheduledRecording
import com.naksh.liteiptv.mobile.dvr.VibeDvrEngine
import com.naksh.liteiptv.mobile.notify.NotificationPrefsManager
import com.naksh.liteiptv.mobile.notify.ShowNotificationScheduler
import com.naksh.liteiptv.mobile.ui.AppleUi
import com.naksh.liteiptv.model.Channel
import com.naksh.liteiptv.player.timeshift.DvrRecording
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone

class HomeActivity : AppCompatActivity() {

    companion object {
        const val EXTRA_OPEN_TAB = "extra_open_tab"
        const val TAB_LIVE = 0
        const val TAB_TODAY = 1
        const val TAB_LIBRARY = 2
    }

    private lateinit var repository: ChannelRepository
    private val epgRepository = EpgRepository()
    private var allChannels: List<Channel> = emptyList()

    private lateinit var ivHomeSync: ImageView
    private lateinit var ivHomeTvGuide: ImageView
    private lateinit var ivHomeSettings: ImageView
    private lateinit var llHomeSearchWrap: LinearLayout
    private lateinit var etHomeSearch: EditText
    private lateinit var ivHomeClearSearch: ImageView
    private lateinit var swipeHomeRefresh: SwipeRefreshLayout
    private lateinit var llHomeEmptyState: LinearLayout
    private lateinit var rvHomeChannels: RecyclerView

    private lateinit var tabLiveChannels: TextView
    private lateinit var tabDailyTop5: TextView
    private lateinit var tabLibrary: TextView
    private lateinit var llHomeLiveFilterBar: LinearLayout
    private lateinit var chipFilterFavorites: TextView
    private lateinit var chipFilterAll: TextView
    private lateinit var tvFavoritesHint: TextView
    private var tvResumeLastPill: TextView? = null

    // Today tab
    private lateinit var svHomeTop5: NestedScrollView
    private lateinit var cardPickOneLive: LinearLayout
    private lateinit var tvPickOneLabel: TextView
    private lateinit var tvPickOneTitle: TextView
    private lateinit var tvPickOneSub: TextView
    private lateinit var tvAiPicksBannerText: TextView
    private lateinit var btnAiPicksRefresh: TextView
    private lateinit var tvTodaySubtitle: TextView
    private lateinit var llTop5List: LinearLayout
    private lateinit var chipPicksFavOnly: TextView
    private lateinit var chipPicksAllChannels: TextView
    private lateinit var llChannelPicksList: LinearLayout
    private lateinit var btnOpenFullGuideFromTop5: TextView

    // Library tab
    private lateinit var svHomeLibrary: NestedScrollView
    private lateinit var tvLibraryStorageSummary: TextView
    private var pbLibraryStorageBar: android.widget.ProgressBar? = null
    private lateinit var btnLibraryCleanNow: TextView
    private lateinit var llLibraryRecordings: LinearLayout
    private lateinit var llLibraryScheduled: LinearLayout
    private lateinit var btnLibraryManageChannels: TextView
    private lateinit var llLibraryFollows: LinearLayout

    private lateinit var channelAdapter: HomeChannelAdapter
    private lateinit var favoritesManager: FavoritesManager
    private lateinit var notifyPrefs: NotificationPrefsManager
    private lateinit var recommendationStore: RecommendationStore
    private lateinit var scheduledStore: ScheduledRecordStore

    private var activeTab: Int = TAB_LIVE
    private var activeFilter: String = "all"
    private var picksFavoritesOnly: Boolean = true
    private var searchQuery: String = ""
    private var searchDebounceJob: Job? = null
    private var epgTickerJob: Job? = null
    private var highlightsSyncInFlight: Boolean = false
    private var latestSchedules: Map<Int, ChannelSchedule> = emptyMap()
    private var pickOneChannelId: Int = 0
    private var pendingDeleteIds = mutableSetOf<String>()

    private val notificationPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) {
            lifecycleScope.launch(Dispatchers.IO) { ShowNotificationScheduler.rescheduleAllForToday(applicationContext) }
            AppleUi.showBanner(this, "5-min show alerts enabled")
        } else {
            AppleUi.showBanner(this, "Notifications off — enable anytime in Android Settings")
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        applySavedAppearance()
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        setContentView(R.layout.activity_home)

        bindViews()
        applyWindowInsets()

        favoritesManager = FavoritesManager(this)
        notifyPrefs = NotificationPrefsManager(this)
        recommendationStore = RecommendationStore(this)
        scheduledStore = ScheduledRecordStore(this)
        repository = ChannelRepository(this)
        epgRepository.init(this)

        allChannels = repository.loadChannels()
        if (allChannels.isEmpty()) {
            AppleUi.showBanner(this, "No channels available in catalog")
            finish()
            return
        }

        val favCount = favoritesManager.getFavoriteCount(allChannels)
        activeFilter = savedInstanceState?.getString("active_filter")
            ?: if (favCount > 0) "favorites" else "all"
        picksFavoritesOnly = savedInstanceState?.getBoolean("picks_fav_only", favCount > 0) ?: (favCount > 0)
        searchQuery = savedInstanceState?.getString("search_query").orEmpty()
        if (searchQuery.isNotEmpty()) {
            etHomeSearch.setText(searchQuery)
            ivHomeClearSearch.visibility = View.VISIBLE
        }
        updateLiveFilterChips()
        updatePicksFilterChips()

        setupChannelGrid()
        setupListeners()

        // Ensure notification channels exist immediately on Android/HyperOS Settings!
        ShowNotificationScheduler.ensureNotificationChannel(this)
        DvrRecordingService.ensureChannel(this)

        // Default to requested tab (e.g. from DVR notification) or restored rotation state or Live
        val openTab = intent?.getIntExtra(EXTRA_OPEN_TAB, -1)?.takeIf { it in TAB_LIVE..TAB_LIBRARY }
            ?: savedInstanceState?.getInt("active_tab", TAB_LIVE)
            ?: TAB_LIVE
        switchHomeTab(openTab)

        syncEpgData()
        syncChannelsFromCloud(showBanner = false)
        NetworkConfig.clearLegacyLocalAiPrefs(this)
        DailyCurationWorker.cancelScheduled(this)
        lifecycleScope.launch(Dispatchers.IO) {
            scheduledStore.recoverStaleRecordings()
        }
        refreshDailyDataIfNeeded()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putInt("active_tab", activeTab)
        outState.putString("active_filter", activeFilter)
        outState.putBoolean("picks_fav_only", picksFavoritesOnly)
        outState.putString("search_query", searchQuery)
    }

    private var cachedCuration: com.naksh.liteiptv.mobile.ai.DailyAiCuration? = null
    private var cachedScheduledIds: Set<String> = emptySet()
    private var cachedEpgSnapshot: List<com.naksh.liteiptv.mobile.ai.ChannelEpgBundle> = emptyList()
    private var activeDialog: android.app.Dialog? = null

    private fun showDialogGuarded(dialog: android.app.Dialog) {
        if (isFinishing || isDestroyed || activeDialog?.isShowing == true) return
        activeDialog = dialog
        dialog.setOnDismissListener { if (activeDialog === dialog) activeDialog = null }
        dialog.show()
    }

    private fun refreshCachedCurationAndSchedules() {
        lifecycleScope.launch(Dispatchers.IO) {
            val curation = recommendationStore.loadCuration()
            val schedIds = scheduledStore.getUpcoming().map { it.id }.toSet()
            val snap = recommendationStore.loadEpgSnapshot()
            withContext(Dispatchers.Main) {
                cachedCuration = curation
                cachedScheduledIds = schedIds
                cachedEpgSnapshot = snap
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val tab = intent.getIntExtra(EXTRA_OPEN_TAB, -1)
        if (tab in TAB_LIVE..TAB_LIBRARY) switchHomeTab(tab)
    }

    private fun bindViews() {
        ivHomeSync = findViewById(R.id.ivHomeSync)
        ivHomeTvGuide = findViewById(R.id.ivHomeTvGuide)
        ivHomeSettings = findViewById(R.id.ivHomeSettings)
        llHomeSearchWrap = findViewById(R.id.llHomeSearchWrap)
        etHomeSearch = findViewById(R.id.etHomeSearch)
        ivHomeClearSearch = findViewById(R.id.ivHomeClearSearch)
        swipeHomeRefresh = findViewById(R.id.swipeHomeRefresh)
        llHomeEmptyState = findViewById(R.id.llHomeEmptyState)
        rvHomeChannels = findViewById(R.id.rvHomeChannels)

        tabLiveChannels = findViewById(R.id.tabLiveChannels)
        tabDailyTop5 = findViewById(R.id.tabDailyTop5)
        tabLibrary = findViewById(R.id.tabLibrary)
        llHomeLiveFilterBar = findViewById(R.id.llHomeLiveFilterBar)
        chipFilterFavorites = findViewById(R.id.chipFilterFavorites)
        chipFilterAll = findViewById(R.id.chipFilterAll)
        tvFavoritesHint = findViewById(R.id.tvFavoritesHint)
        tvResumeLastPill = findViewById(R.id.tvResumeLastPill)

        svHomeTop5 = findViewById(R.id.svHomeTop5)
        cardPickOneLive = findViewById(R.id.cardPickOneLive)
        tvPickOneLabel = findViewById(R.id.tvPickOneLabel)
        tvPickOneTitle = findViewById(R.id.tvPickOneTitle)
        tvPickOneSub = findViewById(R.id.tvPickOneSub)
        tvAiPicksBannerText = findViewById(R.id.tvAiPicksBannerText)
        btnAiPicksRefresh = findViewById(R.id.btnAiPicksRefresh)
        tvTodaySubtitle = findViewById(R.id.tvTodaySubtitle)
        llTop5List = findViewById(R.id.llTop5List)
        chipPicksFavOnly = findViewById(R.id.chipPicksFavOnly)
        chipPicksAllChannels = findViewById(R.id.chipPicksAllChannels)
        llChannelPicksList = findViewById(R.id.llChannelPicksList)
        btnOpenFullGuideFromTop5 = findViewById(R.id.btnOpenFullGuideFromTop5)

        svHomeLibrary = findViewById(R.id.svHomeLibrary)
        tvLibraryStorageSummary = findViewById(R.id.tvLibraryStorageSummary)
        pbLibraryStorageBar = findViewById(R.id.pbLibraryStorageBar)
        btnLibraryCleanNow = findViewById(R.id.btnLibraryCleanNow)
        llLibraryRecordings = findViewById(R.id.llLibraryRecordings)
        llLibraryScheduled = findViewById(R.id.llLibraryScheduled)
        btnLibraryManageChannels = findViewById(R.id.btnLibraryManageChannels)
        llLibraryFollows = findViewById(R.id.llLibraryFollows)
    }

    private fun applyWindowInsets() {
        val rootLayout = findViewById<View>(R.id.llHomeRoot)
        ViewCompat.setOnApplyWindowInsetsListener(rootLayout) { _, insets ->
            val sys = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or
                    WindowInsetsCompat.Type.displayCutout() or
                    WindowInsetsCompat.Type.ime()
            )
            // Keep OLED canvas behind 3-button / gesture nav bar & keyboard so nothing bleeds or hides behind IME.
            rootLayout.setPadding(sys.left, sys.top, sys.right, sys.bottom)
            val bottomPad = AppleUi.dp(this, 28)
            rvHomeChannels.setPadding(rvHomeChannels.paddingLeft, rvHomeChannels.paddingTop, rvHomeChannels.paddingRight, bottomPad)
            svHomeTop5.setPadding(svHomeTop5.paddingLeft, svHomeTop5.paddingTop, svHomeTop5.paddingRight, bottomPad)
            svHomeLibrary.setPadding(svHomeLibrary.paddingLeft, svHomeLibrary.paddingTop, svHomeLibrary.paddingRight, bottomPad)
            insets
        }
    }

    private fun setupChannelGrid() {
        channelAdapter = HomeChannelAdapter(
            channels = emptyList(),
            onChannelClick = { ch ->
                AppleUi.hapticTap(rvHomeChannels)
                openPlayer(ch.id)
            },
            onGuideClick = { ch -> showEpgCatalogue(ch.id) },
            isFavorite = { id -> favoritesManager.isFavorite(id) },
            onFavoriteClick = { ch ->
                AppleUi.hapticTap(rvHomeChannels)
                val isFav = favoritesManager.toggleFavorite(ch.id)
                channelAdapter.refreshChannel(ch.id)
                updateLiveFilterChips()
                lifecycleScope.launch(Dispatchers.IO) { ShowNotificationScheduler.rescheduleAllForToday(applicationContext) }
                if (activeFilter == "favorites") filterChannels()
                AppleUi.showBanner(
                    this,
                    if (isFav) "Pinned ${ch.name}" else "Removed ${ch.name} from Favorites"
                )
            }
        )
        rvHomeChannels.layoutManager = GridLayoutManager(this, calculateGridSpanCount())
        rvHomeChannels.adapter = channelAdapter
        rvHomeChannels.setHasFixedSize(true)
    }

    private fun setupListeners() {
        tabLiveChannels.setOnClickListener { AppleUi.hapticTap(it); switchHomeTab(TAB_LIVE) }
        tabDailyTop5.setOnClickListener { AppleUi.hapticTap(it); switchHomeTab(TAB_TODAY) }
        tabLibrary.setOnClickListener { AppleUi.hapticTap(it); switchHomeTab(TAB_LIBRARY) }

        swipeHomeRefresh.setColorSchemeResources(R.color.swipe_refresh_fg, R.color.accent_live)
        swipeHomeRefresh.setProgressBackgroundColorSchemeResource(R.color.swipe_refresh_bg)
        swipeHomeRefresh.setOnRefreshListener {
            syncChannelsFromCloud(showBanner = true)
            syncEpgData()
            if (activeTab == TAB_TODAY) refreshHighlightsFromCloudflare(showBanner = false)
            if (activeTab == TAB_LIBRARY) renderLibraryTab()
        }

        ivHomeSync.setOnClickListener {
            AppleUi.hapticTap(it)
            ivHomeSync.animate().rotationBy(360f).setDuration(600).start()
            swipeHomeRefresh.isRefreshing = true
            syncChannelsFromCloud(showBanner = true)
            syncEpgData()
            if (activeTab == TAB_TODAY) refreshHighlightsFromCloudflare(showBanner = false)
            if (activeTab == TAB_LIBRARY) renderLibraryTab()
        }

        ivHomeTvGuide.setOnClickListener { AppleUi.hapticTap(it); showEpgCatalogue() }
        ivHomeSettings.setOnClickListener { AppleUi.hapticTap(it); showSettingsSheet() }

        chipFilterFavorites.setOnClickListener {
            AppleUi.hapticTap(it)
            activeFilter = "favorites"
            updateLiveFilterChips()
            filterChannels()
        }
        chipFilterAll.setOnClickListener {
            AppleUi.hapticTap(it)
            activeFilter = "all"
            updateLiveFilterChips()
            filterChannels()
        }

        chipPicksFavOnly.setOnClickListener {
            AppleUi.hapticTap(it)
            picksFavoritesOnly = true
            updatePicksFilterChips()
            renderTodayPicksTab()
        }
        chipPicksAllChannels.setOnClickListener {
            AppleUi.hapticTap(it)
            picksFavoritesOnly = false
            updatePicksFilterChips()
            renderTodayPicksTab()
        }

        btnAiPicksRefresh.setOnClickListener {
            AppleUi.hapticTap(it)
            refreshHighlightsFromCloudflare(showBanner = true)
        }
        btnOpenFullGuideFromTop5.setOnClickListener { AppleUi.hapticTap(it); showEpgCatalogue() }

        cardPickOneLive.setOnClickListener {
            AppleUi.hapticConfirm(it)
            val targetId = if (pickOneChannelId > 0) pickOneChannelId
            else favoritesManager.getFavoriteIds().firstOrNull()
            ?: allChannels.firstOrNull()?.id ?: 0
            if (targetId > 0) openPlayer(targetId)
        }

        btnLibraryCleanNow.setOnClickListener {
            AppleUi.hapticTap(it)
            lifecycleScope.launch(Dispatchers.IO) {
                val dvr = VibeDvrEngine.getDvrManager(this@HomeActivity)
                val targets = dvr.getAllRecordings().filter { rec ->
                    rec.id !in pendingDeleteIds &&
                        (rec.watched || rec.isExpired() || rec.retentionMode == DvrRecording.RETENTION_QUICK_2H)
                }
                withContext(Dispatchers.Main) {
                    if (targets.isEmpty()) {
                        AppleUi.showBanner(this@HomeActivity, "Vault is already clean")
                        return@withContext
                    }
                    val ids = targets.map { it.id }
                    pendingDeleteIds.addAll(ids)
                    renderLibraryTab()
                    val count = ids.size
                    AppleUi.showBanner(
                        this@HomeActivity,
                        "Cleaned $count watched/quick recording${if (count == 1) "" else "s"}",
                        "Undo",
                        3800L
                    ) {
                        pendingDeleteIds.removeAll(ids.toSet())
                        renderLibraryTab()
                    }
                    svHomeLibrary.postDelayed({
                        val toCommit = ids.filter { pendingDeleteIds.remove(it) }
                        if (toCommit.isNotEmpty()) {
                            lifecycleScope.launch(Dispatchers.IO) {
                                toCommit.forEach { id -> dvr.deleteRecording(id) }
                                withContext(Dispatchers.Main) { renderLibraryTab() }
                            }
                        }
                    }, 4100L)
                }
            }
        }

        btnLibraryManageChannels.setOnClickListener {
            AppleUi.hapticTap(it)
            requestNotificationPermissionIfNeeded()
            showDialogGuarded(
                NotificationChannelsBottomSheet(this, allChannels) {
                    renderLibraryTab()
                }
            )
        }

        etHomeSearch.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {
                searchQuery = s?.toString()?.trim() ?: ""
                ivHomeClearSearch.visibility = if (searchQuery.isNotEmpty()) View.VISIBLE else View.GONE
                searchDebounceJob?.cancel()
                searchDebounceJob = lifecycleScope.launch {
                    delay(120L)
                    when (activeTab) {
                        TAB_LIVE -> filterChannels()
                        TAB_TODAY -> renderTodayPicksTab()
                        TAB_LIBRARY -> renderLibraryTab()
                    }
                }
            }
            override fun afterTextChanged(s: Editable?) {}
        })
        ivHomeClearSearch.setOnClickListener { AppleUi.hapticTap(it); etHomeSearch.setText("") }
    }

    private fun switchHomeTab(tab: Int) {
        activeTab = tab
        val tabs = listOf(tabLiveChannels, tabDailyTop5, tabLibrary)
        tabs.forEachIndexed { idx, tv ->
            val selected = idx == tab
            if (selected) {
                tv.setBackgroundResource(R.drawable.bg_tab_active)
                tv.backgroundTintList = null
                tv.setTextColor(com.naksh.liteiptv.mobile.ui.AppleUi.resolveColor(this@HomeActivity, R.attr.vibeTabActiveText))
            } else {
                tv.background = null
                tv.setTextColor(com.naksh.liteiptv.mobile.ui.AppleUi.resolveColor(this@HomeActivity, R.attr.vibeTextSecondary))
            }
        }

        llHomeSearchWrap.visibility = when {
            tab == TAB_LIBRARY && AppleUi.isLandscape(this) -> View.INVISIBLE
            tab == TAB_LIBRARY -> View.GONE
            else -> View.VISIBLE
        }
        llHomeLiveFilterBar.visibility = if (tab == TAB_LIVE) View.VISIBLE else View.GONE

        val showView: View = when (tab) {
            TAB_TODAY -> svHomeTop5
            TAB_LIBRARY -> svHomeLibrary
            else -> rvHomeChannels
        }
        listOf(rvHomeChannels, svHomeTop5, svHomeLibrary).forEach { v ->
            if (v !== showView) v.visibility = View.GONE
        }
        if (tab != TAB_LIVE) llHomeEmptyState.visibility = View.GONE

        showView.visibility = View.VISIBLE
        if (AppleUi.shouldReduceMotion(this)) {
            showView.alpha = 1f
        } else {
            showView.alpha = 0f
            showView.animate().alpha(1f).setDuration(180L).start()
        }

        when (tab) {
            TAB_LIVE -> { updateLiveFilterChips(); filterChannels() }
            TAB_TODAY -> renderTodayPicksTab()
            TAB_LIBRARY -> renderLibraryTab()
        }
    }

    private fun syncChannelsFromCloud(showBanner: Boolean) {
        lifecycleScope.launch(Dispatchers.IO) {
            val result = repository.syncRemoteChannels()
            withContext(Dispatchers.Main) { swipeHomeRefresh.isRefreshing = false }
            result.onSuccess { updatedList ->
                withContext(Dispatchers.Main) {
                    val changed = updatedList != allChannels
                    allChannels = updatedList
                    updateLiveFilterChips()
                    if (activeTab == TAB_LIVE) filterChannels()
                    if (changed) {
                        syncEpgData()
                        if (showBanner) AppleUi.showBanner(this@HomeActivity, "Synced ${allChannels.size} channels")
                    } else if (showBanner) {
                        AppleUi.showBanner(this@HomeActivity, "Up to date · ${allChannels.size} channels")
                    }
                }
            }.onFailure { err ->
                if (showBanner) {
                    withContext(Dispatchers.Main) {
                        AppleUi.showBanner(this@HomeActivity, "Sync failed: ${err.message}")
                    }
                }
            }
        }
    }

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
        val map = mutableMapOf<Int, ChannelSchedule>()
        for (ch in allChannels) {
            epgRepository.getScheduleForChannel(ch.id)?.let { map[ch.id] = it }
        }
        withContext(Dispatchers.Main) {
            latestSchedules = map
            if (activeTab == TAB_LIVE) {
                channelAdapter.setSchedules(map)
            }
            updatePickOneLiveCard(map)
        }
    }

    private fun updatePickOneLiveCard(schedules: Map<Int, ChannelSchedule>) {
        val nowMs = System.currentTimeMillis()
        val favIds = favoritesManager.getFavoriteIds()
        val curation = cachedCuration ?: recommendationStore.loadCuration().also { cachedCuration = it }
        // Prefer a currently-airing AI Top 5 pick, else best live favorite, else first smooth live channel
        val liveTop5 = curation?.dailyTop5?.firstOrNull { nowMs in it.startEpoch..it.endEpoch }
        if (liveTop5 != null) {
            pickOneChannelId = liveTop5.channelId
            tvPickOneLabel.text = "LIVE NOW · CURATED"
            tvPickOneTitle.text = liveTop5.title
            tvPickOneSub.text = "${liveTop5.channelName} · ${liveTop5.reason}"
            return
        }

        val isRealTitle: (String?) -> Boolean = { t ->
            !t.isNullOrBlank() &&
                !t.equals("Live Broadcast", true) &&
                !t.startsWith("Upcoming Program", true)
        }
        val isFreshLive: (com.naksh.liteiptv.data.model.EpgShow?) -> Boolean = { show ->
            show != null &&
                isRealTitle(show.title) &&
                (show.endEpoch == 0L || show.endEpoch > nowMs)
        }
        val liveFav = allChannels.firstOrNull { ch ->
            ch.id in favIds && isFreshLive(schedules[ch.id]?.current)
        } ?: allChannels.firstOrNull { ch ->
            isFreshLive(schedules[ch.id]?.current)
        } ?: allChannels.firstOrNull { ch ->
            ch.id in favIds
        } ?: allChannels.firstOrNull()

        if (liveFav != null) {
            val cur = schedules[liveFav.id]?.current
            val realShow = isFreshLive(cur)
            val windDown = isWindDownTime()
            pickOneChannelId = liveFav.id
            tvPickOneLabel.text = if (windDown) "CALM EVENING PICK" else "DON'T SCROLL — JUST WATCH"
            tvPickOneTitle.text = if (cur != null && realShow) cur.title else liveFav.name
            tvPickOneSub.text = if (realShow) {
                "${liveFav.name} · live right now"
            } else {
                "${liveFav.name} · ${liveFav.category}"
            }
        }
    }

    private fun isWindDownTime(): Boolean {
        val hr = NetworkConfig.getWindDownHour(this)
        if (hr < 0) return false
        val istCal = java.util.Calendar.getInstance(TimeZone.getTimeZone("Asia/Kolkata"))
        val curHr = istCal.get(java.util.Calendar.HOUR_OF_DAY)
        return curHr >= hr || curHr < 5
    }

    private fun startEpgTicker() {
        epgTickerJob?.cancel()
        epgTickerJob = lifecycleScope.launch(Dispatchers.IO) {
            while (isActive) {
                delay(15_000L)
                if (!lifecycle.currentState.isAtLeast(androidx.lifecycle.Lifecycle.State.RESUMED)) break
                refreshEpgProgressOnUi()
            }
        }
    }

    private fun filterChannels() {
        val base = if (activeFilter == "favorites") allChannels.filter { favoritesManager.isFavorite(it.id) } else allChannels
        val q = searchQuery.lowercase()
        val filtered = if (q.isEmpty()) base else base.filter {
            it.name.lowercase().contains(q) || it.category.lowercase().contains(q) || it.id.toString() == q
        }
        channelAdapter.updateList(filtered)

        if (filtered.isEmpty()) {
            llHomeEmptyState.visibility = View.VISIBLE
            rvHomeChannels.visibility = View.GONE
            val iv = findViewById<ImageView>(R.id.ivEmptyStateIcon)
            val tvTitle = findViewById<TextView>(R.id.tvEmptyStateTitle)
            val tvSub = findViewById<TextView>(R.id.tvEmptyStateSub)
            val btn = findViewById<TextView>(R.id.btnEmptyBrowseAll)
            if (activeFilter == "favorites" && q.isEmpty()) {
                iv.setImageResource(R.drawable.ic_star_outline)
                tvTitle.text = "No favorites pinned"
                tvSub.text = "Star 4–6 channels to keep choices calm and focused."
                btn.visibility = View.VISIBLE
                btn.text = "Browse All (${allChannels.size})"
                btn.setOnClickListener {
                    AppleUi.hapticTap(it)
                    activeFilter = "all"
                    updateLiveFilterChips()
                    filterChannels()
                }
            } else {
                iv.setImageResource(R.drawable.ic_search)
                tvTitle.text = "No channels found"
                tvSub.text = "Try another channel name or category."
                btn.visibility = View.GONE
            }
        } else {
            llHomeEmptyState.visibility = View.GONE
            rvHomeChannels.visibility = View.VISIBLE
        }
    }

    private fun updateLiveFilterChips() {
        val favCount = favoritesManager.getFavoriteCount(allChannels)
        chipFilterFavorites.text = "Favorites ($favCount)"
        chipFilterAll.text = "All (${allChannels.size})"
        val favActive = activeFilter == "favorites"
        chipFilterFavorites.setBackgroundResource(if (favActive) R.drawable.bg_chip_selected_light else R.drawable.bg_chip_unselected_light)
        chipFilterFavorites.setTextColor(com.naksh.liteiptv.mobile.ui.AppleUi.resolveColor(this@HomeActivity, if (favActive) R.attr.vibeChipSelectedText else R.attr.vibeTextSecondary))
        chipFilterAll.setBackgroundResource(if (!favActive) R.drawable.bg_chip_selected_light else R.drawable.bg_chip_unselected_light)
        chipFilterAll.setTextColor(com.naksh.liteiptv.mobile.ui.AppleUi.resolveColor(this@HomeActivity, if (!favActive) R.attr.vibeChipSelectedText else R.attr.vibeTextSecondary))

        val lastId = getSharedPreferences("vibetv_mobile_prefs", MODE_PRIVATE).getInt("last_channel_id", -1)
        val lastCh = if (lastId > 0) allChannels.find { it.id == lastId } else null
        val resumePill = tvResumeLastPill
        if (lastCh != null && resumePill != null) {
            val shortName = lastCh.name
                .replace("National Geographic Wild HD", "Nat Geo Wild")
                .replace("National Geographic HD", "Nat Geo HD")
                .replace(" HD", "")
                .trim()
            resumePill.text = "Resume · $shortName"
            resumePill.visibility = View.VISIBLE
            resumePill.setOnClickListener {
                AppleUi.hapticTap(it)
                openPlayer(lastCh.id)
            }
            tvFavoritesHint.visibility = View.GONE
        } else {
            resumePill?.visibility = View.GONE
            tvFavoritesHint.visibility = if (favCount in 1..6) View.GONE else View.VISIBLE
        }
    }

    private fun updatePicksFilterChips() {
        chipPicksFavOnly.setBackgroundResource(if (picksFavoritesOnly) R.drawable.bg_chip_selected_light else R.drawable.bg_chip_unselected_light)
        chipPicksFavOnly.setTextColor(com.naksh.liteiptv.mobile.ui.AppleUi.resolveColor(this@HomeActivity, if (picksFavoritesOnly) R.attr.vibeChipSelectedText else R.attr.vibeTextSecondary))
        chipPicksAllChannels.setBackgroundResource(if (!picksFavoritesOnly) R.drawable.bg_chip_selected_light else R.drawable.bg_chip_unselected_light)
        chipPicksAllChannels.setTextColor(com.naksh.liteiptv.mobile.ui.AppleUi.resolveColor(this@HomeActivity, if (!picksFavoritesOnly) R.attr.vibeChipSelectedText else R.attr.vibeTextSecondary))
    }

    private fun isCloudflareCurationFresh(curation: com.naksh.liteiptv.mobile.ai.DailyAiCuration?): Boolean {
        if (curation == null) return false
        if (!curation.modelUsed.startsWith("cloudflare", ignoreCase = true)) return false
        val todayIst = IstScheduleCalculator.currentIstDateString()
        if (curation.istDate != todayIst) return false
        val nowMs = System.currentTimeMillis()
        return curation.dailyTop5.any { it.endEpoch == 0L || it.endEpoch > nowMs }
    }

    private fun refreshDailyDataIfNeeded() {
        lifecycleScope.launch(Dispatchers.IO) {
            val cached = recommendationStore.loadCuration()
            if (!isCloudflareCurationFresh(cached)) {
                val synced = DailyCurationOrchestrator.syncCloudflareHighlights(this@HomeActivity)
                if (synced != null) {
                    withContext(Dispatchers.Main) {
                        cachedCuration = synced
                        updatePickOneLiveCard(latestSchedules)
                        if (activeTab == TAB_TODAY) renderTodayPicksTab()
                    }
                }
            }
            // Refresh 24h EPG snapshot once daily so Follow Auto-Record, alerts, and channel picks stay accurate.
            val snapshot = recommendationStore.loadEpgSnapshot()
            val stale = snapshot.isEmpty() || snapshot.all { b -> b.slots.none { it.endEpoch > System.currentTimeMillis() } }
            if (stale) {
                DailyCurationOrchestrator.refreshEpgAndSchedulesOnly(this@HomeActivity)
                withContext(Dispatchers.Main) {
                    if (activeTab == TAB_TODAY) renderTodayPicksTab()
                }
            }
        }
    }

    private fun refreshHighlightsFromCloudflare(showBanner: Boolean) {
        if (highlightsSyncInFlight) return
        highlightsSyncInFlight = true
        tvAiPicksBannerText.text = "Syncing today's picks from Cloudflare..."
        btnAiPicksRefresh.isEnabled = false
        lifecycleScope.launch {
            val synced = DailyCurationOrchestrator.syncCloudflareHighlights(this@HomeActivity)
            highlightsSyncInFlight = false
            btnAiPicksRefresh.isEnabled = true
            if (synced != null) {
                cachedCuration = synced
                updatePickOneLiveCard(latestSchedules)
                if (showBanner) AppleUi.showBanner(this@HomeActivity, "Today's picks updated")
            } else if (showBanner) {
                AppleUi.showBanner(this@HomeActivity, "Couldn't refresh picks right now", durationMs = 2800L)
            }
            renderTodayPicksTab(autoFetchIfMissing = false)
        }
    }

    private fun renderTodayPicksTab(autoFetchIfMissing: Boolean = true) {
        refreshCachedCurationAndSchedules()
        val rawCuration = cachedCuration
        val curation = rawCuration?.takeIf { it.modelUsed.startsWith("cloudflare", ignoreCase = true) }
        val dismissed = NetworkConfig.getDismissedShowKeys(this)
        val nowMs = System.currentTimeMillis()

        val windDown = isWindDownTime()
        btnAiPicksRefresh.text = "Refresh"

        if (curation != null && curation.dailyTop5.isNotEmpty()) {
            val status = NetworkConfig.getLastAiSyncStatus(context = this)
                .takeIf { it.contains("Cloudflare", ignoreCase = true) }
                ?: "Cloudflare Edge · ${curation.istDate}"
            tvAiPicksBannerText.text = AppleUi.cleanAiStatusCopy(status)

            llTop5List.removeAllViews()
            val q = searchQuery.lowercase()
            val activePicks = curation.dailyTop5.filter { p ->
                (p.endEpoch == 0L || p.endEpoch > nowMs) &&
                    NotificationPrefsManager.normalizeSeriesKey(p.title) !in dismissed &&
                    (q.isEmpty() || p.title.lowercase().contains(q) || p.channelName.lowercase().contains(q))
            }
            tvTodaySubtitle.text = when {
                windDown -> "Wind-down hours · save shows for tomorrow"
                activePicks.isNotEmpty() -> {
                    val n = activePicks.size
                    "$n curated show${if (n == 1) "" else "s"} · zero endless scroll"
                }
                else -> "All caught up for today"
            }
            if (activePicks.isEmpty()) {
                llTop5List.addView(buildQuietNote("Check back tomorrow, or pick something from Live."))
            } else {
                activePicks.forEach { pick ->
                    llTop5List.addView(
                        buildMindfulPickCard(
                            channelId = pick.channelId,
                            channelName = pick.channelName,
                            title = pick.title,
                            reason = pick.reason,
                            badge = pick.badge,
                            startEpoch = pick.startEpoch,
                            endEpoch = pick.endEpoch,
                            timeStr = pick.startTimeStr,
                            source = ScheduledRecording.SOURCE_AI
                        )
                    )
                }
            }
            if (autoFetchIfMissing && !isCloudflareCurationFresh(curation)) {
                refreshHighlightsFromCloudflare(showBanner = false)
            }
        } else {
            tvTodaySubtitle.text = if (windDown) "Wind-down hours · save shows for tomorrow" else "Curated daily on Cloudflare Edge"
            llTop5List.removeAllViews()
            if (autoFetchIfMissing) {
                tvAiPicksBannerText.text = "Syncing today's picks from Cloudflare..."
                llTop5List.addView(buildQuietNote("Loading today's edition..."))
                refreshHighlightsFromCloudflare(showBanner = false)
            } else {
                tvAiPicksBannerText.text = "Unable to reach Cloudflare right now"
                llTop5List.addView(buildQuietNote("Pull to refresh or tap Refresh when back online."))
            }
        }
        renderChannelBestPicks(dismissed, nowMs)
    }

    private fun renderChannelBestPicks(
        dismissed: Set<String>,
        nowMs: Long
    ) {
        llChannelPicksList.removeAllViews()
        val targetChannels = if (picksFavoritesOnly) {
            allChannels.filter { favoritesManager.isFavorite(it.id) }
        } else {
            allChannels
        }
        if (targetChannels.isEmpty()) {
            llChannelPicksList.addView(buildQuietNote("Star 4–6 channels in Live to focus picks here."))
            return
        }
        val snapshotById = cachedEpgSnapshot.associateBy { it.channelId }
        val q = searchQuery.lowercase()
        val isReal: (String?) -> Boolean = { t ->
            !t.isNullOrBlank() &&
                !t.equals("Live Broadcast", true) &&
                !t.startsWith("Upcoming Program", true)
        }
        var shown = 0
        for (ch in targetChannels) {
            val live = latestSchedules[ch.id]?.current
            val isLiveFresh = live != null && (live.endEpoch == 0L || live.endEpoch > nowMs)
            val pick = if (isLiveFresh && live != null && isReal(live.title) &&
                NotificationPrefsManager.normalizeSeriesKey(live.title) !in dismissed &&
                (q.isEmpty() || ch.name.lowercase().contains(q) || live.title.lowercase().contains(q))
            ) {
                val startStr = if (live.startEpoch > 0L) IstScheduleCalculator.formatTimeIst(live.startEpoch) else ""
                Triple(DailyEpgCollector.sanitizeTitle(live.title), live.description.orEmpty().trim().ifBlank { "On air right now" }, Triple(live.startEpoch, live.endEpoch, startStr))
            } else {
                val slot = snapshotById[ch.id]?.slots?.firstOrNull { s ->
                    s.endEpoch > nowMs &&
                        isReal(s.title) &&
                        NotificationPrefsManager.normalizeSeriesKey(s.title) !in dismissed &&
                        (q.isEmpty() || ch.name.lowercase().contains(q) || s.title.lowercase().contains(q))
                }
                if (slot != null) {
                    Triple(slot.title, slot.description.ifBlank { ch.category }, Triple(slot.startEpoch, slot.endEpoch, slot.startTimeStr))
                } else null
            }
            if (pick != null) {
                val (title, reason, timing) = pick
                llChannelPicksList.addView(
                    buildMindfulPickCard(
                        channelId = ch.id,
                        channelName = ch.name,
                        title = title,
                        reason = reason,
                        badge = ch.category,
                        startEpoch = timing.first,
                        endEpoch = timing.second,
                        timeStr = timing.third,
                        source = ScheduledRecording.SOURCE_AI
                    )
                )
                shown++
                if (shown >= 8 && !picksFavoritesOnly) break
            }
        }
        if (shown == 0) {
            llChannelPicksList.addView(buildQuietNote("No upcoming shows found on these channels yet."))
        }
    }

    private fun buildMindfulPickCard(
        channelId: Int,
        channelName: String,
        title: String,
        reason: String,
        badge: String,
        startEpoch: Long,
        endEpoch: Long,
        timeStr: String,
        source: String
    ): LinearLayout {
        val nowMs = System.currentTimeMillis()
        val isLive = startEpoch > 0L && nowMs in startEpoch..endEpoch
        val isUpcoming = startEpoch > nowMs

        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundResource(R.drawable.bg_inset_group)
            val p = AppleUi.dp(this@HomeActivity, 14)
            setPadding(p, p, p, p)
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { bottomMargin = AppleUi.dp(this@HomeActivity, 10) }
        }

        // Top meta row (status + time + channel)
        val topRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val statusLabel = when {
            isLive -> "LIVE"
            timeStr.isNotBlank() -> timeStr
            else -> badge
        }
        val statusTv = TextView(this).apply {
            text = statusLabel
            textSize = 11f
            fontFeatureSettings = "tnum"
            typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
            setTextColor(getColor(if (isLive) R.color.accent_live else R.color.accent_amber))
        }
        val chTv = TextView(this).apply {
            text = "  ·  $channelName"
            textSize = 11.5f
            setTextColor(com.naksh.liteiptv.mobile.ui.AppleUi.resolveColor(this@HomeActivity, R.attr.vibeTextSecondary))
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
            maxLines = 1
            ellipsize = android.text.TextUtils.TruncateAt.END
        }
        val skipTv = TextView(this).apply {
            text = "Skip"
            textSize = 11f
            setTextColor(com.naksh.liteiptv.mobile.ui.AppleUi.resolveColor(this@HomeActivity, R.attr.vibeTextMuted))
            setPadding(AppleUi.dp(this@HomeActivity, 10), AppleUi.dp(this@HomeActivity, 4), AppleUi.dp(this@HomeActivity, 2), AppleUi.dp(this@HomeActivity, 4))
            setOnClickListener {
                AppleUi.hapticTap(it)
                NetworkConfig.dismissShowKey(this@HomeActivity, NotificationPrefsManager.normalizeSeriesKey(title))
                AppleUi.showBanner(this@HomeActivity, "Skipped \"$title\" for 7 days")
                renderTodayPicksTab()
            }
        }
        topRow.addView(statusTv)
        topRow.addView(chTv)
        topRow.addView(skipTv)

        val titleTv = TextView(this).apply {
            text = title
            textSize = 15.5f
            typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
            setTextColor(com.naksh.liteiptv.mobile.ui.AppleUi.resolveColor(this@HomeActivity, R.attr.vibeTextPrimary))
            setPadding(0, AppleUi.dp(this@HomeActivity, 4), 0, AppleUi.dp(this@HomeActivity, 2))
        }
        val reasonTv = TextView(this).apply {
            text = reason
            textSize = 12.5f
            setTextColor(com.naksh.liteiptv.mobile.ui.AppleUi.resolveColor(this@HomeActivity, R.attr.vibeTextSecondary))
        }

        // Intentional action buttons row
        val actionsRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = AppleUi.dp(this@HomeActivity, 12) }
        }

        if (isLive || (!isUpcoming && channelId > 0)) {
            actionsRow.addView(makeActionChip("Watch Now", primary = true) {
                if (channelId > 0) openPlayer(channelId)
            })
            actionsRow.addView(makeActionChip("Save Later", primary = false) {
                requestNotificationPermissionIfNeeded()
                val ch = allChannels.find { it.id == channelId }
                if (ch != null) {
                    val remainingSec = if (endEpoch > nowMs) ((endEpoch - nowMs) / 1000L).coerceIn(60L, 14400L) else 3600L
                    DvrRecordingService.start(
                        context = this@HomeActivity,
                        channelId = ch.id,
                        overrideStreamUrl = null,
                        showTitle = title,
                        retentionMode = DvrRecording.RETENTION_WATCH_LATER,
                        maxDurationSec = remainingSec
                    )
                    AppleUi.showBanner(this@HomeActivity, "Recording \"$title\" in background", "Library") {
                        switchHomeTab(TAB_LIBRARY)
                    }
                }
            })
        } else if (isUpcoming) {
            val slotKey = "${channelId}_$startEpoch"
            val isReminded = notifyPrefs.getManualSlotKeys().contains(slotKey)
            val isScheduled = cachedScheduledIds.contains(slotKey)

            actionsRow.addView(makeActionChip(if (isReminded) "Alert On" else "Remind 5m", primary = !isReminded) {
                requestNotificationPermissionIfNeeded()
                val added = notifyPrefs.toggleManualSlot(channelId, startEpoch)
                lifecycleScope.launch(Dispatchers.IO) { ShowNotificationScheduler.rescheduleAllForToday(applicationContext) }
                AppleUi.showBanner(this@HomeActivity, if (added) "Alert set 5m before \"$title\"" else "Reminder removed")
                renderTodayPicksTab()
            })

            actionsRow.addView(makeActionChip(if (isScheduled) "Scheduled" else "Auto-Rec", primary = false, activeGreen = isScheduled) {
                if (isScheduled) {
                    cachedScheduledIds = cachedScheduledIds - slotKey
                    lifecycleScope.launch(Dispatchers.IO) {
                        scheduledStore.cancel(slotKey)
                        withContext(Dispatchers.Main) { renderTodayPicksTab() }
                    }
                    AppleUi.showBanner(this@HomeActivity, "Auto-record cancelled")
                } else {
                    cachedScheduledIds = cachedScheduledIds + slotKey
                    lifecycleScope.launch(Dispatchers.IO) {
                        scheduledStore.scheduleShow(channelId, channelName, title, startEpoch, endEpoch, source)
                        withContext(Dispatchers.Main) { renderTodayPicksTab() }
                    }
                    if (!ScheduledRecordStore.canScheduleExactAlarms(this@HomeActivity)) {
                        AppleUi.showBanner(this@HomeActivity, "Scheduled · allow Exact Alarms for on-time start", "Allow", 4500L) {
                            ScheduledRecordStore.openExactAlarmSettings(this@HomeActivity)
                        }
                    } else {
                        AppleUi.showBanner(this@HomeActivity, "Auto-record set for \"$title\"")
                    }
                }
                renderTodayPicksTab()
            })
        }

        val followed = notifyPrefs.isShowFollowed(title)
        actionsRow.addView(makeActionChip(if (followed) "Following" else "Follow", primary = false, activeAmber = followed) {
            requestNotificationPermissionIfNeeded()
            val nowOn = notifyPrefs.toggleFollowShow(title)
            lifecycleScope.launch(Dispatchers.IO) {
                if (!nowOn) {
                    scheduledStore.cancelPendingFollowRules(title)
                }
                ShowNotificationScheduler.rescheduleAllForToday(applicationContext)
            }
            AppleUi.showBanner(this@HomeActivity, if (nowOn) "Following \"$title\"" else "Unfollowed \"$title\"")
            renderTodayPicksTab()
        })

        card.addView(topRow)
        card.addView(titleTv)
        if (reason.isNotBlank()) card.addView(reasonTv)
        card.addView(actionsRow)
        return card
    }

    private fun makeActionChip(
        label: String,
        primary: Boolean,
        activeGreen: Boolean = false,
        activeAmber: Boolean = false,
        activeDanger: Boolean = false,
        onClick: () -> Unit
    ): TextView {
        return TextView(this).apply {
            text = label
            textSize = 12f
            gravity = Gravity.CENTER
            typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
            setBackgroundResource(if (primary) R.drawable.bg_btn_primary else R.drawable.bg_btn_secondary)
            val colorAttr = when {
                primary -> R.attr.vibeBtnPrimaryText
                activeGreen -> R.attr.vibeAccentGreen
                activeAmber -> R.attr.vibeAccentAmber
                activeDanger -> R.attr.vibeAccentLiveText
                else -> R.attr.vibeTextPrimary
            }
            setTextColor(AppleUi.resolveColor(this@HomeActivity, colorAttr))
            minHeight = AppleUi.dp(this@HomeActivity, 40)
            setPadding(AppleUi.dp(this@HomeActivity, 14), AppleUi.dp(this@HomeActivity, 8), AppleUi.dp(this@HomeActivity, 14), AppleUi.dp(this@HomeActivity, 8))
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                AppleUi.dp(this@HomeActivity, 40)
            ).apply { marginEnd = AppleUi.dp(this@HomeActivity, 8) }
            setOnClickListener {
                AppleUi.hapticTap(it)
                onClick()
            }
        }
    }

    // --- TAB 3: LIBRARY (Saved Watch Later, Scheduled Auto-Records & Followed Shows) ---
    private fun renderLibraryTab() {
        val dvr = VibeDvrEngine.getDvrManager(this)
        lifecycleScope.launch(Dispatchers.IO) {
            val recs = dvr.getAllRecordings().filter { it.id !in pendingDeleteIds }.sortedByDescending { it.startTimestampMs }
            val usedMb = dvr.getTotalUsedBytes() / (1024.0 * 1024.0)
            val budgetGb = NetworkConfig.getDvrStorageBudgetMb(this@HomeActivity) / 1024.0
            val scheduled = scheduledStore.getUpcoming()
            val followed = notifyPrefs.getFollowedShows().sorted()
            val autoRecRules = notifyPrefs.getAutoRecordShows()

            withContext(Dispatchers.Main) {
                tvLibraryStorageSummary.text = String.format(Locale.US, "%.0f MB used of %.0f GB · auto-cleans watched", usedMb, budgetGb)
                val capMb = (budgetGb * 1024.0).coerceAtLeast(1.0)
                pbLibraryStorageBar?.progress = ((usedMb / capMb) * 100.0).toInt().coerceIn(0, 100)

                // 1. Saved Recordings
                llLibraryRecordings.removeAllViews()
                if (recs.isEmpty()) {
                    llLibraryRecordings.addView(buildQuietNote("Nothing saved yet. Tap Record on live TV or Save Later on Today's picks."))
                } else {
                    for (rec in recs) {
                        llLibraryRecordings.addView(buildLibraryRecordingCard(rec, dvr))
                    }
                }

                // 2. Scheduled Auto-Records
                llLibraryScheduled.removeAllViews()
                if (scheduled.isEmpty()) {
                    llLibraryScheduled.addView(buildQuietNote("No upcoming auto-records scheduled."))
                } else {
                    for (item in scheduled) {
                        llLibraryScheduled.addView(buildScheduledCard(item))
                    }
                }

                // 3. Followed Shows (with Auto-Record toggle!)
                llLibraryFollows.removeAllViews()
                if (followed.isEmpty()) {
                    llLibraryFollows.addView(buildQuietNote("Follow any show from Today or the 24h Guide to get alerts & optional auto-record."))
                } else {
                    for (showKey in followed) {
                        val isAutoRec = autoRecRules.contains(showKey)
                        llLibraryFollows.addView(buildFollowCard(showKey, isAutoRec))
                    }
                }
            }
        }
    }

    private fun buildLibraryRecordingCard(rec: DvrRecording, dvr: com.naksh.liteiptv.player.timeshift.DvrManager): LinearLayout {
        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundResource(R.drawable.bg_inset_group)
            val p = AppleUi.dp(this@HomeActivity, 14)
            setPadding(p, p, p, p)
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { bottomMargin = AppleUi.dp(this@HomeActivity, 10) }
        }

        val topRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
        val titleTv = TextView(this).apply {
            text = rec.showTitle?.takeIf { it.isNotBlank() } ?: rec.channelName
            textSize = 15f
            typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
            setTextColor(com.naksh.liteiptv.mobile.ui.AppleUi.resolveColor(this@HomeActivity, R.attr.vibeTextPrimary))
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
            maxLines = 1; ellipsize = android.text.TextUtils.TruncateAt.END
        }
        val tag = when (rec.retentionMode) {
            DvrRecording.RETENTION_PINNED -> "Pinned"
            DvrRecording.RETENTION_WATCH_LATER -> if (rec.watched) "Watched" else "Watch Later"
            else -> "Quick 2h"
        }
        val badgeTv = TextView(this).apply {
            text = tag
            textSize = 11f
            setTextColor(getColor(if (rec.retentionMode == DvrRecording.RETENTION_PINNED) R.color.accent_green else R.color.accent_amber))
        }
        topRow.addView(titleTv)
        topRow.addView(badgeTv)

        val durM = rec.durationSeconds / 60; val durS = rec.durationSeconds % 60
        val sizeMb = String.format(Locale.US, "%.1f MB", rec.fileSizeBytes / (1024.0 * 1024.0))
        val hasTitle = !rec.showTitle.isNullOrBlank()
        val metaParts = buildList {
            if (hasTitle) add(rec.channelName)
            add(formatIst(rec.startTimestampMs))
            add("${durM}m ${durS}s")
            add(sizeMb)
        }
        val metaTv = TextView(this).apply {
            text = metaParts.joinToString(" · ")
            textSize = 12f
            fontFeatureSettings = "tnum"
            setTextColor(com.naksh.liteiptv.mobile.ui.AppleUi.resolveColor(this@HomeActivity, R.attr.vibeTextSecondary))
            setPadding(0, AppleUi.dp(this@HomeActivity, 3), 0, AppleUi.dp(this@HomeActivity, 10))
        }

        val actions = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        actions.addView(makeActionChip("Play", primary = true) {
            val chId = rec.channelId.toIntOrNull() ?: 0
            val intent = Intent(this@HomeActivity, MobilePlayerActivity::class.java).apply {
                putExtra(MobilePlayerActivity.EXTRA_CHANNEL_ID, chId)
                putExtra(MobilePlayerActivity.EXTRA_PLAY_RECORDING_ID, rec.id)
            }
            startActivity(intent)
        })
        actions.addView(makeActionChip(if (rec.retentionMode == DvrRecording.RETENTION_PINNED) "Unpin" else "Keep", primary = false) {
            val next = if (rec.retentionMode == DvrRecording.RETENTION_PINNED) DvrRecording.RETENTION_WATCH_LATER else DvrRecording.RETENTION_PINNED
            lifecycleScope.launch(Dispatchers.IO) {
                dvr.setRetentionMode(rec.id, next)
                withContext(Dispatchers.Main) { renderLibraryTab() }
            }
        })
        actions.addView(View(this).apply {
            layoutParams = LinearLayout.LayoutParams(0, 0, 1f)
        })
        actions.addView(makeActionChip("Delete", primary = false, activeDanger = true) {
            pendingDeleteIds.add(rec.id)
            renderLibraryTab()
            AppleUi.showBanner(this@HomeActivity, "Deleted recording", "Undo", 3500L) {
                pendingDeleteIds.remove(rec.id)
                renderLibraryTab()
            }
            svHomeLibrary.postDelayed({
                if (pendingDeleteIds.remove(rec.id)) {
                    lifecycleScope.launch(Dispatchers.IO) {
                        dvr.deleteRecording(rec.id)
                        withContext(Dispatchers.Main) { renderLibraryTab() }
                    }
                }
            }, 3800L)
        }.apply {
            (layoutParams as? LinearLayout.LayoutParams)?.marginEnd = 0
        })

        card.addView(topRow)
        card.addView(metaTv)
        card.addView(actions)
        return card
    }

    private fun buildScheduledCard(item: ScheduledRecording): LinearLayout {
        val card = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setBackgroundResource(R.drawable.bg_inset_group)
            val p = AppleUi.dp(this@HomeActivity, 14)
            setPadding(p, p, p, p)
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { bottomMargin = AppleUi.dp(this@HomeActivity, 8) }
        }
        val col = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
        }
        col.addView(TextView(this).apply {
            text = item.showTitle
            textSize = 14.5f
            typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
            setTextColor(com.naksh.liteiptv.mobile.ui.AppleUi.resolveColor(this@HomeActivity, R.attr.vibeTextPrimary))
            maxLines = 1; ellipsize = android.text.TextUtils.TruncateAt.END
        })
        val statusPrefix = if (item.status == ScheduledRecording.STATUS_RECORDING) "RECORDING · " else ""
        col.addView(TextView(this).apply {
            text = "$statusPrefix${item.channelName} · ${formatIst(item.startEpoch)}"
            textSize = 12f
            fontFeatureSettings = "tnum"
            setTextColor(AppleUi.resolveColor(this@HomeActivity, if (item.status == ScheduledRecording.STATUS_RECORDING) R.attr.vibeAccentLive else R.attr.vibeTextSecondary))
        })
        card.addView(col)
        card.addView(makeActionChip("Cancel", primary = false) {
            if (item.status == ScheduledRecording.STATUS_RECORDING) {
                DvrRecordingService.stop(this@HomeActivity)
            }
            lifecycleScope.launch(Dispatchers.IO) {
                scheduledStore.cancel(item.id)
                withContext(Dispatchers.Main) {
                    AppleUi.showBanner(this@HomeActivity, "Cancelled \"${item.showTitle}\"")
                    renderLibraryTab()
                }
            }
        })
        return card
    }

    private fun buildFollowCard(showKey: String, isAutoRec: Boolean): LinearLayout {
        val card = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setBackgroundResource(R.drawable.bg_inset_group)
            val p = AppleUi.dp(this@HomeActivity, 14)
            setPadding(p, p, p, p)
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            ).apply { bottomMargin = AppleUi.dp(this@HomeActivity, 8) }
        }
        val titleTv = TextView(this).apply {
            text = showKey.split(" ").joinToString(" ") { w -> w.replaceFirstChar { it.uppercase() } }
            textSize = 14.5f
            typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
            setTextColor(com.naksh.liteiptv.mobile.ui.AppleUi.resolveColor(this@HomeActivity, R.attr.vibeTextPrimary))
            layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
            maxLines = 1; ellipsize = android.text.TextUtils.TruncateAt.END
        }
        card.addView(titleTv)
        card.addView(makeActionChip(if (isAutoRec) "Auto-Rec On" else "Auto-Rec", primary = false, activeGreen = isAutoRec) {
            val enabled = notifyPrefs.toggleAutoRecordShow(showKey)
            if (enabled) {
                lifecycleScope.launch(Dispatchers.IO) {
                    val count = scheduledStore.syncFollowAutoRecords(recommendationStore.loadEpgSnapshot())
                    withContext(Dispatchers.Main) {
                        AppleUi.showBanner(
                            this@HomeActivity,
                            if (count > 0) "Auto-record armed for $count upcoming airing(s)" else "Auto-record ON for future airings"
                        )
                        renderLibraryTab()
                    }
                }
            } else {
                AppleUi.showBanner(this@HomeActivity, "Auto-record OFF")
                renderLibraryTab()
            }
        })
        card.addView(makeActionChip("Remove", primary = false) {
            notifyPrefs.removeFollowedShow(showKey)
            lifecycleScope.launch(Dispatchers.IO) {
                scheduledStore.cancelPendingFollowRules(showKey)
                ShowNotificationScheduler.rescheduleAllForToday(applicationContext)
                withContext(Dispatchers.Main) { renderLibraryTab() }
            }
        })
        return card
    }

    private fun buildQuietNote(text: String): TextView {
        return TextView(this).apply {
            this.text = text
            textSize = 12.5f
            setTextColor(com.naksh.liteiptv.mobile.ui.AppleUi.resolveColor(this@HomeActivity, R.attr.vibeTextTertiary))
            setPadding(AppleUi.dp(this@HomeActivity, 4), AppleUi.dp(this@HomeActivity, 6), AppleUi.dp(this@HomeActivity, 4), AppleUi.dp(this@HomeActivity, 10))
        }
    }

    private fun formatIst(epoch: Long): String {
        return try {
            SimpleDateFormat("dd MMM, h:mm a", Locale.ENGLISH).apply {
                timeZone = TimeZone.getTimeZone("Asia/Kolkata")
            }.format(epoch)
        } catch (_: Exception) {
            ""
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
        // Prevent red blinking search cursor after rotating to landscape
        etHomeSearch.clearFocus()
        findViewById<View>(R.id.llHomeRoot)?.requestFocus()
    }

    override fun onResume() {
        super.onResume()
        updateLiveFilterChips()
        when (activeTab) {
            TAB_LIVE -> if (activeFilter == "favorites") filterChannels()
            TAB_TODAY -> renderTodayPicksTab()
            TAB_LIBRARY -> renderLibraryTab()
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
        searchDebounceJob?.cancel()
        val idsToCommit = pendingDeleteIds.toList()
        pendingDeleteIds.clear()
        if (idsToCommit.isNotEmpty()) {
            val dvr = VibeDvrEngine.getDvrManager(applicationContext)
            com.naksh.liteiptv.mobile.dvr.DvrDeleteCommitter.commitAll(dvr, idsToCommit)
        }
        findViewById<View>(R.id.llHomeRoot)?.let { ViewCompat.setOnApplyWindowInsetsListener(it, null) }
    }

    private fun applySavedAppearance() {
        val raw = NetworkConfig.getThemeMode(this)
        val nightMode = when (raw) {
            "light" -> androidx.appcompat.app.AppCompatDelegate.MODE_NIGHT_NO
            "dark", "amoled" -> androidx.appcompat.app.AppCompatDelegate.MODE_NIGHT_YES
            else -> androidx.appcompat.app.AppCompatDelegate.MODE_NIGHT_FOLLOW_SYSTEM
        }
        androidx.appcompat.app.AppCompatDelegate.setDefaultNightMode(nightMode)
        if (raw == "amoled") {
            setTheme(R.style.Theme_VibeTv_Mobile_Amoled)
        } else {
            setTheme(R.style.Theme_VibeTv_Mobile_Light)
        }
        val isDark = AppleUi.isDarkTheme(this)
        androidx.core.view.WindowInsetsControllerCompat(window, window.decorView).apply {
            isAppearanceLightStatusBars = !isDark
            isAppearanceLightNavigationBars = !isDark
        }
    }

    private fun openPlayer(channelId: Int) {
        startActivity(Intent(this, MobilePlayerActivity::class.java).apply {
            putExtra(MobilePlayerActivity.EXTRA_CHANNEL_ID, channelId)
        })
    }

    private fun showSettingsSheet() {
        showDialogGuarded(
            SettingsBottomSheet(
                context = this,
                allChannels = allChannels,
                onRequestNotificationPermission = { requestNotificationPermissionIfNeeded() },
                onAiCuratedUpdated = { if (activeTab == TAB_TODAY) renderTodayPicksTab() },
                onSettingsDismissed = {
                    if (activeTab == TAB_LIBRARY) renderLibraryTab()
                    if (activeTab == TAB_TODAY) renderTodayPicksTab()
                },
                onSaveAndSync = {
                    swipeHomeRefresh.isRefreshing = true
                    syncChannelsFromCloud(showBanner = true)
                },
                onClearCache = {
                    allChannels = repository.clearCacheAndReload()
                    updateLiveFilterChips()
                    filterChannels()
                    AppleUi.showBanner(this, "Cache cleared · syncing fresh list")
                    swipeHomeRefresh.isRefreshing = true
                    syncChannelsFromCloud(showBanner = true)
                }
            )
        )
    }

    private fun requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            !ShowNotificationScheduler.hasNotificationPermission(this)
        ) {
            val prefs = getSharedPreferences("vibetv_ui_prefs", MODE_PRIVATE)
            val alreadyAsked = prefs.getBoolean("notif_perm_asked_once", false)
            if (!alreadyAsked || shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS)) {
                prefs.edit().putBoolean("notif_perm_asked_once", true).apply()
                notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            } else {
                AppleUi.showBanner(
                    this,
                    "Turn on notifications for 5m alerts & recording status",
                    actionLabel = "Enable",
                    durationMs = 4500L
                ) {
                    try {
                        val intent = Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                            putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, packageName)
                        }
                        startActivity(intent)
                    } catch (_: Exception) {
                        notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                    }
                }
            }
        }
    }

    private fun showEpgCatalogue(channelId: Int? = null) {
        if (allChannels.isEmpty()) return
        val targetId = channelId ?: run {
            // Default to first channel that has real EPG metadata so the Guide opens rich & useful.
            allChannels.firstOrNull { ch ->
                val title = latestSchedules[ch.id]?.current?.title
                !title.isNullOrBlank() && !title.equals("Live Broadcast", true)
            }?.id ?: allChannels.first().id
        }
        showDialogGuarded(
            EpgCatalogueBottomSheet(
                context = this,
                allChannels = allChannels,
                selectedChannelId = targetId,
                epgRepository = epgRepository,
                onChannelTuneRequested = { ch -> openPlayer(ch.id) }
            )
        )
    }
}
