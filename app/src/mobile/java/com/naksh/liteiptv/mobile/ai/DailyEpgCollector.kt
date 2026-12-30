package com.naksh.liteiptv.mobile.ai

import android.content.Context
import android.util.Log
import com.naksh.liteiptv.data.ChannelRepository
import com.naksh.liteiptv.data.EpgRepository
import com.naksh.liteiptv.data.NetworkConfig
import com.naksh.liteiptv.model.Channel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * Collects clean 24-hour EPG schedules across all curated channels (22 channels)
 * in a single lightweight pass for the 5:00 AM IST Gemini recommendation request
 * and Followed-Show alarm scheduling.
 */
class DailyEpgCollector(
    private val context: Context,
    private val epgRepository: EpgRepository = EpgRepository(context)
) {

    companion object {
        private const val TAG = "DailyEpgCollector"
        private const val RAW_LIVE_EPG_URL =
            "https://raw.githubusercontent.com/naksh-07/VibeTv/vibetv-mobile/dist/epg_live.json"
        private const val MAX_SLOTS_PER_CHANNEL = 24
        private const val HORIZON_MS = 24 * 3600_000L
        private const val PAST_GRACE_MS = 15 * 60_000L

        /**
         * Strips multilingual ';' prefixes (e.g. Arabic/non-ASCII before English title)
         * and normalizes generic/empty titles.
         */
        fun sanitizeTitle(rawTitle: String?): String {
            val raw = rawTitle?.trim().orEmpty()
            if (raw.isEmpty()) return "Live Broadcast"
            val parts = raw.split(";").map { it.trim() }.filter { it.isNotEmpty() }
            for (part in parts) {
                if (part.all { it.code < 128 }) {
                    return part
                }
            }
            val ascii = parts.firstOrNull().orEmpty().replace(Regex("[^\\x20-\\x7E]+"), " ").trim(' ', ';', ':', '-')
            return ascii.ifBlank { "Live Broadcast" }
        }

        fun isPlaceholderTitle(title: String): Boolean {
            val low = title.trim().lowercase()
            return low.isBlank() ||
                low == "live broadcast" ||
                low == "to be announced" ||
                low == "tba" ||
                low == "upcoming broadcast" ||
                low == "upcoming program"
        }
    }

    suspend fun collectAllChannels24h(
        channelsInput: List<Channel>? = null,
        nowMs: Long = System.currentTimeMillis()
    ): List<ChannelEpgBundle> = withContext(Dispatchers.IO) {
        epgRepository.init(context)
        val channels = channelsInput ?: ChannelRepository(context).loadChannels()
        if (channels.isEmpty()) return@withContext emptyList()

        val liveMap = fetchWorkerCatalogueEpgMap().ifEmpty { fetchGitHubLiveEpgMap() }
        val windowStart = nowMs - PAST_GRACE_MS
        val windowEnd = nowMs + HORIZON_MS

        val bundles = mutableListOf<ChannelEpgBundle>()
        for (ch in channels) {
            val rawSlots = mutableListOf<EpgSlotCandidate>()
            val jsonSlots = liveMap[ch.id]

            if (jsonSlots != null && jsonSlots.isNotEmpty()) {
                var slotIdx = 1
                for (entry in jsonSlots) {
                    if (entry.endEpoch <= windowStart || entry.startEpoch > windowEnd) continue
                    val clean = sanitizeTitle(entry.title)
                    if (isPlaceholderTitle(clean)) continue
                    rawSlots.add(
                        EpgSlotCandidate(
                            slotId = slotIdx++,
                            channelId = ch.id,
                            channelName = ch.name,
                            title = clean,
                            description = entry.description.take(120),
                            startEpoch = entry.startEpoch,
                            endEpoch = entry.endEpoch,
                            startTimeStr = IstScheduleCalculator.formatTimeIst(entry.startEpoch)
                        )
                    )
                    if (rawSlots.size >= MAX_SLOTS_PER_CHANNEL) break
                }
            }

            // Only fall back to live JioTV CDN (#506) — never feed fake synthetic mock lineups to Gemini
            if (rawSlots.isEmpty() && com.naksh.liteiptv.data.EpgRepository.JIO_CHANNEL_MAP.containsKey(ch.id)) {
                val cat = epgRepository.getChannelCatalogue(ch.id, ch.name, ch.category)
                if (cat != null) {
                    var slotIdx = 1
                    for (show in cat.shows) {
                        if (show.endEpoch <= windowStart || show.startEpoch > windowEnd) continue
                        val clean = sanitizeTitle(show.title)
                        if (isPlaceholderTitle(clean)) continue
                        rawSlots.add(
                            EpgSlotCandidate(
                                slotId = slotIdx++,
                                channelId = ch.id,
                                channelName = ch.name,
                                title = clean,
                                description = show.description.orEmpty().take(120),
                                startEpoch = show.startEpoch,
                                endEpoch = show.endEpoch,
                                startTimeStr = IstScheduleCalculator.formatTimeIst(show.startEpoch)
                            )
                        )
                        if (rawSlots.size >= MAX_SLOTS_PER_CHANNEL) break
                    }
                }
            }

            bundles.add(
                ChannelEpgBundle(
                    channelId = ch.id,
                    channelName = ch.name,
                    category = ch.category,
                    language = ch.target_lang ?: ch.language ?: "English",
                    slots = rawSlots
                )
            )
        }
        bundles
    }

    private data class RawSlot(val title: String, val description: String, val startEpoch: Long, val endEpoch: Long)

    /**
     * Primary Worker-first source: fetches 24h schedules from `/v1/epg/catalogue`.
     * Returns empty map on failure so caller can fall back to raw GitHub `epg_live.json`.
     */
    private fun fetchWorkerCatalogueEpgMap(): Map<Int, List<RawSlot>> {
        val result = mutableMapOf<Int, List<RawSlot>>()
        var conn: HttpURLConnection? = null
        try {
            val base = NetworkConfig.getWorkerBaseUrl(context).trimEnd('/')
            val url = URL("$base/v1/epg/catalogue")
            conn = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 8000
                readTimeout = 8000
                setRequestProperty("User-Agent", NetworkConfig.USER_AGENT)
                setRequestProperty("Accept", "application/json")
            }
            if (conn.responseCode == 200) {
                val body = com.naksh.liteiptv.player.timeshift.HlsManifestUtils.stripBom(
                    conn.inputStream.bufferedReader().use { it.readText() }
                )
                val root = JSONObject(body)
                val catalogues = root.optJSONObject("catalogues") ?: return emptyMap()
                val keys = catalogues.keys()
                while (keys.hasNext()) {
                    val key = keys.next()
                    val cid = key.toIntOrNull() ?: continue
                    val catObj = catalogues.optJSONObject(key) ?: continue
                    val arr = catObj.optJSONArray("shows") ?: continue
                    val list = mutableListOf<RawSlot>()
                    for (i in 0 until arr.length()) {
                        val obj = arr.optJSONObject(i) ?: continue
                        val s = obj.optLong("start", 0L)
                        val e = obj.optLong("end", 0L)
                        if (s > 0L && e > s) {
                            list.add(
                                RawSlot(
                                    title = obj.optString("title", ""),
                                    description = obj.optString("desc", ""),
                                    startEpoch = s,
                                    endEpoch = e
                                )
                            )
                        }
                    }
                    list.sortBy { it.startEpoch }
                    if (list.isNotEmpty()) {
                        result[cid] = list
                    }
                }
            }
        } catch (e: Exception) {
            Log.w(TAG, "Worker /v1/epg/catalogue fetch skipped: ${e.message}")
        } finally {
            conn?.disconnect()
        }
        return result
    }

    private fun fetchGitHubLiveEpgMap(): Map<Int, List<RawSlot>> {
        val result = mutableMapOf<Int, List<RawSlot>>()
        var conn: HttpURLConnection? = null
        try {
            val url = URL(RAW_LIVE_EPG_URL)
            conn = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 8000
                readTimeout = 8000
                setRequestProperty("User-Agent", NetworkConfig.USER_AGENT)
                setRequestProperty("Accept", "application/json")
            }
            if (conn.responseCode == 200) {
                val body = com.naksh.liteiptv.player.timeshift.HlsManifestUtils.stripBom(
                    conn.inputStream.bufferedReader().use { it.readText() }
                )
                val root = JSONObject(body)
                val channelsObj = root.optJSONObject("channels") ?: return emptyMap()
                val keys = channelsObj.keys()
                while (keys.hasNext()) {
                    val key = keys.next()
                    val cid = key.toIntOrNull() ?: continue
                    val arr = channelsObj.optJSONArray(key) ?: continue
                    val list = mutableListOf<RawSlot>()
                    for (i in 0 until arr.length()) {
                        val obj = arr.optJSONObject(i) ?: continue
                        val s = obj.optLong("start", 0L)
                        val e = obj.optLong("end", 0L)
                        if (s > 0L && e > s) {
                            list.add(
                                RawSlot(
                                    title = obj.optString("title", ""),
                                    description = obj.optString("desc", ""),
                                    startEpoch = s,
                                    endEpoch = e
                                )
                            )
                        }
                    }
                    list.sortBy { it.startEpoch }
                    if (list.isNotEmpty()) {
                        result[cid] = list
                    }
                }
            }
        } catch (e: Exception) {
            Log.w(TAG, "GitHub epg_live.json fetch skipped: ${e.message}")
        } finally {
            conn?.disconnect()
        }
        return result
    }
}
