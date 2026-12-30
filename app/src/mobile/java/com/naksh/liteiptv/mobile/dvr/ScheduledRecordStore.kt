package com.naksh.liteiptv.mobile.dvr

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.util.Log
import com.naksh.liteiptv.mobile.ai.ChannelEpgBundle
import com.naksh.liteiptv.mobile.notify.NotificationPrefsManager
import com.naksh.liteiptv.player.timeshift.DvrRecording
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

data class ScheduledRecording(
    val id: String,
    val channelId: Int,
    val channelName: String,
    val showTitle: String,
    val startEpoch: Long,
    val endEpoch: Long,
    val source: String = SOURCE_MANUAL, // MANUAL | FOLLOW_RULE | AI_PICK
    val status: String = STATUS_PENDING, // PENDING | RECORDING | COMPLETED | FAILED | CANCELLED
    val retentionMode: String = DvrRecording.RETENTION_WATCH_LATER,
    val recordingId: String? = null
) {
    companion object {
        const val SOURCE_MANUAL = "MANUAL"
        const val SOURCE_FOLLOW = "FOLLOW_RULE"
        const val SOURCE_AI = "AI_PICK"
        const val STATUS_PENDING = "PENDING"
        const val STATUS_RECORDING = "RECORDING"
        const val STATUS_COMPLETED = "COMPLETED"
        const val STATUS_FAILED = "FAILED"
        const val STATUS_CANCELLED = "CANCELLED"
    }
}

/**
 * Persistent queue + AlarmManager scheduler for Scheduled Auto-Records & Follow auto-capture.
 */
class ScheduledRecordStore(private val context: Context) {

    private val file = File(context.filesDir, "scheduled_recordings.json")

    fun loadAll(): List<ScheduledRecording> = synchronized(FILE_LOCK) {
        if (!file.exists()) return emptyList()
        return try {
            val arr = JSONArray(file.readText(Charsets.UTF_8))
            val list = mutableListOf<ScheduledRecording>()
            for (i in 0 until arr.length()) {
                val o = arr.getJSONObject(i)
                list.add(
                    ScheduledRecording(
                        id = o.getString("id"),
                        channelId = o.getInt("channelId"),
                        channelName = o.optString("channelName", "VibeTV"),
                        showTitle = o.optString("showTitle", "Scheduled Show"),
                        startEpoch = o.getLong("startEpoch"),
                        endEpoch = o.getLong("endEpoch"),
                        source = o.optString("source", ScheduledRecording.SOURCE_MANUAL),
                        status = o.optString("status", ScheduledRecording.STATUS_PENDING),
                        retentionMode = o.optString("retentionMode", DvrRecording.RETENTION_WATCH_LATER),
                        recordingId = o.optString("recordingId", "").ifBlank { null }
                    )
                )
            }
            list
        } catch (e: Exception) {
            Log.w(TAG, "Failed loading scheduled_recordings.json: ${e.message}")
            emptyList()
        }
    }

    private fun saveAll(list: List<ScheduledRecording>) = synchronized(FILE_LOCK) {
        val arr = JSONArray()
        for (item in list) {
            arr.put(JSONObject().apply {
                put("id", item.id)
                put("channelId", item.channelId)
                put("channelName", item.channelName)
                put("showTitle", item.showTitle)
                put("startEpoch", item.startEpoch)
                put("endEpoch", item.endEpoch)
                put("source", item.source)
                put("status", item.status)
                put("retentionMode", item.retentionMode)
                put("recordingId", item.recordingId ?: "")
            })
        }
        val tmp = File(context.filesDir, "${file.name}.tmp")
        tmp.writeText(arr.toString(2), Charsets.UTF_8)
        if (!tmp.renameTo(file)) {
            file.writeText(arr.toString(2), Charsets.UTF_8)
            tmp.delete()
        }
    }

    fun getUpcoming(): List<ScheduledRecording> {
        val now = System.currentTimeMillis()
        return loadAll()
            .filter {
                (it.status == ScheduledRecording.STATUS_PENDING || it.status == ScheduledRecording.STATUS_RECORDING) &&
                    it.endEpoch > now
            }
            .sortedBy { it.startEpoch }
    }

    fun isSlotScheduled(channelId: Int, startEpoch: Long): Boolean {
        val id = "${channelId}_$startEpoch"
        return loadAll().any {
            it.id == id && (it.status == ScheduledRecording.STATUS_PENDING || it.status == ScheduledRecording.STATUS_RECORDING)
        }
    }

