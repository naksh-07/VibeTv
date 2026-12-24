package com.naksh.liteiptv.mobile.captions

import android.content.Context
import android.os.SystemClock
import android.util.Log
import com.k2fsa.sherpa.onnx.EndpointConfig
import com.k2fsa.sherpa.onnx.EndpointRule
import com.k2fsa.sherpa.onnx.FeatureConfig
import com.k2fsa.sherpa.onnx.OfflineModelConfig
import com.k2fsa.sherpa.onnx.OfflineRecognizer
import com.k2fsa.sherpa.onnx.OfflineRecognizerConfig
import com.k2fsa.sherpa.onnx.OfflineTransducerModelConfig
import com.k2fsa.sherpa.onnx.OnlineModelConfig
import com.k2fsa.sherpa.onnx.OnlineRecognizer
import com.k2fsa.sherpa.onnx.OnlineRecognizerConfig
import com.k2fsa.sherpa.onnx.OnlineStream
import com.k2fsa.sherpa.onnx.OnlineTransducerModelConfig
import com.k2fsa.sherpa.onnx.SileroVadModelConfig
import com.k2fsa.sherpa.onnx.Vad
import com.k2fsa.sherpa.onnx.VadModelConfig
import java.io.File
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread
import kotlin.math.sqrt

/**
 * Fully offline, on-device real-time English live caption engine powered by sherpa-onnx 2.0.4.
 *
 * Modes (models live outside APK in getExternalFilesDir("captions")):
 *  - FAST: Streaming Zipformer int8 (~70 MB) — true word-by-word ~200-300 ms latency.
 *  - ACCENTS: NVIDIA Parakeet TDT 0.6B v2 int8 (~460 MB) + Silero VAD — SOTA accent accuracy!
 */
