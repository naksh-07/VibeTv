package com.naksh.liteiptv.data

import android.content.Context
import android.util.Log
import com.naksh.liteiptv.data.epg.ChannelEpgRecord
import com.naksh.liteiptv.data.epg.EpgDatabaseHelper
import com.naksh.liteiptv.data.model.ChannelSchedule
import com.naksh.liteiptv.data.model.EpgCatalogueShow
import com.naksh.liteiptv.data.model.EpgChannelCatalogue
import com.naksh.liteiptv.data.model.EpgShow
import com.naksh.liteiptv.model.ChannelSchedule as LegacyChannelSchedule
import com.naksh.liteiptv.model.EpgProgram as LegacyEpgProgram
import com.naksh.liteiptv.model.UpcomingShow as LegacyUpcomingShow
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.ConcurrentHashMap

/**
 * Production-grade EPG Repository for VibeTV Mobile.
 *
 * Implements:
 * 1. Remote sync from Cloudflare Worker endpoint (`/v1/epg/now-next`)
 * 2. SQLite local caching via [EpgDatabaseHelper]
 * 3. Thread-safe in-memory cache for ultra-fast access
 * 4. Zero-network mathematical real-time progress interpolation: ((now - start) * 100 / (end - start))
 * 5. Offline fallback handling with local asset or dynamic linear mock schedules
 * 6. Backward-compatibility bridge for legacy callers
 */
class EpgRepository(context: Context? = null) {

    private var dbHelper: EpgDatabaseHelper? = context?.let { EpgDatabaseHelper.getInstance(it) }
    private var appContext: Context? = context?.applicationContext

    // Thread-safe in-memory cache: channelId -> ChannelSchedule
    private val memoryCache = ConcurrentHashMap<Int, ChannelSchedule>()

    // Thread-safe legacy cache: jioId -> Pair(timestamp, LegacyChannelSchedule)
    private val legacyCache = ConcurrentHashMap<Int, Pair<Long, LegacyChannelSchedule>>()

    // Thread-safe catalogue cache: channelId -> Pair(timestamp, EpgChannelCatalogue)
    private val catalogueCache = ConcurrentHashMap<Int, Pair<Long, EpgChannelCatalogue>>()

    companion object {
        private const val TAG = "EpgRepository"
        private const val EPG_NOW_NEXT_URL = "https://vibetv-backend.riyasaksena502.workers.dev/v1/epg/now-next"
        private const val EPG_CATALOGUE_URL = "https://vibetv-backend.riyasaksena502.workers.dev/v1/epg/catalogue"
        private const val JIO_EPG_BASE_URL = "https://jiotv.data.cdn.jio.com/apis/v1.3/getepg/get"
        private const val DEFAULT_USER_AGENT = "Mozilla/5.0 (Linux; Android 15; VibeTV Mobile) AppleWebKit/537.36"
        private const val NETWORK_TIMEOUT_MS = 3500
        private const val CACHE_TTL_MS = 15 * 60 * 1000L // 15 minutes

        val JIO_CHANNEL_MAP = mapOf(
            127 to 1332, // Nat Geo Wild HD
            125 to 1335, // National Geographic HD
            1503 to 286, // Animal Planet HD
            844 to 463,  // Discovery HD
            279 to 568,  // Discovery Science
            121 to 146,  // History TV18 HD
            480 to 821,  // Sony BBC Earth HD
            506 to 164,  // Travelxp HD
            158 to 561,  // Food Food
            505 to 560   // GOOD TiMES
        )
    }

    /**
     * Initializes database helper if instantiated without context.
     */
    fun init(context: Context) {
        if (dbHelper == null) {
            appContext = context.applicationContext
            dbHelper = EpgDatabaseHelper.getInstance(context)
        }
    }

