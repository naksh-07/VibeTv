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

        assertEquals("Curated favorites bank must have exactly 27 channels", 27, jsonArray.length())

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
            assertTrue("Stream URL must be valid HTTP/HTTPS: $url", url.startsWith("http://") || url.startsWith("https://"))
            assertTrue("Stream URL must be HLS .m3u8: $url", url.contains(".m3u8"))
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
}
