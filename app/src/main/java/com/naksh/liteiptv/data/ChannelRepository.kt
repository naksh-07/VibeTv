package com.naksh.liteiptv.data

import android.content.Context
import android.content.SharedPreferences
import com.naksh.liteiptv.model.Channel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import java.io.BufferedReader
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

class ChannelRepository(private val context: Context) {

    private val prefs: SharedPreferences =
        context.getSharedPreferences("lite_iptv_prefs", Context.MODE_PRIVATE)

    // P1-13: Thread-safe list to prevent ConcurrentModificationException between IO sync and Main iteration
    private val channels = java.util.concurrent.CopyOnWriteArrayList<Channel>()

    companion object {
        private const val KEY_LAST_CHANNEL_ID = "key_last_channel_id"
        private const val KEY_LAST_SYNC_TIME = "key_last_sync_time"
        private const val KEY_CATALOG_VERSION = "key_catalog_version"
        private const val CURRENT_CATALOG_VERSION = 12
        private const val CACHE_FILE_NAME = "channels_cache.json"

        // Canonical 13 Elite Channels (including Food Food & GOOD TiMES) strictly locked for VibeTV Mobile
        val ALLOWED_ELITE_IDS = setOf(127, 125, 2282, 1506, 478, 480, 506, 1503, 844, 158, 121, 279, 505)
    }

    /**
     * Stale-While-Revalidate:
     * 1. Check in-memory list (instant)
     * 2. Check persistent disk cache (channels_cache.json) with strict 7-channel filter
     * 3. Fallback to bundled assets/channels.json
     */
    fun loadChannels(): List<Channel> {
        if (channels.isNotEmpty() && channels.all { it.id in ALLOWED_ELITE_IDS }) return channels

        val cacheFile = File(context.filesDir, CACHE_FILE_NAME)

        // Version check: if app was updated from legacy catalog, wipe stale cache immediately
        val savedVersion = prefs.getInt(KEY_CATALOG_VERSION, 0)
        if (savedVersion < CURRENT_CATALOG_VERSION) {
            if (cacheFile.exists()) cacheFile.delete()
            try {
                com.naksh.liteiptv.data.epg.EpgDatabaseHelper.getInstance(context).clearAll()
            } catch (_: Exception) {}
            prefs.edit().putInt(KEY_CATALOG_VERSION, CURRENT_CATALOG_VERSION).apply()
        }

        // 1. Try disk cache first if valid and strictly containing only the 7 Elite Channels
        if (cacheFile.exists() && cacheFile.length() > 0) {
            try {
                val jsonStr = cacheFile.readText()
                val parsed = parseChannelsJson(jsonStr)
                val eliteOnly = parsed.filter { it.id in ALLOWED_ELITE_IDS }
                if (eliteOnly.size == ALLOWED_ELITE_IDS.size && parsed.size == ALLOWED_ELITE_IDS.size) {
                    channels.clear()
                    channels.addAll(eliteOnly)
                    return channels
                } else {
                    // Stale or legacy 114 channels detected: invalidate and delete
                    cacheFile.delete()
                }
            } catch (e: Exception) {
                cacheFile.delete()
            }
        }

        // 2. Fallback to bundled pristine asset
        try {
            context.assets.open("channels.json").use { inputStream ->
                val jsonStr = inputStream.bufferedReader().use { it.readText() }
                val parsed = parseChannelsJson(jsonStr)
                val eliteOnly = parsed.filter { it.id in ALLOWED_ELITE_IDS }
                channels.clear()
                channels.addAll(if (eliteOnly.isNotEmpty()) eliteOnly else parsed)
            }
        } catch (e: Exception) {
            e.printStackTrace()
        }

        return channels
    }

    /**
     * Parse JSON string into Channel list
     */
    fun parseChannelsJson(jsonStr: String): List<Channel> {
        val list = mutableListOf<Channel>()
        val array = JSONArray(jsonStr)
        for (i in 0 until array.length()) {
            val obj = array.getJSONObject(i)
            val lang = if (obj.has("language") && !obj.isNull("language")) obj.getString("language") else null
            val cntry = if (obj.has("country") && !obj.isNull("country")) obj.getString("country") else null
            val tvg = when {
                obj.has("tvgId") && !obj.isNull("tvgId") -> obj.getString("tvgId")
                obj.has("tvg_id") && !obj.isNull("tvg_id") -> obj.getString("tvg_id")
                else -> null
            }
            val isSub = obj.optBoolean("isSubtitled", false) ||
                    obj.optBoolean("is_subtitled_or_dual", false) ||
                    obj.optString("target_lang") == "Subtitled" ||
                    (lang == "eng" && cntry != null && cntry !in setOf("IN", "US", "UK", "GB", "CA", "AU", "NZ"))

            val backups = mutableListOf<String>()
            if (obj.has("backupUrls") && !obj.isNull("backupUrls")) {
                val bArray = obj.getJSONArray("backupUrls")
                for (j in 0 until bArray.length()) {
                    val u = bArray.optString(j)
                    if (u.isNotBlank()) backups.add(u)
                }
            }
            val chId = obj.getInt("id")
            var stream = obj.getString("streamUrl")
            if ((chId == 125 || chId == 127) && stream.contains("103.185.24.134")) {
                stream = "http://103.151.60.162:2122/play/a01f/index.m3u8?hls"
            }
            val isHealthy = obj.optBoolean("isHealthy", true)

            list.add(
                Channel(
                    id = chId,
                    name = obj.getString("name"),
                    category = obj.getString("category"),
                    streamUrl = stream,
                    logo = if (obj.has("logo") && !obj.isNull("logo")) obj.getString("logo") else null,
                    jioId = if (obj.has("jioId") && !obj.isNull("jioId")) obj.getInt("jioId") else null,
                    tvgId = tvg,
                    country = cntry,
                    language = lang,
                    target_lang = if (obj.has("target_lang") && !obj.isNull("target_lang")) obj.getString("target_lang") else null,
                    quality = if (obj.has("quality") && !obj.isNull("quality")) obj.getString("quality") else null,
                    source = if (obj.has("source") && !obj.isNull("source")) obj.getString("source") else null,
                    isSubtitled = isSub,
                    backupUrls = backups,
                    isHealthy = isHealthy
                )
            )
        }
        return list
    }

