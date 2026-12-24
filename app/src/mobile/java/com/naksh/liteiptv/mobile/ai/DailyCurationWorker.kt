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
 * Self-rescheduling WorkManager worker anchored to 05:00:00 AM IST daily.
 */
class DailyCurationWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    companion object {
        private const val UNIQUE_WORK_NAME = "vibetv_daily_5am_ist_curation"

        fun ensureScheduled(context: Context, forceReplace: Boolean = false) {
            val delayMs = IstScheduleCalculator.millisUntilNext5AmIst()
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()

            val request = OneTimeWorkRequestBuilder<DailyCurationWorker>()
                .setInitialDelay(delayMs, TimeUnit.MILLISECONDS)
                .setConstraints(constraints)
                .build()

            WorkManager.getInstance(context.applicationContext).enqueueUniqueWork(
                UNIQUE_WORK_NAME,
                if (forceReplace) ExistingWorkPolicy.REPLACE else ExistingWorkPolicy.KEEP,
                request
            )
        }
    }

    override suspend fun doWork(): Result {
        val outcome = DailyCurationOrchestrator.runOnce(applicationContext, forceAiRequest = false)
        val shouldRetry = outcome is GeminiRecommendationEngine.CurationResult.Failure &&
            NetworkConfig.isAiRecommendationsEnabled(applicationContext) &&
            NetworkConfig.getGeminiApiKey(applicationContext).isNotBlank() &&
            runAttemptCount < 2

        if (shouldRetry) {
            return Result.retry()
        }
        // Only schedule tomorrow's 5:00 AM IST run after this run finishes without retrying
        ensureScheduled(applicationContext, forceReplace = true)
        return Result.success()
    }
}
