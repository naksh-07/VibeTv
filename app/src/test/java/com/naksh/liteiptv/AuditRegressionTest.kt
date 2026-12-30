package com.naksh.liteiptv

import com.naksh.liteiptv.data.NetworkConfig
import com.naksh.liteiptv.player.crypto.StreamCipherEngine
import com.naksh.liteiptv.player.timeshift.DvrManager
import com.naksh.liteiptv.player.timeshift.HlsManifestUtils
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.nio.file.Files

class AuditRegressionTest {

    @Test
    fun isSameOrigin_blocksPrefixSpoofingAndMatchesValidWorkerUrls() {
        val base = "https://vibetv-backend.example.workers.dev"

        assertTrue(NetworkConfig.isSameOrigin("$base/v1/channels", base))
        assertTrue(NetworkConfig.isSameOrigin("$base/v1/proxy?url=abc", base))
        assertTrue(NetworkConfig.isSameOrigin("HTTPS://VIBETV-BACKEND.EXAMPLE.WORKERS.DEV:443/v1/epg", base))

        // Must reject spoofed domain prefix attacks!
        assertFalse(NetworkConfig.isSameOrigin("https://vibetv-backend.example.workers.dev.evil.com/v1/channels", base))
        assertFalse(NetworkConfig.isSameOrigin("http://vibetv-backend.example.workers.dev/v1/channels", base))
        assertFalse(NetworkConfig.isSameOrigin("https://vibetv-backend.example.workers.dev:8443/v1/channels", base))
        assertFalse(NetworkConfig.isSameOrigin("https://attacker.com/?ref=$base", base))
        assertFalse(NetworkConfig.isSameOrigin("", base))
        assertFalse(NetworkConfig.isSameOrigin("$base/v1/channels", ""))
    }

    @Test
    fun hlsManifestUtils_sanitizeAttributeValue_blocksTagInjection() {
        val evil = "Hindi\"\n#EXT-X-STREAM-INF:BANDWIDTH=999\r\nhttps://evil.test/x.m3u8"
        val clean = HlsManifestUtils.sanitizeAttributeValue(evil)
        assertFalse(clean.contains('\n'))
        assertFalse(clean.contains('\r'))
        assertFalse(clean.contains('"'))
    }

    @Test
    fun dvrManager_hexToBytes_rejectsMalformedAndOversizedIvs() {
        val tempDir = Files.createTempDirectory("dvr_hex_audit").toFile().apply { deleteOnExit() }
        val cipher = StreamCipherEngine(injectedKey = ByteArray(16) { 0x11 })
        val dvr = DvrManager(cipherEngine = cipher, customVaultDir = tempDir)

        assertNotNull(dvr.hexToBytes("0x000102030405060708090a0b0c0d0e0f"))
        assertNotNull(dvr.hexToBytes("0x1")) // short hex gets left-padded cleanly
        assertNull("Invalid hex char must return null", dvr.hexToBytes("0xZZZZ"))
        assertNull("Empty hex must return null", dvr.hexToBytes("0x"))
        assertNull("Oversized IV (>32 hex chars) must return null", dvr.hexToBytes("0x" + "a".repeat(34)))
        assertEquals(16, dvr.hexToBytes("0x" + "ab".repeat(16))!!.size)

        dvr.release()
    }

    @Test
    fun dvrManager_loadRegistry_ignoresPathsOutsideVaultDir() {
        val tempVault = Files.createTempDirectory("dvr_vault_sandbox").toFile().apply { deleteOnExit() }
        val outsideDir = Files.createTempDirectory("dvr_outside_sandbox").toFile().apply { deleteOnExit() }
        val cipher = StreamCipherEngine(injectedKey = ByteArray(16) { 0x22 })

        val registryJson = """
            [
              {
                "id": "escape1",
                "channelId": "506",
                "channelName": "Escape Test",
                "startTimestampMs": ${System.currentTimeMillis()},
                "durationSeconds": 60,
                "fileSizeBytes": 1024,
                "expiryTimestampMs": ${System.currentTimeMillis() + 3600_000L},
                "directoryPath": "${outsideDir.absolutePath.replace("\\", "\\\\")}"
              }
            ]
        """.trimIndent()
        java.io.File(tempVault, "recordings.json").writeText(registryJson, Charsets.UTF_8)

        val dvr = DvrManager(cipherEngine = cipher, customVaultDir = tempVault)
        assertTrue("Registry entry outside vaultDir must be ignored", dvr.getAllRecordings().isEmpty())
        dvr.release()
    }
}
