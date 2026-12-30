package com.naksh.liteiptv.mobile.captions

import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.AudioProcessor.AudioFormat
import androidx.media3.common.audio.BaseAudioProcessor
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.cos
import kotlin.math.sin

/**
 * Lightweight RBJ 2nd-order Butterworth low-pass filter used to anti-alias mono PCM
 * before fractional downsampling to 16 kHz for live AI captions.
 */
internal class LowPassBiquad(
    sampleRateHz: Double,
    cutoffHz: Double = 7200.0,
    q: Double = 0.70710678
) {
    private val bypass = sampleRateHz <= cutoffHz * 2.0 || sampleRateHz <= 0.0
    private val b0: Double
    private val b1: Double
    private val b2: Double
    private val a1: Double
    private val a2: Double
    private var x1 = 0.0
    private var x2 = 0.0
    private var y1 = 0.0
    private var y2 = 0.0

    init {
        if (bypass) {
            b0 = 1.0; b1 = 0.0; b2 = 0.0; a1 = 0.0; a2 = 0.0
        } else {
            val w0 = 2.0 * Math.PI * cutoffHz / sampleRateHz
            val cosW0 = cos(w0)
            val alpha = sin(w0) / (2.0 * q)
            val a0 = 1.0 + alpha
            b0 = ((1.0 - cosW0) / 2.0) / a0
            b1 = (1.0 - cosW0) / a0
            b2 = ((1.0 - cosW0) / 2.0) / a0
            a1 = (-2.0 * cosW0) / a0
            a2 = (1.0 - alpha) / a0
        }
    }

    fun process(sample: Float): Float {
        if (bypass) return sample
        val x0 = sample.toDouble()
        val y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
        x2 = x1
        x1 = x0
        y2 = y1
        y1 = y0
        return y0.toFloat()
    }

    fun reset() {
        x1 = 0.0
        x2 = 0.0
        y1 = 0.0
        y2 = 0.0
    }
}

/**
 * Zero-overhead Media3 AudioProcessor pass-through tap.
 * Passes audio bytes completely unmodified to the speaker while tapping mono 16 kHz Float32 PCM
 * (via drift-free linear interpolation) to sherpa-onnx when live English captions are enabled.
 */
class CaptionAudioProcessor(
    private val onPcm16k: (FloatArray) -> Unit
) : BaseAudioProcessor() {

    @Volatile
    var enabled: Boolean = false

    private var resamplePhase: Double = 0.0
    private var prevSample: Float = 0f
    private var sampleBuf = FloatArray(1600) // 100 ms @ 16 kHz
    private var sampleCount = 0
    private var monoScratch = FloatArray(2048)
    private var antiAliasFilter: LowPassBiquad? = null
    private var configuredRate: Int = 0

    override fun onConfigure(inputAudioFormat: AudioFormat): AudioFormat {
        // Keep exact pass-through format so ExoPlayer/AudioTrack behavior never changes
        val supported = inputAudioFormat.encoding == C.ENCODING_PCM_16BIT ||
            inputAudioFormat.encoding == C.ENCODING_PCM_FLOAT
        if (!supported || inputAudioFormat.sampleRate <= 0) {
            return AudioFormat.NOT_SET
        }
        if (configuredRate != inputAudioFormat.sampleRate) {
            configuredRate = inputAudioFormat.sampleRate
            antiAliasFilter = LowPassBiquad(configuredRate.toDouble(), cutoffHz = 7200.0)
        }
        return inputAudioFormat
    }

    override fun onFlush() {
        resamplePhase = 0.0
        prevSample = 0f
        sampleCount = 0
        antiAliasFilter?.reset()
    }

    override fun onReset() {
        onFlush()
    }

    override fun queueInput(inputBuffer: ByteBuffer) {
        val remaining = inputBuffer.remaining()
        if (remaining == 0) return

        // Always pass audio straight through unmodified!
        val out = replaceOutputBuffer(remaining)
        if (!enabled) {
            out.put(inputBuffer)
            out.flip()
            return
        }

        val dup = inputBuffer.slice().order(ByteOrder.LITTLE_ENDIAN)
        out.put(inputBuffer)
        out.flip()

        val channels = inputAudioFormat.channelCount.coerceAtLeast(1)
        val inRate = inputAudioFormat.sampleRate
        val isFloat = inputAudioFormat.encoding == C.ENCODING_PCM_FLOAT
        val bytesPerSample = if (isFloat) 4 else 2
        val frameSize = channels * bytesPerSample
        val totalFrames = dup.remaining() / frameSize
        if (totalFrames <= 0 || inRate <= 0) return

        val step = inRate.toDouble() / 16000.0
        var phase = resamplePhase
        val lastPrev = prevSample

        // Reuse scratch array to avoid per-buffer GC allocation on the audio playback thread
        if (monoScratch.size < totalFrames) {
            monoScratch = FloatArray(totalFrames)
        }
        val mono = monoScratch
        val lpf = antiAliasFilter
        for (f in 0 until totalFrames) {
            var sum = 0f
            if (isFloat) {
                for (c in 0 until channels) {
                    sum += dup.float
                }
            } else {
                for (c in 0 until channels) {
                    sum += dup.short.toFloat() / 32768f
                }
            }
            val avg = (sum / channels).coerceIn(-1f, 1f)
            mono[f] = lpf?.process(avg) ?: avg
        }

        while (phase < totalFrames) {
            val idx = phase.toInt()
            val frac = (phase - idx).toFloat()
            val s0 = if (idx == 0) lastPrev else mono[idx - 1]
            val s1 = mono[idx]
            val v = (s0 + (s1 - s0) * frac).coerceIn(-1f, 1f)
            sampleBuf[sampleCount++] = v
            if (sampleCount >= sampleBuf.size) {
                val batch = sampleBuf.copyOf()
                sampleCount = 0
                onPcm16k(batch)
            }
            phase += step
        }

        resamplePhase = phase - totalFrames
        prevSample = mono[totalFrames - 1]
    }
}
