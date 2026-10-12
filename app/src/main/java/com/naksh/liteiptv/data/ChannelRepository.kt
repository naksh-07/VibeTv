package com.naksh.liteiptv.data

import android.content.Context
import android.content.SharedPreferences
import com.naksh.liteiptv.model.Channel
import org.json.JSONArray
import java.io.BufferedReader

class ChannelRepository(private val context: Context) {

    private val prefs: SharedPreferences =
        context.getSharedPreferences("lite_iptv_prefs", Context.MODE_PRIVATE)

    private val channels = mutableListOf<Channel>()

    companion object {
        private const val KEY_LAST_CHANNEL_ID = "key_last_channel_id"
    }

    fun loadChannels(): List<Channel> {
        if (channels.isNotEmpty()) return channels

        try {
            context.assets.open("channels.json").use { inputStream ->
                val jsonStr = inputStream.bufferedReader().use { it.readText() }
                val array = JSONArray(jsonStr)
                for (i in 0 until array.length()) {
                    val obj = array.getJSONObject(i)
                    channels.add(
                        Channel(
                            id = obj.getInt("id"),
                            name = obj.getString("name"),
                            category = obj.getString("category"),
                            streamUrl = obj.getString("streamUrl")
                        )
                    )
                }
            }
        } catch (e: Exception) {
            e.printStackTrace()
        }

        return channels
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
