package com.naksh.liteiptv

import com.naksh.liteiptv.model.Channel
import org.json.JSONArray
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.BufferedReader
import java.io.File
import java.io.StringReader

class ChannelRepositoryTest {

    @Test
    fun testChannelsJsonIntegrity() {
        val assetFile = File("src/main/assets/channels.json")
        assertTrue("channels.json file must exist in assets", assetFile.exists())

        val content = assetFile.readText()
        val jsonArray = JSONArray(content)

        assertTrue("Curated favorites bank must have at least 12 channels", jsonArray.length() >= 12)

        val ids = mutableSetOf<Int>()
        for (i in 0 until jsonArray.length()) {
            val obj = jsonArray.getJSONObject(i)
            val id = obj.getInt("id")
            val name = obj.getString("name")
            val category = obj.getString("category")
            val url = obj.getString("streamUrl")

            assertFalse("Duplicate channel ID detected: $id", ids.contains(id))
            ids.add(id)

            assertTrue("Channel name cannot be blank", name.isNotBlank())
            assertTrue("Category cannot be blank", category.isNotBlank())
            assertTrue("Stream URL must be valid stream or redirect endpoint: $url", 
                url.startsWith("http://") || url.startsWith("https://") || url.startsWith("srt://"))
            val logo = obj.optString("logo")
            assertTrue("Channel $id ($name) must have a valid logo URL", logo.isNotBlank() && (logo.startsWith("http://") || logo.startsWith("https://")))
        }
    }

