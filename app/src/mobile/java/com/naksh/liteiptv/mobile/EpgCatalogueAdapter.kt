package com.naksh.liteiptv.mobile

import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.ProgressBar
import android.widget.TextView
import androidx.recyclerview.widget.RecyclerView
import com.naksh.liteiptv.R
import com.naksh.liteiptv.data.model.EpgCatalogueShow

/**
 * Adapter for rendering 24-hour programme guide items in VibeTV Mobile.
 * Distinguishes Live, Upcoming, and Ended shows with visual progress indicators.
 */
class EpgCatalogueAdapter(
    private var shows: List<EpgCatalogueShow> = emptyList(),
    private val onShowClick: ((EpgCatalogueShow) -> Unit)? = null
) : RecyclerView.Adapter<EpgCatalogueAdapter.ViewHolder>() {

    class ViewHolder(view: View) : RecyclerView.ViewHolder(view) {
        val root: View = view.findViewById(R.id.cardShowRoot)
        val tvTime: TextView = view.findViewById(R.id.tvShowTime)
        val tvDuration: TextView = view.findViewById(R.id.tvShowDuration)
        val tvLiveBadge: TextView = view.findViewById(R.id.tvShowLiveBadge)
        val tvStatus: TextView = view.findViewById(R.id.tvShowStatus)
        val tvTitle: TextView = view.findViewById(R.id.tvShowTitle)
        val pbLiveProgress: ProgressBar = view.findViewById(R.id.pbShowLiveProgress)
        val tvDescription: TextView = view.findViewById(R.id.tvShowDescription)
    }

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): ViewHolder {
        val view = LayoutInflater.from(parent.context).inflate(R.layout.item_catalogue_show, parent, false)
        return ViewHolder(view)
    }

    override fun onBindViewHolder(holder: ViewHolder, position: Int) {
        val show = shows[position]
        holder.tvTime.text = "${show.startTimeStr} - ${show.endTimeStr}"
        holder.tvDuration.text = "${show.durationMinutes}m"
        holder.tvTitle.text = show.title

        if (!show.description.isNullOrBlank()) {
            holder.tvDescription.text = show.description
            holder.tvDescription.visibility = View.VISIBLE
        } else {
            holder.tvDescription.visibility = View.GONE
        }

        if (show.isLive) {
            holder.root.setBackgroundResource(R.drawable.bg_catalogue_live_card)
            holder.tvLiveBadge.visibility = View.VISIBLE
            holder.tvStatus.visibility = View.GONE
            holder.pbLiveProgress.progress = show.progress.coerceIn(0, 100)
            holder.pbLiveProgress.visibility = View.VISIBLE
        } else {
            holder.root.setBackgroundResource(R.drawable.bg_catalogue_card)
            holder.tvLiveBadge.visibility = View.GONE
            holder.pbLiveProgress.visibility = View.GONE
            holder.tvStatus.visibility = View.VISIBLE

            val now = System.currentTimeMillis()
            if (now >= show.endEpoch) {
                holder.tvStatus.text = "ENDED"
                holder.tvStatus.setTextColor(0xFF94A3B8.toInt())
            } else {
                holder.tvStatus.text = "UPCOMING"
                holder.tvStatus.setTextColor(0xFF4F46E5.toInt())
            }
        }

        holder.root.setOnClickListener {
            onShowClick?.invoke(show)
        }
    }

    override fun getItemCount(): Int = shows.size

    fun updateShows(newShows: List<EpgCatalogueShow>) {
        this.shows = newShows
        notifyDataSetChanged()
    }

    fun getLivePosition(): Int {
        return shows.indexOfFirst { it.isLive }
    }
}
