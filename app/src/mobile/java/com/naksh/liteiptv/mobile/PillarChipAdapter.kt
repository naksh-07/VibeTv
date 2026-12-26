package com.naksh.liteiptv.mobile

import android.graphics.Color
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import androidx.core.content.ContextCompat
import androidx.recyclerview.widget.RecyclerView
import com.naksh.liteiptv.R

data class PillarItem(
    val key: String,
    val title: String,
    val count: Int
) {
    val displayLabel: String
        get() = "$title ($count)"
}

class PillarChipAdapter(
    private var pillars: List<PillarItem>,
    private var selectedKey: String = "hindi",
    private val onPillarClick: (PillarItem) -> Unit
) : RecyclerView.Adapter<PillarChipAdapter.ViewHolder>() {

    class ViewHolder(view: View) : RecyclerView.ViewHolder(view) {
        val tvChip: TextView = view.findViewById(R.id.tvPillarChip)
    }

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): ViewHolder {
        val view = LayoutInflater.from(parent.context).inflate(R.layout.item_pillar_chip, parent, false)
        return ViewHolder(view)
    }

    override fun onBindViewHolder(holder: ViewHolder, position: Int) {
        val pillar = pillars[position]
        holder.tvChip.text = pillar.displayLabel

        if (pillar.key == selectedKey) {
            holder.tvChip.background = ContextCompat.getDrawable(holder.itemView.context, R.drawable.bg_chip_selected_light)
            holder.tvChip.setTextColor(com.naksh.liteiptv.mobile.ui.AppleUi.resolveColor(holder.itemView.context, R.attr.vibeChipSelectedText))
        } else {
            holder.tvChip.background = ContextCompat.getDrawable(holder.itemView.context, R.drawable.bg_chip_unselected_light)
            holder.tvChip.setTextColor(com.naksh.liteiptv.mobile.ui.AppleUi.resolveColor(holder.itemView.context, R.attr.vibeTextSecondary))
        }

        val clickListener = View.OnClickListener {
            if (selectedKey != pillar.key) {
                selectedKey = pillar.key
                notifyDataSetChanged()
                onPillarClick(pillar)
            }
        }
        holder.itemView.setOnClickListener(clickListener)
        holder.tvChip.setOnClickListener(clickListener)
    }

    override fun getItemCount(): Int = pillars.size

    fun getSelectedKey(): String = selectedKey

    fun setSelectedKey(key: String) {
        if (selectedKey != key) {
            selectedKey = key
            notifyDataSetChanged()
        }
    }

    fun updatePillars(newPillars: List<PillarItem>, newSelectedKey: String? = null) {
        pillars = newPillars
        if (newSelectedKey != null) {
            selectedKey = newSelectedKey
        }
        notifyDataSetChanged()
    }
}