    fun scheduleShow(
        channelId: Int,
        channelName: String,
        showTitle: String,
        startEpoch: Long,
        endEpoch: Long,
        source: String = ScheduledRecording.SOURCE_MANUAL
    ): ScheduledRecording {
        val id = "${channelId}_$startEpoch"
        val entry = ScheduledRecording(
            id = id,
            channelId = channelId,
            channelName = channelName,
            showTitle = showTitle,
            startEpoch = startEpoch,
            endEpoch = endEpoch.coerceAtLeast(startEpoch + 60_000L),
            source = source,
            status = ScheduledRecording.STATUS_PENDING
        )
        synchronized(FILE_LOCK) {
            val current = loadAll().filterNot { it.id == id }.toMutableList()
            current.add(entry)
            val trimmed = if (current.size > 60) {
                val active = current.filter {
                    it.status == ScheduledRecording.STATUS_PENDING || it.status == ScheduledRecording.STATUS_RECORDING
                }
                val history = current.filterNot {
                    it.status == ScheduledRecording.STATUS_PENDING || it.status == ScheduledRecording.STATUS_RECORDING
                }
                val historyBudget = (60 - active.size).coerceAtLeast(0)
                active + history.takeLast(historyBudget)
            } else {
                current
            }
            saveAll(trimmed)
        }
        armAlarm(entry)
        return entry
    }

    fun cancel(id: String) {
        synchronized(FILE_LOCK) {
            val current = loadAll().map {
                if (it.id == id) it.copy(status = ScheduledRecording.STATUS_CANCELLED) else it
            }
            saveAll(current)
        }
        cancelAlarm(id)
    }

    fun markCompleted(id: String, recordingId: String) = synchronized(FILE_LOCK) {
        val current = loadAll().map {
            if (it.id == id) it.copy(status = ScheduledRecording.STATUS_COMPLETED, recordingId = recordingId) else it
        }
        saveAll(current)
    }

    fun markFailed(id: String, @Suppress("UNUSED_PARAMETER") reason: String) = synchronized(FILE_LOCK) {
        val current = loadAll().map {
            if (it.id == id) it.copy(status = ScheduledRecording.STATUS_FAILED) else it
        }
        saveAll(current)
    }

    fun markRecording(id: String) = synchronized(FILE_LOCK) {
        val current = loadAll().map {
            if (it.id == id) it.copy(status = ScheduledRecording.STATUS_RECORDING) else it
        }
        saveAll(current)
    }

    /**
     * Scans fresh 24h EPG snapshot and auto-schedules any upcoming episode matching
     * a followed show that has Auto-Record enabled.
     */
    fun syncFollowAutoRecords(snapshot: List<ChannelEpgBundle>, nowMs: Long = System.currentTimeMillis()): Int {
        val notifyPrefs = NotificationPrefsManager(context)
        val autoRecordKeys = notifyPrefs.getAutoRecordShows()
        if (autoRecordKeys.isEmpty()) return 0
        val pendingSchedules = synchronized(FILE_LOCK) { loadAll() }
        val existingSlots = pendingSchedules
            .filter { it.status == ScheduledRecording.STATUS_PENDING || it.status == ScheduledRecording.STATUS_RECORDING }
            .mapTo(mutableSetOf()) { it.channelId to it.startEpoch }
        var added = 0
        for (bundle in snapshot) {
            for (slot in bundle.slots) {
                if (slot.startEpoch <= nowMs + 60_000L) continue
                if (NotificationPrefsManager.matchesFollowRule(slot.title, autoRecordKeys)) {
                    val key = bundle.channelId to slot.startEpoch
                    if (existingSlots.add(key)) {
                        scheduleShow(
                            channelId = bundle.channelId,
                            channelName = bundle.channelName,
                            showTitle = slot.title,
                            startEpoch = slot.startEpoch,
                            endEpoch = slot.endEpoch,
                            source = ScheduledRecording.SOURCE_FOLLOW
                        )
                        added++
                    }
                }
            }
        }
        return added
    }

    fun recoverStaleRecordings(): Int {
        var recovered = 0
        synchronized(FILE_LOCK) {
            val all = loadAll()
            val updated = all.map { item ->
                if (item.status == ScheduledRecording.STATUS_RECORDING) {
                    recovered++
                    item.copy(status = ScheduledRecording.STATUS_FAILED)
                } else {
                    item
                }
            }
            if (recovered > 0) {
                saveAll(updated)
                Log.w(TAG, "Recovered $recovered stale RECORDING schedule(s) to FAILED")
            }
        }
        return recovered
    }

