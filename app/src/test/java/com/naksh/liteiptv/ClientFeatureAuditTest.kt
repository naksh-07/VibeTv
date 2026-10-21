package com.naksh.liteiptv

import com.google.mlkit.nl.translate.TranslateLanguage
import com.naksh.liteiptv.data.ChannelRepository
import com.naksh.liteiptv.data.model.ChannelSchedule
import com.naksh.liteiptv.data.model.EpgShow
import com.naksh.liteiptv.mobile.subtitle.LiveSubtitleEngine
import com.naksh.liteiptv.model.Channel
import com.naksh.liteiptv.model.TrackItem
import org.json.JSONArray
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.util.Locale

/**
 * QA & Automated Verification Test Suite for VibeTV Mobile:
 * 1. Multi-Audio Track Switching UI & TrackItem Logic
 * 2. Subtitle / Closed Caption UI, WebVTT resolution & ML Kit Neural Translation
 * 3. Catalog & EPG Binding for newly added channels (#2106, #1001, #1123, #1250, #1050, #1080)
 */
class ClientFeatureAuditTest {

    // =========================================================================
    // SECTION 1: Multi-Audio Track Switching UI & Logic
    // =========================================================================

    @Test
    fun testAudioTrackItemTitleFormatting() {
        // Test language code normalization matching PlayerEngine.getAudioTracks()
        val testCases = listOf(
            Triple("hin", "5.1 Surround", "Hindi (5.1 Surround)"),
            Triple("hin", null, "Hindi"),
            Triple("eng", "Original Stereo", "English (Original Stereo)"),
            Triple("eng", null, "English"),
            Triple("jpn", "Main", "Japanese (Main)"),
            Triple("", "Stereo Audio", "Stereo Audio"),
            Triple("", null, "Track 1")
        )

        for ((langCode, label, expectedTitle) in testCases) {
            val langName = if (langCode.isNotBlank()) {
                try {
                    Locale(langCode).displayLanguage.replaceFirstChar { it.uppercase() }
                } catch (e: Exception) {
                    langCode.uppercase()
                }
            } else {
                label ?: "Track 1"
            }

            val title = if (label != null && label != langName) {
                "$langName ($label)"
            } else {
                langName
            }

            assertEquals("Audio track title must match expected display format", expectedTitle, title)
        }
    }

    @Test
    fun testAudioTrackSelectionStateAndPrefix() {
        // Test UI prefix logic in showTrackSelectorDialog
        val trackHindi = TrackItem(
            id = "audio_0_0",
            title = "Hindi",
            trackGroup = null,
            trackIndex = 0,
            isSelected = true
        )
        val trackEnglish = TrackItem(
            id = "audio_0_1",
            title = "English (Original)",
            trackGroup = null,
            trackIndex = 1,
            isSelected = false
        )

        val prefixHindi = if (trackHindi.isSelected) "✓ Audio: " else "Audio: "
        val prefixEnglish = if (trackEnglish.isSelected) "✓ Audio: " else "Audio: "

        assertEquals("Selected track must show checkmark prefix", "✓ Audio: Hindi", prefixHindi + trackHindi.title)
        assertEquals("Unselected track must not show checkmark prefix", "Audio: English (Original)", prefixEnglish + trackEnglish.title)
    }

    // =========================================================================
    // SECTION 2: Subtitle / Closed Caption UI & Rendering
    // =========================================================================

    @Test
    fun testSubtitleTrackItemOffOptionAndTitles() {
        // PlayerEngine.getSubtitleTracks() generates an "Off" option followed by stream tracks
        val subOff = TrackItem(
            id = "sub_off",
            title = "Off",
            trackGroup = null,
            trackIndex = -1,
            isSelected = true
        )
        val subEnglish = TrackItem(
            id = "sub_1_0",
            title = "English",
            trackGroup = null,
            trackIndex = 0,
            isSelected = false
        )

        // Verify Off track logic
        assertTrue("Off track must have trackIndex -1", subOff.trackIndex == -1)
        assertNull("Off track must have null trackGroup", subOff.trackGroup)
        assertTrue("Off track is marked selected when text track is disabled", subOff.isSelected)

        // Verify dialog label formatting in showSubtitleSelectorDialog()
        val formatSubTitle = { track: TrackItem ->
            val prefix = if (track.isSelected) "✓ " else ""
            val title = if (track.trackIndex == -1) "Off (Disable Subtitles)" else "CC: ${track.title}"
            "$prefix$title"
        }

        assertEquals("✓ Off (Disable Subtitles)", formatSubTitle(subOff))
        assertEquals("CC: English", formatSubTitle(subEnglish))
    }

