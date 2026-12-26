package com.naksh.liteiptv.mobile

import android.app.Dialog
import android.content.Context
import android.os.Bundle
import android.text.Editable
import android.text.TextWatcher
import android.view.LayoutInflater
import android.widget.EditText
import android.widget.TextView
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.google.android.material.bottomsheet.BottomSheetDialog
import com.naksh.liteiptv.R
import com.naksh.liteiptv.model.Channel

class ChannelBottomSheet(
    context: Context,
    private val allChannels: List<Channel>,
    private val currentChannelId: Int,
    private val forceDark: Boolean = false,
    private val onChannelSelected: (Channel) -> Unit
) : BottomSheetDialog(
    context,
    com.naksh.liteiptv.mobile.ui.AppleUi.sheetThemeRes(
        context,
        if (forceDark) "dark" else com.naksh.liteiptv.mobile.ui.AppleUi.resolveThemeMode(context)
    )
) {
    private val uiCtx: Context by lazy {
        val mode = if (forceDark) "dark" else com.naksh.liteiptv.mobile.ui.AppleUi.resolveThemeMode(context)
        com.naksh.liteiptv.mobile.ui.AppleUi.themedOverlayContext(context, mode)
    }

    private lateinit var etSearch: EditText
    private lateinit var rvCategories: RecyclerView
    private lateinit var rvChannels: RecyclerView
    private lateinit var tvCount: TextView

    private lateinit var channelAdapter: MobileChannelAdapter
    private lateinit var categoryAdapter: CategoryChipAdapter

    private var activeCategory: String = "All"
    private var searchQuery: String = ""

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val view = LayoutInflater.from(uiCtx).inflate(R.layout.dialog_channel_bottom_sheet, null)
        setContentView(view)
        com.naksh.liteiptv.mobile.ui.AppleUi.applySheetInsets(view, 16)

        etSearch = view.findViewById(R.id.etSearchChannels)
        rvCategories = view.findViewById(R.id.rvCategories)
        rvChannels = view.findViewById(R.id.rvBottomSheetChannels)
        tvCount = view.findViewById(R.id.tvSheetChannelCount)

        // Setup Categories (include quick Favorites chip)
        val favoritesManager = com.naksh.liteiptv.data.FavoritesManager(context)
        val rawCategories = allChannels.map { it.category }.distinct()
        val categories = listOf("All", "Favorites") + rawCategories

        categoryAdapter = CategoryChipAdapter(categories) { category ->
            activeCategory = category
            filterChannels(favoritesManager)
        }
        rvCategories.layoutManager = LinearLayoutManager(context, LinearLayoutManager.HORIZONTAL, false)
        rvCategories.adapter = categoryAdapter
        rvCategories.isNestedScrollingEnabled = false
        rvCategories.post { rvCategories.scrollToPosition(0) }

        // Setup Channels
        channelAdapter = MobileChannelAdapter(allChannels, currentChannelId) { channel ->
            onChannelSelected(channel)
            dismiss()
        }
        rvChannels.layoutManager = LinearLayoutManager(context)
        rvChannels.adapter = channelAdapter
        rvChannels.isNestedScrollingEnabled = true
        rvChannels.clipToPadding = false
        val extraPadding = (8 * context.resources.displayMetrics.density).toInt()
        rvChannels.setPadding(rvChannels.paddingLeft, rvChannels.paddingTop, rvChannels.paddingRight, extraPadding)

        // Setup Search
        etSearch.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {
                searchQuery = s?.toString()?.trim() ?: ""
                filterChannels(favoritesManager)
            }
            override fun afterTextChanged(s: Editable?) {}
        })

        updateCount(allChannels.size)
    }

    private fun filterChannels(favoritesManager: com.naksh.liteiptv.data.FavoritesManager) {
        val filtered = allChannels.filter { channel ->
            val matchesCategory = when (activeCategory) {
                "All" -> true
                "Favorites" -> favoritesManager.isFavorite(channel.id)
                else -> channel.category.equals(activeCategory, ignoreCase = true)
            }
            val matchesQuery = (searchQuery.isEmpty() ||
                    channel.name.contains(searchQuery, ignoreCase = true) ||
                    channel.category.contains(searchQuery, ignoreCase = true) ||
                    channel.id.toString() == searchQuery)
            matchesCategory && matchesQuery
        }

        channelAdapter.updateList(filtered, currentChannelId)
        updateCount(filtered.size)
    }

    private fun updateCount(count: Int) {
        tvCount.text = "$count Channels"
    }

    override fun onStart() {
        super.onStart()
        val sheetRoot = findViewById<android.view.View>(R.id.etSearchChannels)?.parent?.parent as? android.view.View
        com.naksh.liteiptv.mobile.ui.AppleUi.configureSheet(
            this,
            sheetRoot,
            portraitHeightRatio = 0.80f,
            landscapeHeightRatio = 0.95f
        )
    }
}
