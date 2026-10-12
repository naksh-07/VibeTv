package com.naksh.liteiptv.model

data class EpgProgram(
    val title: String,
    val description: String? = null,
    val startEpoch: Long,
    val endEpoch: Long,
    val posterUrl: String? = null
) {
    val progressPercent: Int
        get() {
            val now = System.currentTimeMillis()
            if (now < startEpoch) return 0
            if (now > endEpoch) return 100
            val total = endEpoch - startEpoch
            return if (total > 0) (((now - startEpoch) * 100) / total).toInt() else 0
        }

    val endsInMinutes: Long
        get() {
            val diff = endEpoch - System.currentTimeMillis()
            return if (diff > 0) diff / 60000 else 0
        }
}

data class UpcomingShow(
    val title: String,
    val description: String? = null,
    val startEpoch: Long,
    val startTimeStr: String
)

data class ChannelSchedule(
    val channelId: Int,
    val currentShow: EpgProgram?,
    val nextShow: UpcomingShow?
)
