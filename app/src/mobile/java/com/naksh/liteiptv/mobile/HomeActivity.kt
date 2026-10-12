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
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.recyclerview.widget.GridLayoutManager
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.naksh.liteiptv.R
import com.naksh.liteiptv.data.ChannelRepository
import com.naksh.liteiptv.model.Channel

class HomeActivity : AppCompatActivity() {

    private lateinit var repository: ChannelRepository
    private var allChannels: List<Channel> = emptyList()

    private lateinit var tvHomeTotalCount: TextView
    private lateinit var etHomeSearch: EditText
    private lateinit var ivHomeClearSearch: ImageView
    private lateinit var rvHomeCategories: RecyclerView
    private lateinit var cardResumeLastWatched: LinearLayout
    private lateinit var tvResumeChannelName: TextView
    private lateinit var llHomeEmptyState: LinearLayout
    private lateinit var rvHomeChannels: RecyclerView

    private lateinit var channelAdapter: HomeChannelAdapter
    private lateinit var categoryAdapter: CategoryChipAdapter

    private var activeCategory: String = "All"
    private var searchQuery: String = ""
    private var lastWatchedChannel: Channel? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_home)

        // 1. Initialize Views
        tvHomeTotalCount = findViewById(R.id.tvHomeTotalCount)
        etHomeSearch = findViewById(R.id.etHomeSearch)
        ivHomeClearSearch = findViewById(R.id.ivHomeClearSearch)
        rvHomeCategories = findViewById(R.id.rvHomeCategories)
        cardResumeLastWatched = findViewById(R.id.cardResumeLastWatched)
        tvResumeChannelName = findViewById(R.id.tvResumeChannelName)
        llHomeEmptyState = findViewById(R.id.llHomeEmptyState)
        rvHomeChannels = findViewById(R.id.rvHomeChannels)

        // 2. Load Channels
        repository = ChannelRepository(this)
        allChannels = repository.loadChannels()

        if (allChannels.isEmpty()) {
            Toast.makeText(this, "No channels found in channels.json", Toast.LENGTH_LONG).show()
            finish()
            return
        }

        // 3. Setup Category Chips (Horizontal)
        val categories = mutableListOf("All")
        categories.addAll(allChannels.map { it.category }.distinct().sorted())
        categoryAdapter = CategoryChipAdapter(categories) { selectedCategory ->
            activeCategory = selectedCategory
            filterChannels()
        }
        rvHomeCategories.layoutManager = LinearLayoutManager(this, LinearLayoutManager.HORIZONTAL, false)
        rvHomeCategories.adapter = categoryAdapter

        // 4. Setup Channel Grid (2 Columns, Vertical)
        channelAdapter = HomeChannelAdapter(allChannels) { channel ->
            openPlayer(channel.id)
        }
        rvHomeChannels.layoutManager = GridLayoutManager(this, 2)
        rvHomeChannels.adapter = channelAdapter
        rvHomeChannels.setHasFixedSize(true)
        rvHomeChannels.isNestedScrollingEnabled = true

        // 5. Setup Search Filter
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

        // 6. Resume Last Watched Card Click
        cardResumeLastWatched.setOnClickListener {
            lastWatchedChannel?.let { channel ->
                openPlayer(channel.id)
            }
        }

        updateCount(allChannels.size)
    }

    override fun onResume() {
        super.onResume()
        updateResumeCard()
    }

    private fun updateResumeCard() {
        val prefs = getSharedPreferences("vibetv_mobile_prefs", Context.MODE_PRIVATE)
        val lastChannelId = prefs.getInt("last_channel_id", -1)

        lastWatchedChannel = if (lastChannelId != -1) {
            allChannels.find { it.id == lastChannelId }
        } else {
            allChannels.firstOrNull()
        }

        if (lastWatchedChannel != null && searchQuery.isEmpty() && activeCategory == "All") {
            val ch = lastWatchedChannel!!
            tvResumeChannelName.text = "#${ch.id}  ${ch.name}"
            cardResumeLastWatched.visibility = View.VISIBLE
        } else {
            cardResumeLastWatched.visibility = View.GONE
        }
    }

    private fun filterChannels() {
        val filtered = allChannels.filter { channel ->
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
        if (searchQuery.isNotEmpty() || activeCategory != "All") {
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
}
