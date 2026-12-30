package com.naksh.liteiptv.mobile.dvr

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

data class DvrBookmark(
    val id: String,
    val positionMs: Long,
    val label: String,
    val createdAtMs: Long
)

/**
 * Lightweight local store for DVR playback bookmarks ("Moments") — jump straight back to
 * favorite documentary scenes, comedy punchlines, or key timestamps.
 */
object DvrBookmarkStore {
    private const val PREFS = "vibetv_dvr_bookmarks"

    fun getBookmarks(context: Context, recordingId: String): List<DvrBookmark> {
        val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString(recordingId, null) ?: return emptyList()
        return try {
            val arr = JSONArray(raw)
            buildList {
                for (i in 0 until arr.length()) {
                    val o = arr.optJSONObject(i) ?: continue
                    add(
                        DvrBookmark(
                            id = o.optString("id", "$i"),
                            positionMs = o.optLong("pos", 0L),
                            label = o.optString("label", "Moment"),
                            createdAtMs = o.optLong("ts", 0L)
                        )
                    )
                }
            }.sortedBy { it.positionMs }
        } catch (_: Exception) {
            emptyList()
        }
    }

    fun addBookmark(context: Context, recordingId: String, positionMs: Long, label: String): DvrBookmark {
        val list = getBookmarks(context, recordingId).toMutableList()
        val bm = DvrBookmark(
            id = "bm_${System.currentTimeMillis()}",
            positionMs = positionMs.coerceAtLeast(0L),
            label = label.trim().ifBlank { "Moment" },
            createdAtMs = System.currentTimeMillis()
        )
        // Avoid duplicates within 3 seconds of an existing bookmark
        list.removeAll { kotlin.math.abs(it.positionMs - bm.positionMs) < 3_000L }
        list.add(bm)
        save(context, recordingId, list.sortedBy { it.positionMs })
        return bm
    }

    fun removeBookmark(context: Context, recordingId: String, bookmarkId: String) {
        val list = getBookmarks(context, recordingId).filterNot { it.id == bookmarkId }
        save(context, recordingId, list)
    }

    fun removeBookmarksForRecording(context: Context, recordingId: String) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .remove(recordingId)
            .apply()
    }

    fun pruneOrphanBookmarks(context: Context, activeRecordingIds: Set<String>): Int {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val orphans = prefs.all.keys.filter { it !in activeRecordingIds }
        if (orphans.isEmpty()) return 0
        val editor = prefs.edit()
        orphans.forEach { editor.remove(it) }
        editor.apply()
        return orphans.size
    }

    private fun save(context: Context, recordingId: String, list: List<DvrBookmark>) {
        val arr = JSONArray()
        for (b in list) {
            arr.put(
                JSONObject().apply {
                    put("id", b.id)
                    put("pos", b.positionMs)
                    put("label", b.label)
                    put("ts", b.createdAtMs)
                }
            )
        }
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(recordingId, arr.toString())
            .apply()
    }
}
