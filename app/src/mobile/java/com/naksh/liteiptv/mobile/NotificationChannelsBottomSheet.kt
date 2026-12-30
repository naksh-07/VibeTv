package com.naksh.liteiptv.mobile

import android.content.Context
import android.os.Bundle
import android.view.Gravity
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.HorizontalScrollView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.appcompat.widget.SwitchCompat
import androidx.core.content.ContextCompat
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
) : BottomSheetDialog(context, com.naksh.liteiptv.mobile.ui.AppleUi.sheetThemeRes(context)) {

    private val uiCtx: Context by lazy { com.naksh.liteiptv.mobile.ui.AppleUi.themedOverlayContext(context) }

    private lateinit var prefs: NotificationPrefsManager
    private lateinit var favoritesManager: FavoritesManager
    private lateinit var llFollowed: LinearLayout
    private lateinit var hsvFollowed: HorizontalScrollView
    private lateinit var tvEmptyHint: TextView
    private lateinit var adapter: ChannelAlertAdapter

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val view = LayoutInflater.from(uiCtx).inflate(R.layout.dialog_notification_channels, null)
        setContentView(view)
        com.naksh.liteiptv.mobile.ui.AppleUi.applySheetInsets(view, 20)

        prefs = NotificationPrefsManager(context)
        favoritesManager = FavoritesManager(context)

        llFollowed = view.findViewById(R.id.llFollowedShowsContainer)
        hsvFollowed = view.findViewById(R.id.hsvFollowedShows)
        tvEmptyHint = view.findViewById(R.id.tvFollowedEmptyHint)
        val btnFavOnly = view.findViewById<TextView>(R.id.btnNotifyFavoritesOnly)
        val btnClearAll = view.findViewById<TextView>(R.id.btnNotifyClearAll)
        val rvChannels = view.findViewById<RecyclerView>(R.id.rvNotifyChannels)
        val btnDone = view.findViewById<Button>(R.id.btnNotifyDone)

        renderFollowedChips()

        adapter = ChannelAlertAdapter(allChannels, prefs, favoritesManager)
        rvChannels.layoutManager = LinearLayoutManager(context)
        rvChannels.adapter = adapter

        btnFavOnly.setOnClickListener {
            com.naksh.liteiptv.mobile.ui.AppleUi.hapticTap(it)
            val favIds = favoritesManager.getFavoriteIds()
            prefs.setNotifyChannelIds(favIds)
            adapter.notifyItemRangeChanged(0, adapter.itemCount)
            com.naksh.liteiptv.mobile.ui.AppleUi.showBannerInDialog(
                this,
                if (favIds.isEmpty()) "No favorite channels starred yet" else "Alerts set to ${favIds.size} favorites"
            )
        }

        btnClearAll.setOnClickListener {
            com.naksh.liteiptv.mobile.ui.AppleUi.hapticTap(it)
            prefs.setNotifyChannelIds(emptySet())
            adapter.notifyItemRangeChanged(0, adapter.itemCount)
            com.naksh.liteiptv.mobile.ui.AppleUi.showBannerInDialog(this, "Cleared per-channel alerts")
        }

        btnDone.setOnClickListener {
            com.naksh.liteiptv.mobile.ui.AppleUi.hapticConfirm(it)
            val appCtx = context.applicationContext
            val hostAct = context as? android.app.Activity
            Thread {
                val scheduledCount = ShowNotificationScheduler.rescheduleAllForToday(appCtx)
                hostAct?.runOnUiThread {
                    if (!hostAct.isFinishing && !hostAct.isDestroyed) {
                        onAlertsUpdated()
                        com.naksh.liteiptv.mobile.ui.AppleUi.showBanner(
                            hostAct,
                            "Scheduled $scheduledCount upcoming alert${if (scheduledCount == 1) "" else "s"}"
                        )
                    }
                }
            }.apply { name = "VibeTV-NotifResched"; isDaemon = true; start() }
            dismiss()
        }
    }

    override fun onStart() {
        super.onStart()
        com.naksh.liteiptv.mobile.ui.AppleUi.configureSheet(
            this,
            findViewById(R.id.llNotifySheetRoot),
            portraitHeightRatio = 0.84f,
            landscapeHeightRatio = 0.95f
        )
    }

    private fun renderFollowedChips() {
        llFollowed.removeAllViews()
        val dp = context.resources.displayMetrics.density
        val followed = prefs.getFollowedShows().sorted()
        if (followed.isEmpty()) {
            tvEmptyHint.visibility = View.VISIBLE
            hsvFollowed.visibility = View.GONE
            return
        }
        tvEmptyHint.visibility = View.GONE
        hsvFollowed.visibility = View.VISIBLE

        for (showKey in followed) {
            val chip = TextView(context).apply {
                val text = showKey.split(" ").joinToString(" ") { w -> w.replaceFirstChar { it.uppercase() } }
                this.text = "$text  ×"
                setTextColor(com.naksh.liteiptv.mobile.ui.AppleUi.resolveColor(context, R.attr.vibeTextPrimary))
                textSize = 11.5f
                setBackgroundResource(R.drawable.bg_pill_light)
                val hPad = (12 * dp).toInt()
                val vPad = (7 * dp).toInt()
                setPadding(hPad, vPad, hPad, vPad)
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                ).apply { marginEnd = (6 * dp).toInt() }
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

        class VH(
            val row: LinearLayout,
            val tvName: TextView,
            val tvCat: TextView,
            val sw: SwitchCompat
        ) : RecyclerView.ViewHolder(row)

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): VH {
            val ctx = parent.context
            val dp = ctx.resources.displayMetrics.density
            val row = LinearLayout(ctx).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                minimumHeight = (52 * dp).toInt()
                setPadding((4 * dp).toInt(), (8 * dp).toInt(), (2 * dp).toInt(), (8 * dp).toInt())
                layoutParams = ViewGroup.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT
                )
            }
            val textCol = LinearLayout(ctx).apply {
                orientation = LinearLayout.VERTICAL
                layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
            }
            val tvName = TextView(ctx).apply {
                setTextColor(com.naksh.liteiptv.mobile.ui.AppleUi.resolveColor(ctx, R.attr.vibeTextPrimary))
                textSize = 14f
                setTypeface(null, android.graphics.Typeface.BOLD)
                maxLines = 1
                ellipsize = android.text.TextUtils.TruncateAt.END
            }
            val tvCat = TextView(ctx).apply {
                setTextColor(com.naksh.liteiptv.mobile.ui.AppleUi.resolveColor(ctx, R.attr.vibeTextSecondary))
                textSize = 11.5f
                maxLines = 1
            }
            textCol.addView(tvName)
            textCol.addView(tvCat)

            val sw = SwitchCompat(ctx).apply {
                thumbTintList = ContextCompat.getColorStateList(ctx, R.color.switch_thumb_obsidian)
                trackTintList = ContextCompat.getColorStateList(ctx, R.color.switch_track_obsidian)
            }
            row.addView(textCol)
            row.addView(sw)
            return VH(row, tvName, tvCat, sw)
        }

        override fun onBindViewHolder(holder: VH, position: Int) {
            val ch = channels[position]
            val starPrefix = ""
            holder.tvName.text = "$starPrefix${ch.name}"
            holder.tvCat.text = ch.category
            holder.sw.setOnCheckedChangeListener(null)
            holder.sw.isChecked = prefs.isChannelNotifyEnabled(ch.id)
            holder.sw.setOnCheckedChangeListener { _, isChecked ->
                val current = prefs.getNotifyChannelIds().toMutableSet()
                if (isChecked) current.add(ch.id) else current.remove(ch.id)
                prefs.setNotifyChannelIds(current)
            }
            holder.row.setOnClickListener {
                holder.sw.isChecked = !holder.sw.isChecked
            }
        }

        override fun getItemCount(): Int = channels.size
    }
}