class CaptionEngine(
    private val context: Context,
    private val onCaption: (confirmed: String, live: String) -> Unit,
    private val onStatus: (String?) -> Unit,
    private val onClear: () -> Unit
) {
    companion object {
        private const val TAG = "VibeCaptionEngine"
        private const val SAMPLE_RATE = 16000
        private const val SILENCE_CLEAR_MS = 3500L
        private const val MAX_DISPLAY_CHARS = 96

        fun baseDir(context: Context): File {
            val ext = context.getExternalFilesDir("captions")
            return (ext ?: File(context.filesDir, "captions")).apply { mkdirs() }
        }

        fun hasFastModel(context: Context): Boolean {
            val d = File(baseDir(context), "zipformer")
            return findFile(d, "encoder", ".onnx") != null &&
                findFile(d, "decoder", ".onnx") != null &&
                findFile(d, "joiner", ".onnx") != null &&
                File(d, "tokens.txt").exists()
        }

        fun hasAccentsModel(context: Context): Boolean {
            val d = File(baseDir(context), "parakeet")
            val vad = File(baseDir(context), "silero_vad.onnx")
            return vad.exists() &&
                findFile(d, "encoder", ".onnx") != null &&
                findFile(d, "decoder", ".onnx") != null &&
                findFile(d, "joiner", ".onnx") != null &&
                File(d, "tokens.txt").exists()
        }

        private fun findFile(dir: File, prefix: String, suffix: String): File? {
            if (!dir.isDirectory) return null
            val list = dir.listFiles() ?: return null
            // Prefer int8 quantized models for mobile speed & memory efficiency
            return list.firstOrNull {
                it.name.startsWith(prefix) && it.name.contains("int8") && it.name.endsWith(suffix)
            } ?: list.firstOrNull {
                it.name.startsWith(prefix) && it.name.endsWith(suffix)
            }
        }
    }

    private val queue = ArrayBlockingQueue<FloatArray>(48)

    @Volatile
    private var running = false

    @Volatile
    private var activeMode: CaptionMode? = null

    private var workerThread: Thread? = null
    private var onlineRecognizer: OnlineRecognizer? = null
    private var onlineStream: OnlineStream? = null
    private var offlineRecognizer: OfflineRecognizer? = null
    private var vad: Vad? = null

    fun isRunning(): Boolean = running

    fun currentMode(): CaptionMode? = activeMode

    fun feedPcm(samples: FloatArray) {
        if (!running) return
        if (!queue.offer(samples)) {
            queue.poll()
            queue.offer(samples)
        }
    }

    fun clearDisplay() {
        onClear()
    }

    @Synchronized
    fun start(mode: CaptionMode): Boolean {
        if (running && activeMode == mode) return true
        stop()

        val targetMode = when {
            mode == CaptionMode.ACCENTS && hasAccentsModel(context) -> CaptionMode.ACCENTS
            mode == CaptionMode.FAST && hasFastModel(context) -> CaptionMode.FAST
            hasFastModel(context) -> CaptionMode.FAST
            hasAccentsModel(context) -> CaptionMode.ACCENTS
            else -> {
                onStatus("Offline caption models not found in ${baseDir(context).absolutePath}")
                return false
            }
        }

        activeMode = targetMode
        running = true
        queue.clear()
        onStatus("Loading ${targetMode.shortLabel} captions…")

        workerThread = thread(name = "VibeTV-Captions", isDaemon = true) {
            try {
                if (targetMode == CaptionMode.FAST) {
                    runZipformerLoop()
                } else {
                    runParakeetLoop()
                }
            } catch (t: Throwable) {
                Log.e(TAG, "Caption engine error (${targetMode.id})", t)
                onStatus("Caption error: ${t.message ?: t.javaClass.simpleName}")
            } finally {
                releaseNative()
                running = false
            }
        }
        return true
    }

    @Synchronized
    fun stop() {
        running = false
        activeMode = null
        queue.clear()
        val t = workerThread
        workerThread = null
        if (t != null && t != Thread.currentThread()) {
            t.interrupt()
            try {
                t.join(1200)
            } catch (_: InterruptedException) {
            }
        }
        releaseNative()
        onStatus(null)
        onClear()
    }

    private fun runZipformerLoop() {
        val d = File(baseDir(context), "zipformer")
        val enc = findFile(d, "encoder", ".onnx")!!.absolutePath
        val dec = findFile(d, "decoder", ".onnx")!!.absolutePath
        val joi = findFile(d, "joiner", ".onnx")!!.absolutePath
        val tok = File(d, "tokens.txt").absolutePath

        val cfg = OnlineRecognizerConfig(
            featConfig = FeatureConfig(sampleRate = SAMPLE_RATE, featureDim = 80),
            modelConfig = OnlineModelConfig(
                transducer = OnlineTransducerModelConfig(encoder = enc, decoder = dec, joiner = joi),
                tokens = tok,
                numThreads = 3,
                debug = false,
                provider = "cpu",
                modelType = "" // auto-detects zipformer vs zipformer2!
            ),
            endpointConfig = EndpointConfig(
                rule1 = EndpointRule(false, 2.4f, 0f),
                rule2 = EndpointRule(true, 1.0f, 0f),
                rule3 = EndpointRule(false, 0f, 18f)
            ),
            enableEndpoint = true,
            decodingMethod = "greedy_search"
        )

        val rec = OnlineRecognizer(assetManager = null, config = cfg)
        val stream = rec.createStream()
        onlineRecognizer = rec
        onlineStream = stream
        Log.i(TAG, "Zipformer streaming ready (encoder=${File(enc).name})")
        onStatus(null)

        var lastEmitted = ""
        var confirmedPrefix = ""
        var lastSpeechMs = SystemClock.elapsedRealtime()
        var cleared = true

        while (running) {
            val chunk = try {
                queue.poll(200, TimeUnit.MILLISECONDS)
            } catch (_: InterruptedException) {
                break
            }
            val now = SystemClock.elapsedRealtime()
            if (chunk == null) {
                if (!cleared && now - lastSpeechMs > SILENCE_CLEAR_MS) {
                    onClear()
                    confirmedPrefix = ""
                    lastEmitted = ""
                    cleared = true
                }
                continue
            }

            stream.acceptWaveform(chunk, SAMPLE_RATE)
            while (rec.isReady(stream)) {
                rec.decode(stream)
            }
            val liveRaw = rec.getResult(stream).text.trim().replace(Regex("\\s+"), " ")
            if (liveRaw.isNotEmpty()) {
                lastSpeechMs = now
                cleared = false
                val confTail = tail(confirmedPrefix, (MAX_DISPLAY_CHARS - liveRaw.length - 1).coerceAtLeast(24))
                val full = if (confTail.isNotEmpty()) "$confTail $liveRaw" else liveRaw
                if (full != lastEmitted) {
                    lastEmitted = full
                    onCaption(confTail, formatCase(liveRaw))
                }
            }
            if (rec.isEndpoint(stream)) {
                if (liveRaw.isNotEmpty()) {
                    confirmedPrefix = tail("$confirmedPrefix ${formatCase(liveRaw)}".trim(), 160)
                }
                rec.reset(stream)
            }
        }
    }

    private fun runParakeetLoop() {
        val d = File(baseDir(context), "parakeet")
        val vadPath = File(baseDir(context), "silero_vad.onnx").absolutePath
        val enc = findFile(d, "encoder", ".onnx")!!.absolutePath
        val dec = findFile(d, "decoder", ".onnx")!!.absolutePath
        val joi = findFile(d, "joiner", ".onnx")!!.absolutePath
        val tok = File(d, "tokens.txt").absolutePath

        val t0 = SystemClock.elapsedRealtime()
        val recCfg = OfflineRecognizerConfig(
            featConfig = FeatureConfig(sampleRate = SAMPLE_RATE, featureDim = 80),
            modelConfig = OfflineModelConfig(
                transducer = OfflineTransducerModelConfig(encoder = enc, decoder = dec, joiner = joi),
                tokens = tok,
                numThreads = 4,
                debug = false,
                provider = "cpu",
                modelType = "nemo_transducer"
            ),
            decodingMethod = "greedy_search"
        )
        val rec = OfflineRecognizer(assetManager = null, config = recCfg)
        val vCfg = VadModelConfig(
            sileroVadModelConfig = SileroVadModelConfig(
                model = vadPath,
                threshold = 0.45f,
                minSilenceDuration = 0.30f,
                minSpeechDuration = 0.20f,
                windowSize = 512,
                maxSpeechDuration = 6.0f
            ),
            sampleRate = SAMPLE_RATE,
            numThreads = 2,
            provider = "cpu",
            debug = false
        )
        val v = Vad(assetManager = null, config = vCfg)
        offlineRecognizer = rec
        vad = v
        Log.i(TAG, "Parakeet TDT 0.6B v2 + Silero VAD ready in ${SystemClock.elapsedRealtime() - t0}ms")
        onStatus(null)

        // Low-latency rolling buffer for partial preview + clean VAD utterance commits!
        val partialBuf = ArrayList<Float>(SAMPLE_RATE * 5)
        var lastPartialMs = SystemClock.elapsedRealtime()
        var lastSpeechMs = SystemClock.elapsedRealtime()
        var cleared = true

        while (running) {
            val chunk = try {
                queue.poll(180, TimeUnit.MILLISECONDS)
            } catch (_: InterruptedException) {
                break
            }
            val now = SystemClock.elapsedRealtime()

            if (chunk == null) {
                if (!cleared && now - lastSpeechMs > SILENCE_CLEAR_MS) {
                    onClear()
                    partialBuf.clear()
                    cleared = true
                }
                continue
            }

            // Feed Silero VAD for crisp utterance commits
            v.acceptWaveform(chunk)
            val chunkRms = rms(chunk)
            if (chunkRms > 0.008f || v.isSpeechDetected()) {
                for (s in chunk) partialBuf.add(s)
                if (partialBuf.size > SAMPLE_RATE * 5) {
                    partialBuf.subList(0, partialBuf.size - SAMPLE_RATE * 4).clear()
                }
                lastSpeechMs = now
            }

            // 1. Committed full utterances from Silero VAD
            var committed = false
            while (!v.empty()) {
                val seg = v.front()
                v.pop()
                val samples = seg.samples
                if (samples.size < SAMPLE_RATE / 4) continue
                val tDec = SystemClock.elapsedRealtime()
                val st = rec.createStream()
                st.acceptWaveform(samples, SAMPLE_RATE)
                rec.decode(st)
                val txt = rec.getResult(st).text.trim().replace(Regex("\\s+"), " ")
                st.release()
                val decMs = SystemClock.elapsedRealtime() - tDec
                if (txt.isNotEmpty()) {
                    Log.d(TAG, "Parakeet commit (${samples.size / 16}ms audio in ${decMs}ms): $txt")
                    onCaption(tail(txt, MAX_DISPLAY_CHARS), "")
                    lastSpeechMs = SystemClock.elapsedRealtime()
                    cleared = false
                    committed = true
                }
                partialBuf.clear()
            }

            // 2. Fast live tail preview every ~950ms while user is still speaking (feels truly live!)
            if (!committed && partialBuf.size >= SAMPLE_RATE && now - lastPartialMs > 950L) {
                lastPartialMs = now
                val snap = partialBuf.toFloatArray()
                val tDec = SystemClock.elapsedRealtime()
                val st = rec.createStream()
                st.acceptWaveform(snap, SAMPLE_RATE)
                rec.decode(st)
                val live = rec.getResult(st).text.trim().replace(Regex("\\s+"), " ")
                st.release()
                val decMs = SystemClock.elapsedRealtime() - tDec
                if (live.isNotEmpty()) {
                    Log.d(TAG, "Parakeet live (${snap.size / 16}ms audio in ${decMs}ms): $live")
                    onCaption("", tail(live, MAX_DISPLAY_CHARS))
                    lastSpeechMs = SystemClock.elapsedRealtime()
                    cleared = false
                }
            }
        }
    }

    private fun releaseNative() {
        try { onlineStream?.release() } catch (_: Throwable) {}
        onlineStream = null
        try { onlineRecognizer?.release() } catch (_: Throwable) {}
        onlineRecognizer = null
        try { vad?.release() } catch (_: Throwable) {}
        vad = null
        try { offlineRecognizer?.release() } catch (_: Throwable) {}
        offlineRecognizer = null
    }

    private fun tail(s: String, maxChars: Int): String {
        if (s.length <= maxChars) return s
        val cut = s.takeLast(maxChars)
        val sp = cut.indexOf(' ')
        return if (sp in 0..20) cut.substring(sp + 1).trim() else cut.trim()
    }

    private fun formatCase(raw: String): String {
        // Zipformer outputs ALL CAPS; normalize cleanly for comfortable reading!
        if (raw.none { it.isLowerCase() } && raw.any { it.isUpperCase() }) {
            val lower = raw.lowercase()
            return lower.replaceFirstChar { it.uppercaseChar() }
                .replace(Regex("\\bi\\b"), "I")
                .replace(Regex("\\bi'"), "I'")
        }
        return raw
    }

    private fun rms(arr: FloatArray): Float {
        if (arr.isEmpty()) return 0f
        var sum = 0.0
        for (v in arr) sum += v * v
        return sqrt(sum / arr.size).toFloat()
    }
}
