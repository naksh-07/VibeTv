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
        private const val CURRENT_CATALOG_VERSION = 32
        private const val CACHE_FILE_NAME = "channels_cache.json"

        // All active curated channels (formerly clamped to 13, now dynamic Edge-First)
        val ALLOWED_ELITE_IDS = emptySet<Int>()

        const val MIN_CURATED_CATALOG_SIZE = 15

        fun isAcceptedRemoteCatalog(parsedCount: Int, isCustomPlaylist: Boolean = false): Boolean {
            return if (isCustomPlaylist) parsedCount > 0 else parsedCount >= MIN_CURATED_CATALOG_SIZE
        }
    }

    /**
     * Stale-While-Revalidate:
     * 1. Check in-memory list (instant)
     * 2. Check persistent disk cache (channels_cache.json) with strict 7-channel filter
     * 3. Fallback to bundled assets/channels.json
     */
    fun loadChannels(): List<Channel> {
        if (channels.isNotEmpty()) return channels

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

        // 1. Try disk cache first if valid
        if (cacheFile.exists() && cacheFile.length() > 0) {
            try {
                val jsonStr = com.naksh.liteiptv.player.timeshift.HlsManifestUtils.stripBom(cacheFile.readText())
                val parsed = parseChannelsJson(jsonStr)
                if (parsed.isNotEmpty()) {
                    channels.clear()
                    channels.addAll(parsed)
                    return channels
                } else {
                    cacheFile.delete()
                }
            } catch (e: Exception) {
                cacheFile.delete()
            }
        }

        // 2. Fallback to bundled pristine asset
        try {
            context.assets.open("channels.json").use { inputStream ->
                val jsonStr = com.naksh.liteiptv.player.timeshift.HlsManifestUtils.stripBom(inputStream.bufferedReader().use { it.readText() })
                val parsed = parseChannelsJson(jsonStr)
                channels.clear()
                channels.addAll(parsed)
            }
        } catch (e: Exception) {
            android.util.Log.w("ChannelRepository", "Failed loading bundled channels.json: ${e.message}")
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
            val stream = obj.getString("streamUrl")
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
                    isHealthy = isHealthy,
                    stream_preset = if (obj.has("stream_preset") && !obj.isNull("stream_preset")) obj.getString("stream_preset") else null
                )
            )
        }
        return list
    }

    /**
     * Background remote playlist sync:
     * Queries custom playlist URL (if configured), or Cloudflare Worker /v1/channels (plus fallback raw Github url).
     * Validates (min [MIN_CURATED_CATALOG_SIZE] channels on curated sync to prevent truncation while allowing dead-channel pruning)
     * and persists to disk cache atomically.
     */
    suspend fun syncRemoteChannels(
        workerBaseUrl: String = NetworkConfig.getWorkerBaseUrl(context)
    ): Result<List<Channel>> = withContext(Dispatchers.IO) {
        val customUrl = NetworkConfig.getCustomPlaylistUrl(context)
        val resolvedWorker = workerBaseUrl.trimEnd('/')
        val apiKey = NetworkConfig.getWorkerApiKey(context)
        val endpoints = if (customUrl.isNotBlank()) {
            listOf(customUrl, "$resolvedWorker/v1/channels", NetworkConfig.DEFAULT_PLAYLIST_URL)
        } else {
            listOf("$resolvedWorker/v1/channels", NetworkConfig.DEFAULT_PLAYLIST_URL)
        }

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
                    setRequestProperty("Accept", "application/json, audio/x-mpegurl, */*")
                    if (apiKey.isNotBlank() && NetworkConfig.isSameOrigin(endpoint, resolvedWorker)) {
                        setRequestProperty("X-Vibe-Key", apiKey)
                    }
                }

                if (conn.responseCode == HttpURLConnection.HTTP_OK) {
                    val rawBody = com.naksh.liteiptv.player.timeshift.HlsManifestUtils.stripBom(
                        conn.inputStream.bufferedReader().use { it.readText() }
                    )
                    val isCustomEndpoint = (customUrl.isNotBlank() && endpoint == customUrl)
                    val trimmed = rawBody.trimStart()
                    val parsed = if (trimmed.startsWith("#EXTM3U")) {
                        parseM3uAll(BufferedReader(java.io.StringReader(rawBody)))
                    } else {
                        parseChannelsJson(rawBody)
                    }

                    val isValidPayload = isAcceptedRemoteCatalog(
                        parsedCount = parsed.size,
                        isCustomPlaylist = isCustomEndpoint
                    )

                    if (isValidPayload) {
                        val cachePayload = if (trimmed.startsWith("#EXTM3U")) {
                            serializeChannelsToJson(parsed)
                        } else {
                            rawBody
                        }
                        // Atomic disk cache write
                        val cacheFile = File(context.filesDir, CACHE_FILE_NAME)
                        val tmpFile = File(context.filesDir, "$CACHE_FILE_NAME.tmp")
                        tmpFile.writeText(cachePayload)
                        if (!tmpFile.renameTo(cacheFile)) {
                            cacheFile.writeText(cachePayload)
                            tmpFile.delete()
                        }

                        // Update in-memory state
                        channels.clear()
                        channels.addAll(parsed)
                        setLastSyncTime(System.currentTimeMillis())
                        prefs.edit().putInt(KEY_CATALOG_VERSION, CURRENT_CATALOG_VERSION).apply()

                        return@withContext Result.success(parsed)
                    } else {
                        lastError = Exception("Rejected truncated payload (${parsed.size} channels) from $endpoint")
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

    fun clearCacheAndReload(): List<Channel> {
        val cacheFile = File(context.filesDir, CACHE_FILE_NAME)
        if (cacheFile.exists()) cacheFile.delete()
        try {
            com.naksh.liteiptv.data.epg.EpgDatabaseHelper.getInstance(context).clearAll()
        } catch (_: Exception) {}
        channels.clear()
        return loadChannels()
    }

    private fun serializeChannelsToJson(list: List<Channel>): String {
        val arr = JSONArray()
        for (ch in list) {
            val obj = org.json.JSONObject()
            obj.put("id", ch.id)
            obj.put("name", ch.name)
            obj.put("category", ch.category)
            obj.put("streamUrl", ch.streamUrl)
            ch.logo?.let { obj.put("logo", it) }
            ch.country?.let { obj.put("country", it) }
            ch.language?.let { obj.put("language", it) }
            obj.put("isHealthy", ch.isHealthy)
            arr.put(obj)
        }
        return arr.toString()
    }

    /**
     * Parses every channel in a generic #EXTM3U playlist (for custom personal playlists).
     */
    fun parseM3uAll(reader: BufferedReader): List<Channel> {
        val list = mutableListOf<Channel>()
        var line: String?
        var pendingName: String? = null
        var pendingCategory = "General"
        var pendingLogo: String? = null
        var idCounter = 1

        while (reader.readLine().also { line = it } != null) {
            val l = line?.trim() ?: continue
            if (l.startsWith("#EXTINF:")) {
                val commaIdx = l.lastIndexOf(',')
                val name = if (commaIdx != -1) l.substring(commaIdx + 1).trim() else ""
                if (name.isNotBlank()) {
                    pendingName = name
                    pendingCategory = Regex("group-title=\"([^\"]+)\"").find(l)?.groupValues?.get(1)?.ifBlank { "General" } ?: "General"
                    pendingLogo = Regex("tvg-logo=\"([^\"]+)\"").find(l)?.groupValues?.get(1)?.takeIf { it.isNotBlank() }
                }
            } else if (l.isNotEmpty() && !l.startsWith("#") && pendingName != null) {
                list.add(
                    Channel(
                        id = idCounter++,
                        name = pendingName,
                        category = pendingCategory,
                        streamUrl = l,
                        logo = pendingLogo
                    )
                )
                pendingName = null
                pendingLogo = null
            }
        }
        return list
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
            val l = line?.trim() ?: continue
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
