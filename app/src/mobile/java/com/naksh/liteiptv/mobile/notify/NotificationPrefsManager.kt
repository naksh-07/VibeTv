package com.naksh.liteiptv.mobile.notify

import android.content.Context
import android.content.SharedPreferences
import com.naksh.liteiptv.data.FavoritesManager

/**
 * Persists user preferences for pre-show notifications (5 minutes prior):
 * - Daily Top 5 toggle
 * - Per-channel Best Pick toggles (defaults to Favorites until customized)
 * - Followed Show keywords (triggers on any matching show in 24h EPG)
 * - One-off show slot alarms ("channelId_startEpoch")
 */
class NotificationPrefsManager(private val context: Context) {

    private val prefs: SharedPreferences =
        context.getSharedPreferences("vibetv_notify_prefs", Context.MODE_PRIVATE)

    companion object {
        private const val KEY_TOP5_ENABLED = "notify_top5_enabled"
        private const val KEY_CHANNEL_IDS = "notify_channel_ids"
        private const val KEY_CHANNELS_CUSTOMIZED = "notify_channels_customized"
        private const val KEY_FOLLOWED_SHOWS = "followed_show_titles"
        private const val KEY_AUTO_RECORD_SHOWS = "auto_record_show_titles"
        private const val KEY_MANUAL_SLOT_KEYS = "manual_slot_alarm_keys"
        private const val KEY_SCHEDULED_ALARM_IDS = "scheduled_alarm_request_codes"

        fun normalizeShowKey(rawTitle: String): String {
            return rawTitle
                .trim()
                .lowercase()
                .replace(Regex("\\s+"), " ")
        }

        /**
         * Series-level normalized key: strips episode subtitles after ':' or ' - ' and S01E02 tags
         * so following "Planet Earth: Frozen Worlds" reliably matches all Planet Earth episodes.
         */
        fun normalizeSeriesKey(rawTitle: String): String {
            val base = rawTitle
                .trim()
                .lowercase()
                .substringBefore(":")
                .substringBefore(" - ")
                .replace(Regex("\\bs\\d+\\s*e\\d+\\b"), "")
                .replace(Regex("\\b(ep|episode)\\.?\\s*\\d+\\b"), "")
                .replace(Regex("\\s+"), " ")
                .trim()
            return if (base.length >= 4) base else normalizeShowKey(rawTitle)
        }

        fun matchesFollowRule(rawTitle: String, rules: Set<String>): Boolean {
            if (rules.isEmpty()) return false
            val exact = normalizeShowKey(rawTitle)
            val series = normalizeSeriesKey(rawTitle)
            if (exact.isBlank()) return false
            return rules.any { fw ->
                fw.isNotBlank() && (exact == fw || series == fw || (fw.length >= 4 && series.contains(fw)))
            }
        }
    }

    fun isTop5NotificationsEnabled(): Boolean {
        return prefs.getBoolean(KEY_TOP5_ENABLED, true)
    }

