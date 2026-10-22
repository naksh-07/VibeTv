package com.naksh.liteiptv.ui

import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.ProgressBar
import android.widget.TextView
import androidx.recyclerview.widget.RecyclerView
import com.naksh.liteiptv.R
import com.naksh.liteiptv.data.model.EpgCatalogueShow

/**
 * Focusable 24h EPG Schedule Timetable Adapter for VibeTV Android TV.
 */
class TvEpgScheduleAdapter(
    private var shows: List<EpgCatalogueShow> = emptyList(),
    private val onShowClick: ((EpgCatalogueShow) -> Unit)? = null
) : RecyclerView.Adapter<TvEpgScheduleAdapter.ViewHolder>() {

    class ViewHolder(view: View) : RecyclerView.ViewHolder(view) {
        val root: View = view.findViewById(R.id.llTvEpgRowRoot)
        val tvTime: TextView = view.findViewById(R.id.tvTvEpgTime)
        val tvDuration: TextView = view.findViewById(R.id.tvTvEpgDuration)
        val tvBadge: TextView = view.findViewById(R.id.tvTvEpgBadge)
        val tvTitle: TextView = view.findViewById(R.id.tvTvEpgTitle)
        val pbProgress: ProgressBar = view.findViewById(R.id.pbTvEpgProgress)
    }

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): ViewHolder {
        val view = LayoutInflater.from(parent.context).inflate(R.layout.item_tv_epg_row, parent, false)
        return ViewHolder(view)
    }

    override fun onBindViewHolder(holder: ViewHolder, position: Int) {
        val show = shows[position]
        holder.tvTime.text = "${show.startTimeStr} - ${show.endTimeStr}"
        holder.tvDuration.text = "${show.durationMinutes}m"
        holder.tvTitle.text = show.title

        if (show.isLive) {
            holder.tvBadge.visibility = View.VISIBLE
            holder.pbProgress.visibility = View.VISIBLE
            holder.pbProgress.progress = show.progress.coerceIn(0, 100)
        } else {
            holder.tvBadge.visibility = View.GONE
            holder.pbProgress.visibility = View.GONE
        }

        holder.root.setOnClickListener {
            onShowClick?.invoke(show)
        }

        holder.root.setOnFocusChangeListener { _, hasFocus ->
            if (hasFocus) {
                holder.root.scaleX = 1.02f
                holder.root.scaleY = 1.02f
            } else {
                holder.root.scaleX = 1.0f
                holder.root.scaleY = 1.0f
            }
        }
    }

    override fun getItemCount(): Int = shows.size

    fun updateShows(newShows: List<EpgCatalogueShow>) {
        this.shows = newShows
        notifyDataSetChanged()
    }
}
