package com.naksh.liteiptv.mobile.ai

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Persists daily AI recommendations and today's 22-channel EPG snapshot locally
 * so Home UI, 24h Guide badges, and Boot/Alarm schedulers operate offline with zero latency.
 */
class RecommendationStore(private val context: Context) {

    companion object {
        private const val CURATION_FILE = "daily_ai_curation.json"
        private const val EPG_SNAPSHOT_FILE = "daily_epg_snapshot.json"
        private val FILE_LOCK = Any()
    }

    fun saveCuration(curation: DailyAiCuration) {
        val root = JSONObject().apply {
            put("ist_date", curation.istDate)
            put("generated_at_ms", curation.generatedAtMs)
            put("model_used", curation.modelUsed)
            put(
                "daily_top_5",
                JSONArray().apply {
                    for (item in curation.dailyTop5) {
                        put(
                            JSONObject().apply {
                                put("rank", item.rank)
                                put("channel_id", item.channelId)
                                put("channel_name", item.channelName)
                                put("title", item.title)
                                put("start_epoch", item.startEpoch)
                                put("end_epoch", item.endEpoch)
                                put("start_time_str", item.startTimeStr)
                                put("reason", item.reason)
                                put("badge", item.badge)
                            }
                        )
                    }
                }
            )
            put(
                "channel_best_picks",
                JSONArray().apply {
                    for ((cid, picks) in curation.channelBestPicks) {
                        put(
                            JSONObject().apply {
                                put("channel_id", cid)
                                put(
                                    "picks",
                                    JSONArray().apply {
                                        for (p in picks) {
                                            put(
                                                JSONObject().apply {
                                                    put("channel_id", p.channelId)
                                                    put("channel_name", p.channelName)
                                                    put("title", p.title)
                                                    put("start_epoch", p.startEpoch)
                                                    put("end_epoch", p.endEpoch)
                                                    put("start_time_str", p.startTimeStr)
                                                    put("reason", p.reason)
                                                    put("is_signature", p.isSignature)
                                                }
                                            )
                                        }
                                    }
                                )
                            }
                        )
                    }
                }
            )
        }
        atomicWriteText(File(context.filesDir, CURATION_FILE), root.toString())
    }

    private fun atomicWriteText(target: File, content: String) = synchronized(FILE_LOCK) {
        val tmp = File(target.parentFile, "${target.name}.${Thread.currentThread().id}.tmp")
        tmp.writeText(content, Charsets.UTF_8)
        if (!tmp.renameTo(target)) {
            target.writeText(content, Charsets.UTF_8)
            tmp.delete()
        }
    }

    fun loadCuration(): DailyAiCuration? {
        val file = File(context.filesDir, CURATION_FILE)
        if (!file.exists() || file.length() == 0L) return null
        return try {
            val root = JSONObject(file.readText(Charsets.UTF_8))
            val top5 = mutableListOf<AiTopPick>()
            val topArr = root.optJSONArray("daily_top_5") ?: JSONArray()
            for (i in 0 until topArr.length()) {
                val obj = topArr.optJSONObject(i) ?: continue
                top5.add(
                    AiTopPick(
                        rank = obj.optInt("rank", i + 1),
                        channelId = obj.optInt("channel_id", 0),
                        channelName = obj.optString("channel_name", "VibeTV"),
                        title = obj.optString("title", ""),
                        startEpoch = obj.optLong("start_epoch", 0L),
                        endEpoch = obj.optLong("end_epoch", 0L),
                        startTimeStr = obj.optString("start_time_str", ""),
                        reason = obj.optString("reason", ""),
                        badge = obj.optString("badge", "Top Pick")
                    )
                )
            }

            val channelMap = linkedMapOf<Int, List<AiChannelPick>>()
            val chArr = root.optJSONArray("channel_best_picks") ?: JSONArray()
            for (i in 0 until chArr.length()) {
                val entry = chArr.optJSONObject(i) ?: continue
                val cid = entry.optInt("channel_id", 0)
                val picksArr = entry.optJSONArray("picks") ?: continue
                val list = mutableListOf<AiChannelPick>()
                for (j in 0 until picksArr.length()) {
                    val p = picksArr.optJSONObject(j) ?: continue
                    list.add(
                        AiChannelPick(
                            channelId = p.optInt("channel_id", cid),
                            channelName = p.optString("channel_name", "VibeTV"),
                            title = p.optString("title", ""),
                            startEpoch = p.optLong("start_epoch", 0L),
                            endEpoch = p.optLong("end_epoch", 0L),
                            startTimeStr = p.optString("start_time_str", ""),
                            reason = p.optString("reason", ""),
                            isSignature = p.optBoolean("is_signature", false)
                        )
                    )
                }
                if (cid > 0 && list.isNotEmpty()) {
                    channelMap[cid] = list
                }
            }

            DailyAiCuration(
                istDate = root.optString("ist_date", ""),
                generatedAtMs = root.optLong("generated_at_ms", 0L),
                modelUsed = root.optString("model_used", ""),
                dailyTop5 = top5,
                channelBestPicks = channelMap
            )
        } catch (_: Exception) {
            null
        }
    }

    fun saveEpgSnapshot(bundles: List<ChannelEpgBundle>) {
        val arr = JSONArray()
        for (b in bundles) {
            val slotsArr = JSONArray()
            for (s in b.slots) {
                slotsArr.put(
                    JSONObject().apply {
                        put("slot_id", s.slotId)
                        put("title", s.title)
                        put("desc", s.description)
                        put("start", s.startEpoch)
                        put("end", s.endEpoch)
                        put("start_str", s.startTimeStr)
                    }
                )
            }
            arr.put(
                JSONObject().apply {
                    put("channel_id", b.channelId)
                    put("channel_name", b.channelName)
                    put("category", b.category)
                    put("language", b.language)
                    put("slots", slotsArr)
                }
            )
        }
        atomicWriteText(File(context.filesDir, EPG_SNAPSHOT_FILE), arr.toString())
    }

    fun loadEpgSnapshot(): List<ChannelEpgBundle> {
        val file = File(context.filesDir, EPG_SNAPSHOT_FILE)
        if (!file.exists() || file.length() == 0L) return emptyList()
        return try {
            val arr = JSONArray(file.readText(Charsets.UTF_8))
            val out = mutableListOf<ChannelEpgBundle>()
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val cid = obj.optInt("channel_id", 0)
                val cname = obj.optString("channel_name", "VibeTV")
                val slotsArr = obj.optJSONArray("slots") ?: JSONArray()
                val slots = mutableListOf<EpgSlotCandidate>()
                for (j in 0 until slotsArr.length()) {
                    val s = slotsArr.optJSONObject(j) ?: continue
                    slots.add(
                        EpgSlotCandidate(
                            slotId = s.optInt("slot_id", j + 1),
                            channelId = cid,
                            channelName = cname,
                            title = s.optString("title", ""),
                            description = s.optString("desc", ""),
                            startEpoch = s.optLong("start", 0L),
                            endEpoch = s.optLong("end", 0L),
                            startTimeStr = s.optString("start_str", "")
                        )
                    )
                }
                out.add(
                    ChannelEpgBundle(
                        channelId = cid,
                        channelName = cname,
                        category = obj.optString("category", ""),
                        language = obj.optString("language", "English"),
                        slots = slots
                    )
                )
            }
            out
        } catch (_: Exception) {
            emptyList()
        }
    }
}