    fun cancelPendingFollowRules(showKey: String): Int {
        val normKey = NotificationPrefsManager.normalizeSeriesKey(showKey)
        if (normKey.isBlank()) return 0
        val cancelledIds = mutableListOf<String>()
        synchronized(FILE_LOCK) {
            val all = loadAll()
            val updated = all.map { item ->
                if (shouldCancelFollowRule(item.source, item.status, item.showTitle, normKey)) {
                    cancelledIds.add(item.id)
                    item.copy(status = ScheduledRecording.STATUS_CANCELLED)
                } else {
                    item
                }
            }
            if (cancelledIds.isNotEmpty()) {
                saveAll(updated)
            }
        }
        cancelledIds.forEach { cancelAlarm(it) }
        return cancelledIds.size
    }

    fun rescheduleAllPending(nowMs: Long = System.currentTimeMillis()) {
        for (item in loadAll()) {
            if (shouldRearmPending(item.status, item.endEpoch, nowMs)) {
                armAlarm(item)
            }
        }
    }

    private fun armAlarm(entry: ScheduledRecording) {
        val am = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
        val pi = PendingIntent.getBroadcast(
            context,
            reqCodeFor(entry.id),
            Intent(context, ScheduledRecordReceiver::class.java).apply {
                putExtra(EXTRA_SCHEDULE_ID, entry.id)
                putExtra(EXTRA_CHANNEL_ID, entry.channelId)
                putExtra(EXTRA_SHOW_TITLE, entry.showTitle)
                putExtra(EXTRA_START_EPOCH, entry.startEpoch)
                putExtra(EXTRA_END_EPOCH, entry.endEpoch)
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val triggerAt = maxOf(System.currentTimeMillis() + 5_000L, entry.startEpoch)
        val canExact = canScheduleExactAlarms()
        try {
            if (canExact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi)
            else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi)
        } catch (e: SecurityException) {
            Log.w(TAG, "Exact alarm denied for ${entry.id}; falling back to inexact alarm", e)
            runCatching { am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi) }
        } catch (e: IllegalStateException) {
            Log.w(TAG, "Failed scheduling alarm for ${entry.id}: ${e.message}")
        }
    }

    fun canScheduleExactAlarms(): Boolean {
        val am = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return false
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms()
    }

    private fun cancelAlarm(id: String) {
        val am = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
        val pi = PendingIntent.getBroadcast(
            context,
            reqCodeFor(id),
            Intent(context, ScheduledRecordReceiver::class.java),
            PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE
        )
        if (pi != null) {
            am.cancel(pi)
            pi.cancel()
        }
    }

    private fun reqCodeFor(id: String): Int = 40000 + (id.hashCode() and 0x3FFFFFFF)

    companion object {
        private const val TAG = "ScheduledRecordStore"
        private val FILE_LOCK = Any()
        const val EXTRA_SCHEDULE_ID = "extra_sched_id"
        const val EXTRA_CHANNEL_ID = "extra_sched_channel_id"
        const val EXTRA_SHOW_TITLE = "extra_sched_title"
        const val EXTRA_START_EPOCH = "extra_sched_start"
        const val EXTRA_END_EPOCH = "extra_sched_end"

        internal fun shouldRearmPending(status: String, endEpoch: Long, nowMs: Long): Boolean {
            return status == ScheduledRecording.STATUS_PENDING && endEpoch > nowMs
        }

        internal fun shouldCancelFollowRule(
            source: String,
            status: String,
            showTitle: String,
            normalizedFollowKey: String
        ): Boolean {
            if (source != ScheduledRecording.SOURCE_FOLLOW || status != ScheduledRecording.STATUS_PENDING) {
                return false
            }
            if (normalizedFollowKey.isBlank()) return false
            return NotificationPrefsManager.matchesFollowRule(showTitle, setOf(normalizedFollowKey))
        }

        fun canScheduleExactAlarms(context: Context): Boolean {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true
            val am = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return false
            return am.canScheduleExactAlarms()
        }

        fun openExactAlarmSettings(context: Context) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val intent = Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM).apply {
                    data = Uri.parse("package:${context.packageName}")
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                runCatching { context.startActivity(intent) }
            }
        }
    }
}
