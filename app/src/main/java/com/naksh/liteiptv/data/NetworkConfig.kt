package com.naksh.liteiptv.data

import android.content.Context

object NetworkConfig {
    const val DEFAULT_WORKER_URL = "https://vibetv-backend.riyasaksena502.workers.dev"
    const val DEFAULT_PLAYLIST_URL = "https://raw.githubusercontent.com/naksh-07/VibeTv/master/dist/master_catalog.json"
    const val USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"

    private const val PREFS_NAME = "vibetv_mobile_prefs"
    private const val KEY_WORKER_URL = "pref_worker_base_url"
    private const val KEY_CUSTOM_PLAYLIST_URL = "pref_custom_playlist_url"
    private const val KEY_PROXY_SHIELD_MODE = "pref_proxy_shield_mode"
    private const val KEY_WORKER_API_KEY = "pref_worker_api_key"

    fun getWorkerBaseUrl(context: Context?): String {
        val raw = context?.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            ?.getString(KEY_WORKER_URL, null)
            ?.trim()
        return if (!raw.isNullOrBlank()) raw.trimEnd('/') else DEFAULT_WORKER_URL
    }

    fun setWorkerBaseUrl(context: Context, url: String) {
        val cleaned = url.trim().trimEnd('/')
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_WORKER_URL, cleaned)
            .apply()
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

    fun resetDefaults(context: Context) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .remove(KEY_WORKER_URL)
            .remove(KEY_CUSTOM_PLAYLIST_URL)
            .remove(KEY_PROXY_SHIELD_MODE)
            .remove(KEY_WORKER_API_KEY)
            .apply()
    }
}
