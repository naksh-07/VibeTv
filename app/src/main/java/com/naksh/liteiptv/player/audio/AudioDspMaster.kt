package com.naksh.liteiptv.player.audio

import android.media.audiofx.DynamicsProcessing
import android.os.Build
import android.util.Log

/**
 * AudioDspMaster: Hardware DSP-accelerated Broadcast Audio Mastering Engine.
 * Supports 3 calm modes on Qualcomm/MediaTek Audio DSP (API 28+, 0% CPU overhead):
 * - OFF: Unprocessed raw stream audio
 * - DIALOGUE: 4-band vocal clarity boost + brickwall peak limiter (-2.0 dBFS)
 * - NIGHT: Gentle compressor + strong sub-bass cut + whisper boost + -8 dBFS limiter
 */
class AudioDspMaster {

    enum class DspMode(val key: String, val label: String) {
        OFF("off", "Off"),
        DIALOGUE("dialogue", "Enhance Dialogue"),
        NIGHT("night", "Night Level");

        companion object {
            fun fromKey(key: String?): DspMode =
                values().firstOrNull { it.key.equals(key, ignoreCase = true) } ?: DIALOGUE
        }
    }

    companion object {
        private const val TAG = "AudioDspMaster"
    }

    private val lock = Any()
    private var dynamicsProcessing: DynamicsProcessing? = null
    private var currentSessionId: Int = -1

    @Volatile
    var mode: DspMode = DspMode.DIALOGUE
        set(value) {
            synchronized(lock) {
                if (field == value) return
                field = value
                val sid = currentSessionId
                if (sid > 0) {
                    if (value == DspMode.OFF) {
                        releaseLocked(preserveSessionId = true)
                    } else {
                        reconfigureLocked(sid)
                    }
                }
            }
        }

    var isEnabled: Boolean
        get() = mode != DspMode.OFF
        set(value) {
            mode = if (value) {
                if (mode == DspMode.OFF) DspMode.DIALOGUE else mode
            } else {
                DspMode.OFF
            }
        }

    fun attach(audioSessionId: Int) = synchronized(lock) {
        if (audioSessionId <= 0 || audioSessionId == currentSessionId) {
            return
        }
        reconfigureLocked(audioSessionId)
    }

    private fun reconfigureLocked(audioSessionId: Int) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) {
            currentSessionId = audioSessionId
            Log.d(TAG, "DynamicsProcessing requires API 28+ (Current: ${Build.VERSION.SDK_INT})")
            return
        }

        releaseLocked(preserveSessionId = false)
        if (mode == DspMode.OFF) {
            currentSessionId = audioSessionId
            return
        }

        try {
            val isNight = mode == DspMode.NIGHT
            val channelCount = 2

            val config = DynamicsProcessing.Config.Builder(
                /* variant = */ 0,
                /* channelCount = */ channelCount,
                /* preEqInUse = */ true,
                /* preEqBandCount = */ 4,
                /* mbcInUse = */ isNight,
                /* mbcBandCount = */ if (isNight) 1 else 0,
                /* postEqInUse = */ false,
                /* postEqBandCount = */ 0,
                /* limiterInUse = */ true
            ).build()

            for (ch in 0 until channelCount) {
                if (isNight) {
                    config.setPreEqBandByChannelIndex(ch, 0, DynamicsProcessing.EqBand(true, 90f, -4.5f))
                    config.setPreEqBandByChannelIndex(ch, 1, DynamicsProcessing.EqBand(true, 320f, 0.5f))
                    config.setPreEqBandByChannelIndex(ch, 2, DynamicsProcessing.EqBand(true, 2400f, 2.5f))
                    config.setPreEqBandByChannelIndex(ch, 3, DynamicsProcessing.EqBand(true, 6800f, 0.5f))
                    config.setMbcBandByChannelIndex(
                        ch,
                        0,
                        DynamicsProcessing.MbcBand(
                            /* enabled = */ true,
                            /* cutoffFrequency = */ 20000f,
                            /* attackTime = */ 5.0f,
                            /* releaseTime = */ 120.0f,
                            /* ratio = */ 4.0f,
                            /* threshold = */ -26.0f,
                            /* kneeWidth = */ 8.0f,
                            /* noiseGateThreshold = */ -65.0f,
                            /* expanderRatio = */ 1.0f,
                            /* preGain = */ 0.0f,
                            /* postGain = */ 4.0f
                        )
                    )
                    config.setLimiterByChannelIndex(
                        ch,
                        DynamicsProcessing.Limiter(
                            true, true, 0, 1.0f, 80.0f, 12.0f, -8.0f, 0.0f
                        )
                    )
                } else {
                    config.setPreEqBandByChannelIndex(ch, 0, DynamicsProcessing.EqBand(true, 80f, -2.5f))
                    config.setPreEqBandByChannelIndex(ch, 1, DynamicsProcessing.EqBand(true, 300f, 0.0f))
                    config.setPreEqBandByChannelIndex(ch, 2, DynamicsProcessing.EqBand(true, 2500f, 3.5f))
                    config.setPreEqBandByChannelIndex(ch, 3, DynamicsProcessing.EqBand(true, 7000f, 1.5f))
                    config.setLimiterByChannelIndex(
                        ch,
                        DynamicsProcessing.Limiter(
                            true, true, 0, 1.0f, 60.0f, 10.0f, -2.0f, 0.0f
                        )
                    )
                }
            }

            val dp = DynamicsProcessing(0, audioSessionId, config)
            dp.enabled = true
            dynamicsProcessing = dp
            currentSessionId = audioSessionId
            Log.i(TAG, "AudioDspMaster attached session=$audioSessionId mode=${mode.key}")
        } catch (t: Throwable) {
            Log.w(TAG, "Failed to configure DynamicsProcessing on session $audioSessionId: ${t.message}")
            dynamicsProcessing = null
            currentSessionId = -1
        }
    }

    fun release() = synchronized(lock) {
        releaseLocked(preserveSessionId = false)
    }

    private fun releaseLocked(preserveSessionId: Boolean) {
        try {
            dynamicsProcessing?.enabled = false
            dynamicsProcessing?.release()
        } catch (t: Throwable) {
            Log.w(TAG, "Error releasing DynamicsProcessing: ${t.message}")
        } finally {
            dynamicsProcessing = null
            if (!preserveSessionId) {
                currentSessionId = -1
            }
        }
    }
}
