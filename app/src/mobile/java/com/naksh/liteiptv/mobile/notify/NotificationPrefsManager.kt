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
        private const val KEY_MANUAL_SLOT_KEYS = "manual_slot_alarm_keys"
        private const val KEY_SCHEDULED_ALARM_IDS = "scheduled_alarm_request_codes"

        fun normalizeShowKey(rawTitle: String): String {
            return rawTitle
                .trim()
                .lowercase()
                .replace(Regex("\\s+"), " ")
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

    fun toggleNotifyChannel(channelId: Int): Boolean {
        val current = getNotifyChannelIds().toMutableSet()
        val nowEnabled = if (current.contains(channelId)) {
            current.remove(channelId)
            false
        } else {
            current.add(channelId)
            true
        }
        setNotifyChannelIds(current)
        return nowEnabled
    }

    fun getFollowedShows(): Set<String> {
        return prefs.getStringSet(KEY_FOLLOWED_SHOWS, emptySet())?.toSet() ?: emptySet()
    }

    fun isShowFollowed(rawTitle: String): Boolean {
        val key = normalizeShowKey(rawTitle)
        if (key.isBlank()) return false
        val baseSeries = key.substringBefore(":").trim()
        return getFollowedShows().any { followed ->
            key == followed || (baseSeries.length >= 4 && baseSeries == followed)
        }
    }

    fun toggleFollowShow(rawTitle: String): Boolean {
        val key = normalizeShowKey(rawTitle)
        if (key.isBlank()) return false
        val current = prefs.getStringSet(KEY_FOLLOWED_SHOWS, emptySet())?.toMutableSet() ?: mutableSetOf()
        val isNowFollowed = if (current.contains(key)) {
            current.remove(key)
            false
        } else {
            current.add(key)
            true
        }
        prefs.edit().putStringSet(KEY_FOLLOWED_SHOWS, current).apply()
        return isNowFollowed
    }

    fun removeFollowedShow(normalizedKey: String) {
        val current = prefs.getStringSet(KEY_FOLLOWED_SHOWS, emptySet())?.toMutableSet() ?: return
        current.remove(normalizedKey)
        prefs.edit().putStringSet(KEY_FOLLOWED_SHOWS, current).apply()
    }

    fun getManualSlotKeys(): Set<String> {
        return prefs.getStringSet(KEY_MANUAL_SLOT_KEYS, emptySet())?.toSet() ?: emptySet()
    }

    fun toggleManualSlot(channelId: Int, startEpoch: Long): Boolean {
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
        return added
    }

    fun getTrackedAlarmIds(): Set<Int> {
        val set = prefs.getStringSet(KEY_SCHEDULED_ALARM_IDS, emptySet()) ?: emptySet()
        return set.mapNotNull { it.toIntOrNull() }.toSet()
    }

    fun saveTrackedAlarmIds(ids: Set<Int>) {
        prefs.edit().putStringSet(KEY_SCHEDULED_ALARM_IDS, ids.map { it.toString() }.toSet()).apply()
    }
}
