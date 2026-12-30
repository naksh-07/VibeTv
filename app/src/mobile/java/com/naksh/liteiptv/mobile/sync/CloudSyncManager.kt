package com.naksh.liteiptv.mobile.sync

import android.content.Context
import com.naksh.liteiptv.data.FavoritesManager
import com.naksh.liteiptv.data.NetworkConfig
import com.naksh.liteiptv.mobile.notify.NotificationPrefsManager
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.security.SecureRandom

/**
 * Optional personal cross-device sync (Phone <-> PC) via Cloudflare KV (`/v1/sync`).
 * Syncs ONLY tiny JSON settings (<16 KB). Video streams ALWAYS connect directly from channels!
 */
object CloudSyncManager {
    private const val TIMEOUT_MS = 8000
    internal const val MAX_PAYLOAD_BYTES = 16 * 1024
    private const val CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" // no ambiguous 0/O/1/I
    private val CODE_REGEX = Regex("^[A-Z0-9]{6,16}$")

    sealed class SyncResult {
        data class Success(val message: String, val themeChanged: Boolean = false) : SyncResult()
        data class Failure(val message: String) : SyncResult()
    }

    fun generateCode(): String {
        val rng = SecureRandom()
        return buildString(12) {
            repeat(12) { append(CODE_ALPHABET[rng.nextInt(CODE_ALPHABET.length)]) }
        }
    }

    fun normalizeCode(raw: String): String {
        val c = raw.trim().uppercase()
        return if (CODE_REGEX.matches(c)) c else ""
    }

    suspend fun push(context: Context, rawCode: String): SyncResult = withContext(Dispatchers.IO) {
        val code = normalizeCode(rawCode)
        if (code.isBlank()) return@withContext SyncResult.Failure("Use a 6-16 character code (A-Z, 0-9)")

        val appCtx = context.applicationContext
        val favs = FavoritesManager(appCtx).getFavoriteIds()
        val notifyPrefs = NotificationPrefsManager(appCtx)
        val lastCh = appCtx.getSharedPreferences("vibetv_mobile_prefs", Context.MODE_PRIVATE)
            .getInt("last_channel_id", -1)

        val payload = JSONObject().apply {
            put("favorites", JSONArray(favs.toList()))
            put("followedShows", JSONArray(notifyPrefs.getFollowedShows().toList()))
            put("dismissedShows", NetworkConfig.getRawDismissedShowsJson(appCtx))
            put("themeMode", NetworkConfig.getThemeMode(appCtx))
            put("sessionBudgetMin", NetworkConfig.getSessionBudgetMinutes(appCtx))
            put("windDownHour", NetworkConfig.getWindDownHour(appCtx))
            put("lastChannelId", lastCh)
            put("audioDspMode", NetworkConfig.getAudioDspMode(appCtx))
            put("dataSaverHeight", NetworkConfig.getDataSaverHeight(appCtx))
            put("autoCcOnMute", NetworkConfig.isAutoCcOnMuteEnabled(appCtx))
        }

        val bodyBytes = payload.toString().toByteArray(Charsets.UTF_8)
        if (bodyBytes.size > MAX_PAYLOAD_BYTES) {
            return@withContext SyncResult.Failure("Sync profile exceeds 16 KB limit")
        }

        val workerBase = NetworkConfig.getWorkerBaseUrl(appCtx)
        val syncUrl = "$workerBase/v1/sync?code=$code"
        val apiKey = NetworkConfig.getWorkerApiKey(appCtx)
        val url = URL(syncUrl)
        val conn = (url.openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            doOutput = true
            connectTimeout = TIMEOUT_MS
            readTimeout = TIMEOUT_MS
            setRequestProperty("Content-Type", "application/json; charset=UTF-8")
            setRequestProperty("User-Agent", NetworkConfig.USER_AGENT)
            if (apiKey.isNotBlank() && NetworkConfig.isSameOrigin(syncUrl, workerBase)) {
                setRequestProperty("X-Vibe-Key", apiKey)
            }
        }
        try {
            conn.outputStream.use { it.write(bodyBytes) }
            val respCode = conn.responseCode
            if (respCode == HttpURLConnection.HTTP_OK) {
                NetworkConfig.setSyncCode(appCtx, code)
                NetworkConfig.setLastSyncAt(appCtx, System.currentTimeMillis())
                SyncResult.Success("Synced to cloud · $code")
            } else {
                conn.errorStream?.use { it.readBytes() }
                SyncResult.Failure("Sync failed (HTTP $respCode)")
            }
        } catch (e: Exception) {
            SyncResult.Failure("Couldn't reach Cloudflare: ${e.message ?: "offline"}")
        } finally {
            conn.disconnect()
        }
    }

