package com.naksh.liteiptv

import com.naksh.liteiptv.player.crypto.StreamCipherEngine
import com.naksh.liteiptv.player.timeshift.DvrManager
import com.naksh.liteiptv.player.timeshift.DvrRecording
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.nio.file.Files

class DvrManagerTest {

    private val testKey = ByteArray(16) { 0x0A }
    private val cipherEngine = StreamCipherEngine(injectedKey = testKey)

    @Test
    fun testDvrAutoPurgeExpiredTtlJanitor() {
        val tempVault = Files.createTempDirectory("dvr_test_vault").toFile()
        tempVault.deleteOnExit()

        val dvrManager = DvrManager(
            cipherEngine = cipherEngine,
            defaultTtlMillis = 7200_000L,
            customVaultDir = tempVault
        )

        val now = System.currentTimeMillis()

        // 1. Expired recording (expired 5 minutes ago)
        val expiredDir = File(tempVault, "rec_expired").apply { mkdirs() }
        File(expiredDir, "dvr_0.enc").writeText("encrypted_video_data")
        val expiredRec = DvrRecording(
            id = "rec_expired",
            channelId = "2429",
            channelName = "TV Tokyo (Anime Live)",
            startTimestampMs = now - 7500_000L,
            durationSeconds = 1800L,
            fileSizeBytes = 50_000_000L,
            expiryTimestampMs = now - 300_000L, // Expired!
            directoryPath = expiredDir.absolutePath
        )

        // 2. Active recording (expires in 1.5 hours)
        val activeDir = File(tempVault, "rec_active").apply { mkdirs() }
        File(activeDir, "dvr_0.enc").writeText("encrypted_video_data")
        val activeRec = DvrRecording(
            id = "rec_active",
            channelId = "2427",
            channelName = "Fuji TV (One Piece)",
            startTimestampMs = now,
            durationSeconds = 900L,
            fileSizeBytes = 25_000_000L,
            expiryTimestampMs = now + 5400_000L, // Valid!
            directoryPath = activeDir.absolutePath
        )

        dvrManager.addRecordingForTesting(expiredRec)
        dvrManager.addRecordingForTesting(activeRec)

        // Run Janitor purge
        dvrManager.purgeExpiredRecordings()

        // Verify expired files are wiped from storage
        assertFalse("Expired recording folder must be deleted from storage", expiredDir.exists())
        assertTrue("Active non-expired recording folder must be preserved", activeDir.exists())

        val remaining = dvrManager.getAllRecordings()
        assertEquals(1, remaining.size)
        assertEquals("rec_active", remaining[0].id)
    }

    @Test
    fun testManualDeleteRecording() {
        val tempVault = Files.createTempDirectory("dvr_manual_delete_test").toFile()
        tempVault.deleteOnExit()

        val dvrManager = DvrManager(
            cipherEngine = cipherEngine,
            customVaultDir = tempVault
        )

        val dir = File(tempVault, "rec_manual").apply { mkdirs() }
        File(dir, "dvr_0.enc").writeText("video_bytes")
        val rec = DvrRecording(
            id = "rec_manual",
            channelId = "101",
            channelName = "Star Sports HD",
            startTimestampMs = System.currentTimeMillis(),
            durationSeconds = 600L,
            fileSizeBytes = 10_000_000L,
            expiryTimestampMs = System.currentTimeMillis() + 7200_000L,
            directoryPath = dir.absolutePath
        )

        dvrManager.addRecordingForTesting(rec)
        assertTrue(dir.exists())

        val deleted = dvrManager.deleteRecording("rec_manual")
        assertTrue(deleted)
        assertFalse("Directory must be deleted upon manual delete", dir.exists())
        assertEquals(0, dvrManager.getAllRecordings().size)
    }

