package com.naksh.liteiptv.data.model

/**
 * Represents a single broadcast program on a channel with start/end epoch milliseconds
 * and calculated real-time progress.
 */
data class EpgShow(
    val title: String,
    val startEpoch: Long,
    val endEpoch: Long,
    val progress: Int = 0,
    val description: String? = null,
    val posterUrl: String? = null
) {
    /**
     * Remaining time for this program in whole minutes.
     */
    val endsInMinutes: Long
        get() {
            val diff = endEpoch - System.currentTimeMillis()
            return if (diff > 0) diff / 60000 else 0
        }

    /**
     * Mathematically calculates progress percentage (0 - 100) based on current epoch time:
     * ((now - start) * 100 / (end - start))
     */
    fun calculateProgress(now: Long = System.currentTimeMillis()): Int {
        if (now < startEpoch) return 0
        if (now >= endEpoch) return 100
        val total = endEpoch - startEpoch
        return if (total > 0) {
            (((now - startEpoch) * 100) / total).toInt().coerceIn(0, 100)
        } else 0
    }
}

/**
 * Client-side schedule model holding the current live show and upcoming next show
 * for a specific channel.
 */
data class ChannelSchedule(
    val channelId: Int,
    val current: EpgShow?,
    val next: EpgShow?
)
