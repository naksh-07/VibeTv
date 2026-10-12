package com.naksh.liteiptv.mobile

import android.graphics.Color
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import androidx.core.content.ContextCompat
import androidx.recyclerview.widget.RecyclerView
import com.naksh.liteiptv.R

class CategoryChipAdapter(
    private val categories: List<String>,
    private var selectedCategory: String = "All",
    private val onCategoryClick: (String) -> Unit
) : RecyclerView.Adapter<CategoryChipAdapter.ViewHolder>() {

    class ViewHolder(view: View) : RecyclerView.ViewHolder(view) {
        val tvChip: TextView = view.findViewById(R.id.tvCategoryChip)
    }

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): ViewHolder {
        val view = LayoutInflater.from(parent.context).inflate(R.layout.item_category_chip, parent, false)
        return ViewHolder(view)
    }

    override fun onBindViewHolder(holder: ViewHolder, position: Int) {
        val category = categories[position]
        holder.tvChip.text = category

        if (category == selectedCategory) {
            holder.tvChip.background = ContextCompat.getDrawable(holder.itemView.context, R.drawable.bg_chip_selected)
            holder.tvChip.setTextColor(Color.BLACK)
        } else {
            holder.tvChip.background = ContextCompat.getDrawable(holder.itemView.context, R.drawable.bg_chip_unselected)
            holder.tvChip.setTextColor(ContextCompat.getColor(holder.itemView.context, R.color.apple_text_secondary))
        }

        holder.itemView.setOnClickListener {
            val prev = selectedCategory
            selectedCategory = category
            notifyDataSetChanged()
            onCategoryClick(category)
        }
    }

    override fun getItemCount(): Int = categories.size
}
