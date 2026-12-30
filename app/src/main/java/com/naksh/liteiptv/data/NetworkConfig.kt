package com.naksh.liteiptv.data

import android.content.Context

object NetworkConfig {
    const val DEFAULT_WORKER_URL = "https://vibetv-backend.riyasaksena502.workers.dev"
    const val DEFAULT_PLAYLIST_URL = "https://raw.githubusercontent.com/naksh-07/VibeTv/vibetv-mobile/dist/master_catalog.json"
    const val USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"

    private const val PREFS_NAME = "vibetv_mobile_prefs"
    private const val KEY_WORKER_URL = "pref_worker_base_url"
    private const val KEY_CUSTOM_PLAYLIST_URL = "pref_custom_playlist_url"
    private const val KEY_PROXY_SHIELD_MODE = "pref_proxy_shield_mode"
    private const val KEY_WORKER_API_KEY = "pref_worker_api_key"
    private const val KEY_LAST_AI_SYNC_DATE = "pref_last_ai_sync_ist_date"
    private const val KEY_LAST_AI_SYNC_STATUS = "pref_last_ai_sync_status"
    private const val KEY_SESSION_BUDGET_MIN = "pref_session_budget_min"
    private const val KEY_WIND_DOWN_HOUR = "pref_wind_down_hour"
    private const val KEY_DVR_BUDGET_MB = "pref_dvr_budget_mb"
    private const val KEY_THEME_MODE = "pref_theme_mode"
    private const val KEY_AUDIO_DSP_MODE = "pref_audio_dsp_mode"
    private const val KEY_DATA_SAVER_HEIGHT = "pref_data_saver_height"
    private const val KEY_AUTO_CC_ON_MUTE = "pref_auto_cc_on_mute"
    private const val KEY_SYNC_CODE = "pref_personal_sync_code"
    private const val KEY_LAST_SYNC_AT = "pref_personal_sync_at"
    private const val KEY_DISMISSED_SHOWS_JSON = "pref_dismissed_shows_json"
    private const val DISMISS_TTL_MS = 7L * 24L * 3600L * 1000L

    private const val LEGACY_KEY_AI_ENABLED = "pref_ai_recommendations_enabled"
    private const val LEGACY_KEY_GEMINI_API_KEY = "pref_gemini_api_key"
    private const val LEGACY_KEY_GEMINI_MODEL = "pref_gemini_model"

    fun getWorkerBaseUrl(context: Context?): String {
        val raw = context?.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            ?.getString(KEY_WORKER_URL, null)
            ?.trim()
        return if (!raw.isNullOrBlank()) raw.trimEnd('/') else DEFAULT_WORKER_URL
    }

    /**
     * Strict same-origin check (scheme + host + effective port) so `X-Vibe-Key`
     * can never leak to spoofed prefix domains like `https://worker.dev.evil.com/...`.
     */
    fun isSameOrigin(targetUrl: String, baseUrl: String): Boolean {
        if (targetUrl.isBlank() || baseUrl.isBlank()) return false
        return try {
            val target = java.net.URI(targetUrl)
            val base = java.net.URI(baseUrl)
            val tScheme = target.scheme?.lowercase() ?: return false
            val bScheme = base.scheme?.lowercase() ?: return false
            val tHost = target.host?.lowercase() ?: return false
            val bHost = base.host?.lowercase() ?: return false
            val tPort = if (target.port != -1) target.port else if (tScheme == "https") 443 else 80
            val bPort = if (base.port != -1) base.port else if (bScheme == "https") 443 else 80
            tScheme == bScheme && tHost == bHost && tPort == bPort
        } catch (_: Exception) {
            false
        }
    }

