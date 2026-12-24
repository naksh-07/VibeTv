package com.naksh.liteiptv.mobile

import android.content.Context
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.widget.SwitchCompat
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.google.android.material.bottomsheet.BottomSheetDialog
import com.naksh.liteiptv.R
import com.naksh.liteiptv.data.FavoritesManager
import com.naksh.liteiptv.mobile.notify.NotificationPrefsManager
import com.naksh.liteiptv.mobile.notify.ShowNotificationScheduler
import com.naksh.liteiptv.model.Channel

/**
 * Bottom sheet for managing:
 * 1) Followed show titles (triggers 5-min pre-show alert on any channel)
 * 2) Per-channel notification switches (triggers 5-min alerts for that channel's 1-2 daily best picks)
 */
class NotificationChannelsBottomSheet(
    context: Context,
    private val allChannels: List<Channel>,
    private val onAlertsUpdated: () -> Unit
) : BottomSheetDialog(context, R.style.Theme_VibeTv) {

    private lateinit var prefs: NotificationPrefsManager
    private lateinit var favoritesManager: FavoritesManager
    private lateinit var llFollowed: LinearLayout
    private lateinit var adapter: ChannelAlertAdapter

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val view = LayoutInflater.from(context).inflate(R.layout.dialog_notification_channels, null)
        setContentView(view)

        prefs = NotificationPrefsManager(context)
        favoritesManager = FavoritesManager(context)

        llFollowed = view.findViewById(R.id.llFollowedShowsContainer)
        val btnFavOnly = view.findViewById<TextView>(R.id.btnNotifyFavoritesOnly)
        val btnClearAll = view.findViewById<TextView>(R.id.btnNotifyClearAll)
        val rvChannels = view.findViewById<RecyclerView>(R.id.rvNotifyChannels)
        val btnDone = view.findViewById<Button>(R.id.btnNotifyDone)

        renderFollowedChips()

        adapter = ChannelAlertAdapter(allChannels, prefs, favoritesManager)
        rvChannels.layoutManager = LinearLayoutManager(context)
        rvChannels.adapter = adapter

        btnFavOnly.setOnClickListener {
            val favIds = favoritesManager.getFavoriteIds()
            prefs.setNotifyChannelIds(favIds)
            adapter.notifyDataSetChanged()
            Toast.makeText(
                context,
                if (favIds.isEmpty()) "No favorite channels starred yet" else "Alerts set to ${favIds.size} favorite channels",
                Toast.LENGTH_SHORT
            ).show()
        }

        btnClearAll.setOnClickListener {
            prefs.setNotifyChannelIds(emptySet())
            adapter.notifyDataSetChanged()
            Toast.makeText(context, "Cleared per-channel alerts", Toast.LENGTH_SHORT).show()
        }

        btnDone.setOnClickListener {
            val scheduledCount = ShowNotificationScheduler.rescheduleAllForToday(context)
            onAlertsUpdated()
            Toast.makeText(context, "Scheduled $scheduledCount upcoming 5-min alerts", Toast.LENGTH_SHORT).show()
            dismiss()
        }
    }

    private fun renderFollowedChips() {
        llFollowed.removeAllViews()
        val dp = context.resources.displayMetrics.density
        val followed = prefs.getFollowedShows().sorted()
        if (followed.isEmpty()) {
            val emptyTv = TextView(context).apply {
                text = "None followed yet — tap ☆ Follow on any show in Today's Picks or 24h Guide"
                setTextColor(context.getColor(R.color.text_tertiary))
                textSize = 11f
            }
            llFollowed.addView(emptyTv)
            return
        }

        for (showKey in followed) {
            val chip = TextView(context).apply {
                text = "🔔 $showKey  ✕"
                setTextColor(context.getColor(R.color.text_primary))
                textSize = 11f
                setBackgroundResource(R.drawable.bg_pill_light)
                val hPad = (10 * dp).toInt()
                val vPad = (6 * dp).toInt()
                setPadding(hPad, vPad, hPad, vPad)
                val lp = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                ).apply { marginEnd = (6 * dp).toInt() }
                layoutParams = lp
                setOnClickListener {
                    prefs.removeFollowedShow(showKey)
                    renderFollowedChips()
                }
            }
            llFollowed.addView(chip)
        }
    }

    private class ChannelAlertAdapter(
        private val channels: List<Channel>,
        private val prefs: NotificationPrefsManager,
        private val favoritesManager: FavoritesManager
    ) : RecyclerView.Adapter<ChannelAlertAdapter.VH>() {

        class VH(val switchView: SwitchCompat) : RecyclerView.ViewHolder(switchView)

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): VH {
            val dp = parent.context.resources.displayMetrics.density
            val sw = SwitchCompat(parent.context).apply {
                layoutParams = ViewGroup.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT
                )
                setTextColor(parent.context.getColor(R.color.text_primary))
                textSize = 13f
                setPadding((4 * dp).toInt(), (8 * dp).toInt(), (4 * dp).toInt(), (8 * dp).toInt())
            }
            return VH(sw)
        }

        override fun onBindViewHolder(holder: VH, position: Int) {
            val ch = channels[position]
            val starPrefix = if (favoritesManager.isFavorite(ch.id)) "⭐ " else ""
            holder.switchView.setOnCheckedChangeListener(null)
            holder.switchView.text = "$starPrefix${ch.name} (${ch.category})"
            holder.switchView.isChecked = prefs.isChannelNotifyEnabled(ch.id)
            holder.switchView.setOnCheckedChangeListener { _, isChecked ->
                val current = prefs.getNotifyChannelIds().toMutableSet()
                if (isChecked) current.add(ch.id) else current.remove(ch.id)
                prefs.setNotifyChannelIds(current)
            }
        }

        override fun getItemCount(): Int = channels.size
    }
}
