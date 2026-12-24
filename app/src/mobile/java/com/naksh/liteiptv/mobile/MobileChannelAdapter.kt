package com.naksh.liteiptv.mobile

import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.ImageView
import android.widget.TextView
import androidx.recyclerview.widget.DiffUtil
import androidx.recyclerview.widget.RecyclerView
import coil.load
import com.naksh.liteiptv.R
import com.naksh.liteiptv.model.Channel

class MobileChannelAdapter(
    private var channels: List<Channel>,
    private var activeChannelId: Int = -1,
    private val onChannelClick: (Channel) -> Unit
) : RecyclerView.Adapter<MobileChannelAdapter.ViewHolder>() {

    class ViewHolder(view: View) : RecyclerView.ViewHolder(view) {
        val tvId: TextView = view.findViewById(R.id.tvMobileChannelId)
        val ivLogo: ImageView = view.findViewById(R.id.ivMobileRowLogo)
        val tvName: TextView = view.findViewById(R.id.tvMobileRowName)
        val tvCategory: TextView = view.findViewById(R.id.tvMobileRowCategory)
        val tvPlaying: TextView = view.findViewById(R.id.tvMobileNowPlaying)
    }

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): ViewHolder {
        val view = LayoutInflater.from(parent.context).inflate(R.layout.item_mobile_channel, parent, false)
        return ViewHolder(view)
    }

    override fun onBindViewHolder(holder: ViewHolder, position: Int) {
        val channel = channels[position]
        holder.tvId.text = channel.id.toString()
        holder.tvName.text = channel.name
        val country = channel.country?.uppercase() ?: if (channel.language == "hin" || channel.target_lang == "Hindi") "IN" else "GL"
        holder.tvCategory.text = "${channel.category} • $country"

        val monogram = HomeChannelAdapter.createMonogram(holder.itemView.context.resources, channel.name, channel.id)
        val logoModel = HomeChannelAdapter.resolveLogoModel(holder.itemView.context, channel)
        if (logoModel != null) {
            holder.ivLogo.visibility = View.VISIBLE
            holder.ivLogo.load(logoModel) {
                crossfade(true)
                addHeader("User-Agent", com.naksh.liteiptv.data.NetworkConfig.USER_AGENT)
                placeholder(monogram)
                error(monogram)
            }
        } else {
            holder.ivLogo.visibility = View.VISIBLE
            holder.ivLogo.setImageDrawable(monogram)
        }

        if (channel.id == activeChannelId) {
            holder.tvPlaying.visibility = View.VISIBLE
            holder.itemView.setBackgroundResource(R.drawable.bg_mobile_channel_active)
        } else {
            holder.tvPlaying.visibility = View.GONE
            holder.itemView.setBackgroundResource(R.drawable.bg_mobile_channel_normal)
        }

        holder.itemView.setOnClickListener {
            com.naksh.liteiptv.mobile.ui.AppleUi.hapticTap(it)
            onChannelClick(channel)
        }
    }

    override fun getItemCount(): Int = channels.size

    fun updateList(newChannels: List<Channel>, activeId: Int = activeChannelId) {
        val diffCallback = object : DiffUtil.Callback() {
            override fun getOldListSize(): Int = channels.size
            override fun getNewListSize(): Int = newChannels.size

            override fun areItemsTheSame(oldItemPosition: Int, newItemPosition: Int): Boolean {
                return channels[oldItemPosition].id == newChannels[newItemPosition].id
            }

            override fun areContentsTheSame(oldItemPosition: Int, newItemPosition: Int): Boolean {
                return channels[oldItemPosition] == newChannels[newItemPosition] &&
                        (channels[oldItemPosition].id == activeChannelId) == (newChannels[newItemPosition].id == activeId)
            }
        }
        val diffResult = DiffUtil.calculateDiff(diffCallback)
        channels = newChannels
        activeChannelId = activeId
        diffResult.dispatchUpdatesTo(this)
    }
}
