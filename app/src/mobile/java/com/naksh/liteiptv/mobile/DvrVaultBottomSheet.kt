package com.naksh.liteiptv.mobile

import android.content.Context
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.content.ContextCompat
import androidx.recyclerview.widget.DiffUtil
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.google.android.material.bottomsheet.BottomSheetBehavior
import com.google.android.material.bottomsheet.BottomSheetDialog
import com.naksh.liteiptv.R
import com.naksh.liteiptv.mobile.ui.AppleUi
import com.naksh.liteiptv.player.timeshift.DvrManager
import com.naksh.liteiptv.player.timeshift.DvrRecording
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone

class DvrVaultBottomSheet(
    context: Context,
    private val dvrManager: DvrManager,
    private val forceDark: Boolean = false,
    private val onPlayClicked: (DvrRecording) -> Unit
) : BottomSheetDialog(
    context,
    AppleUi.sheetThemeRes(context, if (forceDark) "dark" else AppleUi.resolveThemeMode(context))
) {
    private val uiCtx: Context by lazy {
        val mode = if (forceDark) "dark" else AppleUi.resolveThemeMode(context)
        AppleUi.themedOverlayContext(context, mode)
    }

    private lateinit var tvTitle: TextView
    private lateinit var tvCount: TextView
    private lateinit var emptyState: LinearLayout
    private lateinit var rvRecordings: RecyclerView
    private lateinit var adapter: DvrRecordingAdapter

    private val scope = CoroutineScope(Dispatchers.Main + Job())
    private var recordingsList = mutableListOf<DvrRecording>()
    private var pendingDeleteIds = mutableSetOf<String>()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val view = LayoutInflater.from(uiCtx).inflate(R.layout.dialog_dvr_vault_bottom_sheet, null)
        setContentView(view)
        AppleUi.applySheetInsets(view, 20)

        tvTitle = view.findViewById(R.id.tvDvrVaultTitle)
        tvCount = view.findViewById(R.id.tvDvrVaultCount)
        emptyState = view.findViewById(R.id.dvrVaultEmptyState)
        rvRecordings = view.findViewById(R.id.rvDvrRecordings)

        rvRecordings.layoutManager = LinearLayoutManager(context)
        adapter = DvrRecordingAdapter(
            onPlay = { rec ->
                dismiss()
                onPlayClicked(rec)
            },
            onTogglePin = { rec ->
                val nextMode = if (rec.retentionMode == DvrRecording.RETENTION_PINNED) {
                    DvrRecording.RETENTION_WATCH_LATER
                } else {
                    DvrRecording.RETENTION_PINNED
                }
                scope.launch(Dispatchers.IO) {
                    dvrManager.setRetentionMode(rec.id, nextMode)
                    withContext(Dispatchers.Main) {
                        if (!isShowing) return@withContext
                        AppleUi.showBannerInDialog(
                            this@DvrVaultBottomSheet,
                            if (nextMode == DvrRecording.RETENTION_PINNED) "Pinned in Library" else "Auto-cleans after 7 days"
                        )
                        refreshRecordings()
                    }
                }
            },
            onDelete = { rec ->
                if (rec.id == dvrManager.activePlaybackRecordingId) {
                    AppleUi.showBannerInDialog(this, "Stop playback before deleting this recording")
                } else {
                    pendingDeleteIds.add(rec.id)
                    refreshRecordings()
                    AppleUi.showBannerInDialog(
                        this,
                        "Deleted ${rec.showTitle ?: rec.channelName}",
                        actionLabel = "Undo",
                        durationMs = 3500L
                    ) {
                        pendingDeleteIds.remove(rec.id)
                        refreshRecordings()
                    }
                    rvRecordings.postDelayed({
                        if (pendingDeleteIds.remove(rec.id)) {
                            scope.launch(Dispatchers.IO) {
                                dvrManager.deleteRecording(rec.id)
                                withContext(Dispatchers.Main) { refreshRecordings() }
                            }
                        }
                    }, 3800L)
                }
            }
        )
        rvRecordings.adapter = adapter
        refreshRecordings()
    }

    override fun onStart() {
        super.onStart()
        val sheetRoot = findViewById<View>(R.id.dvrVaultEmptyState)?.parent as? View
        AppleUi.configureSheet(this, sheetRoot, portraitHeightRatio = null, landscapeHeightRatio = 0.94f)
    }

    override fun onDetachedFromWindow() {
        super.onDetachedFromWindow()
        val idsToCommit = pendingDeleteIds.toList()
        pendingDeleteIds.clear()
        if (idsToCommit.isNotEmpty()) {
            val mgr = dvrManager
            com.naksh.liteiptv.mobile.dvr.DvrDeleteCommitter.commitAll(mgr, idsToCommit)
        }
        scope.cancel()
    }

    private fun refreshRecordings() {
        scope.launch(Dispatchers.IO) {
            val records = dvrManager.getAllRecordings().filter { it.id !in pendingDeleteIds }
                .sortedByDescending { it.startTimestampMs }
            val usedMb = dvrManager.getTotalUsedBytes() / (1024.0 * 1024.0)
            withContext(Dispatchers.Main) {
                if (!isShowing) return@withContext
                recordingsList = records.toMutableList()
                adapter.submitList(records)
                tvCount.text = String.format(Locale.US, "%d saved · %.0f MB", records.size, usedMb)
                emptyState.visibility = if (records.isEmpty()) View.VISIBLE else View.GONE
                rvRecordings.visibility = if (records.isEmpty()) View.GONE else View.VISIBLE
            }
        }
    }

    private class DvrRecordingAdapter(
        private val onPlay: (DvrRecording) -> Unit,
        private val onTogglePin: (DvrRecording) -> Unit,
        private val onDelete: (DvrRecording) -> Unit
    ) : RecyclerView.Adapter<DvrRecordingAdapter.ViewHolder>() {

        private var items: List<DvrRecording> = emptyList()

        class ViewHolder(itemView: View) : RecyclerView.ViewHolder(itemView) {
            val tvChannel: TextView = itemView.findViewById(R.id.tvDvrItemChannel)
            val tvTtl: TextView = itemView.findViewById(R.id.tvDvrItemTtl)
            val tvMeta: TextView = itemView.findViewById(R.id.tvDvrItemMeta)
            val btnPlay: TextView = itemView.findViewById(R.id.btnDvrItemPlay)
            val btnPin: TextView = itemView.findViewById(R.id.btnDvrItemPin)
            val btnDelete: TextView = itemView.findViewById(R.id.btnDvrItemDelete)
        }

        fun submitList(newItems: List<DvrRecording>) {
            val diff = DiffUtil.calculateDiff(object : DiffUtil.Callback() {
                override fun getOldListSize() = items.size
                override fun getNewListSize() = newItems.size
                override fun areItemsTheSame(o: Int, n: Int) = items[o].id == newItems[n].id
                override fun areContentsTheSame(o: Int, n: Int): Boolean {
                    val a = items[o]; val b = newItems[n]
                    return a.durationSeconds == b.durationSeconds &&
                        a.fileSizeBytes == b.fileSizeBytes &&
                        a.showTitle == b.showTitle &&
                        a.channelName == b.channelName &&
                        a.channelId == b.channelId &&
                        a.startTimestampMs == b.startTimestampMs &&
                        a.expiryTimestampMs == b.expiryTimestampMs &&
                        a.directoryPath == b.directoryPath &&
                        a.retentionMode == b.retentionMode &&
                        a.watched == b.watched
                }
            })
            items = newItems
            diff.dispatchUpdatesTo(this)
        }

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): ViewHolder {
            val v = LayoutInflater.from(parent.context).inflate(R.layout.item_dvr_recording, parent, false)
            return ViewHolder(v)
        }

        override fun onBindViewHolder(holder: ViewHolder, position: Int) {
            val rec = items[position]
            val ctx = holder.itemView.context
            holder.tvChannel.text = rec.showTitle?.takeIf { it.isNotBlank() } ?: rec.channelName

            val retentionText = when (rec.retentionMode) {
                DvrRecording.RETENTION_PINNED -> "Pinned"
                DvrRecording.RETENTION_WATCH_LATER -> {
                    val days = (rec.getRemainingTtlSeconds() / 86400L).coerceAtLeast(1L)
                    if (rec.watched) "Watched" else "Watch Later · ${days}d"
                }
                else -> {
                    val ttlMin = rec.getRemainingTtlSeconds() / 60L
                    val h = ttlMin / 60L; val m = ttlMin % 60L
                    if (h > 0) "Expires ${h}h ${m}m" else "Expires ${m}m"
                }
            }
            holder.tvTtl.text = retentionText
            holder.tvTtl.setTextColor(
                ContextCompat.getColor(
                    ctx,
                    if (rec.retentionMode == DvrRecording.RETENTION_PINNED) R.color.accent_green else R.color.accent_amber
                )
            )

            val durMin = rec.durationSeconds / 60
            val durSec = rec.durationSeconds % 60
            val sizeMb = String.format(Locale.US, "%.1f MB", rec.fileSizeBytes / (1024.0 * 1024.0))
            holder.tvMeta.text = "${rec.channelName} · ${formatTimeIST(rec.startTimestampMs)} · ${durMin}m ${durSec}s · $sizeMb"

            holder.btnPin.text = if (rec.retentionMode == DvrRecording.RETENTION_PINNED) "Unpin" else "Keep"
            holder.btnPlay.setOnClickListener {
                AppleUi.hapticTap(it)
                onPlay(rec)
            }
            holder.btnPin.setOnClickListener {
                AppleUi.hapticTap(it)
                onTogglePin(rec)
            }
            holder.btnDelete.setOnClickListener {
                AppleUi.hapticTap(it)
                onDelete(rec)
            }
        }

        override fun getItemCount(): Int = items.size

        private fun formatTimeIST(epoch: Long): String {
            if (epoch <= 0) return ""
            return try {
                val sdf = SimpleDateFormat("dd MMM, h:mm a", Locale.ENGLISH).apply {
                    timeZone = TimeZone.getTimeZone("Asia/Kolkata")
                }
                sdf.format(epoch)
            } catch (_: Exception) {
                ""
            }
        }
    }
}