    /**
     * Syncs Now/Next EPG from the Cloudflare edge worker endpoint.
     * Persists into SQLite via atomic batch upsert and warms memory cache.
     * Falls back to local SQLite cache, local asset, or dynamic mock if offline.
     */
    suspend fun syncNowNextEpg(): Boolean = withContext(Dispatchers.IO) {
        var remoteSuccess = false
        val recordsToUpsert = mutableListOf<ChannelEpgRecord>()
        val now = System.currentTimeMillis()

        var conn: HttpURLConnection? = null
        try {
            val workerBase = NetworkConfig.getWorkerBaseUrl(appContext)
            val apiKey = NetworkConfig.getWorkerApiKey(appContext)
            val url = URL("$workerBase/v1/epg/now-next")
            conn = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = NETWORK_TIMEOUT_MS
                readTimeout = NETWORK_TIMEOUT_MS
                setRequestProperty("User-Agent", DEFAULT_USER_AGENT)
                setRequestProperty("Accept", "application/json")
                if (apiKey.isNotBlank()) {
                    setRequestProperty("X-Vibe-Key", apiKey)
                }
            }

            if (conn.responseCode == 200) {
                val responseBody = conn.inputStream.bufferedReader().use { it.readText() }
                val root = JSONObject(responseBody)

                val channelsObj = root.optJSONObject("channels")
                val channelsArr = root.optJSONArray("channels")

                if (channelsObj != null) {
                    val keys = channelsObj.keys()
                    while (keys.hasNext()) {
                        val key = keys.next()
                        val chJson = channelsObj.optJSONObject(key) ?: continue
                        val record = parseChannelRecord(chJson, key.toIntOrNull() ?: 0, now)
                        if (record != null) {
                            recordsToUpsert.add(record)
                        }
                    }
                } else if (channelsArr != null) {
                    for (i in 0 until channelsArr.length()) {
                        val chJson = channelsArr.optJSONObject(i) ?: continue
                        val record = parseChannelRecord(chJson, chJson.optInt("channel_id", 0), now)
                        if (record != null) {
                            recordsToUpsert.add(record)
                        }
                    }
                }

                if (recordsToUpsert.isNotEmpty()) {
                    dbHelper?.upsertBatch(recordsToUpsert)
                    for (record in recordsToUpsert) {
                        memoryCache[record.channelId] = recordToSchedule(record, now)
                    }
                    remoteSuccess = true
                    Log.i(TAG, "Successfully synced ${recordsToUpsert.size} channel EPGs from edge worker")
                }
            } else {
                Log.w(TAG, "Edge EPG endpoint returned HTTP ${conn?.responseCode}")
            }
        } catch (e: Exception) {
            Log.w(TAG, "Failed to fetch remote EPG: ${e.message}")
        } finally {
            conn?.disconnect()
        }

        // Direct-from-Device JioTV Live Sync:
        // Indian broadcast channels query authentic live schedules directly from Jio CDN
        try {
            val jioRecords = syncJioCdnChannels(now)
            if (jioRecords.isNotEmpty()) {
                dbHelper?.upsertBatch(jioRecords)
                for (record in jioRecords) {
                    memoryCache[record.channelId] = recordToSchedule(record, now)
                }
                remoteSuccess = true
                Log.i(TAG, "Successfully synced ${jioRecords.size} authentic schedules directly from Jio CDN")
            }
        } catch (e: Exception) {
            Log.w(TAG, "Direct Jio sync warning: ${e.message}")
        }

        if (remoteSuccess) {
            return@withContext true
        }

        // --- Offline Fallback Strategy ---
        // 1. Try reading from SQLite cache first
        val localRecords = dbHelper?.getAllSchedules() ?: emptyList()
        if (localRecords.isNotEmpty()) {
            for (record in localRecords) {
                memoryCache[record.channelId] = recordToSchedule(record, now)
            }
            Log.i(TAG, "Hydrated memory cache with ${localRecords.size} schedules from SQLite")
            return@withContext true
        }

        // 2. Try loading bundled fallback asset epg_now_next.json
        val assetParsed = loadFromAssetFallback(now)
        if (assetParsed.isNotEmpty()) {
            dbHelper?.upsertBatch(assetParsed)
            for (record in assetParsed) {
                memoryCache[record.channelId] = recordToSchedule(record, now)
            }
            Log.i(TAG, "Loaded and cached ${assetParsed.size} schedules from asset fallback")
            return@withContext true
        }

        // 3. Dynamic linear mock schedule generation aligned to current hour/half-hour
        val generated = generateDynamicLinearMockSchedules(now)
        if (generated.isNotEmpty()) {
            dbHelper?.upsertBatch(generated)
            for (record in generated) {
                memoryCache[record.channelId] = recordToSchedule(record, now)
            }
            Log.i(TAG, "Generated ${generated.size} dynamic linear schedules for offline mode")
            return@withContext true
        }

