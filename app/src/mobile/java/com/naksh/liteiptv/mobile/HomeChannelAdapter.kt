package com.naksh.liteiptv.mobile

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.Drawable
import android.view.LayoutInflater
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.widget.ImageView
import android.widget.ProgressBar
import android.widget.TextView
import androidx.recyclerview.widget.DiffUtil
import androidx.recyclerview.widget.RecyclerView
import coil.load
import com.naksh.liteiptv.R
import com.naksh.liteiptv.data.NetworkConfig
import com.naksh.liteiptv.data.model.ChannelSchedule
import com.naksh.liteiptv.model.Channel

class HomeChannelAdapter(
    private var channels: List<Channel>,
    private val onChannelClick: (Channel) -> Unit,
    private val onGuideClick: ((Channel) -> Unit)? = null,
    private val isFavorite: ((Int) -> Boolean)? = null,
    private val onFavoriteClick: ((Channel) -> Unit)? = null
) : RecyclerView.Adapter<HomeChannelAdapter.ViewHolder>() {

    private val schedulesMap = mutableMapOf<Int, ChannelSchedule>()
    private val liveShowMap = mutableMapOf<Int, String>()

    class ViewHolder(view: View) : RecyclerView.ViewHolder(view) {
        val root: View = view.findViewById(R.id.cardChannelRoot)
        val ivFavorite: ImageView = view.findViewById(R.id.ivHomeFavorite)
        val ivLogo: ImageView = view.findViewById(R.id.ivHomeChannelLogo)
        val tvName: TextView = view.findViewById(R.id.tvHomeChannelName)
        val tvCategory: TextView = view.findViewById(R.id.tvHomeChannelCategory)
        val tvLiveShowTitle: TextView = view.findViewById(R.id.tvLiveShowTitle)
        val pbLiveProgress: ProgressBar = view.findViewById(R.id.pbLiveProgress)
    }

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): ViewHolder {
        val view = LayoutInflater.from(parent.context).inflate(R.layout.item_home_channel, parent, false)
        return ViewHolder(view)
    }

    override fun onBindViewHolder(holder: ViewHolder, position: Int) {
        val channel = channels[position]
        holder.tvName.text = channel.name
        holder.tvCategory.text = channel.category

        val isFav = isFavorite?.invoke(channel.id) ?: false
        holder.ivFavorite.setImageResource(if (isFav) R.drawable.ic_star_filled else R.drawable.ic_star_outline)
        holder.ivFavorite.contentDescription = if (isFav) "Remove ${channel.name} from favorites" else "Add ${channel.name} to favorites"
        holder.ivFavorite.setOnClickListener {
            onFavoriteClick?.invoke(channel)
        }

        val monogram = createMonogram(holder.itemView.context.resources, channel.name, channel.id)
        val logoModel = resolveLogoModel(holder.itemView.context, channel)
        if (logoModel != null) {
            holder.ivLogo.visibility = View.VISIBLE
            holder.ivLogo.load(logoModel) {
                crossfade(true)
                addHeader("User-Agent", NetworkConfig.USER_AGENT)
                placeholder(monogram)
                error(monogram)
            }
        } else {
            holder.ivLogo.visibility = View.VISIBLE
            holder.ivLogo.setImageDrawable(monogram)
        }

        bindSchedule(holder, channel)

        // Apple TV Tactile Micro-Press Feedback (respects system Reduce Motion)
        val reduceMotion = com.naksh.liteiptv.mobile.ui.AppleUi.shouldReduceMotion(holder.itemView.context)
        holder.root.setOnTouchListener { v, event ->
            if (!reduceMotion) {
                when (event.action) {
                    MotionEvent.ACTION_DOWN -> {
                        v.animate().scaleX(0.965f).scaleY(0.965f).setDuration(90).start()
                    }
                    MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                        v.animate().scaleX(1.0f).scaleY(1.0f).setDuration(150).start()
                    }
                }
            }
            false
        }

        holder.root.setOnClickListener {
            onChannelClick(channel)
        }

        holder.root.setOnLongClickListener {
            if (onGuideClick != null) {
                onGuideClick.invoke(channel)
                true
            } else false
        }

        holder.tvLiveShowTitle.setOnClickListener {
            if (onGuideClick != null) {
                onGuideClick.invoke(channel)
            } else {
                onChannelClick(channel)
            }
        }
    }

    override fun getItemCount(): Int = channels.size

    fun getSchedule(channelId: Int): ChannelSchedule? = schedulesMap[channelId]

    fun refreshChannel(channelId: Int) {
        val index = channels.indexOfFirst { it.id == channelId }
        if (index != -1) {
            notifyItemChanged(index)
        }
    }

    fun setSchedule(channelId: Int, schedule: ChannelSchedule) {
        schedulesMap[channelId] = schedule
        val index = channels.indexOfFirst { it.id == channelId }
        if (index != -1) {
            notifyItemChanged(index)
        }
    }

    override fun onBindViewHolder(holder: ViewHolder, position: Int, payloads: MutableList<Any>) {
        if (payloads.contains(PAYLOAD_SCHEDULE)) {
            bindSchedule(holder, channels[position])
            return
        }
        super.onBindViewHolder(holder, position, payloads)
    }

    private fun bindSchedule(holder: ViewHolder, channel: Channel) {
        val schedule = schedulesMap[channel.id]
        val currentShow = schedule?.current
        val currentTitle = currentShow?.title?.trim().orEmpty()
        val isGeneric = currentTitle.isBlank() ||
            currentTitle.equals("Live Broadcast", ignoreCase = true) ||
            currentTitle.equals("Upcoming Programme", ignoreCase = true) ||
            currentTitle.equals("Upcoming Program", ignoreCase = true) ||
            currentTitle.equals(channel.name, ignoreCase = true)
        val isExpired = currentShow != null && currentShow.endEpoch > 0L && System.currentTimeMillis() >= currentShow.endEpoch
        if (currentShow != null && !isGeneric && !isExpired) {
            holder.tvLiveShowTitle.text = currentTitle
            holder.tvLiveShowTitle.visibility = View.VISIBLE
            holder.pbLiveProgress.progress = currentShow.progress.coerceIn(0, 100)
            holder.pbLiveProgress.visibility = View.VISIBLE
            val nextShow = schedule.next
            val nextTitle = nextShow?.title?.trim().orEmpty()
            val hasRealNext = nextTitle.isNotBlank() &&
                !nextTitle.startsWith("Upcoming Program", ignoreCase = true) &&
                !nextTitle.startsWith("Upcoming Broadcast", ignoreCase = true) &&
                !nextTitle.equals("Live Broadcast", ignoreCase = true) &&
                !nextTitle.equals(currentTitle, ignoreCase = true) &&
                !nextTitle.equals(channel.name, ignoreCase = true)
            if (hasRealNext) {
                val minsLeft = currentShow.endsInMinutes
                val prefix = if (minsLeft > 0) "${minsLeft}m left · " else ""
                holder.tvCategory.text = "${prefix}Next: $nextTitle"
            } else {
                val minsLeft = currentShow.endsInMinutes
                holder.tvCategory.text = if (minsLeft > 0) "${minsLeft}m left · ${channel.category}" else channel.category
            }
        } else {
            val fallbackLabel = channel.jioId?.let { liveShowMap[it] }
            holder.tvLiveShowTitle.text = if (!fallbackLabel.isNullOrBlank()) fallbackLabel else "Live Now · ${channel.quality ?: "HD"}"
            holder.tvLiveShowTitle.visibility = View.VISIBLE
            holder.pbLiveProgress.visibility = View.GONE
            holder.tvCategory.text = channel.category
        }
    }

    fun setSchedules(newSchedules: Map<Int, ChannelSchedule>) {
        val changedIds = mutableSetOf<Int>()
        for ((id, sched) in newSchedules) {
            if (schedulesMap[id] != sched) {
                schedulesMap[id] = sched
                changedIds.add(id)
            }
        }
        if (changedIds.isEmpty()) return
        for (i in channels.indices) {
            if (channels[i].id in changedIds) {
                notifyItemChanged(i, PAYLOAD_SCHEDULE)
            }
        }
    }

    companion object {
        private const val PAYLOAD_SCHEDULE = "payload_schedule"
        // Cache raw Bitmaps only (never Drawables) to avoid retaining Activity Resources
        private val monogramBitmapCache = android.util.LruCache<String, Bitmap>(64)
        @Volatile private var bundledLogoFiles: Set<String>? = null

        fun resolveLogoModel(context: android.content.Context, channel: Channel): String? {
            val files = bundledLogoFiles ?: runCatching {
                context.assets.list("logos")?.toSet() ?: emptySet()
            }.getOrDefault(emptySet()).also { bundledLogoFiles = it }
            val filename = "ch_${channel.id}.png"
            return when {
                files.contains(filename) -> "file:///android_asset/logos/$filename"
                !channel.logo.isNullOrBlank() -> channel.logo
                else -> null
            }
        }

        fun createMonogram(
            resources: android.content.res.Resources,
            name: String,
            seedId: Int
        ): Drawable {
            val key = "$seedId:$name"
            monogramBitmapCache.get(key)?.let { return BitmapDrawable(resources, it) }
            val initials = name.trim()
                .split(Regex("\\s+"))
                .filter { it.isNotBlank() && it.first().isLetterOrDigit() }
                .take(2)
                .joinToString("") { it.first().uppercaseChar().toString() }
                .ifBlank { "TV" }
            val size = 96
            val bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(bmp)
            val palette = intArrayOf(0xFF27272A.toInt(), 0xFF334155.toInt(), 0xFF3F3F46.toInt(), 0xFF1F2937.toInt())
            val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = palette[kotlin.math.abs(seedId) % palette.size] }
            canvas.drawRoundRect(RectF(0f, 0f, size.toFloat(), size.toFloat()), 20f, 20f, bgPaint)
            val txtPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = Color.WHITE
                textSize = 36f
                typeface = Typeface.DEFAULT_BOLD
                textAlign = Paint.Align.CENTER
            }
            val y = (size / 2f) - ((txtPaint.descent() + txtPaint.ascent()) / 2f)
            canvas.drawText(initials, size / 2f, y, txtPaint)
            monogramBitmapCache.put(key, bmp)
            return BitmapDrawable(resources, bmp)
        }
    }

    fun setLiveShow(jioId: Int, showLabel: String) {
        liveShowMap[jioId] = showLabel
        for (i in channels.indices) {
            if (channels[i].jioId == jioId) {
                notifyItemChanged(i)
            }
        }
    }

    fun updateList(newChannels: List<Channel>) {
        val diffCallback = object : DiffUtil.Callback() {
            override fun getOldListSize(): Int = channels.size
            override fun getNewListSize(): Int = newChannels.size

            override fun areItemsTheSame(oldItemPosition: Int, newItemPosition: Int): Boolean {
                return channels[oldItemPosition].id == newChannels[newItemPosition].id
            }

            override fun areContentsTheSame(oldItemPosition: Int, newItemPosition: Int): Boolean {
                return channels[oldItemPosition] == newChannels[newItemPosition]
            }
        }
        val diffResult = DiffUtil.calculateDiff(diffCallback)
        channels = newChannels
        diffResult.dispatchUpdatesTo(this)
    }

    fun updateChannels(newChannels: List<Channel>) = updateList(newChannels)
    fun updateSchedules(newSchedules: Map<Int, ChannelSchedule>) = setSchedules(newSchedules)
    fun updateLiveShowTitles(shows: Map<Int, String>) {
        val changed = mutableListOf<Int>()
        for (i in channels.indices) {
            val id = channels[i].id
            val oldVal = liveShowMap[id]
            val newVal = shows[id]
            if (oldVal != newVal) changed.add(i)
        }
        liveShowMap.clear()
        liveShowMap.putAll(shows)
        changed.forEach { notifyItemChanged(it) }
    }
}