    suspend fun pull(context: Context, rawCode: String): SyncResult = withContext(Dispatchers.IO) {
        val code = normalizeCode(rawCode)
        if (code.isBlank()) return@withContext SyncResult.Failure("Enter a valid 6-16 character code")

        val appCtx = context.applicationContext
        val workerBase = NetworkConfig.getWorkerBaseUrl(appCtx)
        val syncUrl = "$workerBase/v1/sync?code=$code"
        val apiKey = NetworkConfig.getWorkerApiKey(appCtx)
        val url = URL(syncUrl)
        val conn = (url.openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = TIMEOUT_MS
            readTimeout = TIMEOUT_MS
            setRequestProperty("User-Agent", NetworkConfig.USER_AGENT)
            if (apiKey.isNotBlank() && NetworkConfig.isSameOrigin(syncUrl, workerBase)) {
                setRequestProperty("X-Vibe-Key", apiKey)
            }
        }
        try {
            val respCode = conn.responseCode
            if (respCode == HttpURLConnection.HTTP_NOT_FOUND) {
                return@withContext SyncResult.Failure("No saved profile for $code yet")
            }
            if (respCode != HttpURLConnection.HTTP_OK) {
                return@withContext SyncResult.Failure("Pull failed (HTTP $respCode)")
            }
            val rawBytes = conn.inputStream.use { ins ->
                val baos = java.io.ByteArrayOutputStream()
                val buf = ByteArray(4096)
                var total = 0
                val maxResponseBytes = MAX_PAYLOAD_BYTES * 4 // 64 KB ceiling
                while (true) {
                    val read = ins.read(buf)
                    if (read <= 0) break
                    total += read
                    if (total > maxResponseBytes) {
                        return@withContext SyncResult.Failure("Sync profile response too large")
                    }
                    baos.write(buf, 0, read)
                }
                baos.toByteArray()
            }
            val body = com.naksh.liteiptv.player.timeshift.HlsManifestUtils.stripBom(
                String(rawBytes, Charsets.UTF_8)
            )
            val obj = JSONObject(body)

            // Favorites (MUST match FavoritesManager prefs name "vibetv_favorites_prefs")
            obj.optJSONArray("favorites")?.let { arr ->
                val ids = mutableSetOf<Int>()
                for (i in 0 until arr.length()) {
                    val id = arr.optInt(i, -1)
                    if (id > 0) ids.add(id)
                }
                val favPrefs = appCtx.getSharedPreferences("vibetv_favorites_prefs", Context.MODE_PRIVATE)
                favPrefs.edit().putStringSet("favorite_channel_ids", ids.map { it.toString() }.toSet()).apply()
            }

            // Followed shows
            obj.optJSONArray("followedShows")?.let { arr ->
                val notifyPrefs = NotificationPrefsManager(appCtx)
                val set = mutableSetOf<String>()
                for (i in 0 until arr.length()) {
                    val s = arr.optString(i, "").trim()
                    if (s.isNotBlank()) set.add(s)
                }
                notifyPrefs.replaceFollowedShows(set)
            }

            // Dismissed shows
            obj.optJSONObject("dismissedShows")?.let { dismissed ->
                NetworkConfig.replaceDismissedShowsJson(appCtx, dismissed)
            }

            // Theme & viewing prefs
            val oldTheme = NetworkConfig.getThemeMode(appCtx)
            val newTheme = obj.optString("themeMode", oldTheme)
            NetworkConfig.setThemeMode(appCtx, newTheme)
            if (obj.has("sessionBudgetMin")) NetworkConfig.setSessionBudgetMinutes(appCtx, obj.optInt("sessionBudgetMin", 45))
            if (obj.has("windDownHour")) NetworkConfig.setWindDownHour(appCtx, obj.optInt("windDownHour", 23))
            if (obj.has("audioDspMode")) NetworkConfig.setAudioDspMode(appCtx, obj.optString("audioDspMode", "dialogue"))
            if (obj.has("dataSaverHeight")) NetworkConfig.setDataSaverHeight(appCtx, obj.optInt("dataSaverHeight", 0))
            if (obj.has("autoCcOnMute")) NetworkConfig.setAutoCcOnMuteEnabled(appCtx, obj.optBoolean("autoCcOnMute", false))

            val lastCh = obj.optInt("lastChannelId", -1)
            if (lastCh > 0) {
                appCtx.getSharedPreferences("vibetv_mobile_prefs", Context.MODE_PRIVATE)
                    .edit().putInt("last_channel_id", lastCh).apply()
            }

            NetworkConfig.setSyncCode(appCtx, code)
            NetworkConfig.setLastSyncAt(appCtx, System.currentTimeMillis())
            SyncResult.Success("Pulled profile · $code", themeChanged = (oldTheme != newTheme))
        } catch (e: Exception) {
            SyncResult.Failure("Couldn't reach Cloudflare: ${e.message ?: "offline"}")
        } finally {
            conn.disconnect()
        }
    }
}
