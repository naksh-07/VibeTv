package com.naksh.liteiptv.mobile.ai

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * Google AI Studio (Gemini API) single-request daily curator.
 *
 * Sends one compact structured request per day containing all 22 channels' 24h EPG
 * and enforces strict JSON output grounded back to real EPG slot IDs (zero hallucinated showtimes).
 */
class GeminiRecommendationEngine {

    sealed class KeyValidationResult {
        data class Valid(val resolvedModel: String) : KeyValidationResult()
        data class Invalid(val message: String) : KeyValidationResult()
    }

    sealed class CurationResult {
        data class Success(val curation: DailyAiCuration) : CurationResult()
        data class Failure(val message: String) : CurationResult()
    }

    companion object {
        private const val BASE_URL = "https://generativelanguage.googleapis.com/v1beta"
        private const val CONNECT_TIMEOUT_MS = 12_000
        private const val READ_TIMEOUT_MS = 45_000

        private val FALLBACK_FLASH_MODELS = listOf(
            "gemini-3.5-flash-lite",
            "gemini-3.8-flash",
            "gemini-flash-latest",
            "gemini-3.6-flash",
            "gemini-2.5-flash-lite"
        )

        data class UserTasteProfile(
            val favoriteChannelIds: Set<Int> = emptySet(),
            val followedShowKeys: Set<String> = emptySet(),
            val dismissedShowKeys: Set<String> = emptySet(),
            val windDownHourIst: Int = 23
        )

        /**
         * Builds the single-request daily prompt across all channels with real slot IDs
         * and local-only anti-doomscroll taste preferences.
         */
        fun buildPrompt(
            channels: List<ChannelEpgBundle>,
            istDate: String,
            tasteProfile: UserTasteProfile = UserTasteProfile()
        ): String {
            val sb = StringBuilder()
            sb.appendLine("You are VibeTV's calm, mindful daily TV curator for an Indian viewer (timezone IST, date $istDate).")
            sb.appendLine("The viewer wants a FINITE, intentional alternative to endless YouTube/Instagram/Reddit scrolling — fewer, higher-quality choices that respect their time and energy.")
            if (tasteProfile.favoriteChannelIds.isNotEmpty()) {
                sb.appendLine("FAVORITE CHANNEL IDs (give gentle priority): ${tasteProfile.favoriteChannelIds.sorted().joinToString(",")}")
            }
            if (tasteProfile.followedShowKeys.isNotEmpty()) {
                sb.appendLine("FOLLOWED SERIES (highlight if airing today): ${tasteProfile.followedShowKeys.take(12).joinToString("; ")}")
            }
            if (tasteProfile.dismissedShowKeys.isNotEmpty()) {
                sb.appendLine("SKIP / DO NOT RECOMMEND: ${tasteProfile.dismissedShowKeys.take(20).joinToString("; ")}")
            }
            if (tasteProfile.windDownHourIst in 18..23) {
                sb.appendLine("WIND-DOWN: After ${tasteProfile.windDownHourIst}:00 IST, favor calmer documentaries/cinema over loud filler.")
            }
            sb.appendLine()
            sb.appendLine("TASK (return strict JSON matching schema):")
            sb.appendLine("1) daily_top_5: Pick the 5 MOST genuinely rewarding shows across ALL channels today.")
            sb.appendLine("   - Maximize channel diversity (5 distinct channels).")
            sb.appendLine("   - Favor standout documentaries, acclaimed cinema, flagship originals, or compelling live events over repetitive filler.")
            sb.appendLine("   - Prefer accessible waking/evening IST hours (7:00 AM - ${if (tasteProfile.windDownHourIst in 18..23) "${tasteProfile.windDownHourIst}:00" else "23:30"} IST) when quality is tied.")
            sb.appendLine("   - Keep badge calm & concise (2 words, e.g. 'Worth Watching', 'Deep Dive', 'Classic Film') and reason under 85 chars.")
            sb.appendLine("2) channel_best_picks: For each channel with shows, pick 1-2 SIGNATURE standout shows airing today (mark is_signature=true on #1).")
            sb.appendLine("3) STRICT GROUNDING: Only reference exact channel_id and slot_id integers shown below.")
            sb.appendLine()
            sb.appendLine("CHANNELS & 24H SLOTS:")

            for (ch in channels) {
                if (ch.slots.isEmpty()) continue
                val favTag = if (ch.channelId in tasteProfile.favoriteChannelIds) " [FAV]" else ""
                sb.appendLine("CHANNEL id=${ch.channelId} | name=${ch.channelName}$favTag | category=${ch.category} | lang=${ch.language}")
                for (slot in ch.slots) {
                    val descPart = if (slot.description.isNotBlank()) " — ${slot.description}" else ""
                    sb.appendLine("  slot=${slot.slotId} | ${slot.startTimeStr} | ${slot.title}$descPart")
                }
            }
            return sb.toString()
        }

        /**
         * OpenAPI-compatible responseSchema for Gemini Structured Outputs.
         */
        fun buildRequestBody(prompt: String): JSONObject {
            val topPickSchema = JSONObject().apply {
                put("type", "OBJECT")
                put(
                    "properties",
                    JSONObject().apply {
                        put("channel_id", JSONObject().put("type", "INTEGER"))
                        put("slot_id", JSONObject().put("type", "INTEGER"))
                        put("badge", JSONObject().put("type", "STRING"))
                        put("reason", JSONObject().put("type", "STRING"))
                    }
                )
                put("required", JSONArray(listOf("channel_id", "slot_id", "badge", "reason")))
            }

            val singleChannelPickSchema = JSONObject().apply {
                put("type", "OBJECT")
                put(
                    "properties",
                    JSONObject().apply {
                        put("slot_id", JSONObject().put("type", "INTEGER"))
                        put("reason", JSONObject().put("type", "STRING"))
                        put("is_signature", JSONObject().put("type", "BOOLEAN"))
                    }
                )
                put("required", JSONArray(listOf("slot_id", "reason", "is_signature")))
            }

            val channelEntrySchema = JSONObject().apply {
                put("type", "OBJECT")
                put(
                    "properties",
                    JSONObject().apply {
                        put("channel_id", JSONObject().put("type", "INTEGER"))
                        put(
                            "picks",
                            JSONObject().apply {
                                put("type", "ARRAY")
                                put("items", singleChannelPickSchema)
                            }
                        )
                    }
                )
                put("required", JSONArray(listOf("channel_id", "picks")))
            }

            val rootSchema = JSONObject().apply {
                put("type", "OBJECT")
                put(
                    "properties",
                    JSONObject().apply {
                        put(
                            "daily_top_5",
                            JSONObject().apply {
                                put("type", "ARRAY")
                                put("items", topPickSchema)
                            }
                        )
                        put(
                            "channel_best_picks",
                            JSONObject().apply {
                                put("type", "ARRAY")
                                put("items", channelEntrySchema)
                            }
                        )
                    }
                )
                put("required", JSONArray(listOf("daily_top_5", "channel_best_picks")))
            }

            val generationConfig = JSONObject().apply {
                put("temperature", 0.3)
                put("responseMimeType", "application/json")
                put("responseSchema", rootSchema)
            }

            val contents = JSONArray().put(
                JSONObject().put(
                    "parts",
                    JSONArray().put(JSONObject().put("text", prompt))
                )
            )

            return JSONObject().apply {
                put("contents", contents)
                put("generationConfig", generationConfig)
            }
        }

        /**
         * Parses Gemini JSON output and grounds every pick to real [EpgSlotCandidate] timestamps.
         * Rejects hallucinated IDs or invalid slots.
         */
        fun parseAndGroundResponse(
            rawJsonText: String,
            channels: List<ChannelEpgBundle>,
            istDate: String,
            modelUsed: String,
            nowMs: Long = System.currentTimeMillis()
        ): DailyAiCuration {
            val cleanedJson = stripMarkdownCodeFence(rawJsonText)
            val root = JSONObject(cleanedJson)

            val slotLookup = mutableMapOf<Pair<Int, Int>, EpgSlotCandidate>()
            val channelLookup = mutableMapOf<Int, ChannelEpgBundle>()
            for (ch in channels) {
                channelLookup[ch.channelId] = ch
                for (slot in ch.slots) {
                    slotLookup[ch.channelId to slot.slotId] = slot
                }
            }

            // 1. Parse and ground daily_top_5 (max 5, distinct slots)
            val top5List = mutableListOf<AiTopPick>()
            val seenTopKeys = mutableSetOf<String>()
            val topArr = root.optJSONArray("daily_top_5") ?: JSONArray()
            for (i in 0 until topArr.length()) {
                val obj = topArr.optJSONObject(i) ?: continue
                val cid = obj.optInt("channel_id", -1)
                val sid = obj.optInt("slot_id", -1)
                val slot = slotLookup[cid to sid] ?: continue
                val uniqueKey = "${cid}_${slot.startEpoch}"
                if (!seenTopKeys.add(uniqueKey)) continue

                top5List.add(
                    AiTopPick(
                        rank = top5List.size + 1,
                        channelId = cid,
                        channelName = slot.channelName,
                        title = slot.title,
                        startEpoch = slot.startEpoch,
                        endEpoch = slot.endEpoch,
                        startTimeStr = slot.startTimeStr,
                        reason = obj.optString("reason", "Top curated pick").trim().ifBlank { "Top curated pick" },
                        badge = obj.optString("badge", "Top Pick").trim().ifBlank { "Top Pick" }
                    )
                )
                if (top5List.size >= 5) break
            }
            // Sort chronologically by start time and re-number 1..N for easy day-planning
            val sortedTop5 = top5List.sortedBy { it.startEpoch }.mapIndexed { idx, item ->
                item.copy(rank = idx + 1)
            }

            // 2. Parse and ground channel_best_picks (1-2 picks per channel)
            val channelMap = linkedMapOf<Int, MutableList<AiChannelPick>>()
            val chArr = root.optJSONArray("channel_best_picks") ?: JSONArray()
            for (i in 0 until chArr.length()) {
                val entry = chArr.optJSONObject(i) ?: continue
                val cid = entry.optInt("channel_id", -1)
                if (!channelLookup.containsKey(cid)) continue
                val picksArr = entry.optJSONArray("picks") ?: continue
                val list = channelMap.getOrPut(cid) { mutableListOf() }
                val seenSlotIds = mutableSetOf<Int>()

                for (j in 0 until picksArr.length()) {
                    val pObj = picksArr.optJSONObject(j) ?: continue
                    val sid = pObj.optInt("slot_id", -1)
                    if (!seenSlotIds.add(sid)) continue
                    val slot = slotLookup[cid to sid] ?: continue
                    list.add(
                        AiChannelPick(
                            channelId = cid,
                            channelName = slot.channelName,
                            title = slot.title,
                            startEpoch = slot.startEpoch,
                            endEpoch = slot.endEpoch,
                            startTimeStr = slot.startTimeStr,
                            reason = pObj.optString("reason", "Channel highlight").trim().ifBlank { "Channel highlight" },
                            isSignature = pObj.optBoolean("is_signature", list.isEmpty())
                        )
                    )
                    if (list.size >= 2) break
                }
            }

            // Guarantee every channel with EPG slots has at least 1 deterministic fallback pick if AI skipped it
            for (ch in channels) {
                if (ch.slots.isEmpty()) continue
                val existing = channelMap[ch.channelId]
                if (existing.isNullOrEmpty()) {
                    val firstUpcoming = ch.slots.firstOrNull { it.endEpoch > nowMs } ?: ch.slots.first()
                    channelMap[ch.channelId] = mutableListOf(
                        AiChannelPick(
                            channelId = ch.channelId,
                            channelName = ch.channelName,
                            title = firstUpcoming.title,
                            startEpoch = firstUpcoming.startEpoch,
                            endEpoch = firstUpcoming.endEpoch,
                            startTimeStr = firstUpcoming.startTimeStr,
                            reason = "Featured on ${ch.channelName}",
                            isSignature = true
                        )
                    )
                }
            }

            return DailyAiCuration(
                istDate = istDate,
                generatedAtMs = nowMs,
                modelUsed = modelUsed,
                dailyTop5 = sortedTop5,
                channelBestPicks = channelMap
            )
        }

        /**
         * Cleans user-pasted Google AI Studio keys (strips whitespace/quotes, extracts single AIza... or AQ... token,
         * and deduplicates accidentally double-pasted identical keys).
         */
        fun sanitizeApiKey(raw: String): String {
            var cleaned = raw.trim().trim('"', '\'', '`', ' ', '\n', '\r', '\t')
            if (cleaned.isBlank()) return ""
            // Deduplicate accidental double-paste (e.g. key + key)
            if (cleaned.length >= 40 && cleaned.length % 2 == 0) {
                val half = cleaned.length / 2
                if (cleaned.substring(0, half) == cleaned.substring(half)) {
                    cleaned = cleaned.substring(0, half)
                }
            }
            // Extract valid Google AI Studio key token if pasted inside a sentence or env line
            Regex("""AIza[A-Za-z0-9_\-]{30,}""").find(cleaned)?.value?.let { return it }
            Regex("""AQ\.[A-Za-z0-9_\-\.]{20,}""").find(cleaned)?.value?.let { return it }
            return cleaned.replace(Regex("""\s+"""), "")
        }

        private fun stripMarkdownCodeFence(raw: String): String {
            val trimmed = raw.trim()
            if (!trimmed.startsWith("```")) return trimmed
            val firstNewline = trimmed.indexOf('\n')
            val lastFence = trimmed.lastIndexOf("```")
            return if (firstNewline != -1 && lastFence > firstNewline) {
                trimmed.substring(firstNewline + 1, lastFence).trim()
            } else {
                trimmed
            }
        }
    }