    /**
     * Returns true only when the device has an active network with INTERNET capability
     * (ignores VoLTE-only IMS bearers that have no IP route or DNS).
     */
    fun hasActiveInternet(context: Context?): Boolean {
        val cm = context?.getSystemService(Context.CONNECTIVITY_SERVICE) as? android.net.ConnectivityManager
            ?: return true // fail-open if ConnectivityManager is unavailable in unit tests
        val network = cm.activeNetwork ?: return false
        val caps = cm.getNetworkCapabilities(network) ?: return false
        return caps.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_INTERNET)
    }

    fun setWorkerBaseUrl(context: Context, url: String): Boolean {
        val cleaned = url.trim().trimEnd('/')
        if (cleaned.isNotEmpty() && !isValidWorkerBaseUrl(cleaned)) {
            return false
        }
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_WORKER_URL, cleaned)
            .apply()
        return true
    }

    /** Only HTTPS URLs with a non-empty host are accepted for worker overrides. */
    fun isValidWorkerBaseUrl(url: String): Boolean {
        return try {
            val uri = java.net.URI(url.trim())
            uri.scheme?.equals("https", ignoreCase = true) == true && !uri.host.isNullOrBlank()
        } catch (_: Exception) {
            false
        }
    }

    fun getCustomPlaylistUrl(context: Context?): String {
        return context?.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            ?.getString(KEY_CUSTOM_PLAYLIST_URL, "")
            ?.trim()
            ?: ""
    }

    fun setCustomPlaylistUrl(context: Context, url: String) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_CUSTOM_PLAYLIST_URL, url.trim())
            .apply()
    }

    fun getProxyShieldModeName(context: Context?): String {
        return context?.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            ?.getString(KEY_PROXY_SHIELD_MODE, "AUTO")
            ?.trim()
            ?.ifBlank { "AUTO" }
            ?: "AUTO"
    }

    fun setProxyShieldModeName(context: Context, modeName: String) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_PROXY_SHIELD_MODE, modeName)
            .apply()
    }

    fun getWorkerApiKey(context: Context?): String {
        return context?.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            ?.getString(KEY_WORKER_API_KEY, "")
            ?.trim()
            ?: ""
    }

    fun setWorkerApiKey(context: Context, apiKey: String) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_WORKER_API_KEY, apiKey.trim())
            .apply()
    }

    fun clearLegacyLocalAiPrefs(context: Context) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        if (prefs.contains(LEGACY_KEY_GEMINI_API_KEY) ||
            prefs.contains(LEGACY_KEY_GEMINI_MODEL) ||
            prefs.contains(LEGACY_KEY_AI_ENABLED)
        ) {
            prefs.edit()
                .remove(LEGACY_KEY_GEMINI_API_KEY)
                .remove(LEGACY_KEY_GEMINI_MODEL)
                .remove(LEGACY_KEY_AI_ENABLED)
                .apply()
        }
    }

    fun getLastAiSyncDate(context: Context?): String {
        return context?.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            ?.getString(KEY_LAST_AI_SYNC_DATE, "")
            ?.trim()
            ?: ""
    }

    fun getLastAiSyncStatus(context: Context?): String {
        return context?.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            ?.getString(KEY_LAST_AI_SYNC_STATUS, "")
            ?.trim()
            ?: ""
    }

    fun setLastAiSyncInfo(context: Context, istDate: String, status: String) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_LAST_AI_SYNC_DATE, istDate)
            .putString(KEY_LAST_AI_SYNC_STATUS, status)
            .apply()
    }

    fun getSessionBudgetMinutes(context: Context?): Int {
        return context?.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            ?.getInt(KEY_SESSION_BUDGET_MIN, 45)
            ?: 45
    }

    fun setSessionBudgetMinutes(context: Context, minutes: Int) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putInt(KEY_SESSION_BUDGET_MIN, minutes.coerceIn(0, 240))
            .apply()
    }

    fun getWindDownHour(context: Context?): Int {
        return context?.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            ?.getInt(KEY_WIND_DOWN_HOUR, 23)
            ?: 23
    }

    fun setWindDownHour(context: Context, hour: Int) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putInt(KEY_WIND_DOWN_HOUR, hour)
            .apply()
    }

    fun getDvrStorageBudgetMb(context: Context?): Int {
        return context?.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            ?.getInt(KEY_DVR_BUDGET_MB, 2048)
            ?: 2048
    }

    fun setDvrStorageBudgetMb(context: Context, budgetMb: Int) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putInt(KEY_DVR_BUDGET_MB, budgetMb.coerceIn(512, 8192))
            .apply()
    }

    internal fun normalizeDismissedShowMap(raw: String, nowMs: Long): Pair<Map<String, Long>, Boolean> {
        val obj = org.json.JSONObject(raw)
        val kept = linkedMapOf<String, Long>()
        val keys = obj.keys()
        var changed = false
        while (keys.hasNext()) {
            val rawKey = keys.next()
            val normKey = rawKey.trim().lowercase()
            val exp = obj.optLong(rawKey, 0L)
            if (normKey.isBlank() || exp <= nowMs) {
                changed = true
                continue
            }
            if (normKey != rawKey) changed = true
            val prev = kept[normKey]
            if (prev == null) {
                kept[normKey] = exp
            } else {
                changed = true
                kept[normKey] = maxOf(prev, exp)
            }
        }
        return kept to changed
    }

    fun getDismissedShowKeys(context: Context?, nowMs: Long = System.currentTimeMillis()): Set<String> {
        val prefs = context?.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE) ?: return emptySet()
        val raw = prefs.getString(KEY_DISMISSED_SHOWS_JSON, null) ?: return emptySet()
        return try {
            val (kept, changed) = normalizeDismissedShowMap(raw, nowMs)
            if (changed) {
                val cleaned = org.json.JSONObject()
                for ((k, v) in kept) cleaned.put(k, v)
                prefs.edit().putString(KEY_DISMISSED_SHOWS_JSON, cleaned.toString()).apply()
            }
            kept.keys
        } catch (_: Exception) {
            emptySet()
        }
    }

    fun dismissShowKey(context: Context, showKey: String, nowMs: Long = System.currentTimeMillis()) {
        val norm = showKey.trim().lowercase()
        if (norm.isBlank()) return
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val obj = try {
            org.json.JSONObject(prefs.getString(KEY_DISMISSED_SHOWS_JSON, "{}") ?: "{}")
        } catch (_: Exception) {
            org.json.JSONObject()
        }
        obj.put(norm, nowMs + DISMISS_TTL_MS)
        prefs.edit().putString(KEY_DISMISSED_SHOWS_JSON, obj.toString()).apply()
    }

    fun clearDismissedShows(context: Context) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .remove(KEY_DISMISSED_SHOWS_JSON)
            .apply()
    }

    fun getThemeMode(context: Context): String {
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getString(KEY_THEME_MODE, "system") ?: "system"
    }

    fun setThemeMode(context: Context, mode: String) {
        val safe = when (mode) {
            "light", "dark", "amoled", "system" -> mode
            else -> "system"
        }
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_THEME_MODE, safe)
            .apply()
    }

    fun getAudioDspMode(context: Context): String {
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getString(KEY_AUDIO_DSP_MODE, "dialogue") ?: "dialogue"
    }

    fun setAudioDspMode(context: Context, mode: String) {
        val safe = when (mode) {
            "off", "dialogue", "night" -> mode
            else -> "dialogue"
        }
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_AUDIO_DSP_MODE, safe)
            .apply()
    }

    /** Max video height when on cellular/metered networks (0 = Auto/Max HD). */
    fun getDataSaverHeight(context: Context): Int {
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getInt(KEY_DATA_SAVER_HEIGHT, 0)
    }

    fun setDataSaverHeight(context: Context, maxHeight: Int) {
        val safe = if (maxHeight in listOf(0, 480, 720, 1080)) maxHeight else 0
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putInt(KEY_DATA_SAVER_HEIGHT, safe)
            .apply()
    }

    fun isAutoCcOnMuteEnabled(context: Context): Boolean {
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getBoolean(KEY_AUTO_CC_ON_MUTE, false)
    }

    fun setAutoCcOnMuteEnabled(context: Context, enabled: Boolean) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putBoolean(KEY_AUTO_CC_ON_MUTE, enabled)
            .apply()
    }

    fun getSyncCode(context: Context): String {
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getString(KEY_SYNC_CODE, "")?.trim()?.uppercase().orEmpty()
    }

    fun setSyncCode(context: Context, code: String) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_SYNC_CODE, code.trim().uppercase())
            .apply()
    }

    fun getLastSyncAt(context: Context): Long {
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getLong(KEY_LAST_SYNC_AT, 0L)
    }

    fun setLastSyncAt(context: Context, epochMs: Long) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putLong(KEY_LAST_SYNC_AT, epochMs)
            .apply()
    }

    fun getRawDismissedShowsJson(context: Context): org.json.JSONObject {
        val raw = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getString(KEY_DISMISSED_SHOWS_JSON, "{}") ?: "{}"
        return try {
            org.json.JSONObject(raw)
        } catch (_: Exception) {
            org.json.JSONObject()
        }
    }

    fun replaceDismissedShowsJson(context: Context, obj: org.json.JSONObject) {
        val cleaned = org.json.JSONObject()
        val keys = obj.keys()
        while (keys.hasNext()) {
            val rawKey = keys.next()
            val normKey = rawKey.trim().lowercase()
            val exp = obj.optLong(rawKey, 0L)
            if (normKey.isBlank() || exp <= 0L) continue
            val prev = cleaned.optLong(normKey, 0L)
            cleaned.put(normKey, maxOf(prev, exp))
        }
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_DISMISSED_SHOWS_JSON, cleaned.toString())
            .apply()
    }

    fun resetDefaults(context: Context) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .remove(KEY_WORKER_URL)
            .remove(KEY_CUSTOM_PLAYLIST_URL)
            .remove(KEY_PROXY_SHIELD_MODE)
            .remove(KEY_WORKER_API_KEY)
            .remove(LEGACY_KEY_GEMINI_API_KEY)
            .remove(LEGACY_KEY_GEMINI_MODEL)
            .remove(LEGACY_KEY_AI_ENABLED)
            .apply()
    }
}
