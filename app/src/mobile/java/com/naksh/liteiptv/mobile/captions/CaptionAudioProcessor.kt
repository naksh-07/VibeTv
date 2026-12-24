package com.naksh.liteiptv.mobile.captions

import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.AudioProcessor.AudioFormat
import androidx.media3.common.audio.BaseAudioProcessor
import java.nio.ByteBuffer
import java.nio.ByteOrder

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

    override fun onConfigure(inputAudioFormat: AudioFormat): AudioFormat {
        // Keep exact pass-through format so ExoPlayer/AudioTrack behavior never changes
        if (inputAudioFormat.encoding != C.ENCODING_PCM_16BIT || inputAudioFormat.sampleRate <= 0) {
            return AudioFormat.NOT_SET
        }
        return inputAudioFormat
    }

    override fun onFlush() {
        resamplePhase = 0.0
        prevSample = 0f
        sampleCount = 0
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
        val frameSize = channels * 2
        val totalFrames = dup.remaining() / frameSize
        if (totalFrames <= 0 || inRate <= 0) return

        val step = inRate.toDouble() / 16000.0
        var phase = resamplePhase
        val lastPrev = prevSample

        // Downmix to mono normalized float on the fly & resample cleanly to 16 kHz
        val mono = FloatArray(totalFrames)
        for (f in 0 until totalFrames) {
            var sum = 0f
            for (c in 0 until channels) {
                sum += dup.short.toFloat() / 32768f
            }
            mono[f] = sum / channels
        }

        while (phase < totalFrames) {
            val idx = phase.toInt()
            val frac = (phase - idx).toFloat()
            val s0 = if (idx == 0) lastPrev else mono[idx - 1]
            val s1 = mono[idx]
            val v = (s0 + (s1 - s0) * frac).coerceIn(-1f, 1f)
            sampleBuf[sampleCount++] = v
            if (sampleCount >= sampleBuf.size) {
                val batch = sampleBuf
                sampleBuf = FloatArray(1600)
                sampleCount = 0
                onPcm16k(batch)
            }
            phase += step
        }

        resamplePhase = phase - totalFrames
        prevSample = mono[totalFrames - 1]
    }
}
