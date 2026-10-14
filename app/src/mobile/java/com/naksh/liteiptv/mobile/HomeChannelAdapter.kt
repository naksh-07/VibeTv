package com.naksh.liteiptv.mobile

import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.ImageView
import android.widget.ProgressBar
import android.widget.TextView
import androidx.recyclerview.widget.DiffUtil
import androidx.recyclerview.widget.RecyclerView
import coil.load
import com.naksh.liteiptv.R
import com.naksh.liteiptv.data.model.ChannelSchedule
import com.naksh.liteiptv.model.Channel

class HomeChannelAdapter(
    private var channels: List<Channel>,
    private val onChannelClick: (Channel) -> Unit,
    private val onGuideClick: ((Channel) -> Unit)? = null
) : RecyclerView.Adapter<HomeChannelAdapter.ViewHolder>() {

    private val schedulesMap = mutableMapOf<Int, ChannelSchedule>()
    private val liveShowMap = mutableMapOf<Int, String>()

    class ViewHolder(view: View) : RecyclerView.ViewHolder(view) {
        val root: View = view.findViewById(R.id.cardChannelRoot)
        val tvId: TextView = view.findViewById(R.id.tvHomeChannelId)
        val tvCountry: TextView = view.findViewById(R.id.tvHomeChannelCountry)
        val tvSubBadge: TextView = view.findViewById(R.id.tvHomeSubBadge)
        val ivLogo: ImageView = view.findViewById(R.id.ivHomeChannelLogo)
        val tvName: TextView = view.findViewById(R.id.tvHomeChannelName)
        val tvCategory: TextView = view.findViewById(R.id.tvHomeChannelCategory)
        val tvLiveShowTitle: TextView = view.findViewById(R.id.tvLiveShowTitle)
        val pbLiveProgress: ProgressBar = view.findViewById(R.id.pbLiveProgress)
    }

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): ViewHolder {
        val view = LayoutInflater.from(parent.context).inflate(R.layout.item_home_channel, parent, false)
        return ViewHolder(view)
    }

    override fun onBindViewHolder(holder: ViewHolder, position: Int) {
        val channel = channels[position]
        holder.tvId.text = "#${channel.id}"
        holder.tvName.text = channel.name
        holder.tvCategory.text = channel.category

        val country = channel.country?.uppercase() ?: if (channel.language == "hin" || channel.target_lang == "Hindi") "IN" else "GL"
        holder.tvCountry.text = country
        holder.tvCountry.visibility = if (country.isNotBlank()) View.VISIBLE else View.GONE

        holder.tvSubBadge.visibility = if (channel.isSubtitled) View.VISIBLE else View.GONE

        if (!channel.logo.isNullOrBlank()) {
            holder.ivLogo.visibility = View.VISIBLE
            holder.ivLogo.load(channel.logo) {
                crossfade(true)
                placeholder(R.drawable.bg_glass_pill)
                error(R.drawable.bg_glass_pill)
            }
        } else {
            holder.ivLogo.visibility = View.VISIBLE
            holder.ivLogo.setImageResource(R.drawable.ic_play_arrow)
        }

        // Bind Live Show Title and Progress Bar
        val schedule = schedulesMap[channel.id]
        val currentShow = schedule?.current

        if (currentShow != null) {
            val titleText = currentShow.title.ifBlank { "Live Broadcast" }
            holder.tvLiveShowTitle.text = titleText
            holder.tvLiveShowTitle.visibility = View.VISIBLE
            holder.pbLiveProgress.progress = currentShow.progress.coerceIn(0, 100)
            holder.pbLiveProgress.visibility = View.VISIBLE
        } else {
            val fallbackLabel = channel.jioId?.let { liveShowMap[it] }
            if (!fallbackLabel.isNullOrBlank()) {
                holder.tvLiveShowTitle.text = fallbackLabel
                holder.tvLiveShowTitle.visibility = View.VISIBLE
                holder.pbLiveProgress.visibility = View.GONE
            } else {
                holder.tvLiveShowTitle.visibility = View.GONE
                holder.pbLiveProgress.visibility = View.GONE
            }
        }

        holder.root.setOnClickListener {
            onChannelClick(channel)
        }

        holder.root.setOnLongClickListener {
            if (onGuideClick != null) {
                onGuideClick.invoke(channel)
                true
            } else false
        }

        holder.tvLiveShowTitle.setOnClickListener {
            if (onGuideClick != null) {
                onGuideClick.invoke(channel)
            } else {
                onChannelClick(channel)
            }
        }
    }

    fun setSchedule(channelId: Int, schedule: ChannelSchedule) {
        schedulesMap[channelId] = schedule
        val index = channels.indexOfFirst { it.id == channelId }
        if (index != -1) {
            notifyItemChanged(index)
        }
    }

    fun setSchedules(newSchedules: Map<Int, ChannelSchedule>) {
        schedulesMap.putAll(newSchedules)
        notifyDataSetChanged()
    }

    fun setLiveShow(jioId: Int, showLabel: String) {
        liveShowMap[jioId] = showLabel
        for (i in channels.indices) {
            if (channels[i].jioId == jioId) {
                notifyItemChanged(i)
            }
        }
    }

    override fun getItemCount(): Int = channels.size

    fun updateList(newChannels: List<Channel>) {
        val diffCallback = object : DiffUtil.Callback() {
            override fun getOldListSize(): Int = channels.size
            override fun getNewListSize(): Int = newChannels.size

            override fun areItemsTheSame(oldItemPosition: Int, newItemPosition: Int): Boolean {
                return channels[oldItemPosition].id == newChannels[newItemPosition].id
            }

            override fun areContentsTheSame(oldItemPosition: Int, newItemPosition: Int): Boolean {
                return channels[oldItemPosition] == newChannels[newItemPosition]
            }
        }
        val diffResult = DiffUtil.calculateDiff(diffCallback)
        channels = newChannels
        diffResult.dispatchUpdatesTo(this)
    }
}