    @Test
    fun testDvrRecordingPlaylistFinalizationAndMetadata() {
        val tempVault = Files.createTempDirectory("dvr_finalization_test").toFile()
        tempVault.deleteOnExit()

        val dvrManager = DvrManager(
            cipherEngine = cipherEngine,
            defaultTtlMillis = 7200_000L,
            customVaultDir = tempVault
        )

        val channel = com.naksh.liteiptv.model.Channel(
            id = 501,
            name = "Zee Cinema",
            category = "Movies",
            streamUrl = "http://cdn/stream.m3u8"
        )

        val rec = dvrManager.startRecording(channel)
        assertTrue(dvrManager.isRecordingActive())
        assertEquals("501", rec.channelId)
        assertEquals("Zee Cinema", rec.channelName)
        assertTrue(rec.getRemainingTtlSeconds() > 7000L)
        assertFalse(rec.isExpired())

        // Simulate write of playlist
        val playlist = File(rec.directoryPath, "playlist.m3u8")
        playlist.writeText("#EXTM3U\n#EXT-X-VERSION:3\n#EXTINF:4.0,\nseg_1.enc\n")

        val stoppedRec = dvrManager.stopRecording()
        assertFalse(dvrManager.isRecordingActive())
        assertTrue(stoppedRec != null)
        assertTrue(playlist.readText().contains("#EXT-X-ENDLIST"))

        val all = dvrManager.getAllRecordings()
        assertEquals(1, all.size)
        assertEquals("Zee Cinema", all[0].channelName)

        dvrManager.release()
    }

    @Test
    fun testHlsKeyTagParsing() {
        val tempDir = Files.createTempDirectory("dvr_test_key").toFile().apply { deleteOnExit() }
        val dvrManager = DvrManager(cipherEngine = cipherEngine, customVaultDir = tempDir)
        val baseUrl = "http://cdn.example.com/live/variant.m3u8"

        // AES-128 with IV
        val line1 = "#EXT-X-KEY:METHOD=AES-128,URI=\"key.bin\",IV=0x1234567890ABCDEF1234567890ABCDEF"
        val keyInfo1 = dvrManager.parseKeyTag(line1, baseUrl)
        assertTrue(keyInfo1 != null)
        assertEquals("AES-128", keyInfo1?.method)
        assertEquals("http://cdn.example.com/live/key.bin", keyInfo1?.keyUrl)
        assertEquals("0x1234567890ABCDEF1234567890ABCDEF", keyInfo1?.ivHex)

        // AES-128 without IV (implicit sequence IV)
        val line2 = "#EXT-X-KEY:METHOD=AES-128,URI=\"/root/key.bin\""
        val keyInfo2 = dvrManager.parseKeyTag(line2, baseUrl)
        assertTrue(keyInfo2 != null)
        assertEquals("AES-128", keyInfo2?.method)
        assertEquals("http://cdn.example.com/root/key.bin", keyInfo2?.keyUrl)
        assertEquals(null, keyInfo2?.ivHex)

        // METHOD=NONE
        val line3 = "#EXT-X-KEY:METHOD=NONE"
        val keyInfo3 = dvrManager.parseKeyTag(line3, baseUrl)
        assertTrue(keyInfo3 != null)
        assertEquals("NONE", keyInfo3?.method)
        assertEquals(null, keyInfo3?.keyUrl)

        dvrManager.release()
    }

    @Test
    fun testHexToBytesAndSequenceToIv() {
        val tempDir = Files.createTempDirectory("dvr_test_key").toFile().apply { deleteOnExit() }
        val dvrManager = DvrManager(cipherEngine = cipherEngine, customVaultDir = tempDir)

        // Test hexToBytes
        val hex = "0x000102030405060708090a0b0c0d0e0f"
        val bytes = dvrManager.hexToBytes(hex)!!
        assertEquals(16, bytes.size)
        assertEquals(0x00.toByte(), bytes[0])
        assertEquals(0x0F.toByte(), bytes[15])

        // Test sequenceToIv
        val seqIv = dvrManager.sequenceToIv(1000L)
        assertEquals(16, seqIv.size)
        assertEquals(0.toByte(), seqIv[0])
        // 1000 = 0x03E8
        assertEquals(0x03.toByte(), seqIv[14])
        assertEquals(0xE8.toByte(), seqIv[15])

        dvrManager.release()
    }
}
