package com.naksh.liteiptv.player

import com.naksh.liteiptv.model.Channel

/**
 * StreamTier: Dynamic behavioral profile based on origin CDN, infrastructure, and stability.
 * Replaces blunt one-size-fits-all buffers with tier-tuned buffering, watchdog, and failover rules.
 */
enum class StreamTier(
    val minBufferMs: Int,
    val maxBufferMs: Int,
    val startBufferMs: Int,
    val rebufferMs: Int,
    val watchdogToleranceTicks: Int, // 1 tick = 500ms
    val allowProxyShield: Boolean,
    val tierLabel: String
) {
    /**
     * Tier 1: Commercial FAST CDNs (Amagi, Akamai, CloudFront, Bloomberg, KlowdTV, GPCDN, Pishow)
     * High throughput, 99.99% uptime, direct segment delivery.
     * Needs: Sub-300ms ultra-fast zapping, 200ms start burst, direct-only (zero proxy).
     */
    ELITE_FAST(
        minBufferMs = 15000,
        maxBufferMs = 30000,
        startBufferMs = 600,
        rebufferMs = 1500,
        watchdogToleranceTicks = 6, // 3.0s
        allowProxyShield = false,  // Direct-only from India
        tierLabel = "Elite FAST CDN"
    ),

    /**
     * Tier 2: Managed Relays & Token Redirectors (jmp2.uk, Samsung TV Plus, Pluto TV)
     * 302/307 redirects, dynamic JWT tokens, global CDN edges.
     * Needs: Quick redirect resolution, lean 400ms start buffer, direct-only.
     */
    RELAY_MANAGED(
        minBufferMs = 15000,
        maxBufferMs = 30000,
        startBufferMs = 800,
        rebufferMs = 1800,
        watchdogToleranceTicks = 8, // 4.0s
        allowProxyShield = false,   // 100% direct-only for India target
        tierLabel = "Managed Relay"
    ),

    /**
     * Tier 3: Raw IP / Local Cable Server Feeds (:3500, :8080, balajibroadband)
     * Broadpeak origin packagers, ISP relays, high-packet-loss domestic streams.
     * Needs: 700ms start buffer, 10s-25s safe shock absorber, direct connection.
     */
    RAW_JUGAAD(
        minBufferMs = 20000,
        maxBufferMs = 45000,
        startBufferMs = 2000,  // Safe shock-absorber so single-bitrate IP feeds never stutter on start
        rebufferMs = 4000,
        watchdogToleranceTicks = 12, // 6.0s
        allowProxyShield = false,   // Direct-only (CF free tier drops custom streaming ports)
        tierLabel = "Raw IPTV Feed"
    ),

    /**
     * Tier 4: Direct DTH Satellite MPEG-TS Relay (:2122, raw satellite transport feeds)
     * Continuous unchunked MPEG-TS socket over HTTP, Open-GOP transponders, MP2/AC3 multi-audio.
     * Needs: 350ms instant zapping, 15s-30s elastic buffer moat in RAM, 3.0s watchdog, direct connection.
     */
    DTH_SATELLITE(
        minBufferMs = 20000,
        maxBufferMs = 45000,
        startBufferMs = 2000,  // 2.0s cushion stops single-bitrate 4Mbps overseas feeds from stuttering
        rebufferMs = 4000,     // 4.0s recovery cushion eliminates rebuffer-loop "atak atak ke"
        watchdogToleranceTicks = 14, // 7.0s tolerance for transponder PTS jumps & GOP alignment
        allowProxyShield = false,   // Direct-only
        tierLabel = "DTH Satellite Feed"
    );

    companion object {
        fun resolveForChannel(channel: Channel): StreamTier {
            val preset = channel.stream_preset?.trim()?.lowercase()
            if (!preset.isNullOrBlank()) {
                when (preset) {
                    "elite_fast", "fast_cdn", "fast" -> return ELITE_FAST
                    "relay_managed", "relay", "managed" -> return RELAY_MANAGED
                    "cable_jugaad", "jugaad", "raw_ip", "raw" -> return RAW_JUGAAD
                    "dth_satellite", "satellite", "dth", "raw_ts" -> return DTH_SATELLITE
                }
            }
            return resolve(channel.streamUrl)
        }

        fun resolve(url: String): StreamTier {
            val lower = url.trim().lowercase()

            // 1. Direct DTH Satellite MPEG-TS Relays (:2122 or /play/a0...)
            if (lower.contains(":2122") || lower.contains("/play/a0")) {
                return DTH_SATELLITE
            }

            // 2. Raw IP or custom streaming ports (:3001, :8080, :3500, balajibroadband)
            if (lower.matches(Regex("^https?://\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}(:\\d+)?.*")) ||
                lower.contains(":3001") || lower.contains(":8080") ||
                lower.contains(":3500") ||
                lower.contains("balajibroadband.com")) {
                return RAW_JUGAAD
            }

            // 3. Elite FAST CDNs
            if (lower.contains("amagi.tv") || lower.contains("akamaized.net") ||
                lower.contains("cloudfront.net") || lower.contains("bloomberg.com") ||
                lower.contains("klowdtv.com") || lower.contains("gpcdn.net") ||
                lower.contains("rttv.com") || lower.contains("cdn.pishow.tv")) {
                return ELITE_FAST
            }

            // 4. Managed Relays (jmp2.uk and other tokenized broadcast feeds)
            return RELAY_MANAGED
        }
    }
}
