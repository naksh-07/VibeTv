package com.naksh.liteiptv.ui

import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import androidx.recyclerview.widget.RecyclerView
import com.naksh.liteiptv.R

/**
 * Reusable D-Pad optimized chip adapter for Linguistic Pillars and Categories
 * in VibeTV TV Discovery Hub.
 */
class TvChipAdapter(
    private val items: List<String>,
    private var selectedIndex: Int = 0,
    private val onSelected: (String) -> Unit
) : RecyclerView.Adapter<TvChipAdapter.ChipViewHolder>() {

    class ChipViewHolder(view: View) : RecyclerView.ViewHolder(view) {
        val tvLabel: TextView = view.findViewById(R.id.tvChipLabel)
    }

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): ChipViewHolder {
        val view = LayoutInflater.from(parent.context).inflate(R.layout.item_tv_chip, parent, false)
        return ChipViewHolder(view)
    }

    override fun onBindViewHolder(holder: ChipViewHolder, position: Int) {
        val item = items[position]
        holder.tvLabel.text = item
        holder.tvLabel.isSelected = (position == selectedIndex)

        holder.tvLabel.setOnClickListener {
            updateSelection(holder.bindingAdapterPosition)
        }

        holder.tvLabel.setOnFocusChangeListener { _, hasFocus ->
            if (hasFocus) {
                holder.tvLabel.scaleX = 1.08f
                holder.tvLabel.scaleY = 1.08f
            } else {
                holder.tvLabel.scaleX = 1.0f
                holder.tvLabel.scaleY = 1.0f
            }
        }
    }

    override fun getItemCount(): Int = items.size

    fun updateSelection(newIndex: Int) {
        if (newIndex in items.indices && newIndex != selectedIndex) {
            val old = selectedIndex
            selectedIndex = newIndex
            notifyItemChanged(old)
            notifyItemChanged(selectedIndex)
            onSelected(items[selectedIndex])
        }
    }

    fun getSelectedItem(): String = items.getOrElse(selectedIndex) { items.firstOrNull() ?: "" }
}
