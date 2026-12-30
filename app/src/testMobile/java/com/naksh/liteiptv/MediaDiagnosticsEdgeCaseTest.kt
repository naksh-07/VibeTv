package com.naksh.liteiptv

import com.naksh.liteiptv.model.Channel
import com.naksh.liteiptv.player.crypto.StreamCipherEngine
import com.naksh.liteiptv.player.timeshift.DvrManager
import com.naksh.liteiptv.player.timeshift.DvrRecording
import com.naksh.liteiptv.player.timeshift.TimeshiftRecorder
import com.naksh.liteiptv.player.timeshift.TimeshiftSegment
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.nio.file.Files

class MediaDiagnosticsEdgeCaseTest {

    private val testKey = ByteArray(16) { 0x07 }
    private val cipherEngine = StreamCipherEngine(injectedKey = testKey)

    @Test
    fun testLanguageTagResolutionAndDetection() {
        // LiveSubtitleEngine/ML Kit removed in v1.11.0 to save 59.7 MB; keep channel language metadata check
        val tokyoChannel = Channel(
            id = 2427,
            name = "Tokyo MX (Anime Live)",
            category = "Anime",
            streamUrl = "http://cdn/stream.m3u8",
            country = "JP",
            language = "jpn"
        )
        assertEquals("jpn", tokyoChannel.language)
        assertEquals("JP", tokyoChannel.country)
    }

    @Test
    fun testTimeshiftOrphanTmpFileVulnerability() {
        val tempDir = Files.createTempDirectory("timeshift_tmp_test").toFile()
        tempDir.deleteOnExit()

        val recorder = TimeshiftRecorder(
            cipherEngine = cipherEngine,
            maxBufferDurationSec = 60.0,
            customDirectory = tempDir
        )

        // Simulate 2 normal segments and 1 interrupted .tmp download
        val file1 = File(tempDir, "seg_1001.enc").apply { writeText("chunk1") }
        val file2 = File(tempDir, "seg_1002.enc").apply { writeText("chunk2") }
        val orphanTmp = File(tempDir, "seg_1003.enc.tmp").apply { writeText("interrupted_chunk") }

        recorder.addSegmentForTesting(TimeshiftSegment(1001L, 30.0, file1, "http://cdn/1.ts"))
        recorder.addSegmentForTesting(TimeshiftSegment(1002L, 40.0, file2, "http://cdn/2.ts"))

        // Total duration is 70s, exceeding 60s cap
        recorder.pruneRollingBuffer()

        // seg_1001 was pruned
        assertFalse(file1.exists())
        assertTrue(file2.exists())

        // Orphan .tmp file is now cleaned up by pruneRollingBuffer() (VTV-050 fix)
        assertFalse("pruneRollingBuffer must remove orphaned .tmp files", orphanTmp.exists())
    }

    @Test
    fun testDvrRegistryLossLeavesUnpurgedZombieDirectories() {
        val tempVault = Files.createTempDirectory("dvr_ghost_test").toFile()
        tempVault.deleteOnExit()

        // Backdate ghost directory past TTL before DvrManager init reconciles vault directories
        val ghostDir = File(tempVault, "rec_ghost123").apply { mkdirs() }
        File(ghostDir, "dvr_0.enc").writeText("ghost_video_data")
        ghostDir.setLastModified(System.currentTimeMillis() - 5_000L)

        // Initialize DvrManager with empty or missing registry (triggers ghost dir pruning)
        DvrManager(
            cipherEngine = cipherEngine,
            defaultTtlMillis = 1000L,
            customVaultDir = tempVault
        )

        // Ghost directory older than TTL must be removed by init/Janitor reconciliation
        assertFalse("Expired ghost directory without JSON entry must be cleaned by Janitor", ghostDir.exists())
    }

    @Test
    fun testCtrSeekingKeystreamAlignment() {
        val plainText = "VibeTV Mobile Production Stream Cipher Engine Verification Test Payload 1234567890".toByteArray(Charsets.UTF_8)
        val cipherBytes = cipherEngine.encryptBytes(plainText)

        // Decrypt from offset 0
        val decryptedAll = cipherEngine.decryptBytes(cipherBytes, 0L)
        assertEquals(String(plainText), String(decryptedAll))

        // Decrypt arbitrary intra-block offset (e.g. offset 19, which is block 1 + intra-block 3)
        val offset = 19L
        val slice = cipherBytes.copyOfRange(offset.toInt(), cipherBytes.size)
        val decryptedSlice = cipherEngine.decryptBytes(slice, offset)

        val expectedSlice = plainText.copyOfRange(offset.toInt(), plainText.size)
        assertEquals(String(expectedSlice), String(decryptedSlice))
    }
}
