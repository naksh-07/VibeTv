package com.naksh.liteiptv.mobile.dvr

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import com.naksh.liteiptv.player.timeshift.DvrRecording

/**
 * Triggered by AlarmManager at a scheduled show's startEpoch.
 * Launches DvrRecordingService for the exact (endEpoch - now) window.
 */
class ScheduledRecordReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        val schedId = intent.getStringExtra(ScheduledRecordStore.EXTRA_SCHEDULE_ID) ?: return
        val channelId = intent.getIntExtra(ScheduledRecordStore.EXTRA_CHANNEL_ID, -1)
        val showTitle = intent.getStringExtra(ScheduledRecordStore.EXTRA_SHOW_TITLE) ?: "Scheduled Show"
        val endEpoch = intent.getLongExtra(ScheduledRecordStore.EXTRA_END_EPOCH, 0L)
        if (channelId <= 0) return

        val remainingSec = ((endEpoch - System.currentTimeMillis()) / 1000L).coerceIn(60L, 14400L)
        if (endEpoch > 0L && System.currentTimeMillis() > endEpoch) {
            ScheduledRecordStore(context).markFailed(schedId, "Missed window")
            return
        }

        Log.i("ScheduledRecReceiver", "Starting scheduled DVR for #$channelId '$showTitle' (${remainingSec}s)")
        ScheduledRecordStore(context).markRecording(schedId)
        try {
            DvrRecordingService.start(
                context = context,
                channelId = channelId,
                overrideStreamUrl = null,
                showTitle = showTitle,
                retentionMode = DvrRecording.RETENTION_WATCH_LATER,
                maxDurationSec = remainingSec,
                scheduleId = schedId
            )
        } catch (e: Exception) {
            Log.e("ScheduledRecReceiver", "Failed launching DvrRecordingService: ${e.message}")
            ScheduledRecordStore(context).markFailed(schedId, e.message ?: "Blocked by OS")
        }
    }
}
