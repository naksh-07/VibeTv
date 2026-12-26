package com.naksh.liteiptv.mobile

import android.content.Context
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.ImageButton
import android.widget.ImageView
import android.widget.ProgressBar
import android.widget.TextView
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import coil.load
import com.google.android.material.bottomsheet.BottomSheetDialog
import com.naksh.liteiptv.R
import com.naksh.liteiptv.data.EpgRepository
import com.naksh.liteiptv.mobile.ai.DailyAiCuration
import com.naksh.liteiptv.mobile.ai.RecommendationStore
import com.naksh.liteiptv.mobile.notify.NotificationPrefsManager
import com.naksh.liteiptv.mobile.notify.ShowNotificationScheduler
import com.naksh.liteiptv.model.Channel
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * 24-Hour Programme Catalogue Bottom Sheet Dialog for VibeTV Mobile.
 * Displays interactive channel selector across the 7 Elite channels,
 * and renders full 24-hour programme timetable with live progress indicators.
 */
class EpgCatalogueBottomSheet(
    context: Context,
    private val allChannels: List<Channel>,
    private var selectedChannelId: Int,
    private val epgRepository: EpgRepository,
    private val forceDark: Boolean = false,
    private val onChannelTuneRequested: ((Channel) -> Unit)? = null
) : BottomSheetDialog(
    context,
    com.naksh.liteiptv.mobile.ui.AppleUi.sheetThemeRes(
        context,
        if (forceDark) "dark" else com.naksh.liteiptv.mobile.ui.AppleUi.resolveThemeMode(context)
    )
) {
    private val uiCtx: Context by lazy {
        val mode = if (forceDark) "dark" else com.naksh.liteiptv.mobile.ui.AppleUi.resolveThemeMode(context)
        com.naksh.liteiptv.mobile.ui.AppleUi.themedOverlayContext(context, mode)
    }

    private lateinit var tvSubtitle: TextView
    private lateinit var btnClose: ImageButton
    private lateinit var rvChannels: RecyclerView
    private lateinit var rvShows: RecyclerView
    private lateinit var pbLoading: ProgressBar

    private lateinit var catalogueAdapter: EpgCatalogueAdapter
    private lateinit var tabAdapter: ChannelTabAdapter

    private val dialogScope = CoroutineScope(Dispatchers.Main + Job())
    private var loadJob: Job? = null
    private var cachedCuration: DailyAiCuration? = null
    private lateinit var notifyPrefs: NotificationPrefsManager
    private var scheduledSlotIds: Set<String> = emptySet()

    private fun refreshScheduledCache() {
        scheduledSlotIds = com.naksh.liteiptv.mobile.dvr.ScheduledRecordStore(context)
            .getUpcoming()
            .map { it.id }
            .toSet()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val view = LayoutInflater.from(uiCtx).inflate(R.layout.dialog_epg_catalogue, null)
        setContentView(view)

        tvSubtitle = view.findViewById(R.id.tvCatalogueSubtitle)
        btnClose = view.findViewById(R.id.btnCatalogueClose)
        rvChannels = view.findViewById(R.id.rvCatalogueChannels)
        rvShows = view.findViewById(R.id.rvCatalogueShows)
        pbLoading = view.findViewById(R.id.pbCatalogueLoading)

        btnClose.setOnClickListener { dismiss() }

        // Setup Channel Tabs
        tabAdapter = ChannelTabAdapter(allChannels, selectedChannelId) { channel ->
            selectedChannelId = channel.id
            tabAdapter.setSelectedChannelId(channel.id)
            loadCatalogue(channel)
        }
        rvChannels.layoutManager = LinearLayoutManager(context, LinearLayoutManager.HORIZONTAL, false)
        rvChannels.adapter = tabAdapter

        // Setup Shows List
        notifyPrefs = NotificationPrefsManager(context)
        cachedCuration = RecommendationStore(context).loadCuration()
        refreshScheduledCache()

        catalogueAdapter = EpgCatalogueAdapter(
            shows = emptyList(),
            getAiBadge = { show ->
                val curation = cachedCuration
                val isTop5 = curation?.dailyTop5?.any {
                    it.channelId == selectedChannelId &&
                        (kotlin.math.abs(it.startEpoch - show.startEpoch) <= 120_000L ||
                            it.title.equals(show.title, ignoreCase = true))
                } == true
                if (isTop5) {
                    "Top 5"
                } else {
                    val isBest = curation?.channelBestPicks?.get(selectedChannelId)?.any {
                        kotlin.math.abs(it.startEpoch - show.startEpoch) <= 120_000L ||
                            it.title.equals(show.title, ignoreCase = true)
                    } == true
                    if (isBest) "Best Pick" else null
                }
            },
            isShowFollowed = { show ->
                notifyPrefs.isShowFollowed(show.title)
            },
            isShowScheduled = { show ->
                scheduledSlotIds.contains("${selectedChannelId}_${show.startEpoch}")
            },
            onToggleFollowClick = { show ->
                val nowFollowed = notifyPrefs.toggleFollowShow(show.title)
                dialogScope.launch(Dispatchers.IO) {
                    ShowNotificationScheduler.rescheduleAllForToday(context)
                }
                catalogueAdapter.notifyDataSetChanged()
                val hasPerm = ShowNotificationScheduler.hasNotificationPermission(context)
                if (nowFollowed && !hasPerm) {
                    com.naksh.liteiptv.mobile.ui.AppleUi.showBannerInDialog(
                        this,
                        "Following \"${show.title}\" · allow notifications for 5m alerts",
                        actionLabel = "Enable",
                        durationMs = 4000L
                    ) {
                        try {
                            val intent = android.content.Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                                putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, context.packageName)
                            }
                            context.startActivity(intent)
                        } catch (_: Exception) {}
                    }
                } else {
                    val msg = if (nowFollowed) "Following \"${show.title}\" · 5m alert ON" else "Unfollowed \"${show.title}\""
                    com.naksh.liteiptv.mobile.ui.AppleUi.showBannerInDialog(this, msg)
                }
            },
            onToggleScheduleClick = { show ->
                val ch = allChannels.find { it.id == selectedChannelId }
                if (ch != null) {
                    val schedStore = com.naksh.liteiptv.mobile.dvr.ScheduledRecordStore(context)
                    val slotKey = "${selectedChannelId}_${show.startEpoch}"
                    if (scheduledSlotIds.contains(slotKey)) {
                        schedStore.cancel(slotKey)
                        refreshScheduledCache()
                        com.naksh.liteiptv.mobile.ui.AppleUi.showBannerInDialog(this, "Auto-record cancelled")
                    } else {
                        schedStore.scheduleShow(
                            channelId = ch.id,
                            channelName = ch.name,
                            showTitle = show.title,
                            startEpoch = show.startEpoch,
                            endEpoch = show.endEpoch,
                            source = com.naksh.liteiptv.mobile.dvr.ScheduledRecording.SOURCE_MANUAL
                        )
                        refreshScheduledCache()
                        val exactOk = com.naksh.liteiptv.mobile.dvr.ScheduledRecordStore.canScheduleExactAlarms(context)
                        if (!exactOk) {
                            com.naksh.liteiptv.mobile.ui.AppleUi.showBannerInDialog(
                                this,
                                "Scheduled \"${show.title}\" · allow Exact Alarms for on-time start",
                                actionLabel = "Allow",
                                durationMs = 4500L
                            ) {
                                com.naksh.liteiptv.mobile.dvr.ScheduledRecordStore.openExactAlarmSettings(context)
                            }
                        } else {
                            com.naksh.liteiptv.mobile.ui.AppleUi.showBannerInDialog(this, "Auto-record set for \"${show.title}\"")
                        }
                    }
                    catalogueAdapter.notifyDataSetChanged()
                }
            },
            onShowClick = { _ ->
                val currentChannel = allChannels.find { it.id == selectedChannelId }
                if (currentChannel != null && onChannelTuneRequested != null) {
                    onChannelTuneRequested.invoke(currentChannel)
                    dismiss()
                }
            }
        )
        val layoutManager = LinearLayoutManager(context)
        rvShows.layoutManager = layoutManager
        rvShows.adapter = catalogueAdapter
        rvShows.clipToPadding = true
        rvShows.setPadding(0, com.naksh.liteiptv.mobile.ui.AppleUi.dp(context, 4), 0, com.naksh.liteiptv.mobile.ui.AppleUi.dp(context, 12))

        val root = findViewById<View>(R.id.tvCatalogueSubtitle)?.parent?.parent?.parent as? View
        com.naksh.liteiptv.mobile.ui.AppleUi.applySheetInsets(root ?: rvShows, 12)
        val extraPadding = (12 * context.resources.displayMetrics.density).toInt()
        rvShows.setPadding(rvShows.paddingLeft, rvShows.paddingTop, rvShows.paddingRight, extraPadding)

        // Find initial channel
        val initialChannel = allChannels.find { it.id == selectedChannelId } ?: allChannels.firstOrNull()
        if (initialChannel != null) {
            selectedChannelId = initialChannel.id
            val tabIndex = allChannels.indexOf(initialChannel)
            if (tabIndex != -1) {
                rvChannels.scrollToPosition(tabIndex)
            }
            loadCatalogue(initialChannel)
        }
    }

    private fun loadCatalogue(channel: Channel) {
        tvSubtitle.text = "${channel.name} • ${channel.category}"
        pbLoading.visibility = View.VISIBLE
        catalogueAdapter.updateShows(emptyList())

        loadJob?.cancel()
        loadJob = dialogScope.launch {
            val catalogue = withContext(Dispatchers.IO) {
                epgRepository.getChannelCatalogue(channel.id, channel.name, channel.category)
            }

            pbLoading.visibility = View.GONE
            if (catalogue != null && catalogue.shows.isNotEmpty()) {
                catalogueAdapter.updateShows(catalogue.shows)
                val liveIndex = catalogueAdapter.getLivePosition()
                if (liveIndex != -1) {
                    // Scroll to live show with crisp 8dp top margin (kills 40px sliver peeking above divider!)
                    rvShows.post {
                        (rvShows.layoutManager as? LinearLayoutManager)?.scrollToPositionWithOffset(
                            liveIndex,
                            0
                        )
                    }
                }
            }
        }
    }

    override fun onStart() {
        super.onStart()
        val sheetRoot = findViewById<View>(R.id.tvCatalogueSubtitle)?.parent?.parent?.parent as? View
        com.naksh.liteiptv.mobile.ui.AppleUi.configureSheet(
            this,
            sheetRoot,
            portraitHeightRatio = 0.85f,
            landscapeHeightRatio = 0.96f
        )
    }

    override fun onDetachedFromWindow() {
        super.onDetachedFromWindow()
        loadJob?.cancel()
        dialogScope.cancel()
    }

    /**
     * Inner adapter for horizontal channel selector tabs.
     */
    private class ChannelTabAdapter(
        private val channels: List<Channel>,
        private var selectedId: Int,
        private val onSelect: (Channel) -> Unit
    ) : RecyclerView.Adapter<ChannelTabAdapter.TabViewHolder>() {

        class TabViewHolder(view: View) : RecyclerView.ViewHolder(view) {
            val root: View = view.findViewById(R.id.tabRoot)
            val ivLogo: ImageView = view.findViewById(R.id.ivTabLogo)
            val tvName: TextView = view.findViewById(R.id.tvTabChannelName)
        }

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): TabViewHolder {
            val view = LayoutInflater.from(parent.context).inflate(R.layout.item_catalogue_channel_tab, parent, false)
            return TabViewHolder(view)
        }

        override fun onBindViewHolder(holder: TabViewHolder, position: Int) {
            val channel = channels[position]
            val isSelected = channel.id == selectedId

            holder.tvName.text = cleanTabName(channel.name)

            val logoModel = HomeChannelAdapter.resolveLogoModel(holder.itemView.context, channel)
            if (logoModel != null) {
                holder.ivLogo.visibility = View.VISIBLE
                holder.ivLogo.load(logoModel) {
                    crossfade(true)
                }
            } else {
                holder.ivLogo.visibility = View.GONE
            }

            if (isSelected) {
                holder.root.setBackgroundResource(R.drawable.bg_chip_selected_light)
                holder.tvName.setTextColor(com.naksh.liteiptv.mobile.ui.AppleUi.resolveColor(holder.itemView.context, R.attr.vibeChipSelectedText))
                holder.ivLogo.background = null
                holder.ivLogo.setPadding(0, 0, 0, 0)
            } else {
                holder.root.setBackgroundResource(R.drawable.bg_chip_unselected_light)
                holder.tvName.setTextColor(com.naksh.liteiptv.mobile.ui.AppleUi.resolveColor(holder.itemView.context, R.attr.vibeTextSecondary))
                holder.ivLogo.background = null
                holder.ivLogo.setPadding(0, 0, 0, 0)
            }

            holder.root.setOnClickListener {
                if (channel.id != selectedId) {
                    onSelect(channel)
                }
            }
        }

        fun setSelectedChannelId(newId: Int) {
            val prevIndex = channels.indexOfFirst { it.id == selectedId }
            val nextIndex = channels.indexOfFirst { it.id == newId }
            selectedId = newId
            if (prevIndex != -1) notifyItemChanged(prevIndex)
            if (nextIndex != -1 && nextIndex != prevIndex) notifyItemChanged(nextIndex)
        }

        override fun getItemCount(): Int = channels.size

        private fun cleanTabName(raw: String): String {
            return raw
                .replace("National Geographic Wild HD", "Nat Geo Wild")
                .replace("National Geographic HD", "Nat Geo HD")
                .replace("Sony BBC Earth HD", "Sony BBC Earth")
                .replace("Bloomberg Originals", "Bloomberg")
                .replace("RT Documentary", "RT Doc")
                .replace("Curiosity NOW", "Curiosity")
                .trim()
        }
    }
}
