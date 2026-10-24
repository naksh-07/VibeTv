package com.naksh.liteiptv

import com.naksh.liteiptv.model.Channel
import com.naksh.liteiptv.player.StreamTier
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class StreamTierTest {

    @Test
    fun testEliteFastCdnResolution() {
        val amagi = "https://amg00170-curiositystream-amg00170c3-rakuten-us-2289.playouts.now.amagi.tv/playlist/amg00170-curiositystreamllcfast-curiositynowrow-rakutenus/playlist.m3u8"
        val bloomberg = "https://www.bloomberg.com/media-manifest/streams/originals-global.m3u8"
        val akamai = "https://ndtvgoodtimeselemarchana.akamaized.net/hls/live/2093902-b/ndtvgoodtimes/ndtvgt/playlist.m3u8"
        val gpcdn = "https://drk6xq0vhn.gpcdn.net/live/animal_planet_hd_abr/index.m3u8"
        val klowd = "https://a-cdn.klowdtv.com/live2/nautical_720p/playlist.m3u8"
        val pishow = "https://cdn.pishow.tv/ott/live/267/master.m3u8"

        assertEquals(StreamTier.ELITE_FAST, StreamTier.resolve(amagi))
        assertEquals(StreamTier.ELITE_FAST, StreamTier.resolve(bloomberg))
        assertEquals(StreamTier.ELITE_FAST, StreamTier.resolve(akamai))
        assertEquals(StreamTier.ELITE_FAST, StreamTier.resolve(gpcdn))
        assertEquals(StreamTier.ELITE_FAST, StreamTier.resolve(klowd))
        assertEquals(StreamTier.ELITE_FAST, StreamTier.resolve(pishow))

        // Invariants
        assertEquals(250, StreamTier.ELITE_FAST.startBufferMs)
        assertEquals(15000, StreamTier.ELITE_FAST.minBufferMs)
        assertEquals(30000, StreamTier.ELITE_FAST.maxBufferMs)
        assertFalse("Elite FAST should not waste Cloudflare proxy quota", StreamTier.ELITE_FAST.allowProxyShield)
        assertEquals(6, StreamTier.ELITE_FAST.watchdogToleranceTicks) // 3.0s
    }

    @Test
    fun testManagedRelayResolution() {
        val jmp2 = "https://jmp2.uk/stvp-IN17000109O"
        val plutoRelay = "https://jmp2.uk/plu-638e10220aa6a6000726979f.m3u8"

        assertEquals(StreamTier.RELAY_MANAGED, StreamTier.resolve(jmp2))
        assertEquals(StreamTier.RELAY_MANAGED, StreamTier.resolve(plutoRelay))

        // Invariants
        assertEquals(400, StreamTier.RELAY_MANAGED.startBufferMs)
        assertEquals(15000, StreamTier.RELAY_MANAGED.minBufferMs)
        assertEquals(30000, StreamTier.RELAY_MANAGED.maxBufferMs)
        assertFalse("Managed relays are 100% direct-only for India target", StreamTier.RELAY_MANAGED.allowProxyShield)
        assertEquals(8, StreamTier.RELAY_MANAGED.watchdogToleranceTicks) // 4.0s
    }

    @Test
    fun testRawJugaadResolution() {
        val natGeoWildIp = "http://103.185.24.134:3001/NATGEO-WILD-HD/index.m3u8"
        val natGeoUsIp = "http://23.237.104.106:8080/USA_NAT_GEO/index.m3u8"
        val balajiBroadband = "http://live.balajibroadband.com:3500/live/821.m3u8"
        val customPort2122 = "http://103.151.60.162:2122/play/a01k"

        assertEquals(StreamTier.RAW_JUGAAD, StreamTier.resolve(natGeoWildIp))
        assertEquals(StreamTier.RAW_JUGAAD, StreamTier.resolve(natGeoUsIp))
        assertEquals(StreamTier.RAW_JUGAAD, StreamTier.resolve(balajiBroadband))
        assertEquals(StreamTier.RAW_JUGAAD, StreamTier.resolve(customPort2122))

        // Invariants
        assertEquals(700, StreamTier.RAW_JUGAAD.startBufferMs)
        assertEquals(10000, StreamTier.RAW_JUGAAD.minBufferMs)
        assertEquals(25000, StreamTier.RAW_JUGAAD.maxBufferMs)
        assertFalse("Raw IP / custom ports cannot be proxied by Cloudflare free tier", StreamTier.RAW_JUGAAD.allowProxyShield)
        assertEquals(10, StreamTier.RAW_JUGAAD.watchdogToleranceTicks) // 5.0s
    }

    @Test
    fun testExplicitPresetOverrideForChannel() {
        // Channel with explicit preset overrides URL inference
        val customChannel = Channel(
            id = 999,
            name = "Custom Relay",
            category = "News",
            streamUrl = "http://some-unknown-origin.net/live.m3u8",
            stream_preset = "cable_jugaad"
        )
        assertEquals(StreamTier.RAW_JUGAAD, StreamTier.resolveForChannel(customChannel))

        val fastChannel = Channel(
            id = 998,
            name = "Custom FAST",
            category = "News",
            streamUrl = "http://some-other-origin.net/live.m3u8",
            stream_preset = "elite_fast"
        )
        assertEquals(StreamTier.ELITE_FAST, StreamTier.resolveForChannel(fastChannel))

        // Channel without preset falls back to URL heuristic
        val fallbackChannel = Channel(
            id = 997,
            name = "Amagi Without Preset",
            category = "News",
            streamUrl = "https://amg00170.amagi.tv/playlist.m3u8"
        )
        assertEquals(StreamTier.ELITE_FAST, StreamTier.resolveForChannel(fallbackChannel))
    }
}
