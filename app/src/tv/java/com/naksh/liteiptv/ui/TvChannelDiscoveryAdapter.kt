package com.naksh.liteiptv.ui

import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import androidx.recyclerview.widget.RecyclerView
import com.naksh.liteiptv.R
import com.naksh.liteiptv.data.model.ChannelSchedule
import com.naksh.liteiptv.model.Channel

/**
 * Focus-first Channel Card Adapter for VibeTV Android TV Discovery Hub.
 * Zero-Bitmap guarantee: renders strictly with typography and vector pills.
 */
class TvChannelDiscoveryAdapter(
    private var channels: List<Channel>,
    private val onChannelFocused: (Channel) -> Unit,
    private val onChannelSelected: (Channel) -> Unit
) : RecyclerView.Adapter<TvChannelDiscoveryAdapter.ChannelViewHolder>() {

    private val scheduleMap = mutableMapOf<Int, ChannelSchedule>()
    private var currentlyFocusedId: Int = -1

    class ChannelViewHolder(view: View) : RecyclerView.ViewHolder(view) {
        val root: View = view.findViewById(R.id.cardTvChannelRoot)
        val tvNumber: TextView = view.findViewById(R.id.tvTvChannelNumber)
        val tvCountry: TextView = view.findViewById(R.id.tvTvChannelCountry)
        val tvSub: TextView = view.findViewById(R.id.tvTvChannelSub)
        val tvLive: TextView = view.findViewById(R.id.tvTvChannelLive)
        val tvName: TextView = view.findViewById(R.id.tvTvChannelName)
        val tvShow: TextView = view.findViewById(R.id.tvTvCurrentShow)
    }

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): ChannelViewHolder {
        val view = LayoutInflater.from(parent.context).inflate(R.layout.item_tv_discovery_card, parent, false)
        return ChannelViewHolder(view)
    }

    override fun onBindViewHolder(holder: ChannelViewHolder, position: Int) {
        val channel = channels[position]
        holder.tvNumber.text = "#${channel.id}"
        val country = channel.country?.ifBlank { "IN" } ?: "IN"
        holder.tvCountry.text = country
        holder.tvName.text = channel.name

        // Subtitle badge
        holder.tvSub.visibility = if (channel.isSubtitled) View.VISIBLE else View.GONE

        // EPG Live Program
        val schedule = scheduleMap[channel.id]
        val currentShow = schedule?.current?.title
        if (!currentShow.isNullOrBlank()) {
            holder.tvShow.text = currentShow
        } else {
            holder.tvShow.text = channel.category
        }

        // Selection (Click / D-Pad OK)
        holder.root.setOnClickListener {
            onChannelSelected(channel)
        }

        holder.root.setOnKeyListener { _, keyCode, event ->
            if (event.action == android.view.KeyEvent.ACTION_DOWN &&
                (keyCode == android.view.KeyEvent.KEYCODE_DPAD_CENTER ||
                 keyCode == android.view.KeyEvent.KEYCODE_ENTER ||
                 keyCode == android.view.KeyEvent.KEYCODE_NUMPAD_ENTER)) {
                onChannelSelected(channel)
                true
            } else {
                false
            }
        }

        // Focus engine with scale animation & EPG timeline sync
        holder.root.setOnFocusChangeListener { _, hasFocus ->
            if (hasFocus) {
                currentlyFocusedId = channel.id
                holder.root.scaleX = 1.05f
                holder.root.scaleY = 1.05f
                holder.root.elevation = 8f
                onChannelFocused(channel)
            } else {
                holder.root.scaleX = 1.0f
                holder.root.scaleY = 1.0f
                holder.root.elevation = 2f
            }
        }
    }

    override fun getItemCount(): Int = channels.size

    fun updateChannels(newChannels: List<Channel>) {
        this.channels = newChannels
        notifyDataSetChanged()
    }

    fun updateSchedule(channelId: Int, schedule: ChannelSchedule) {
        scheduleMap[channelId] = schedule
        val index = channels.indexOfFirst { it.id == channelId }
        if (index != -1) {
            notifyItemChanged(index)
        }
    }

    fun updateSchedules(schedules: Map<Int, ChannelSchedule>) {
        scheduleMap.putAll(schedules)
        notifyDataSetChanged()
    }

    fun getCurrentlyFocusedId(): Int = currentlyFocusedId
}
