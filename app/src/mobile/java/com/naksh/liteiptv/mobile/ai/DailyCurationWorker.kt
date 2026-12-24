package com.naksh.liteiptv.mobile.ai

import android.content.Context
import android.util.Log
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.naksh.liteiptv.data.NetworkConfig
import com.naksh.liteiptv.mobile.notify.ShowNotificationScheduler
import java.util.concurrent.TimeUnit

/**
 * Shared coordinator that executes the 1x/day 22-channel EPG fetch + Gemini curation +
 * 5-minute pre-show alarm scheduling. Invoked by [DailyCurationWorker] at 5:00 AM IST,
 * HomeActivity catch-up check, and Settings "Test & Curate Now".
 */
object DailyCurationOrchestrator {
    private const val TAG = "DailyCuration"

    suspend fun runOnce(context: Context, forceAiRequest: Boolean = false): GeminiRecommendationEngine.CurationResult {
        val appCtx = context.applicationContext
        val collector = DailyEpgCollector(appCtx)
        val bundles = collector.collectAllChannels24h()
        val store = RecommendationStore(appCtx)
        if (bundles.isNotEmpty()) {
            store.saveEpgSnapshot(bundles)
        }

        val aiEnabled = NetworkConfig.isAiRecommendationsEnabled(appCtx)
        val apiKey = NetworkConfig.getGeminiApiKey(appCtx)
        if (!aiEnabled && !forceAiRequest) {
            ShowNotificationScheduler.rescheduleAllForToday(appCtx)
            return GeminiRecommendationEngine.CurationResult.Failure("AI Recommendations paused")
        }
        if (apiKey.isBlank()) {
            ShowNotificationScheduler.rescheduleAllForToday(appCtx)
            return GeminiRecommendationEngine.CurationResult.Failure("Add Google AI Studio API key in Settings")
        }

        val istDate = IstScheduleCalculator.currentIstDateString()
        val model = NetworkConfig.getGeminiModel(appCtx)
        val result = GeminiRecommendationEngine().curateDailyShows(
            apiKey = apiKey,
            preferredModel = model,
            channels = bundles,
            istDate = istDate
        )

        when (result) {
            is GeminiRecommendationEngine.CurationResult.Success -> {
                store.saveCuration(result.curation)
                val timeStr = IstScheduleCalculator.formatTimeIst(result.curation.generatedAtMs)
                NetworkConfig.setLastAiSyncInfo(
                    appCtx,
                    istDate = istDate,
                    status = "Curated at $timeStr IST · ${result.curation.channelBestPicks.size} ch (${result.curation.modelUsed})"
                )
                ShowNotificationScheduler.rescheduleAllForToday(appCtx)
                Log.i(TAG, "AI curation succeeded for $istDate (${result.curation.dailyTop5.size} top5, ${result.curation.channelBestPicks.size} channels)")
            }
            is GeminiRecommendationEngine.CurationResult.Failure -> {
                ShowNotificationScheduler.rescheduleAllForToday(appCtx)
                Log.w(TAG, "AI curation failed: ${result.message}")
            }
        }
        return result
    }
}

/**
 * Foreground-only coordinator: no background boot/5AM auto-start wakeups.
 * Any previously scheduled WorkManager job is cancelled cleanly.
 */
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

        // Kept for binary/callsite compatibility: deliberately cancels background work
        // because daily curation now runs strictly on app open (device-only, zero auto-start).
        fun ensureScheduled(context: Context, @Suppress("UNUSED_PARAMETER") forceReplace: Boolean = false) {
            cancelScheduled(context)
        }
    }

    override suspend fun doWork(): Result {
        // Never execute unattended in background; cancel future retries cleanly.
        cancelScheduled(applicationContext)
        return Result.success()
    }
}
