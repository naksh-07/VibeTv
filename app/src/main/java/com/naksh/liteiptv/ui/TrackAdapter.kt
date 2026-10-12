package com.naksh.liteiptv.ui

import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import androidx.recyclerview.widget.RecyclerView
import com.naksh.liteiptv.R
import com.naksh.liteiptv.model.TrackItem

class TrackAdapter(
    private var tracks: List<TrackItem>,
    private val onTrackClick: (TrackItem) -> Unit
) : RecyclerView.Adapter<TrackAdapter.TrackViewHolder>() {

    fun updateTracks(newTracks: List<TrackItem>) {
        tracks = newTracks
        notifyDataSetChanged()
    }

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): TrackViewHolder {
        val view = LayoutInflater.from(parent.context)
            .inflate(R.layout.item_track_row, parent, false)
        return TrackViewHolder(view)
    }

    override fun onBindViewHolder(holder: TrackViewHolder, position: Int) {
        holder.bind(tracks[position])
    }

    override fun getItemCount(): Int = tracks.size

    inner class TrackViewHolder(itemView: View) : RecyclerView.ViewHolder(itemView) {
        private val tvTitle: TextView = itemView.findViewById(R.id.tvTrackTitle)
        private val tvCheck: TextView = itemView.findViewById(R.id.tvTrackCheck)

        fun bind(item: TrackItem) {
            tvTitle.text = item.title
            tvCheck.visibility = if (item.isSelected) View.VISIBLE else View.GONE
            itemView.isSelected = item.isSelected

            itemView.setOnClickListener {
                onTrackClick(item)
            }
        }
    }
}
