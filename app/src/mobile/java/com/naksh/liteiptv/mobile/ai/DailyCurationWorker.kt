package com.naksh.liteiptv.mobile.ai

import android.content.Context
import android.util.Log
import androidx.work.CoroutineWorker
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.naksh.liteiptv.data.FavoritesManager
import com.naksh.liteiptv.data.NetworkConfig
import com.naksh.liteiptv.mobile.dvr.ScheduledRecordStore
import com.naksh.liteiptv.mobile.notify.NotificationPrefsManager
import com.naksh.liteiptv.mobile.notify.ShowNotificationScheduler
import kotlinx.coroutines.sync.Mutex

/**
 * Single-flight foreground coordinator:
 * 1) Fetches fresh 24h region-matched EPG snapshot (independent of AI toggle!)
 * 2) Syncs Follow Auto-Record rules & 5-min reminders
 * 3) Runs 1x/day mindful Gemini curation with user's local Favorites/Follows/Dismissals
 */
object DailyCurationOrchestrator {
    private const val TAG = "DailyCuration"
    private val runMutex = Mutex()

    suspend fun refreshEpgAndSchedulesOnly(context: Context): List<ChannelEpgBundle> {
        val appCtx = context.applicationContext
        val bundles = DailyEpgCollector(appCtx).collectAllChannels24h()
        if (bundles.isNotEmpty()) {
            RecommendationStore(appCtx).saveEpgSnapshot(bundles)
            ScheduledRecordStore(appCtx).syncFollowAutoRecords(bundles)
        }
        ShowNotificationScheduler.rescheduleAllForToday(appCtx)
        return bundles
    }

    suspend fun runOnce(context: Context, forceAiRequest: Boolean = false): GeminiRecommendationEngine.CurationResult {
        if (!runMutex.tryLock()) {
            return GeminiRecommendationEngine.CurationResult.Failure("Curation already in progress")
        }
        try {
            val appCtx = context.applicationContext
            val bundles = refreshEpgAndSchedulesOnly(appCtx)
            val store = RecommendationStore(appCtx)

            val aiEnabled = NetworkConfig.isAiRecommendationsEnabled(appCtx)
            val apiKey = NetworkConfig.getGeminiApiKey(appCtx)
            if (!aiEnabled && !forceAiRequest) {
                return GeminiRecommendationEngine.CurationResult.Failure("AI curation is paused")
            }
            if (apiKey.isBlank()) {
                return GeminiRecommendationEngine.CurationResult.Failure("Add Gemini API key to personalize Today")
            }

            val notifyPrefs = NotificationPrefsManager(appCtx)
            val tasteProfile = GeminiRecommendationEngine.Companion.UserTasteProfile(
                favoriteChannelIds = FavoritesManager(appCtx).getFavoriteIds(),
                followedShowKeys = notifyPrefs.getFollowedShows(),
                dismissedShowKeys = NetworkConfig.getDismissedShowKeys(appCtx),
                windDownHourIst = NetworkConfig.getWindDownHour(appCtx)
            )

            val istDate = IstScheduleCalculator.currentIstDateString()
            val model = NetworkConfig.getGeminiModel(appCtx)
            val result = GeminiRecommendationEngine().curateDailyShows(
                apiKey = apiKey,
                preferredModel = model,
                channels = bundles,
                istDate = istDate,
                tasteProfile = tasteProfile
            )

            when (result) {
                is GeminiRecommendationEngine.CurationResult.Success -> {
                    store.saveCuration(result.curation)
                    val timeStr = IstScheduleCalculator.formatTimeIst(result.curation.generatedAtMs)
                    NetworkConfig.setLastAiSyncInfo(
                        appCtx,
                        istDate = istDate,
                        status = "Updated $timeStr IST · ${result.curation.dailyTop5.size} picks (${result.curation.modelUsed})"
                    )
                    ShowNotificationScheduler.rescheduleAllForToday(appCtx)
                    Log.i(TAG, "AI curation succeeded for $istDate (${result.curation.dailyTop5.size} top5)")
                }
                is GeminiRecommendationEngine.CurationResult.Failure -> {
                    Log.w(TAG, "AI curation failed: ${result.message}")
                }
            }
            return result
        } finally {
            runMutex.unlock()
        }
    }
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
