package com.naksh.liteiptv.mobile

import android.app.Dialog
import android.content.Context
import android.os.Bundle
import android.text.Editable
import android.text.TextWatcher
import android.view.LayoutInflater
import android.widget.EditText
import android.widget.TextView
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.google.android.material.bottomsheet.BottomSheetDialog
import com.naksh.liteiptv.R
import com.naksh.liteiptv.model.Channel

class ChannelBottomSheet(
    context: Context,
    private val allChannels: List<Channel>,
    private val currentChannelId: Int,
    private val onChannelSelected: (Channel) -> Unit
) : BottomSheetDialog(context, R.style.Theme_VibeTv) {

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
        val view = LayoutInflater.from(context).inflate(R.layout.dialog_channel_bottom_sheet, null)
        setContentView(view)

        etSearch = view.findViewById(R.id.etSearchChannels)
        rvCategories = view.findViewById(R.id.rvCategories)
        rvChannels = view.findViewById(R.id.rvBottomSheetChannels)
        tvCount = view.findViewById(R.id.tvSheetChannelCount)

        // Setup Categories
        val rawCategories = allChannels.map { it.category }.distinct()
        val categories = listOf("All") + rawCategories

        categoryAdapter = CategoryChipAdapter(categories) { category ->
            activeCategory = category
            filterChannels()
        }
        rvCategories.layoutManager = LinearLayoutManager(context, LinearLayoutManager.HORIZONTAL, false)
        rvCategories.adapter = categoryAdapter

        // Setup Channels
        channelAdapter = MobileChannelAdapter(allChannels, currentChannelId) { channel ->
            onChannelSelected(channel)
            dismiss()
        }
        rvChannels.layoutManager = LinearLayoutManager(context)
        rvChannels.adapter = channelAdapter

        // Setup Search
        etSearch.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {
                searchQuery = s?.toString()?.trim() ?: ""
                filterChannels()
            }
            override fun afterTextChanged(s: Editable?) {}
        })

        updateCount(allChannels.size)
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

        channelAdapter.updateList(filtered, currentChannelId)
        updateCount(filtered.size)
    }

    private fun updateCount(count: Int) {
        tvCount.text = "$count Channels"
    }
}
