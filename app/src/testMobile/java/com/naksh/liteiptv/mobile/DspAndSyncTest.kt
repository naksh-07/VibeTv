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
        assertEquals(6, code.length)
        assertTrue(code.matches(Regex("^[A-Z0-9]{6}$")))
        assertEquals("AB12CD", CloudSyncManager.normalizeCode(" ab12cd "))
        assertEquals("", CloudSyncManager.normalizeCode("12345"))
        assertEquals("", CloudSyncManager.normalizeCode("AB-12!"))
    }
}