    @Test
    fun testSelectiveWhitelistFilter() {
        // Mock a massive 20,000+ line M3U playlist stream
        val m3uPayload = """
            #EXTM3U
            #EXTINF:-1 tvg-id="1000" group-title="Random",Junk Channel 1
            https://example.com/junk1.m3u8
            #EXTINF:-1 tvg-id="AnimaxAsia" group-title="Animation",Animax Asia India (1080p)
            https://example.com/animax.m3u8
            #EXTINF:-1 tvg-id="2000" group-title="Random",Junk Channel 2
            https://example.com/junk2.m3u8
            #EXTINF:-1 tvg-id="SonyBBC" group-title="Documentary",Sony BBC Earth HD (1080p)
            https://example.com/sonybbc.m3u8
            #EXTINF:-1 tvg-id="3000" group-title="Random",Junk Channel 3
            https://example.com/junk3.m3u8
        """.trimIndent()

        val allowed = setOf("Animax", "Sony BBC Earth")
        val reader = BufferedReader(StringReader(m3uPayload))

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
                val matches = allowed.any { name.contains(it, ignoreCase = true) }
                if (matches) {
                    pendingName = name
                    val groupMatch = Regex("group-title=\"([^\"]+)\"").find(l)
                    pendingCategory = groupMatch?.groupValues?.get(1) ?: "General"
                }
            } else if (l.isNotEmpty() && !l.startsWith("#") && pendingName != null) {
                filtered.add(Channel(idCounter++, pendingName, pendingCategory, l))
                pendingName = null
            }
        }

        assertEquals("Only whitelisted channels should be retained", 2, filtered.size)
        assertTrue(filtered[0].name.contains("Animax"))
        assertEquals("Animation", filtered[0].category)
        assertTrue(filtered[1].name.contains("Sony BBC"))
        assertEquals("Documentary", filtered[1].category)
    }

    @Test
    fun testExtendedAttributesParsingAndPillars() {
        val sampleJson = """
            [
                {
                    "id": 1,
                    "name": "Star Plus HD",
                    "category": "Entertainment",
                    "streamUrl": "https://example.com/starplus.m3u8",
                    "language": "hin",
                    "country": "IN",
                    "target_lang": "Hindi"
                },
                {
                    "id": 2,
                    "name": "HBO US",
                    "category": "Movies",
                    "streamUrl": "https://example.com/hbo.m3u8",
                    "language": "eng",
                    "country": "US",
                    "target_lang": "English"
                },
                {
                    "id": 3,
                    "name": "NHK World Japan",
                    "category": "News",
                    "streamUrl": "https://example.com/nhk.m3u8",
                    "language": "eng",
                    "country": "JP",
                    "is_subtitled_or_dual": true
                }
            ]
        """.trimIndent()

        val array = JSONArray(sampleJson)
        val channels = mutableListOf<Channel>()
        for (i in 0 until array.length()) {
            val obj = array.getJSONObject(i)
            val lang = if (obj.has("language") && !obj.isNull("language")) obj.getString("language") else null
            val cntry = if (obj.has("country") && !obj.isNull("country")) obj.getString("country") else null
            val isSub = obj.optBoolean("isSubtitled", false) ||
                    obj.optBoolean("is_subtitled_or_dual", false) ||
                    obj.optString("target_lang") == "Subtitled" ||
                    (lang == "eng" && cntry != null && cntry !in setOf("IN", "US", "UK", "GB", "CA", "AU", "NZ"))

            channels.add(
                Channel(
                    id = obj.getInt("id"),
                    name = obj.getString("name"),
                    category = obj.getString("category"),
                    streamUrl = obj.getString("streamUrl"),
                    country = cntry,
                    language = lang,
                    target_lang = if (obj.has("target_lang") && !obj.isNull("target_lang")) obj.getString("target_lang") else null,
                    isSubtitled = isSub
                )
            )
        }

        assertEquals(3, channels.size)
        assertTrue(channels[0].language == "hin" && channels[0].country == "IN")
        assertFalse(channels[0].isSubtitled)

        assertTrue(channels[1].language == "eng" && channels[1].country == "US")
        assertFalse(channels[1].isSubtitled)

        assertTrue(channels[2].isSubtitled)
    }

    @Test
    fun testBackupUrlsAndSelfHealingMetadataParsing() {
        val jsonWithBackups = """
            [
                {
                    "id": 101,
                    "name": "Star Sports 1 HD",
                    "category": "Sports",
                    "streamUrl": "https://primary-cdn.com/live.m3u8",
                    "backupUrls": [
                        "https://mirror1-cdn.com/live.m3u8",
                        "https://mirror2-cdn.com/live.m3u8"
                    ],
                    "isHealthy": true
                },
                {
                    "id": 102,
                    "name": "Dead Test Channel",
                    "category": "Movies",
                    "streamUrl": "http://10.0.0.1:2122/dead.m3u8",
                    "backupUrls": [],
                    "isHealthy": false
                }
            ]
        """.trimIndent()

        val array = JSONArray(jsonWithBackups)
        val channels = mutableListOf<Channel>()
        for (i in 0 until array.length()) {
            val obj = array.getJSONObject(i)
            val backups = mutableListOf<String>()
            if (obj.has("backupUrls") && !obj.isNull("backupUrls")) {
                val bArray = obj.getJSONArray("backupUrls")
                for (j in 0 until bArray.length()) {
                    val u = bArray.optString(j)
                    if (u.isNotBlank()) backups.add(u)
                }
            }
            val isHealthy = obj.optBoolean("isHealthy", true)
            channels.add(
                Channel(
                    id = obj.getInt("id"),
                    name = obj.getString("name"),
                    category = obj.getString("category"),
                    streamUrl = obj.getString("streamUrl"),
                    backupUrls = backups,
                    isHealthy = isHealthy
                )
            )
        }

        assertEquals(2, channels.size)
        assertEquals(2, channels[0].backupUrls.size)
        assertEquals("https://mirror1-cdn.com/live.m3u8", channels[0].backupUrls[0])
        assertTrue(channels[0].isHealthy)
        assertEquals(0, channels[1].backupUrls.size)
        assertFalse(channels[1].isHealthy)
    }

    @Test
    fun testRemoteCatalogShrinkAndTruncationGuard() {
        // Removing dead channels on server (e.g., 36 -> 35 -> 15) must be accepted
        assertTrue(com.naksh.liteiptv.data.ChannelRepository.isAcceptedRemoteCatalog(35, isCustomPlaylist = false))
        assertTrue(com.naksh.liteiptv.data.ChannelRepository.isAcceptedRemoteCatalog(15, isCustomPlaylist = false))

        // Corrupt/truncated curated sync (< MIN_CURATED_CATALOG_SIZE = 15) must still be rejected
        assertFalse(com.naksh.liteiptv.data.ChannelRepository.isAcceptedRemoteCatalog(14, isCustomPlaylist = false))
        assertFalse(com.naksh.liteiptv.data.ChannelRepository.isAcceptedRemoteCatalog(0, isCustomPlaylist = false))

        // Custom user M3U/JSON playlists allow any non-empty channel count
        assertTrue(com.naksh.liteiptv.data.ChannelRepository.isAcceptedRemoteCatalog(3, isCustomPlaylist = true))
        assertFalse(com.naksh.liteiptv.data.ChannelRepository.isAcceptedRemoteCatalog(0, isCustomPlaylist = true))
    }
}