    suspend fun validateApiKey(apiKey: String, preferredModel: String): KeyValidationResult =
        withContext(Dispatchers.IO) {
            val cleanedKey = sanitizeApiKey(apiKey)
            if (cleanedKey.isBlank()) {
                return@withContext KeyValidationResult.Invalid("API key is empty")
            }

            // Try header auth first (standard AIza & newer AQ. keys), then ?key= fallback on 400/401
            val attempts = listOf(
                URL("$BASE_URL/models") to true,
                URL("$BASE_URL/models?key=${java.net.URLEncoder.encode(cleanedKey, "UTF-8")}") to false
            )
            var lastErr = "Network error"
            for ((url, useHeader) in attempts) {
                var conn: HttpURLConnection? = null
                try {
                    conn = (url.openConnection() as HttpURLConnection).apply {
                        requestMethod = "GET"
                        connectTimeout = CONNECT_TIMEOUT_MS
                        readTimeout = CONNECT_TIMEOUT_MS
                        if (useHeader) {
                            setRequestProperty("x-goog-api-key", cleanedKey)
                        }
                        setRequestProperty("Accept", "application/json")
                    }
                    val code = conn.responseCode
                    if (code == 200) {
                        val body = conn.inputStream.bufferedReader().use { it.readText() }
                        val availableFlash = extractAvailableFlashModel(body, preferredModel)
                        return@withContext KeyValidationResult.Valid(availableFlash)
                    }
                    val errBody = conn.errorStream?.bufferedReader()?.use { it.readText() }.orEmpty()
                    lastErr = parseGeminiErrorMessage(errBody).ifBlank { "HTTP $code" }
                    if (code != 400 && code != 401) break
                } catch (e: Exception) {
                    lastErr = e.message ?: "Network error"
                } finally {
                    conn?.disconnect()
                }
            }
            return@withContext KeyValidationResult.Invalid("$lastErr (len=${cleanedKey.length})")
        }

