package com.naksh.liteiptv.mobile

import android.content.Context
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.google.android.material.bottomsheet.BottomSheetDialog
import com.naksh.liteiptv.R
import com.naksh.liteiptv.player.timeshift.DvrManager
import com.naksh.liteiptv.player.timeshift.DvrRecording
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone

class DvrVaultBottomSheet(
    context: Context,
    private val dvrManager: DvrManager,
    private val onPlayClicked: (DvrRecording) -> Unit
) : BottomSheetDialog(context, R.style.Theme_VibeTv) {

    private lateinit var tvTitle: TextView
    private lateinit var tvCount: TextView
    private lateinit var emptyState: LinearLayout
    private lateinit var rvRecordings: RecyclerView
    private lateinit var adapter: DvrRecordingAdapter

    private var recordingsList = mutableListOf<DvrRecording>()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val view = LayoutInflater.from(context).inflate(R.layout.dialog_dvr_vault_bottom_sheet, null)
        setContentView(view)

        tvTitle = view.findViewById(R.id.tvDvrVaultTitle)
        tvCount = view.findViewById(R.id.tvDvrVaultCount)
        emptyState = view.findViewById(R.id.dvrVaultEmptyState)
        rvRecordings = view.findViewById(R.id.rvDvrRecordings)

        rvRecordings.layoutManager = LinearLayoutManager(context)
        adapter = DvrRecordingAdapter(
            recordings = recordingsList,
            onPlay = { rec ->
                dismiss()
                onPlayClicked(rec)
            },
            onDelete = { rec ->
                dvrManager.deleteRecording(rec.id)
                refreshRecordings()
            }
        )
        rvRecordings.adapter = adapter

        refreshRecordings()
    }

    override fun onStart() {
        super.onStart()
        val bottomSheet = findViewById<View>(com.google.android.material.R.id.design_bottom_sheet)
        bottomSheet?.let { sheet ->
            val behavior = com.google.android.material.bottomsheet.BottomSheetBehavior.from(sheet)
            behavior.state = com.google.android.material.bottomsheet.BottomSheetBehavior.STATE_EXPANDED
            behavior.skipCollapsed = true
        }
    }

    private fun refreshRecordings() {
        val records = dvrManager.getAllRecordings()
        recordingsList.clear()
        recordingsList.addAll(records)
        adapter.notifyDataSetChanged()

        tvCount.text = "${recordingsList.size} Recording${if (recordingsList.size != 1) "s" else ""}"

        if (recordingsList.isEmpty()) {
            emptyState.visibility = View.VISIBLE
            rvRecordings.visibility = View.GONE
        } else {
            emptyState.visibility = View.GONE
            rvRecordings.visibility = View.VISIBLE
        }
    }

    private class DvrRecordingAdapter(
        private val recordings: List<DvrRecording>,
        private val onPlay: (DvrRecording) -> Unit,
        private val onDelete: (DvrRecording) -> Unit
    ) : RecyclerView.Adapter<DvrRecordingAdapter.ViewHolder>() {

        class ViewHolder(itemView: View) : RecyclerView.ViewHolder(itemView) {
            val tvChannel: TextView = itemView.findViewById(R.id.tvDvrItemChannel)
            val tvTtl: TextView = itemView.findViewById(R.id.tvDvrItemTtl)
            val tvMeta: TextView = itemView.findViewById(R.id.tvDvrItemMeta)
            val btnPlay: Button = itemView.findViewById(R.id.btnDvrItemPlay)
            val btnDelete: Button = itemView.findViewById(R.id.btnDvrItemDelete)
        }

        override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): ViewHolder {
            val v = LayoutInflater.from(parent.context).inflate(R.layout.item_dvr_recording, parent, false)
            return ViewHolder(v)
        }

        override fun onBindViewHolder(holder: ViewHolder, position: Int) {
            val rec = recordings[position]
            holder.tvChannel.text = rec.channelName

            val ttlMin = rec.getRemainingTtlSeconds() / 60
            val ttlHours = ttlMin / 60
            val ttlRemMin = ttlMin % 60
            holder.tvTtl.text = if (ttlHours > 0) {
                "Expires in ${ttlHours}h ${ttlRemMin}m"
            } else {
                "Expires in ${ttlMin}m"
            }

            val durationMin = rec.durationSeconds / 60
            val durationSec = rec.durationSeconds % 60
            val durationStr = "${durationMin}m ${durationSec}s"
            val sizeMb = String.format(Locale.US, "%.1f MB", rec.fileSizeBytes / (1024.0 * 1024.0))
            val timeStr = formatTimeIST(rec.startTimestampMs)
            holder.tvMeta.text = "$timeStr • $durationStr • $sizeMb"

            holder.btnPlay.setOnClickListener { onPlay(rec) }
            holder.btnDelete.setOnClickListener { onDelete(rec) }
        }

        override fun getItemCount(): Int = recordings.size

        private fun formatTimeIST(epoch: Long): String {
            if (epoch <= 0) return ""
            return try {
                val sdf = SimpleDateFormat("dd MMM, hh:mm a", Locale.ENGLISH).apply {
                    timeZone = TimeZone.getTimeZone("Asia/Kolkata")
                }
                sdf.format(epoch)
            } catch (_: Exception) {
                ""
            }
        }
    }
}
