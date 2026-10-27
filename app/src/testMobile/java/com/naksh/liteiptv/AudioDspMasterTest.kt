package com.naksh.liteiptv

import com.naksh.liteiptv.player.audio.AudioDspMaster
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AudioDspMasterTest {

    @Test
    fun testInitializationAndLifecycle() {
        val dsp = AudioDspMaster()
        assertNotNull(dsp)
        assertTrue("DSP should be enabled by default", dsp.isEnabled)

        // Toggle state
        dsp.isEnabled = false
        assertFalse(dsp.isEnabled)
        dsp.isEnabled = true
        assertTrue(dsp.isEnabled)

        // Test attaching with invalid session IDs (should be safe no-op)
        dsp.attach(0)
        dsp.attach(-1)

        // Release should be safe and idempotent
        dsp.release()
        dsp.release()
    }
}