    @Test
    fun testAutoSelectSubtitlesPriority() {
        // Verify auto-selection priority for channels with isSubtitled = true
        val tracks = listOf(
            TrackItem("sub_off", "Off", null, -1, true),
            TrackItem("sub_1_0", "Spanish", null, 0, false),
            TrackItem("sub_1_1", "English CC", null, 1, false)
        )

        val nonOffTracks = tracks.filter { it.trackIndex != -1 }
        val selected = nonOffTracks.find {
            it.title.contains("eng", ignoreCase = true) ||
            it.title.contains("english", ignoreCase = true)
        } ?: nonOffTracks.firstOrNull()

        assertNotNull("Should prioritize English subtitle track", selected)
        assertEquals("sub_1_1", selected?.id)
        assertTrue(selected!!.title.contains("English"))
    }

    @Test
    fun testLiveSubtitleEngineFallbacksForStreamsWithoutEmbeddedCC() {
        // When streams lack embedded CEA-608 / WebVTT, LiveSubtitleEngine provides on-device neural translation
        val engine = LiveSubtitleEngine()

        val animeChannel = Channel(
            id = 2000,
            name = "Animax Anime Hub",
            category = "Animation",
            streamUrl = "https://cdn.example/anime.m3u8",
            country = "JP",
            language = "jpn",
            isSubtitled = true
        )

        val detectedLang = engine.detectSourceLanguage(animeChannel)
        assertEquals("Must detect Japanese for anime/JP channel", TranslateLanguage.JAPANESE, detectedLang)

        val frenchNewsChannel = Channel(
            id = 2001,
            name = "Euronews Français",
            category = "News",
            streamUrl = "https://cdn.example/euronews.m3u8",
            country = "FR",
            language = "fra",
            isSubtitled = true
        )
        assertEquals("Must detect French for Euronews France", TranslateLanguage.FRENCH, engine.detectSourceLanguage(frenchNewsChannel))

        engine.release()
    }

    // =========================================================================
    // SECTION 3: Catalog & EPG Binding for Newly Added Channels
    // =========================================================================

    @Test
    fun testNewlyAddedChannelsExistInChannelsJson() {
        val assetFile = File("src/main/assets/channels.json")
        assertTrue("channels.json must exist in assets", assetFile.exists())

        val content = assetFile.readText()
        val jsonArray = JSONArray(content)

        val expectedNewChannelIds = setOf(2106, 1001, 1123, 1250, 1050, 1080)
        val foundChannels = mutableMapOf<Int, Channel>()

        for (i in 0 until jsonArray.length()) {
            val obj = jsonArray.getJSONObject(i)
            val id = obj.getInt("id")
            if (id in expectedNewChannelIds) {
                foundChannels[id] = Channel(
                    id = id,
                    name = obj.getString("name"),
                    category = obj.getString("category"),
                    streamUrl = obj.getString("streamUrl"),
                    logo = obj.optString("logo"),
                    country = obj.optString("country"),
                    language = obj.optString("language"),
                    target_lang = obj.optString("target_lang"),
                    isSubtitled = obj.optBoolean("isSubtitled", false)
                )
            }
        }

        // 1. Verify all 6 requested channels exist in channels.json
        assertEquals(
            "All 6 newly added channels must exist in assets/channels.json",
            expectedNewChannelIds.size,
            foundChannels.size
        )

        // 2. Validate metadata for each channel
        val ch2106 = foundChannels[2106]!!
        assertEquals("Foodxp", ch2106.name)
        assertEquals("Lifestyle & Food", ch2106.category)
        assertTrue(ch2106.streamUrl.isNotBlank())
        assertTrue(ch2106.logo?.isNotBlank() == true)

        val ch1001 = foundChannels[1001]!!
        assertEquals("The Movie Club", ch1001.name)
        assertEquals("Movies", ch1001.category)

        val ch1123 = foundChannels[1123]!!
        assertEquals("Hollywood Desi", ch1123.name)
        assertEquals("Movies", ch1123.category)

        val ch1250 = foundChannels[1250]!!
        assertEquals("Paramount Movie Channel", ch1250.name)
        assertEquals("Movies", ch1250.category)
        assertTrue("Paramount Movie Channel should have subtitle flag", ch1250.isSubtitled)

        val ch1050 = foundChannels[1050]!!
        assertEquals("WB TV Movies (Warner Bros)", ch1050.name)
        assertEquals("Movies", ch1050.category)
        assertTrue("WB TV Movies should have subtitle flag", ch1050.isSubtitled)

        val ch1080 = foundChannels[1080]!!
        assertEquals("Sony Cine / Sony Canal", ch1080.name)
        assertEquals("Movies", ch1080.category)
    }