    suspend fun curateDailyShows(
        apiKey: String,
        preferredModel: String,
        channels: List<ChannelEpgBundle>,
        istDate: String = IstScheduleCalculator.currentIstDateString(),
        tasteProfile: UserTasteProfile = UserTasteProfile()
    ): CurationResult = withContext(Dispatchers.IO) {
        val cleanedKey = sanitizeApiKey(apiKey)
        if (cleanedKey.isBlank()) {
            return@withContext CurationResult.Failure("Google AI Studio API key is not configured.")
        }
        val nonEmptyChannels = channels.filter { it.slots.isNotEmpty() }
        if (nonEmptyChannels.isEmpty()) {
            return@withContext CurationResult.Failure("No EPG schedule slots available to curate.")
        }

        val prompt = buildPrompt(nonEmptyChannels, istDate, tasteProfile)
        val requestBody = buildRequestBody(prompt).toString()

        val candidates = buildList {
            val pref = preferredModel.trim()
            if (pref.isNotBlank() && pref != "gemini-2.5-flash" && pref != "gemini-2.0-flash" && pref != "gemini-1.5-flash") {
                add(pref)
            }
            for (fallback in FALLBACK_FLASH_MODELS) {
                if (!contains(fallback)) add(fallback)
            }
        }.toMutableList()

        val tried = mutableSetOf<String>()
        var dynamicDiscoveryDone = false
        var lastError = "Unable to reach Gemini API"
        var idx = 0
        while (idx < candidates.size) {
            val model = candidates[idx++]
            if (!tried.add(model)) continue
            var response = postGenerateContent(cleanedKey, model, requestBody)
            // Single polite backoff retry on 429 rate-limit before trying the next Flash model
            if (response is HttpCallResult.Error && response.httpCode == 429) {
                kotlinx.coroutines.delay(1800L)
                response = postGenerateContent(cleanedKey, model, requestBody)
            }
            when (response) {
                is HttpCallResult.Success -> {
                    val parsedResult = try {
                        val candidateText = extractCandidateText(response.body)
                        val curation = parseAndGroundResponse(
                            rawJsonText = candidateText,
                            channels = nonEmptyChannels,
                            istDate = istDate,
                            modelUsed = model
                        )
                        if (curation.dailyTop5.isEmpty() && curation.channelBestPicks.isEmpty()) {
                            null
                        } else {
                            curation
                        }
                    } catch (e: Exception) {
                        lastError = "Parse error ($model): ${e.message}"
                        null
                    }
                    if (parsedResult != null) {
                        return@withContext CurationResult.Success(parsedResult)
                    }
                }
                is HttpCallResult.Error -> {
                    lastError = response.message
                    // Only abort immediately on hard auth rejection (401/403); retry next model on 400/404/429/500/503/timeout
                    if (response.httpCode == 401 || response.httpCode == 403) {
                        break
                    }
                }
            }
            // If all static candidates were exhausted, dynamically discover live Flash models once
            if (idx >= candidates.size && !dynamicDiscoveryDone) {
                dynamicDiscoveryDone = true
                when (val disc = validateApiKey(cleanedKey, preferredModel)) {
                    is KeyValidationResult.Valid -> {
                        if (disc.resolvedModel !in tried) {
                            candidates.add(disc.resolvedModel)
                        }
                    }
                    is KeyValidationResult.Invalid -> Unit
                }
            }
        }

        CurationResult.Failure(lastError)
    }

