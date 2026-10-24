package com.naksh.liteiptv.mobile

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.text.Editable
import android.text.TextWatcher
import android.view.View
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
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
import com.naksh.liteiptv.data.model.ChannelSchedule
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

    private var activePillar: String = "hindi" // Default to Hindi as per core invariant
    private var activeCategory: String = "All"
    private var searchQuery: String = ""
    private var lastWatchedChannel: Channel? = null
    private lateinit var favoritesManager: com.naksh.liteiptv.data.FavoritesManager

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_home)

        // 1. Initialize Views
        tvHomeTotalCount = findViewById(R.id.tvHomeTotalCount)
        ivHomeSync = findViewById(R.id.ivHomeSync)
        ivHomeTvGuide = findViewById(R.id.ivHomeTvGuide)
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

        // Android 15 Edge-to-Edge: Apply window insets for status & navigation bars
        val rootLayout = findViewById<View>(R.id.llHomeRoot)
        ViewCompat.setOnApplyWindowInsetsListener(rootLayout) { _, insets ->
            val systemBars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            rootLayout.setPadding(systemBars.left, systemBars.top, systemBars.right, 0)
            val bottomPadding = systemBars.bottom + (16 * resources.displayMetrics.density).toInt()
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
        }

        ivHomeSync.setOnClickListener {
            ivHomeSync.animate().rotationBy(360f).setDuration(600).start()
            swipeHomeRefresh.isRefreshing = true
            syncChannelsFromCloud(showToast = true)
        }

        ivHomeTvGuide.setOnClickListener {
            showEpgCatalogue()
        }

        // 2. Load Channels (Local Cache / Bundled Assets)
        favoritesManager = com.naksh.liteiptv.data.FavoritesManager(this)
        repository = ChannelRepository(this)
        allChannels = repository.loadChannels()

        if (allChannels.isEmpty()) {
            Toast.makeText(this, "No channels found in channels.json", Toast.LENGTH_LONG).show()
            finish()
            return
        }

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
                channelAdapter.notifyDataSetChanged()
                rebuildPillarChips()
                if (activePillar == "favorites") {
                    filterChannels()
                }
                val msg = if (isFav) "⭐ Added ${channel.name} to Favorites" else "Removed from Favorites"
                Toast.makeText(this, msg, Toast.LENGTH_SHORT).show()
            }
        )
        rvHomeChannels.layoutManager = GridLayoutManager(this, 2)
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

        // Apply initial filter (Hindi channels by default)
        filterChannels()
        syncEpgData()

        // 8. Stale-While-Revalidate Cloud Playlist Sync
        syncChannelsFromCloud(showToast = false)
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

    override fun onResume() {
        super.onResume()
        updateResumeCard()
        rebuildPillarChips()
        if (::channelAdapter.isInitialized) {
            channelAdapter.notifyDataSetChanged()
        }
        if (activePillar == "favorites") {
            filterChannels()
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
    }

    private fun updateResumeCard() {
        val prefs = getSharedPreferences("vibetv_mobile_prefs", Context.MODE_PRIVATE)
        val lastChannelId = prefs.getInt("last_channel_id", -1)

        val isLastWatched = (lastChannelId != -1)
        lastWatchedChannel = if (isLastWatched) {
            allChannels.find { it.id == lastChannelId }
        } else {
            allChannels.firstOrNull()
        }

        if (lastWatchedChannel != null && searchQuery.isEmpty() && activeCategory == "All") {
            val ch = lastWatchedChannel!!
            tvResumeBadge?.text = if (isLastWatched) "LAST WATCHED" else "FEATURED LIVE"
            tvResumeChannelName.text = "#${ch.id}  ${ch.name}"

            if (!ch.logo.isNullOrBlank()) {
                ivResumeLogo?.load(ch.logo) {
                    crossfade(true)
                    placeholder(R.drawable.bg_glass_pill)
                    error(R.drawable.bg_glass_pill)
                }
            } else {
                ivResumeLogo?.setImageResource(R.drawable.ic_play_arrow)
            }

            val schedule = channelAdapter.getSchedule(ch.id)
            val currentShow = schedule?.current
            if (currentShow != null && currentShow.title.isNotBlank()) {
                tvResumeShowTitle?.text = currentShow.title
                tvResumeShowTitle?.visibility = View.VISIBLE
                if (currentShow.progress > 0) {
                    pbResumeProgress?.progress = currentShow.progress.coerceIn(0, 100)
                    pbResumeProgress?.visibility = View.VISIBLE
                } else {
                    pbResumeProgress?.visibility = View.GONE
                }
            } else {
                tvResumeShowTitle?.text = "Live Broadcast: ${ch.category} Feed"
                tvResumeShowTitle?.visibility = View.VISIBLE
                pbResumeProgress?.visibility = View.GONE
            }
            tvResumeShowMeta?.text = "${ch.category} • #${ch.id} • Live Edge"

            cardResumeLastWatched.visibility = View.VISIBLE
        } else {
            cardResumeLastWatched.visibility = View.GONE
        }
    }

    private fun filterChannels() {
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
        } else {
            llHomeEmptyState.visibility = View.GONE
            rvHomeChannels.visibility = View.VISIBLE
        }

        // Hide resume card when actively filtering or searching
        if (searchQuery.isNotEmpty() || activeCategory != "All" || activePillar != "hindi") {
            cardResumeLastWatched.visibility = View.GONE
        } else {
            updateResumeCard()
        }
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
}
