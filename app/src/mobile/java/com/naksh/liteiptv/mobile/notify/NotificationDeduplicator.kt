package com.naksh.liteiptv.mobile.notify

import com.naksh.liteiptv.mobile.ai.ChannelEpgBundle
import com.naksh.liteiptv.mobile.ai.DailyAiCuration

/**
 * Pure JVM model & deduplicator for 5-minute pre-show alarms.
 */
data class ScheduledShowAlarm(
    val requestCode: Int,
    val channelId: Int,
    val channelName: String,
    val title: String,
    val startEpoch: Long,
    val endEpoch: Long = 0L,
    val triggerAtMs: Long,
    val startTimeStr: String,
    val badgeSummary: String,
    val reason: String
)

object NotificationDeduplicator {
    const val LEAD_TIME_MS = 5 * 60_000L

    private data class MutableEntry(
        val channelId: Int,
        val channelName: String,
        val title: String,
        val startEpoch: Long,
        val endEpoch: Long = 0L,
        val startTimeStr: String,
        val tags: LinkedHashSet<String> = linkedSetOf(),
        var reason: String = ""
    )

    fun buildAlarmQueue(
        curation: DailyAiCuration?,
        epgSnapshot: List<ChannelEpgBundle>,
        notifyTop5: Boolean,
        notifyChannelIds: Set<Int>,
        followedShowKeys: Set<String>,
        manualSlotKeys: Set<String>,
        nowMs: Long = System.currentTimeMillis()
    ): List<ScheduledShowAlarm> {
        val merged = linkedMapOf<String, MutableEntry>()

        fun addCandidate(
            channelId: Int,
            channelName: String,
            title: String,
            startEpoch: Long,
            endEpoch: Long = 0L,
            startTimeStr: String,
            tag: String,
            reason: String
        ) {
            if (startEpoch - LEAD_TIME_MS <= nowMs) return
            val key = "${channelId}_$startEpoch"
            val existing = merged[key]
            if (existing == null) {
                merged[key] = MutableEntry(
                    channelId = channelId,
                    channelName = channelName,
                    title = title,
                    startEpoch = startEpoch,
                    endEpoch = endEpoch,
                    startTimeStr = startTimeStr,
                    tags = linkedSetOf(tag),
                    reason = reason
                )
            } else {
                existing.tags.add(tag)
                if (existing.reason.isBlank() && reason.isNotBlank()) {
                    existing.reason = reason
                }
            }
        }

        // 1. Daily Top 5 picks
        if (notifyTop5 && curation != null) {
            for (pick in curation.dailyTop5) {
                addCandidate(
                    channelId = pick.channelId,
                    channelName = pick.channelName,
                    title = pick.title,
                    startEpoch = pick.startEpoch,
                    endEpoch = pick.endEpoch,
                    startTimeStr = pick.startTimeStr,
                    tag = "Top 5",
                    reason = pick.reason
                )
            }
        }

        // 2. Per-channel 1-2 Best Picks for opted-in channels
        if (curation != null && notifyChannelIds.isNotEmpty()) {
            for (cid in notifyChannelIds) {
                val picks = curation.channelBestPicks[cid] ?: continue
                for (pick in picks) {
                    addCandidate(
                        channelId = pick.channelId,
                        channelName = pick.channelName,
                        title = pick.title,
                        startEpoch = pick.startEpoch,
                        endEpoch = pick.endEpoch,
                        startTimeStr = pick.startTimeStr,
                        tag = if (pick.isSignature) "Channel Best" else "Channel Pick",
                        reason = pick.reason
                    )
                }
            }
        }

        // 3. Followed show names + one-off manual guide slots across all 22 channels
        if (followedShowKeys.isNotEmpty() || manualSlotKeys.isNotEmpty()) {
            for (bundle in epgSnapshot) {
                for (slot in bundle.slots) {
                    val slotKey = "${bundle.channelId}_${slot.startEpoch}"
                    val isFollowed = NotificationPrefsManager.matchesFollowRule(slot.title, followedShowKeys)
                    val isManual = manualSlotKeys.contains(slotKey)

                    if (isFollowed) {
                        addCandidate(
                            channelId = bundle.channelId,
                            channelName = bundle.channelName,
                            title = slot.title,
                            startEpoch = slot.startEpoch,
                            endEpoch = slot.endEpoch,
                            startTimeStr = slot.startTimeStr,
                            tag = "Followed",
                            reason = slot.description.ifBlank { "Followed show airing on ${bundle.channelName}" }
                        )
                    } else if (isManual) {
                        addCandidate(
                            channelId = bundle.channelId,
                            channelName = bundle.channelName,
                            title = slot.title,
                            startEpoch = slot.startEpoch,
                            endEpoch = slot.endEpoch,
                            startTimeStr = slot.startTimeStr,
                            tag = "Reminder",
                            reason = slot.description.ifBlank { "Scheduled reminder on ${bundle.channelName}" }
                        )
                    }
                }
            }
        }

        return merged.values
            .map { entry ->
                val rawCode = "${entry.channelId}_${entry.startEpoch}".hashCode()
                val reqCode = if (rawCode == Int.MIN_VALUE) 1 else kotlin.math.abs(rawCode)
                ScheduledShowAlarm(
                    requestCode = reqCode,
                    channelId = entry.channelId,
                    channelName = entry.channelName,
                    title = entry.title,
                    startEpoch = entry.startEpoch,
                    endEpoch = entry.endEpoch,
                    triggerAtMs = entry.startEpoch - LEAD_TIME_MS,
                    startTimeStr = entry.startTimeStr,
                    badgeSummary = entry.tags.joinToString(" · "),
                    reason = entry.reason
                )
            }
            .sortedBy { it.triggerAtMs }
    }
}
