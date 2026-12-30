package com.naksh.liteiptv.mobile.ai

import android.content.Context
import android.util.Log
import androidx.work.CoroutineWorker
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.naksh.liteiptv.data.NetworkConfig
import com.naksh.liteiptv.mobile.dvr.ScheduledRecordStore
import com.naksh.liteiptv.mobile.notify.ShowNotificationScheduler
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * Single-flight coordinator for Cloudflare-powered daily picks and local 24h EPG snapshot:
 * 1) Fetches curated Daily Top 5 from Cloudflare Worker (`/v1/epg/highlights`) — zero client API keys
 * 2) Refreshes 24h region-matched EPG snapshot for Follow Auto-Record & 5-min reminders
 */
object DailyCurationOrchestrator {
    private const val TAG = "DailyCuration"
    private const val HIGHLIGHTS_TIMEOUT_MS = 8000
    private val epgMutex = Mutex()
    private val highlightsMutex = Mutex()

    suspend fun refreshEpgAndSchedulesOnly(context: Context): List<ChannelEpgBundle> {
        if (!epgMutex.tryLock()) return emptyList()
        try {
            val appCtx = context.applicationContext
            val bundles = DailyEpgCollector(appCtx).collectAllChannels24h()
            if (bundles.isNotEmpty()) {
                RecommendationStore(appCtx).saveEpgSnapshot(bundles)
                ScheduledRecordStore(appCtx).syncFollowAutoRecords(bundles)
            }
            ShowNotificationScheduler.rescheduleAllForToday(appCtx)
            return bundles
        } finally {
            epgMutex.unlock()
        }
    }

    /**
     * Fetches the daily picks from Cloudflare Worker (`/v1/epg/highlights`), caches them locally
     * in [RecommendationStore] so Today, EPG Guide badges, and 5-min alerts stay synced offline.
     */
    suspend fun syncCloudflareHighlights(
        context: Context,
        nowMs: Long = System.currentTimeMillis()
    ): DailyAiCuration? {
        if (!highlightsMutex.tryLock()) return null
        try {
            val appCtx = context.applicationContext
            val body = withContext(Dispatchers.IO) {
                fetchHighlightsBody(NetworkConfig.getWorkerBaseUrl(appCtx))
            } ?: return null

            val curation = parseCloudflareHighlights(body, nowMs) ?: return null
            // Preserve previously cached valid curation if the Worker returned empty/expired picks
            if (curation.dailyTop5.isEmpty()) {
                Log.w(TAG, "Cloudflare highlights returned 0 active picks; keeping existing cache")
                return RecommendationStore(appCtx).loadCuration()
            }
            RecommendationStore(appCtx).saveCuration(curation)
            val timeStr = IstScheduleCalculator.formatTimeIst(curation.generatedAtMs)
            val count = curation.dailyTop5.size
            val statusLabel = if (count > 0) {
                "Cloudflare Edge · $count pick${if (count == 1) "" else "s"} · $timeStr"
            } else {
                "Cloudflare Edge · synced $timeStr"
            }
            NetworkConfig.setLastAiSyncInfo(appCtx, curation.istDate, statusLabel)
            ShowNotificationScheduler.rescheduleAllForToday(appCtx, nowMs)
            Log.i(TAG, "Cloudflare highlights synced: $count picks (${curation.sourceLabel()})")
            return curation
        } catch (e: Exception) {
            Log.w(TAG, "Cloudflare highlights sync failed: ${e.message}")
            return null
        } finally {
            highlightsMutex.unlock()
        }
    }

    private fun fetchHighlightsBody(workerBaseUrl: String): String? {
        val url = URL("${workerBaseUrl.trimEnd('/')}/v1/epg/highlights")
        val conn = (url.openConnection() as HttpURLConnection).apply {
            connectTimeout = HIGHLIGHTS_TIMEOUT_MS
            readTimeout = HIGHLIGHTS_TIMEOUT_MS
            setRequestProperty("User-Agent", NetworkConfig.USER_AGENT)
        }
        return try {
            if (conn.responseCode == HttpURLConnection.HTTP_OK) {
                conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
            } else {
                Log.w(TAG, "Cloudflare highlights HTTP ${conn.responseCode}")
                null
            }
        } finally {
            conn.disconnect()
        }
    }