    fun setTop5NotificationsEnabled(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_TOP5_ENABLED, enabled).apply()
    }

    fun getNotifyChannelIds(): Set<Int> {
        if (!prefs.getBoolean(KEY_CHANNELS_CUSTOMIZED, false)) {
            return FavoritesManager(context).getFavoriteIds()
        }
        val set = prefs.getStringSet(KEY_CHANNEL_IDS, emptySet()) ?: emptySet()
        return set.mapNotNull { it.toIntOrNull() }.toSet()
    }

    fun isChannelNotifyEnabled(channelId: Int): Boolean {
        return getNotifyChannelIds().contains(channelId)
    }

    fun setNotifyChannelIds(channelIds: Set<Int>) {
        prefs.edit()
            .putBoolean(KEY_CHANNELS_CUSTOMIZED, true)
            .putStringSet(KEY_CHANNEL_IDS, channelIds.map { it.toString() }.toSet())
            .apply()
    }

    fun toggleNotifyChannel(channelId: Int): Boolean = synchronized(PREFS_LOCK) {
        val current = getNotifyChannelIds().toMutableSet()
        val nowEnabled = if (current.contains(channelId)) {
            current.remove(channelId)
            false
        } else {
            current.add(channelId)
            true
        }
        setNotifyChannelIds(current)
        nowEnabled
    }

    fun getFollowedShows(): Set<String> {
        return prefs.getStringSet(KEY_FOLLOWED_SHOWS, emptySet())?.toSet() ?: emptySet()
    }

    fun replaceFollowedShows(keys: Set<String>) {
        prefs.edit().putStringSet(KEY_FOLLOWED_SHOWS, keys).apply()
    }

    fun isShowFollowed(rawTitle: String): Boolean {
        val exact = normalizeShowKey(rawTitle)
        val series = normalizeSeriesKey(rawTitle)
        if (exact.isBlank()) return false
        return getFollowedShows().any { followed ->
            exact == followed || series == followed || (followed.length >= 4 && series.contains(followed))
        }
    }

    fun toggleFollowShow(rawTitle: String): Boolean = synchronized(PREFS_LOCK) {
        val key = normalizeSeriesKey(rawTitle)
        if (key.isBlank()) return false
        val current = prefs.getStringSet(KEY_FOLLOWED_SHOWS, emptySet())?.toMutableSet() ?: mutableSetOf()
        val isNowFollowed = if (current.contains(key)) {
            current.remove(key)
            false
        } else {
            current.add(key)
            true
        }
        val editor = prefs.edit().putStringSet(KEY_FOLLOWED_SHOWS, current)
        if (!isNowFollowed) {
            val autoSet = prefs.getStringSet(KEY_AUTO_RECORD_SHOWS, emptySet())?.toMutableSet()
            if (autoSet != null && autoSet.remove(key)) {
                editor.putStringSet(KEY_AUTO_RECORD_SHOWS, autoSet)
            }
        }
        editor.apply()
        isNowFollowed
    }

    fun removeFollowedShow(normalizedKey: String) = synchronized(PREFS_LOCK) {
        val current = prefs.getStringSet(KEY_FOLLOWED_SHOWS, emptySet())?.toMutableSet() ?: mutableSetOf()
        val autoSet = prefs.getStringSet(KEY_AUTO_RECORD_SHOWS, emptySet())?.toMutableSet() ?: mutableSetOf()
        val changedFollow = current.remove(normalizedKey)
        val changedAuto = autoSet.remove(normalizedKey)
        if (!changedFollow && !changedAuto) return@synchronized
        val editor = prefs.edit()
        if (changedFollow) editor.putStringSet(KEY_FOLLOWED_SHOWS, current)
        if (changedAuto) editor.putStringSet(KEY_AUTO_RECORD_SHOWS, autoSet)
        editor.apply()
    }

    fun getAutoRecordShows(): Set<String> {
        return prefs.getStringSet(KEY_AUTO_RECORD_SHOWS, emptySet())?.toSet() ?: emptySet()
    }

    fun isShowAutoRecordEnabled(rawTitle: String): Boolean {
        val series = normalizeSeriesKey(rawTitle)
        return getAutoRecordShows().contains(series)
    }

    fun toggleAutoRecordShow(rawTitle: String): Boolean = synchronized(PREFS_LOCK) {
        val key = normalizeSeriesKey(rawTitle)
        if (key.isBlank()) return false
        val follows = prefs.getStringSet(KEY_FOLLOWED_SHOWS, emptySet())?.toMutableSet() ?: mutableSetOf()
        val autoSet = prefs.getStringSet(KEY_AUTO_RECORD_SHOWS, emptySet())?.toMutableSet() ?: mutableSetOf()
        val enabled = if (autoSet.contains(key)) {
            autoSet.remove(key)
            false
        } else {
            autoSet.add(key)
            follows.add(key)
            true
        }
        prefs.edit()
            .putStringSet(KEY_FOLLOWED_SHOWS, follows)
            .putStringSet(KEY_AUTO_RECORD_SHOWS, autoSet)
            .apply()
        enabled
    }

    fun getManualSlotKeys(): Set<String> {
        return prefs.getStringSet(KEY_MANUAL_SLOT_KEYS, emptySet())?.toSet() ?: emptySet()
    }

    fun toggleManualSlot(channelId: Int, startEpoch: Long): Boolean = synchronized(PREFS_LOCK) {
        val key = "${channelId}_$startEpoch"
        val current = prefs.getStringSet(KEY_MANUAL_SLOT_KEYS, emptySet())?.toMutableSet() ?: mutableSetOf()
        val added = if (current.contains(key)) {
            current.remove(key)
            false
        } else {
            current.add(key)
            true
        }
        prefs.edit().putStringSet(KEY_MANUAL_SLOT_KEYS, current).apply()
        added
    }

    fun getTrackedAlarmIds(): Set<Int> {
        val set = prefs.getStringSet(KEY_SCHEDULED_ALARM_IDS, emptySet()) ?: emptySet()
        return set.mapNotNull { it.toIntOrNull() }.toSet()
    }

    fun saveTrackedAlarmIds(ids: Set<Int>) {
        prefs.edit().putStringSet(KEY_SCHEDULED_ALARM_IDS, ids.map { it.toString() }.toSet()).apply()
    }
}

private val PREFS_LOCK = Any()