    /**
     * Background remote playlist sync:
     * Queries Cloudflare Worker endpoint /v1/channels (or fallback raw Github url).
     * Validates and persists new channel list to disk cache atomically.
     */
    suspend fun syncRemoteChannels(
        workerBaseUrl: String = NetworkConfig.DEFAULT_WORKER_URL
    ): Result<List<Channel>> = withContext(Dispatchers.IO) {
        val endpoints = listOf(
            "$workerBaseUrl/v1/channels",
            NetworkConfig.DEFAULT_PLAYLIST_URL
        )

        var lastError: Exception? = null

        for (endpoint in endpoints) {
            var conn: HttpURLConnection? = null
            try {
                val url = URL(endpoint)
                conn = (url.openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 8000
                    readTimeout = 8000
                    setRequestProperty("User-Agent", NetworkConfig.USER_AGENT)
                    setRequestProperty("Accept", "application/json")
                }

                if (conn.responseCode == HttpURLConnection.HTTP_OK) {
                    val jsonStr = conn.inputStream.bufferedReader().use { it.readText() }
                    val parsed = parseChannelsJson(jsonStr)
                    val eliteOnly = parsed.filter { it.id in ALLOWED_ELITE_IDS }

                    // Strict protection: ONLY accept remote update if it strictly matches the 7 Elite Channels
                    if (eliteOnly.size == ALLOWED_ELITE_IDS.size && parsed.size <= ALLOWED_ELITE_IDS.size) {
                        // Atomic disk cache write
                        val cacheFile = File(context.filesDir, CACHE_FILE_NAME)
                        val tmpFile = File(context.filesDir, "$CACHE_FILE_NAME.tmp")
                        tmpFile.writeText(jsonStr)
                        tmpFile.renameTo(cacheFile)

                        // Update in-memory state
                        channels.clear()
                        channels.addAll(eliteOnly)
                        setLastSyncTime(System.currentTimeMillis())
                        prefs.edit().putInt(KEY_CATALOG_VERSION, CURRENT_CATALOG_VERSION).apply()

                        return@withContext Result.success(eliteOnly)
                    } else {
                        // Remote worker still serving legacy 114 channels or uncurated list.
                        // Reject rogue payload and guarantee pristine 7 elite channels remain loaded.
                        val currentElite = loadChannels()
                        return@withContext Result.success(currentElite)
                    }
                } else {
                    lastError = Exception("HTTP error: ${conn.responseCode} on $endpoint")
                }
            } catch (e: Exception) {
                lastError = e
            } finally {
                conn?.disconnect()
            }
        }

        return@withContext Result.failure(lastError ?: Exception("Unknown network sync failure"))
    }

    fun getLastSyncTime(): Long {
        return prefs.getLong(KEY_LAST_SYNC_TIME, 0L)
    }

    private fun setLastSyncTime(time: Long) {
        prefs.edit().putLong(KEY_LAST_SYNC_TIME, time).apply()
    }

    fun getLastChannelId(defaultId: Int = 1): Int {
        return prefs.getInt(KEY_LAST_CHANNEL_ID, defaultId)
    }

    fun setLastChannelId(id: Int) {
        prefs.edit().putInt(KEY_LAST_CHANNEL_ID, id).apply()
    }

    /**
     * Selective Whitelist Ingestion:
     * Reads a large M3U stream line-by-line using a BufferedReader and extracts
     * ONLY channels whose names match the allowed set, dropping all other lines
     * immediately to prevent memory bloat on 1GB RAM devices.
     */
    fun filterM3uStream(reader: BufferedReader, allowedKeywords: Set<String>): List<Channel> {
        val filtered = mutableListOf<Channel>()
        var line: String?
        var pendingName: String? = null
        var pendingCategory = "General"
        var idCounter = 1

        while (reader.readLine().also { line = it } != null) {
            val l = line!!.trim()
            if (l.startsWith("#EXTINF:")) {
                val commaIdx = l.lastIndexOf(',')
                val name = if (commaIdx != -1) l.substring(commaIdx + 1).trim() else ""
                val matchesWhitelist = allowedKeywords.any { keyword ->
                    name.contains(keyword, ignoreCase = true)
                }
                if (matchesWhitelist) {
                    pendingName = name
                    val groupMatch = Regex("group-title=\"([^\"]+)\"").find(l)
                    pendingCategory = groupMatch?.groupValues?.get(1) ?: "General"
                }
            } else if (l.isNotEmpty() && !l.startsWith("#") && pendingName != null) {
                filtered.add(
                    Channel(
                        id = idCounter++,
                        name = pendingName,
                        category = pendingCategory,
                        streamUrl = l
                    )
                )
                pendingName = null
            }
        }
        return filtered
    }
}