        return@withContext false
    }

    /**
     * Retrieves channel schedule and computes real-time mathematical progress:
     * progress = ((now - start) * 100 / (end - start))
     */
    fun getScheduleForChannel(channelId: Int): ChannelSchedule? {
        val now = System.currentTimeMillis()

        // 1. Check memory cache or SQLite
        var schedule = memoryCache[channelId]
        if (schedule == null) {
            val record = dbHelper?.getSchedule(channelId)
            if (record != null) {
                schedule = recordToSchedule(record, now)
                memoryCache[channelId] = schedule
            }
        }

        if (schedule == null) {
            return null
        }

        // 2. Offline rollover handling & Mathematical Progress computation
        var current = schedule.current
        var next = schedule.next

        // Rollover: if current show has passed and next show is now active
        if (current != null && now >= current.endEpoch) {
            if (next != null && now < next.endEpoch) {
                current = next
                next = EpgShow(
                    title = "Upcoming Broadcast",
                    startEpoch = current.endEpoch,
                    endEpoch = current.endEpoch + (30 * 60 * 1000L),
                    progress = 0
                )
            }
        }

        val currentWithLiveProgress = current?.let { show ->
            val total = show.endEpoch - show.startEpoch
            val progressPercent = if (total > 0) {
                (((now - show.startEpoch) * 100) / total).toInt().coerceIn(0, 100)
            } else 0
            show.copy(progress = progressPercent)
        }

        val updated = ChannelSchedule(
            channelId = channelId,
            current = currentWithLiveProgress,
            next = next
        )
        memoryCache[channelId] = updated
        return updated
    }

    /**
     * Direct-from-Device Live Schedule Fetcher:
     * Queries JioTV CDN directly for authentic, on-screen broadcast schedule matching TV with 100% precision.
     */
    suspend fun fetchLiveChannelSchedule(channelId: Int, jioId: Int? = null): ChannelSchedule? = withContext(Dispatchers.IO) {
        val effectiveJioId = jioId ?: JIO_CHANNEL_MAP[channelId] ?: return@withContext null
        val now = System.currentTimeMillis()
        val legacy = fetchFromJioCdn(effectiveJioId, now) ?: return@withContext null

        val currentShow = legacy.currentShow
        val nextShow = legacy.nextShow

        val currentTotal = (currentShow?.endEpoch ?: 0L) - (currentShow?.startEpoch ?: 0L)
        val progress = if (currentTotal > 0 && currentShow != null) {
            (((now - currentShow.startEpoch) * 100) / currentTotal).toInt().coerceIn(0, 100)
        } else 0

        val schedule = ChannelSchedule(
            channelId = channelId,
            current = currentShow?.let {
                EpgShow(
                    title = it.title,
                    startEpoch = it.startEpoch,
                    endEpoch = it.endEpoch,
                    progress = progress,
                    description = it.description,
                    posterUrl = it.posterUrl
                )
            },
            next = nextShow?.let {
                EpgShow(
                    title = it.title,
                    startEpoch = it.startEpoch,
                    endEpoch = it.startEpoch + 30 * 60 * 1000L,
                    progress = 0,
                    description = it.description
                )
            }
        )

        memoryCache[channelId] = schedule
        if (currentShow != null) {
            val record = ChannelEpgRecord(
                channelId = channelId,
                currentTitle = currentShow.title,
                currentStart = currentShow.startEpoch,
                currentEnd = currentShow.endEpoch,
                nextTitle = nextShow?.title,
                nextStart = nextShow?.startEpoch ?: currentShow.endEpoch,
                nextEnd = (nextShow?.startEpoch ?: currentShow.endEpoch) + 30 * 60 * 1000L,
                updatedAt = now
            )
            dbHelper?.upsertBatch(listOf(record))
        }
        schedule
    }

    private fun syncJioCdnChannels(now: Long): List<ChannelEpgRecord> {
        val records = mutableListOf<ChannelEpgRecord>()
        for ((channelId, jioId) in JIO_CHANNEL_MAP) {
            try {
                val legacy = fetchFromJioCdn(jioId, now) ?: continue
                val cur = legacy.currentShow
                val nxt = legacy.nextShow
                if (cur != null) {
                    records.add(
                        ChannelEpgRecord(
                            channelId = channelId,
                            currentTitle = cur.title,
                            currentStart = cur.startEpoch,
                            currentEnd = cur.endEpoch,
                            nextTitle = nxt?.title,
                            nextStart = nxt?.startEpoch ?: cur.endEpoch,
                            nextEnd = (nxt?.startEpoch ?: cur.endEpoch) + 30 * 60 * 1000L,
                            updatedAt = now
                        )
                    )
                }
            } catch (_: Exception) {}
        }
        return records
    }

    /**
     * Backward-compatible schedule fetcher for legacy callers (MobilePlayerActivity).
     */
    suspend fun getSchedule(jioId: Int): LegacyChannelSchedule? = withContext(Dispatchers.IO) {
        val now = System.currentTimeMillis()

        // First check modern EPG engine
        val modernSchedule = getScheduleForChannel(jioId)
        if (modernSchedule != null) {
            return@withContext LegacyChannelSchedule(
                channelId = jioId,
                currentShow = modernSchedule.current?.let {
                    LegacyEpgProgram(
                        title = it.title,
                        description = it.description,
                        startEpoch = it.startEpoch,
                        endEpoch = it.endEpoch,
                        posterUrl = it.posterUrl
                    )
                },
                nextShow = modernSchedule.next?.let {
                    LegacyUpcomingShow(
                        title = it.title,
                        description = it.description,
                        startEpoch = it.startEpoch,
                        startTimeStr = formatTimeIST(it.startEpoch)
                    )
                }
            )
        }

        // Fallback to legacy Jio CDN
        val cached = legacyCache[jioId]
        if (cached != null && (now - cached.first) < CACHE_TTL_MS) {
            return@withContext cached.second
        }

        val schedule = fetchFromJioCdn(jioId, now)
        if (schedule != null) {
            legacyCache[jioId] = Pair(now, schedule)
        }
        return@withContext schedule
    }

    private fun parseChannelRecord(json: JSONObject, fallbackId: Int, now: Long): ChannelEpgRecord? {
        val channelId = json.optInt("channel_id", fallbackId)
        if (channelId <= 0) return null

        val nowObj = json.optJSONObject("current") ?: json.optJSONObject("now")
        val nextObj = json.optJSONObject("next")

        val currentTitle = nowObj?.optString("title", "Live Broadcast")?.ifBlank { "Live Broadcast" }
        val currentStart = if (nowObj != null && nowObj.has("start")) {
            nowObj.optLong("start", now)
        } else {
            nowObj?.optLong("start_epoch", now) ?: now
        }
        val currentEnd = if (nowObj != null && nowObj.has("end")) {
            nowObj.optLong("end", now + 30 * 60 * 1000L)
        } else {
            nowObj?.optLong("end_epoch", now + 30 * 60 * 1000L) ?: (now + 30 * 60 * 1000L)
        }

        val nextTitle = nextObj?.optString("title", "Upcoming Program")?.ifBlank { "Upcoming Program" }
        val nextStart = if (nextObj != null && nextObj.has("start")) {
            nextObj.optLong("start", currentEnd)
        } else {
            nextObj?.optLong("start_epoch", currentEnd) ?: currentEnd
        }
        val nextEnd = if (nextObj != null && nextObj.has("end")) {
            nextObj.optLong("end", nextStart + 30 * 60 * 1000L)
        } else {
            nextObj?.optLong("end_epoch", nextStart + 30 * 60 * 1000L) ?: (nextStart + 30 * 60 * 1000L)
        }

        return ChannelEpgRecord(
            channelId = channelId,
            currentTitle = currentTitle,
            currentStart = currentStart,
            currentEnd = currentEnd,
            nextTitle = nextTitle,
            nextStart = nextStart,
            nextEnd = nextEnd,
            updatedAt = now
        )
    }

    private fun recordToSchedule(record: ChannelEpgRecord, now: Long): ChannelSchedule {
        val currentTotal = record.currentEnd - record.currentStart
        val progress = if (currentTotal > 0) {
            (((now - record.currentStart) * 100) / currentTotal).toInt().coerceIn(0, 100)
        } else 0

        val current = record.currentTitle?.let {
            EpgShow(
                title = it,
                startEpoch = record.currentStart,
                endEpoch = record.currentEnd,
                progress = progress
            )
        }

        val next = record.nextTitle?.let {
            EpgShow(
                title = it,
                startEpoch = record.nextStart,
                endEpoch = record.nextEnd,
                progress = 0
            )
        }

        return ChannelSchedule(
            channelId = record.channelId,
            current = current,
            next = next
        )
    }

    private fun loadFromAssetFallback(now: Long): List<ChannelEpgRecord> {
        val context = appContext ?: return emptyList()
        val list = mutableListOf<ChannelEpgRecord>()
        try {
            val inputStream = context.assets.open("epg_now_next.json")
            val jsonStr = inputStream.bufferedReader().use { it.readText() }
            val root = JSONObject(jsonStr)
            val channelsObj = root.optJSONObject("channels")
            if (channelsObj != null) {
                val keys = channelsObj.keys()
                while (keys.hasNext()) {
                    val k = keys.next()
                    val ch = channelsObj.optJSONObject(k) ?: continue
                    val rec = parseChannelRecord(ch, k.toIntOrNull() ?: 0, now)
                    if (rec != null) list.add(rec)
                }
            }
        } catch (_: Exception) {}
        return list
    }

    /**
     * Generates dynamic linear mock schedules aligned to the current half-hour/hour slot
     * for channels present in channels.json.
     */
    private fun generateDynamicLinearMockSchedules(now: Long): List<ChannelEpgRecord> {
        val list = mutableListOf<ChannelEpgRecord>()
        val slotDuration = 30 * 60 * 1000L // 30 minutes
        val currentStart = (now / slotDuration) * slotDuration
        val currentEnd = currentStart + slotDuration
        val nextStart = currentEnd
        val nextEnd = nextStart + slotDuration

        val channels = loadChannelsList()
        for (ch in channels) {
            val (currentTitle, nextTitle) = getCuratedTitles(ch.name, ch.category)
            list.add(
                ChannelEpgRecord(
                    channelId = ch.id,
                    currentTitle = currentTitle,
                    currentStart = currentStart,
                    currentEnd = currentEnd,
                    nextTitle = nextTitle,
                    nextStart = nextStart,
                    nextEnd = nextEnd,
                    updatedAt = now
                )
            )
        }
        return list
    }

    private data class MinimalChannel(val id: Int, val name: String, val category: String)

    private fun loadChannelsList(): List<MinimalChannel> {
        val context = appContext ?: return emptyList()
        val list = mutableListOf<MinimalChannel>()
        try {
            val json = context.assets.open("channels.json").bufferedReader().use { it.readText() }
            val arr = JSONArray(json)
            for (i in 0 until arr.length()) {
                val obj = arr.getJSONObject(i)
                val id = obj.optInt("id", 0)
                val name = obj.optString("name", "")
                val category = obj.optString("category", "General")
                if (id > 0) {
                    list.add(MinimalChannel(id, name, category))
                }
            }
        } catch (_: Exception) {}
        return list
    }

    private fun getCuratedTitles(name: String, category: String): Pair<String, String> {
        val n = name.lowercase()
        return when {
            n.contains("sab") -> Pair("Taarak Mehta Ka Ooltah Chashmah", "Wagle Ki Duniya")
            n.contains("set") -> Pair("Crime Patrol 2.0", "Indian Idol Live")
            n.contains("star gold") -> Pair("Singham Returns", "Bhool Bhulaiyaa 2")
            n.contains("sony max") -> Pair("KGF: Chapter 2", "Pushpa: The Rise")
            n.contains("zee cinema") -> Pair("Gadar 2: The Katha Continues", "RRR Hindi")
            n.contains("colors cineplex") -> Pair("Drishyam 2", "Kantara Hindi")
            n.contains("star movies") -> Pair("Avatar: The Way of Water", "Avengers: Endgame")
            n.contains("star sports") -> Pair("Live Cricket: Match Day", "Cricket Countdown & Analysis")
            n.contains("sony sports") -> Pair("UEFA Champions League Live", "Sports Tonight")
            n.contains("f1") -> Pair("Formula 1 Grand Prix Highlights", "Inside Grand Prix")
            n.contains("nat geo") || n.contains("national geographic") -> Pair("Secrets of the Zoo", "Wild Yellowstone")
            n.contains("sony bbc earth") -> Pair("Planet Earth II", "Blue Planet Live")
            n.contains("discovery") || n.contains("curiosity") -> Pair("Through the Wormhole", "Mythical Beasts")
            n.contains("naruto") -> Pair("Naruto Shippuden", "Boruto: Next Generations")
            n.contains("one piece") -> Pair("One Piece: Wano Arc", "One Piece: Egghead Island")
            n.contains("crunchyroll") -> Pair("Demon Slayer: Kimetsu no Yaiba", "Jujutsu Kaisen")
            n.contains("hungama") -> Pair("Shinchan Super Express", "Doraemon New Episodes")
            n.contains("mtv") -> Pair("MTV Top 20 Countdown", "MTV Unplugged Classics")
            n.contains("mastiii") -> Pair("Mastiii Morning Beats", "Bollywood Hit Express")
            n.contains("9x jalwa") -> Pair("Jalwa Non-Stop Hits", "Evergreen Romantic 90s")
            n.contains("dw") || n.contains("cna") || n.contains("bbc") -> Pair("Global News Hour", "Asia Now")
            n.contains("bloomberg") -> Pair("Bloomberg Technology", "Daybreak Asia")
            category.equals("News", ignoreCase = true) -> Pair("Live News Bulletin", "World News Today")
            category.equals("Sports", ignoreCase = true) -> Pair("Live Sports Arena", "Sports Center Highlights")
            category.equals("Movies", ignoreCase = true) -> Pair("Prime Time Blockbuster", "Night Cinema")
            category.equals("Kids", ignoreCase = true) -> Pair("Adventures in Animation", "Toon Time Special")
            category.equals("Music", ignoreCase = true) -> Pair("Non-Stop Hit Music", "Party Beats Tonight")
            category.equals("Wildlife", ignoreCase = true) -> Pair("Wild Kingdom Safari", "Predators of the Wild")
            category.equals("Lifestyle", ignoreCase = true) -> Pair("World Cuisine & Flavors", "Travel Diaries")
            else -> Pair("Live Broadcast", "Upcoming Program")
        }
    }

    private fun fetchFromJioCdn(jioId: Int, now: Long): LegacyChannelSchedule? {
        try {
            var epgArray = fetchEpgArray(jioId, offset = 0)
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

                LegacyEpgProgram(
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
                LegacyUpcomingShow(
                    title = obj.optString("showname", "Upcoming Show"),
                    description = obj.optString("description").ifEmpty { obj.optString("episode_desc") }.ifEmpty { null },
                    startEpoch = startEpoch,
                    startTimeStr = timeStr
                )
            }

            return LegacyChannelSchedule(
                channelId = jioId,
                currentShow = currentShow,
                nextShow = nextShow
            )
        } catch (e: Exception) {
            Log.w(TAG, "Legacy Jio CDN fetch error: ${e.message}")
            return null
        }
    }

    private fun fetchEpgArray(jioId: Int, offset: Int): List<JSONObject> {
        val list = mutableListOf<JSONObject>()
        var conn: HttpURLConnection? = null
        try {
            val url = URL("$JIO_EPG_BASE_URL?offset=$offset&channel_id=$jioId")
            conn = (url.openConnection() as HttpURLConnection).apply {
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
        } catch (_: Exception) {
        } finally {
            conn?.disconnect()
        }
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

    /**
     * Retrieves full 24-hour programme catalogue for a specific channel.
     * Checks in-memory cache, queries authentic JioTV CDN schedule for mapped channels,
     * attempts remote fetch from edge worker, and falls back to bundled asset epg_lineups.json.
     */
    suspend fun getChannelCatalogue(
        channelId: Int,
        channelName: String = "",
        category: String = ""
    ): EpgChannelCatalogue? = withContext(Dispatchers.IO) {
        val now = System.currentTimeMillis()
        val cached = catalogueCache[channelId]
        if (cached != null && (now - cached.first) < (2 * 60 * 1000L)) { // 2 minute cache
            return@withContext cached.second
        }

        // 1. Direct authentic JioTV Catalogue for mapped channels
        val effectiveJioId = JIO_CHANNEL_MAP[channelId] ?: (if (channelId == 1) JIO_CHANNEL_MAP[127] else null)
        if (effectiveJioId != null) {
            val jioCatalogue = fetchJioChannelCatalogue(channelId, effectiveJioId, channelName, category, now)
            if (jioCatalogue != null && jioCatalogue.shows.isNotEmpty()) {
                catalogueCache[channelId] = Pair(now, jioCatalogue)
                return@withContext jioCatalogue
            }
        }

        // 2. Attempt edge worker fetch
        val remoteCatalogue = fetchRemoteCatalogue(channelId, channelName, category, now)
        if (remoteCatalogue != null && remoteCatalogue.shows.isNotEmpty()) {
            catalogueCache[channelId] = Pair(now, remoteCatalogue)
            return@withContext remoteCatalogue
        }

        // 3. Offline fallback: Calculate from bundled epg_lineups.json
        val localCatalogue = generateCatalogueFromAsset(channelId, channelName, category, now)
        if (localCatalogue != null && localCatalogue.shows.isNotEmpty()) {
            catalogueCache[channelId] = Pair(now, localCatalogue)
            return@withContext localCatalogue
        }

        return@withContext null
    }

    /**
     * Retrieves authentic 24-hour programme catalogue directly from Jio CDN for mapped channels.
     * Combines today (offset=0) and tomorrow (offset=1) for seamless 24-48h coverage,
     * calculates real-time progress for live show, and also updates memoryCache / SQLite
     * so that Home cards and Player HUD are 100% aligned with the 24-hour guide.
     */
    private fun fetchJioChannelCatalogue(
        channelId: Int,
        jioId: Int,
        channelName: String,
        category: String,
        now: Long
    ): EpgChannelCatalogue? {
        try {
            val itemsToday = fetchEpgArray(jioId, 0)
            if (itemsToday.isEmpty()) return null

            val allItems = mutableListOf<JSONObject>()
            allItems.addAll(itemsToday)

            // Also fetch tomorrow if fewer than 12 upcoming shows left today
            val remainingToday = itemsToday.count { it.optLong("endEpoch", 0L) > now }
            if (remainingToday < 12) {
                try {
                    val itemsTomorrow = fetchEpgArray(jioId, 1)
                    allItems.addAll(itemsTomorrow)
                } catch (_: Exception) {}
            }

            val shows = mutableListOf<EpgCatalogueShow>()
            var currentLiveShow: EpgCatalogueShow? = null
            var nextUpcomingShow: EpgCatalogueShow? = null

            for (item in allItems) {
                val title = item.optString("showname", "Broadcast").ifBlank { "Broadcast" }
                val desc = item.optString("description").ifEmpty { item.optString("episode_desc") }.ifBlank { null }
                val start = item.optLong("startEpoch", 0L)
                val end = item.optLong("endEpoch", 0L)
                if (start <= 0 || end <= start) continue

                val isLive = now in start until end
                val durMs = end - start
                val durMinutes = (durMs / (60 * 1000L)).toInt().coerceAtLeast(1)
                val progress = if (isLive && durMs > 0) {
                    (((now - start) * 100) / durMs).toInt().coerceIn(0, 100)
                } else if (now >= end) 100 else 0

                val catShow = EpgCatalogueShow(
                    title = title,
                    description = desc,
                    durationMinutes = durMinutes,
                    startEpoch = start,
                    endEpoch = end,
                    startTimeStr = formatTimeIST(start),
                    endTimeStr = formatTimeIST(end),
                    isLive = isLive,
                    progress = progress
                )
                shows.add(catShow)

                if (isLive) {
                    currentLiveShow = catShow
                } else if (start >= now && nextUpcomingShow == null && currentLiveShow != null) {
                    nextUpcomingShow = catShow
                }
            }

            if (shows.isEmpty()) return null

            // Align memory cache and SQLite with this authentic live show so all views agree!
            if (currentLiveShow != null) {
                val epgSchedule = ChannelSchedule(
                    channelId = channelId,
                    current = EpgShow(
                        title = currentLiveShow.title,
                        startEpoch = currentLiveShow.startEpoch,
                        endEpoch = currentLiveShow.endEpoch,
                        progress = currentLiveShow.progress,
                        description = currentLiveShow.description
                    ),
                    next = nextUpcomingShow?.let {
                        EpgShow(
                            title = it.title,
                            startEpoch = it.startEpoch,
                            endEpoch = it.endEpoch,
                            progress = 0,
                            description = it.description
                        )
                    }
                )
                memoryCache[channelId] = epgSchedule

                val record = ChannelEpgRecord(
                    channelId = channelId,
                    currentTitle = currentLiveShow.title,
                    currentStart = currentLiveShow.startEpoch,
                    currentEnd = currentLiveShow.endEpoch,
                    nextTitle = nextUpcomingShow?.title,
                    nextStart = nextUpcomingShow?.startEpoch ?: currentLiveShow.endEpoch,
                    nextEnd = nextUpcomingShow?.endEpoch ?: (currentLiveShow.endEpoch + 30 * 60 * 1000L),
                    updatedAt = now
                )
                dbHelper?.upsertBatch(listOf(record))
            }

            return EpgChannelCatalogue(
                channelId = channelId,
                channelName = channelName.ifBlank { "Channel $channelId" },
                category = category.ifBlank { "Knowledge" },
                shows = shows
            )
        } catch (e: Exception) {
            Log.w(TAG, "Error fetching Jio channel catalogue: ${e.message}")
            return null
        }
    }

    private fun fetchRemoteCatalogue(
        channelId: Int,
        channelName: String,
        category: String,
        now: Long
    ): EpgChannelCatalogue? {
        var conn: HttpURLConnection? = null
        try {
            val workerBase = NetworkConfig.getWorkerBaseUrl(appContext)
            val apiKey = NetworkConfig.getWorkerApiKey(appContext)
            val url = URL("$workerBase/v1/epg/catalogue?channel_id=$channelId")
            conn = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = NETWORK_TIMEOUT_MS
                readTimeout = NETWORK_TIMEOUT_MS
                setRequestProperty("User-Agent", DEFAULT_USER_AGENT)
                setRequestProperty("Accept", "application/json")
                if (apiKey.isNotBlank()) {
                    setRequestProperty("X-Vibe-Key", apiKey)
                }
            }

            if (conn.responseCode == 200) {
                val body = conn.inputStream.bufferedReader().use { it.readText() }
                val root = JSONObject(body)
                val catalogues = root.optJSONObject("catalogues") ?: return null
                val chObj = catalogues.optJSONObject(channelId.toString())
                    ?: catalogues.optJSONObject(if (channelId == 1) "127" else channelId.toString())
                    ?: return null

                val name = chObj.optString("name", channelName)
                val cat = chObj.optString("category", category)
                val showsArr = chObj.optJSONArray("shows") ?: JSONArray()
                val showList = mutableListOf<EpgCatalogueShow>()

                for (i in 0 until showsArr.length()) {
                    val sObj = showsArr.getJSONObject(i)
                    val start = sObj.optLong("start", 0L)
                    val end = sObj.optLong("end", 0L)
                    val isLive = now in start until end
                    val dur = sObj.optInt("duration", 30)
                    val durMs = dur * 60 * 1000L
                    val progress = if (isLive && durMs > 0) {
                        (((now - start) * 100) / durMs).toInt().coerceIn(0, 100)
                    } else if (now >= end) 100 else 0

                    showList.add(
                        EpgCatalogueShow(
                            title = sObj.optString("title", "Broadcast"),
                            description = sObj.optString("desc").ifBlank { null },
                            durationMinutes = dur,
                            startEpoch = start,
                            endEpoch = end,
                            startTimeStr = sObj.optString("start_time_str", formatTimeIST(start)),
                            endTimeStr = sObj.optString("end_time_str", formatTimeIST(end)),
                            isLive = isLive,
                            progress = progress
                        )
                    )
                }

                return EpgChannelCatalogue(channelId, name, cat, showList)
            }
        } catch (_: Exception) {
        } finally {
            conn?.disconnect()
        }
        return null
    }

    private fun generateCatalogueFromAsset(
        channelId: Int,
        channelName: String,
        category: String,
        now: Long
    ): EpgChannelCatalogue? {
        val context = appContext ?: return null
        try {
            val jsonStr = context.assets.open("epg_lineups.json").bufferedReader().use { it.readText() }
            val root = JSONObject(jsonStr)
            val effectiveKey = if (channelId == 1) "127" else channelId.toString()
            val lineupArr = root.optJSONArray(effectiveKey)
                ?: root.optJSONArray("127")
                ?: return null

            var totalMinutes = 0
            for (i in 0 until lineupArr.length()) {
                val item = lineupArr.getJSONObject(i)
                totalMinutes += item.optInt("duration", 30)
            }
            if (totalMinutes <= 0) totalMinutes = 1440

            val totalMs = totalMinutes * 60 * 1000L
            val istOffsetMs = (5.5 * 3600 * 1000).toLong()
            val istNow = now + istOffsetMs
            val cycleTime = ((istNow % totalMs) + totalMs) % totalMs

            var accMs = 0L
            val shows = mutableListOf<EpgCatalogueShow>()

            for (i in 0 until lineupArr.length()) {
                val item = lineupArr.getJSONObject(i)
                val durMinutes = item.optInt("duration", 30)
                val durMs = durMinutes * 60 * 1000L
                val startMs = now - (cycleTime - accMs)
                val endMs = startMs + durMs
                val isLive = now in startMs until endMs
                val progress = if (isLive && durMs > 0) {
                    (((now - startMs) * 100) / durMs).toInt().coerceIn(0, 100)
                } else if (now >= endMs) 100 else 0

                shows.add(
                    EpgCatalogueShow(
                        title = item.optString("title", "Broadcast"),
                        description = item.optString("desc").ifBlank { null },
                        durationMinutes = durMinutes,
                        startEpoch = startMs,
                        endEpoch = endMs,
                        startTimeStr = formatTimeIST(startMs),
                        endTimeStr = formatTimeIST(endMs),
                        isLive = isLive,
                        progress = progress
                    )
                )
                accMs += durMs
            }

            return EpgChannelCatalogue(
                channelId = channelId,
                channelName = channelName.ifBlank { "Channel $channelId" },
                category = category.ifBlank { "Knowledge" },
                shows = shows
            )
        } catch (e: Exception) {
            Log.w(TAG, "Error generating catalogue from asset: ${e.message}")
            return null
        }
    }

    fun clearCache() {
        memoryCache.clear()
        legacyCache.clear()
        catalogueCache.clear()
    }
}
