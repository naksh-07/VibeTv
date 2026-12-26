package com.naksh.liteiptv.mobile

import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.ProgressBar
import android.widget.TextView
import androidx.core.content.ContextCompat
import androidx.recyclerview.widget.DiffUtil
import androidx.recyclerview.widget.RecyclerView
import com.naksh.liteiptv.R
import com.naksh.liteiptv.data.model.EpgCatalogueShow
import com.naksh.liteiptv.mobile.ui.AppleUi

/**
 * Adapter for rendering 24-hour programme guide items in VibeTV Mobile.
 * Distinguishes Live, Upcoming, Ended shows, AI badges, and exposes
 * 1-tap Follow (5m alert) + Auto-Record (scheduled Watch Later) chips.
 */
class EpgCatalogueAdapter(
    private var shows: List<EpgCatalogueShow> = emptyList(),
    private val getAiBadge: ((EpgCatalogueShow) -> String?)? = null,
    private val isShowFollowed: ((EpgCatalogueShow) -> Boolean)? = null,
    private val isShowScheduled: ((EpgCatalogueShow) -> Boolean)? = null,
    private val onToggleFollowClick: ((EpgCatalogueShow) -> Unit)? = null,
    private val onToggleScheduleClick: ((EpgCatalogueShow) -> Unit)? = null,
    private val onShowClick: ((EpgCatalogueShow) -> Unit)? = null
) : RecyclerView.Adapter<EpgCatalogueAdapter.ViewHolder>() {

    class ViewHolder(view: View) : RecyclerView.ViewHolder(view) {
        val root: View = view.findViewById(R.id.cardShowRoot)
        val tvTime: TextView = view.findViewById(R.id.tvShowTime)
        val tvDuration: TextView = view.findViewById(R.id.tvShowDuration)
        val tvAiBadge: TextView = view.findViewById(R.id.tvShowAiBadge)
        val tvFollowBtn: TextView = view.findViewById(R.id.tvShowFollowBtn)
        val tvScheduleBtn: TextView? = view.findViewById(R.id.tvShowScheduleBtn)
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
        val ctx = holder.itemView.context
        holder.tvTime.text = "${show.startTimeStr} – ${show.endTimeStr}"
        holder.tvDuration.text = "${show.durationMinutes}m"
        holder.tvTitle.text = show.title

        val aiBadge = getAiBadge?.invoke(show)
        if (!aiBadge.isNullOrBlank()) {
            holder.tvAiBadge.text = aiBadge
            holder.tvAiBadge.visibility = View.VISIBLE
        } else {
            holder.tvAiBadge.visibility = View.GONE
        }

        if (!show.description.isNullOrBlank() && !show.description.trim().equals(show.title.trim(), ignoreCase = true)) {
            holder.tvDescription.text = show.description.trim()
            holder.tvDescription.visibility = View.VISIBLE
        } else {
            holder.tvDescription.visibility = View.GONE
        }

        val now = System.currentTimeMillis()
        val isEnded = !show.isLive && now >= show.endEpoch
        val isUpcoming = !show.isLive && now < show.startEpoch

        if (show.isLive) {
            holder.root.setBackgroundResource(R.drawable.bg_catalogue_live_card)
            holder.tvLiveBadge.visibility = View.VISIBLE
            holder.tvStatus.visibility = View.GONE
            val showBar = !show.title.equals("Live Broadcast", ignoreCase = true) && show.progress > 0
            holder.pbLiveProgress.progress = show.progress.coerceIn(0, 100)
            holder.pbLiveProgress.visibility = if (showBar) View.VISIBLE else View.GONE
        } else {
            holder.root.setBackgroundResource(R.drawable.bg_catalogue_card)
            holder.tvLiveBadge.visibility = View.GONE
            holder.pbLiveProgress.visibility = View.GONE
            holder.tvStatus.visibility = View.VISIBLE
            holder.tvStatus.text = if (isEnded) "ENDED" else "UPCOMING"
            holder.tvStatus.setTextColor(
                com.naksh.liteiptv.mobile.ui.AppleUi.resolveColor(ctx, if (isEnded) R.attr.vibeTextMuted else R.attr.vibeTextSecondary)
            )
        }

        val isPlaceholder = show.title.equals("Live Broadcast", ignoreCase = true) ||
            show.title.equals("Upcoming Broadcast", ignoreCase = true)
        if (!isEnded && !isPlaceholder && onToggleFollowClick != null) {
            val followed = isShowFollowed?.invoke(show) ?: false
            holder.tvFollowBtn.visibility = View.VISIBLE
            holder.tvFollowBtn.text = if (followed) "Following" else "Follow"
            holder.tvFollowBtn.setTextColor(
                com.naksh.liteiptv.mobile.ui.AppleUi.resolveColor(ctx, if (followed) R.attr.vibeAccentAmber else R.attr.vibeTextSecondary)
            )
            holder.tvFollowBtn.setOnClickListener {
                AppleUi.hapticTap(it)
                onToggleFollowClick.invoke(show)
            }
        } else {
            holder.tvFollowBtn.visibility = View.GONE
            holder.tvFollowBtn.setOnClickListener(null)
        }

        if (isUpcoming && !isPlaceholder && onToggleScheduleClick != null && holder.tvScheduleBtn != null) {
            val scheduled = isShowScheduled?.invoke(show) ?: false
            holder.tvScheduleBtn.visibility = View.VISIBLE
            holder.tvScheduleBtn.text = if (scheduled) "Scheduled" else "Auto-Rec"
            holder.tvScheduleBtn.setTextColor(
                com.naksh.liteiptv.mobile.ui.AppleUi.resolveColor(ctx, if (scheduled) R.attr.vibeAccentGreen else R.attr.vibeTextSecondary)
            )
            holder.tvScheduleBtn.setOnClickListener {
                AppleUi.hapticTap(it)
                onToggleScheduleClick.invoke(show)
            }
        } else {
            holder.tvScheduleBtn?.visibility = View.GONE
            holder.tvScheduleBtn?.setOnClickListener(null)
        }

        holder.root.setOnClickListener {
            AppleUi.hapticTap(it)
            onShowClick?.invoke(show)
        }
    }

    override fun getItemCount(): Int = shows.size

    fun updateShows(newShows: List<EpgCatalogueShow>) {
        val diff = DiffUtil.calculateDiff(object : DiffUtil.Callback() {
            override fun getOldListSize() = shows.size
            override fun getNewListSize() = newShows.size
            override fun areItemsTheSame(o: Int, n: Int) = shows[o].startEpoch == newShows[n].startEpoch
            override fun areContentsTheSame(o: Int, n: Int) = shows[o] == newShows[n]
        })
        shows = newShows
        diff.dispatchUpdatesTo(this)
    }

    fun getLivePosition(): Int = shows.indexOfFirst { it.isLive }
}