    /**
     * Parses Cloudflare `/v1/epg/highlights` JSON into [DailyAiCuration].
     * Filters out shows that have already ended so the Today tab stays actionable.
     */
    internal fun parseCloudflareHighlights(
        rawJson: String,
        nowMs: Long = System.currentTimeMillis()
    ): DailyAiCuration? {
        val root = try {
            JSONObject(rawJson)
        } catch (_: Exception) {
            return null
        }
        val arr = root.optJSONArray("daily_top_5") ?: return null
        val generatedAt = root.optLong("generated_at", nowMs).takeIf { it > 0L } ?: nowMs
        val istDate = root.optString("ist_date", "").trim()
            .ifBlank { IstScheduleCalculator.currentIstDateString(generatedAt) }
        val rawSource = root.optString("source", "").trim().lowercase()
        val sourceTag = when {
            rawSource.startsWith("cloudflare") -> rawSource
            rawSource.isNotBlank() -> "cloudflare-$rawSource"
            else -> "cloudflare-edge"
        }

        val picks = mutableListOf<AiTopPick>()
        val seenSlots = mutableSetOf<String>()
        val seenTitles = mutableSetOf<String>()
        for (i in 0 until arr.length()) {
            val item = arr.optJSONObject(i) ?: continue
            val end = item.optLong("end", 0L)
            if (end in 1L..nowMs) continue
            val title = DailyEpgCollector.sanitizeTitle(item.optString("title", ""))
            if (title.isBlank() || title.equals("Live Broadcast", ignoreCase = true)) continue
            val channelId = item.optInt("channel_id", 0)
            val start = item.optLong("start", 0L)
            val slotKey = if (start > 0L) "${channelId}_$start" else ""
            val titleKey = "${channelId}_${title.lowercase()}"
            if ((slotKey.isNotEmpty() && !seenSlots.add(slotKey)) || !seenTitles.add(titleKey)) {
                continue
            }
            val startStr = item.optString("start_time_str", "").trim().ifBlank {
                if (start > 0L) IstScheduleCalculator.formatTimeIst(start) else ""
            }
            val channelName = item.optString("channel_name", "VibeTV").trim().ifBlank { "VibeTV" }
            val reason = item.optString("reason", "").trim()
            val badge = if (rawSource.contains("gemini")) "Curated" else "Pick"

            picks.add(
                AiTopPick(
                    rank = picks.size + 1,
                    channelId = channelId,
                    channelName = channelName,
                    title = title,
                    startEpoch = start,
                    endEpoch = end,
                    startTimeStr = startStr,
                    reason = reason,
                    badge = badge
                )
            )
        }

        return DailyAiCuration(
            istDate = istDate,
            generatedAtMs = generatedAt,
            modelUsed = sourceTag,
            dailyTop5 = picks,
            channelBestPicks = emptyMap()
        )
    }

    private fun DailyAiCuration.sourceLabel(): String = modelUsed
}

class DailyCurationWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    companion object {
        private const val UNIQUE_WORK_NAME = "vibetv_daily_5am_ist_curation"

        fun cancelScheduled(context: Context) {
            runCatching {
                WorkManager.getInstance(context.applicationContext).cancelUniqueWork(UNIQUE_WORK_NAME)
            }
        }

        fun ensureScheduled(context: Context, @Suppress("UNUSED_PARAMETER") forceReplace: Boolean = false) {
            cancelScheduled(context)
        }
    }

    override suspend fun doWork(): Result {
        cancelScheduled(applicationContext)
        return Result.success()
    }
}
