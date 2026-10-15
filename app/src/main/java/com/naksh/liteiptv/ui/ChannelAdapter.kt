package com.naksh.liteiptv.ui

import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import androidx.recyclerview.widget.RecyclerView
import com.naksh.liteiptv.R
import com.naksh.liteiptv.model.Channel

class ChannelAdapter(
    private var channels: List<Channel>,
    private val onChannelClick: (Channel) -> Unit
) : RecyclerView.Adapter<ChannelAdapter.ChannelViewHolder>() {

    private var currentPlayingId: Int = -1

    fun updateChannels(newChannels: List<Channel>) {
        channels = newChannels
        notifyDataSetChanged()
    }

    fun setCurrentPlayingId(id: Int) {
        val oldId = currentPlayingId
        currentPlayingId = id
        // Notify changes for old and new playing channels
        for (i in channels.indices) {
            if (channels[i].id == oldId || channels[i].id == id) {
                notifyItemChanged(i)
            }
        }
    }

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): ChannelViewHolder {
        val view = LayoutInflater.from(parent.context)
            .inflate(R.layout.item_channel_row, parent, false)
        return ChannelViewHolder(view)
    }

    override fun onBindViewHolder(holder: ChannelViewHolder, position: Int) {
        val channel = channels[position]
        holder.bind(channel, channel.id == currentPlayingId)
    }

    override fun getItemCount(): Int = channels.size

    inner class ChannelViewHolder(itemView: View) : RecyclerView.ViewHolder(itemView) {
        private val tvNumber: TextView = itemView.findViewById(R.id.tvChannelNumber)
        private val tvName: TextView = itemView.findViewById(R.id.tvChannelName)
        private val tvCategory: TextView = itemView.findViewById(R.id.tvChannelCategory)
        private val tvCountry: TextView = itemView.findViewById(R.id.tvRowCountry)
        private val tvSub: TextView = itemView.findViewById(R.id.tvRowSub)

        fun bind(channel: Channel, isPlaying: Boolean) {
            tvNumber.text = channel.id.toString()
            tvName.text = channel.name
            tvCategory.text = channel.category.uppercase()
            val country = channel.country?.uppercase() ?: if (channel.language == "hin" || channel.target_lang == "Hindi") "IN" else "GL"
            tvCountry.text = country
            tvSub.visibility = if (channel.isSubtitled) View.VISIBLE else View.GONE
            itemView.isSelected = isPlaying

            itemView.setOnClickListener {
                onChannelClick(channel)
            }
        }
    }
}
