package com.naksh.liteiptv.data

import android.content.Context
import android.content.SharedPreferences
import com.naksh.liteiptv.model.Channel

/**
 * Lightweight, zero-overhead Favorites manager backed by local SharedPreferences.
 * Stores favorited channel IDs in a persistent set.
 */
class FavoritesManager(context: Context) {
    private val prefs: SharedPreferences = context.getSharedPreferences("vibetv_favorites_prefs", Context.MODE_PRIVATE)
    private val key = "favorite_channel_ids"

    fun isFavorite(channelId: Int): Boolean {
        val set = prefs.getStringSet(key, emptySet()) ?: emptySet()
        return set.contains(channelId.toString())
    }

    fun toggleFavorite(channelId: Int): Boolean {
        val currentSet = prefs.getStringSet(key, emptySet())?.toMutableSet() ?: mutableSetOf()
        val idStr = channelId.toString()
        val isNowFavorite = if (currentSet.contains(idStr)) {
            currentSet.remove(idStr)
            false
        } else {
            currentSet.add(idStr)
            true
        }
        prefs.edit().putStringSet(key, currentSet).apply()
        return isNowFavorite
    }

    fun getFavoriteCount(channels: List<Channel>): Int {
        val set = prefs.getStringSet(key, emptySet()) ?: emptySet()
        return channels.count { set.contains(it.id.toString()) }
    }

    fun getFavoriteIds(): Set<Int> {
        val set = prefs.getStringSet(key, emptySet()) ?: emptySet()
        return set.mapNotNull { it.toIntOrNull() }.toSet()
    }
}