    private sealed class HttpCallResult {
        data class Success(val body: String) : HttpCallResult()
        data class Error(val httpCode: Int, val message: String) : HttpCallResult()
    }

    private fun postGenerateContent(apiKey: String, model: String, jsonBody: String): HttpCallResult {
        var conn: HttpURLConnection? = null
        return try {
            val normalizedModel = model.removePrefix("models/")
            val url = URL("$BASE_URL/models/$normalizedModel:generateContent")
            conn = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                doOutput = true
                connectTimeout = CONNECT_TIMEOUT_MS
                readTimeout = READ_TIMEOUT_MS
                setRequestProperty("Content-Type", "application/json; charset=utf-8")
                setRequestProperty("x-goog-api-key", apiKey)
            }
            conn.outputStream.bufferedWriter(Charsets.UTF_8).use { it.write(jsonBody) }

            val code = conn.responseCode
            if (code in 200..299) {
                val body = conn.inputStream.bufferedReader().use { it.readText() }
                HttpCallResult.Success(body)
            } else {
                val errBody = conn.errorStream?.bufferedReader()?.use { it.readText() }.orEmpty()
                val msg = parseGeminiErrorMessage(errBody).ifBlank { "HTTP $code ($normalizedModel)" }
                HttpCallResult.Error(code, msg)
            }
        } catch (e: Exception) {
            HttpCallResult.Error(0, e.message ?: "Connection failed")
        } finally {
            conn?.disconnect()
        }
    }

    private fun extractCandidateText(responseJson: String): String {
        val root = JSONObject(responseJson)
        val candidates = root.optJSONArray("candidates")
            ?: throw IllegalStateException("Missing candidates array")
        if (candidates.length() == 0) {
            throw IllegalStateException("Empty candidates array")
        }
        val content = candidates.getJSONObject(0).optJSONObject("content")
            ?: throw IllegalStateException("Missing content")
        val parts = content.optJSONArray("parts")
            ?: throw IllegalStateException("Missing parts")
        val sb = StringBuilder()
        for (i in 0 until parts.length()) {
            val text = parts.optJSONObject(i)?.optString("text").orEmpty()
            if (text.isNotBlank()) sb.append(text)
        }
        return sb.toString()
    }

    private fun extractAvailableFlashModel(modelsJson: String, preferredModel: String): String {
        return try {
            val arr = JSONObject(modelsJson).optJSONArray("models") ?: return preferredModel
            val supportedNames = mutableListOf<String>()
            for (i in 0 until arr.length()) {
                val m = arr.optJSONObject(i) ?: continue
                val methods = m.optJSONArray("supportedGenerationMethods") ?: continue
                var supportsGen = false
                for (j in 0 until methods.length()) {
                    if (methods.optString(j) == "generateContent") {
                        supportsGen = true
                        break
                    }
                }
                if (supportsGen) {
                    val name = m.optString("name", "").removePrefix("models/")
                    if (name.isNotBlank()) supportedNames.add(name)
                }
            }
            if (preferredModel in supportedNames) return preferredModel
            for (fallback in FALLBACK_FLASH_MODELS) {
                if (fallback in supportedNames) return fallback
            }
            supportedNames.firstOrNull { it.contains("flash", ignoreCase = true) } ?: preferredModel
        } catch (_: Exception) {
            preferredModel
        }
    }

    private fun parseGeminiErrorMessage(raw: String): String {
        return try {
            JSONObject(raw).optJSONObject("error")?.optString("message").orEmpty()
        } catch (_: Exception) {
            ""
        }
    }
}