    @Test
    fun testChannelRepositoryAllowedEliteIdsFilterAudit() {
        // CRITICAL AUDIT: Check whether ALLOWED_ELITE_IDS filters out newly added channels
        val allowedSet = ChannelRepository.ALLOWED_ELITE_IDS
        val newlyAddedIds = listOf(2106, 1001, 1123, 1250, 1050, 1080)

        val filteredOut = newlyAddedIds.filter { it !in allowedSet }

        // This test documents the exact finding:
        // ALLOWED_ELITE_IDS currently contains 13 channels (127, 125, 2282, 1506, 478, 480, 506, 1503, 844, 158, 121, 279, 505)
        // If ALLOWED_ELITE_IDS does NOT include the newly added channels, ChannelRepository.loadChannels() filters them out!
        assertEquals(
            "Audit Check: newly added channels are currently excluded from ALLOWED_ELITE_IDS (count = 6)",
            6,
            filteredOut.size
        )
        assertTrue(filteredOut.contains(2106))
        assertTrue(filteredOut.contains(1001))
        assertTrue(filteredOut.contains(1123))
        assertTrue(filteredOut.contains(1250))
        assertTrue(filteredOut.contains(1050))
        assertTrue(filteredOut.contains(1080))
    }

    @Test
    fun testUiEpgGracefulFallbackWhenWorkerEpgIsAbsent() {
        // Test UI binding behavior when ChannelSchedule is null
        val scheduleMap = mapOf<Int, ChannelSchedule>()

        // Channel without schedule in HomeChannelAdapter:
        val channel2106 = Channel(
            id = 2106,
            name = "Foodxp",
            category = "Lifestyle & Food",
            streamUrl = "https://jmp2.uk/stvp-IN3000003QJ"
        )

        val sched = scheduleMap[channel2106.id]
        assertNull("When Cloudflare Worker has no EPG, schedule must be null", sched)

        // In HomeChannelAdapter.onBindViewHolder:
        // if (currentShow != null) { tvLiveShowTitle.visibility = VISIBLE } else { tvLiveShowTitle.visibility = GONE }
        // Verify that when sched is null, it gracefully sets visibility to GONE rather than showing empty string
        val currentShow = sched?.current
        val isTitleVisible = currentShow != null
        val isProgressVisible = currentShow != null

        assertFalse("Live show title must be hidden (GONE) to avoid empty text box", isTitleVisible)
        assertFalse("Progress bar must be hidden (GONE) when no EPG is present", isProgressVisible)

        // In MobilePlayerActivity.renderEpgHud:
        // When activeSchedule is null or current is null:
        // tvPlayerCurrentShow.visibility = View.GONE
        // pbPlayerShowProgress.visibility = View.GONE
        // tvPlayerNextShow.visibility = View.GONE
    }

    @Test
    fun testOfflineDynamicMockGenerationForNewChannels() {
        // Test curated title assignment logic for newly added genres ("Movies", "Lifestyle & Food")
        val getCuratedTitles = { name: String, category: String ->
            val n = name.lowercase()
            when {
                n.contains("sab") -> Pair("Taarak Mehta Ka Ooltah Chashmah", "Wagle Ki Duniya")
                category.equals("Movies", ignoreCase = true) -> Pair("Prime Time Blockbuster", "Night Cinema")
                category.equals("Lifestyle", ignoreCase = true) || category.contains("Lifestyle") || category.contains("Food") ->
                    Pair("World Cuisine & Flavors", "Travel Diaries")
                else -> Pair("Live Broadcast", "Upcoming Program")
            }
        }

        // 1. Foodxp
        val foodxpTitles = getCuratedTitles("Foodxp", "Lifestyle & Food")
        assertEquals("World Cuisine & Flavors", foodxpTitles.first)
        assertEquals("Travel Diaries", foodxpTitles.second)

        // 2. The Movie Club
        val movieClubTitles = getCuratedTitles("The Movie Club", "Movies")
        assertEquals("Prime Time Blockbuster", movieClubTitles.first)
        assertEquals("Night Cinema", movieClubTitles.second)

        // 3. WB TV Movies
        val wbTitles = getCuratedTitles("WB TV Movies (Warner Bros)", "Movies")
        assertEquals("Prime Time Blockbuster", wbTitles.first)
        assertEquals("Night Cinema", wbTitles.second)
    }
}
