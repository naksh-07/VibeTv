package com.naksh.liteiptv

import com.naksh.liteiptv.player.crypto.StreamCipherEngine
import com.naksh.liteiptv.player.timeshift.TimeshiftRecorder
import com.naksh.liteiptv.player.timeshift.TimeshiftSegment
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.nio.file.Files

class TimeshiftRecorderTest {

    private val testKey = ByteArray(16) { 0x05 }
    private val cipherEngine = StreamCipherEngine(injectedKey = testKey)

    @Test
    fun testRollingBufferEvictionCap() {
        val tempDir = Files.createTempDirectory("timeshift_test").toFile()
        tempDir.deleteOnExit()

        // 60-second cap
        val recorder = TimeshiftRecorder(
            cipherEngine = cipherEngine,
            maxBufferDurationSec = 60.0,
            customDirectory = tempDir
        )

        val file1 = File(tempDir, "seg_1001.enc").apply { writeText("chunk1") }
        val file2 = File(tempDir, "seg_1002.enc").apply { writeText("chunk2") }
        val file3 = File(tempDir, "seg_1003.enc").apply { writeText("chunk3") }
        val file4 = File(tempDir, "seg_1004.enc").apply { writeText("chunk4") }

        recorder.addSegmentForTesting(TimeshiftSegment(1001L, 20.0, file1, "http://cdn/1.ts"))
        recorder.addSegmentForTesting(TimeshiftSegment(1002L, 20.0, file2, "http://cdn/2.ts"))
        recorder.addSegmentForTesting(TimeshiftSegment(1003L, 20.0, file3, "http://cdn/3.ts"))
        recorder.addSegmentForTesting(TimeshiftSegment(1004L, 20.0, file4, "http://cdn/4.ts"))

        assertEquals(80.0, recorder.getTotalBufferedDuration(), 0.01)

        // Trigger rolling eviction
        recorder.pruneRollingBuffer()

        // Oldest segment (seg_1001) should be pruned
        assertFalse("Oldest segment file must be deleted from disk upon rolling cap exceeded", file1.exists())
        assertTrue("Remaining segment file must exist on disk", file2.exists())
        assertTrue("Remaining segment file must exist on disk", file3.exists())
        assertTrue("Remaining segment file must exist on disk", file4.exists())

        assertEquals(60.0, recorder.getTotalBufferedDuration(), 0.01)
    }

    @Test
    fun testTimeshiftPlaylistGeneration() {
        val tempDir = Files.createTempDirectory("timeshift_playlist_test").toFile()
        tempDir.deleteOnExit()

        val recorder = TimeshiftRecorder(
            cipherEngine = cipherEngine,
            maxBufferDurationSec = 300.0,
            customDirectory = tempDir
        )

        val file1 = File(tempDir, "seg_2001.enc").apply { writeText("chunk1") }
        val file2 = File(tempDir, "seg_2002.enc").apply { writeText("chunk2") }

        recorder.addSegmentForTesting(TimeshiftSegment(2001L, 4.0, file1, "http://cdn/1.ts"))
        recorder.addSegmentForTesting(TimeshiftSegment(2002L, 4.0, file2, "http://cdn/2.ts"))

        recorder.generateTimeshiftPlaylist(targetDuration = 6)

        assertTrue(recorder.playlistFile.exists())
        val playlistText = recorder.playlistFile.readText()

        assertTrue(playlistText.contains("#EXTM3U"))
        assertTrue(playlistText.contains("#EXT-X-TARGETDURATION:6"))
        assertTrue(playlistText.contains("#EXT-X-MEDIA-SEQUENCE:2001"))
        assertTrue(playlistText.contains("seg_2001.enc"))
        assertTrue(playlistText.contains("seg_2002.enc"))
    }
}
