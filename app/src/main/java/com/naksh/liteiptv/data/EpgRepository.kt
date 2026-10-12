package com.naksh.liteiptv.data

import com.naksh.liteiptv.model.ChannelSchedule
import com.naksh.liteiptv.model.EpgProgram
import com.naksh.liteiptv.model.UpcomingShow
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.ConcurrentHashMap

class EpgRepository {

    // Thread-safe in-memory cache: jioId -> Pair(cacheTimestamp, ChannelSchedule)
    private val cache = ConcurrentHashMap<Int, Pair<Long, ChannelSchedule>>()

    companion object {
        private const val CACHE_TTL_MS = 15 * 60 * 1000L // 15 minutes TTL
        private const val DEFAULT_USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
        private const val JIO_EPG_BASE_URL = "https://jiotv.data.cdn.jio.com/apis/v1.3/getepg/get"
    }

    suspend fun getSchedule(jioId: Int): ChannelSchedule? = withContext(Dispatchers.IO) {
        val now = System.currentTimeMillis()
        val cached = cache[jioId]
        if (cached != null && (now - cached.first) < CACHE_TTL_MS) {
            return@withContext cached.second
        }

        val schedule = fetchFromJioCdn(jioId, now)
        if (schedule != null) {
            cache[jioId] = Pair(now, schedule)
        }
        return@withContext schedule
    }

    private fun fetchFromJioCdn(jioId: Int, now: Long): ChannelSchedule? {
        try {
            var epgArray = fetchEpgArray(jioId, offset = 0)

            // Timezone rollover check: if offset=0 is past its last show (IST past midnight), fetch offset=1
            if (epgArray.isNotEmpty()) {
                val lastItem = epgArray.last()
                val lastEndEpoch = lastItem.optLong("endEpoch", 0L)
                if (now > lastEndEpoch) {
                    val nextDayItems = fetchEpgArray(jioId, offset = 1)
                    epgArray = epgArray + nextDayItems
                }
            } else {
                epgArray = fetchEpgArray(jioId, offset = 1)
            }

            if (epgArray.isEmpty()) return null

            var currentShowObj: JSONObject? = null
            var nextShowObj: JSONObject? = null

            for (i in epgArray.indices) {
                val item = epgArray[i]
                val start = item.optLong("startEpoch", 0L)
                val end = item.optLong("endEpoch", 0L)

                if (now in start..end) {
                    currentShowObj = item
                    if (i + 1 < epgArray.size) {
                        nextShowObj = epgArray[i + 1]
                    }
                    break
                } else if (start > now && nextShowObj == null) {
                    nextShowObj = item
                }
            }

            val currentShow = currentShowObj?.let { obj ->
                val posterRaw = obj.optString("episodePoster").ifEmpty {
                    obj.optString("episodeThumbnail").ifEmpty {
                        obj.optString("showPoster")
                    }
                }
                val posterUrl = if (posterRaw.isNotBlank()) {
                    if (posterRaw.startsWith("http")) posterRaw
                    else {
                        val clean = posterRaw.trimStart('/')
                        if (clean.startsWith("shows/") || clean.startsWith("epgdata/")) {
                            "https://jiotv.data.cdn.jio.com/dare_images/$clean"
                        } else {
                            "https://jiotv.data.cdn.jio.com/dare_images/shows/$clean"
                        }
                    }
                } else null

                EpgProgram(
                    title = obj.optString("showname", "Live Broadcast"),
                    description = obj.optString("description").ifEmpty { obj.optString("episode_desc") }.ifEmpty { null },
                    startEpoch = obj.optLong("startEpoch", now),
                    endEpoch = obj.optLong("endEpoch", now + 3600000L),
                    posterUrl = posterUrl
                )
            }

            val nextShow = nextShowObj?.let { obj ->
                val startEpoch = obj.optLong("startEpoch", 0L)
                val timeStr = formatTimeIST(startEpoch)
                UpcomingShow(
                    title = obj.optString("showname", "Upcoming Show"),
                    description = obj.optString("description").ifEmpty { obj.optString("episode_desc") }.ifEmpty { null },
                    startEpoch = startEpoch,
                    startTimeStr = timeStr
                )
            }

            return ChannelSchedule(
                channelId = jioId,
                currentShow = currentShow,
                nextShow = nextShow
            )

        } catch (e: Exception) {
            e.printStackTrace()
            return null
        }
    }

    private fun fetchEpgArray(jioId: Int, offset: Int): List<JSONObject> {
        val list = mutableListOf<JSONObject>()
        try {
            val url = URL("$JIO_EPG_BASE_URL?offset=$offset&channel_id=$jioId")
            val conn = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 5000
                readTimeout = 5000
                setRequestProperty("User-Agent", DEFAULT_USER_AGENT)
            }

            if (conn.responseCode == 200) {
                val reader = BufferedReader(InputStreamReader(conn.inputStream))
                val jsonStr = reader.use { it.readText() }
                val root = JSONObject(jsonStr)
                val arr = root.optJSONArray("epg")
                if (arr != null) {
                    for (i in 0 until arr.length()) {
                        list.add(arr.getJSONObject(i))
                    }
                }
            }
            conn.disconnect()
        } catch (_: Exception) {}
        return list
    }

    private fun formatTimeIST(epoch: Long): String {
        if (epoch <= 0) return ""
        return try {
            val sdf = SimpleDateFormat("hh:mm a", Locale.ENGLISH).apply {
                timeZone = TimeZone.getTimeZone("Asia/Kolkata")
            }
            sdf.format(epoch).lowercase()
        } catch (_: Exception) {
            ""
        }
    }

    fun clearCache() {
        cache.clear()
    }
}
