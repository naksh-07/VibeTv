package com.naksh.liteiptv

import com.google.mlkit.nl.translate.TranslateLanguage
import com.naksh.liteiptv.mobile.subtitle.LiveSubtitleEngine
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
        val engine = LiveSubtitleEngine()

        // 1. Tag resolution
        assertEquals(TranslateLanguage.JAPANESE, engine.resolveLanguageTag("ja"))
        assertEquals(TranslateLanguage.JAPANESE, engine.resolveLanguageTag("JPN"))
        assertEquals(TranslateLanguage.JAPANESE, engine.resolveLanguageTag("Japanese"))
        assertEquals(TranslateLanguage.ITALIAN, engine.resolveLanguageTag("it"))
        assertEquals(TranslateLanguage.ITALIAN, engine.resolveLanguageTag("italian"))
        assertEquals(TranslateLanguage.GERMAN, engine.resolveLanguageTag("de"))
        assertEquals(TranslateLanguage.GERMAN, engine.resolveLanguageTag("ger"))
        assertEquals(TranslateLanguage.FRENCH, engine.resolveLanguageTag("fr"))
        assertEquals(TranslateLanguage.FRENCH, engine.resolveLanguageTag("french"))

        // 2. Channel metadata language detection
        val tokyoChannel = Channel(
            id = 2427,
            name = "Tokyo MX (Anime Live)",
            category = "Anime",
            streamUrl = "http://cdn/stream.m3u8",
            country = "JP",
            language = "jpn"
        )
        assertEquals(TranslateLanguage.JAPANESE, engine.detectSourceLanguage(tokyoChannel))

        val raiChannel = Channel(
            id = 3001,
            name = "Rai 1 Italia",
            category = "General",
            streamUrl = "http://cdn/rai.m3u8",
            country = "IT",
            language = "ita"
        )
        assertEquals(TranslateLanguage.ITALIAN, engine.detectSourceLanguage(raiChannel))

        val dwChannel = Channel(
            id = 4001,
            name = "DW Deutsch",
            category = "News",
            streamUrl = "http://cdn/dw.m3u8",
            country = "DE",
            language = "deu"
        )
        assertEquals(TranslateLanguage.GERMAN, engine.detectSourceLanguage(dwChannel))

        engine.release()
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

        // The orphan .tmp file is completely ignored by pruneRollingBuffer
        assertTrue("Vulnerability confirmed: pruneRollingBuffer ignores .tmp files leaving them orphaned on disk", orphanTmp.exists())
    }

    @Test
    fun testDvrRegistryLossLeavesUnpurgedZombieDirectories() {
        val tempVault = Files.createTempDirectory("dvr_ghost_test").toFile()
        tempVault.deleteOnExit()

        // Create an un-indexed recording folder directly on disk (e.g. from crash or deleted recordings.json)
        val ghostDir = File(tempVault, "rec_ghost123").apply { mkdirs() }
        File(ghostDir, "dvr_0.enc").writeText("ghost_video_data")

        // Initialize DvrManager with empty or missing registry
        val dvrManager = DvrManager(
            cipherEngine = cipherEngine,
            defaultTtlMillis = 1000L,
            customVaultDir = tempVault
        )

        // Run Janitor
        dvrManager.purgeExpiredRecordings()

        // The ghost directory is never tracked by loadRegistry, so it is never purged
        assertTrue("Vulnerability confirmed: Ghost directories without JSON entry are never cleaned up by Janitor", ghostDir.exists())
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
