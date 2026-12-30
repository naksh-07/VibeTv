package com.naksh.liteiptv.mobile

import com.naksh.liteiptv.mobile.sync.CloudSyncManager
import com.naksh.liteiptv.player.audio.AudioDspMaster
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class DspAndSyncTest {

    @Test
    fun testDspModeKeyParsing() {
        assertEquals(AudioDspMaster.DspMode.OFF, AudioDspMaster.DspMode.fromKey("off"))
        assertEquals(AudioDspMaster.DspMode.NIGHT, AudioDspMaster.DspMode.fromKey("NIGHT"))
        assertEquals(AudioDspMaster.DspMode.DIALOGUE, AudioDspMaster.DspMode.fromKey("dialogue"))
        assertEquals(AudioDspMaster.DspMode.DIALOGUE, AudioDspMaster.DspMode.fromKey(null))
        assertEquals(AudioDspMaster.DspMode.DIALOGUE, AudioDspMaster.DspMode.fromKey("unknown"))
    }

    @Test
    fun testSyncCodeGenerationAndNormalization() {
        val code = CloudSyncManager.generateCode()
        assertEquals(12, code.length)
        assertTrue(code.matches(Regex("^[A-Z0-9]{12}$")))
        // Legacy 6-char codes remain accepted for backward compatibility
        assertEquals("AB12CD", CloudSyncManager.normalizeCode(" ab12cd "))
        assertEquals("AB12CD34EF56", CloudSyncManager.normalizeCode(" ab12cd34ef56 "))
        assertEquals("", CloudSyncManager.normalizeCode("12345"))
        assertEquals("", CloudSyncManager.normalizeCode("AB-12!"))
    }
}
