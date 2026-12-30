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
            val tok = File(d, "tokens.txt")
            return findFile(d, "encoder", ".onnx") != null &&
                findFile(d, "decoder", ".onnx") != null &&
                findFile(d, "joiner", ".onnx") != null &&
                tok.isFile && tok.length() > 0L
        }

        fun canLoadAccentsModel(context: Context): Boolean {
            val is64Bit = android.os.Build.SUPPORTED_64_BIT_ABIS.isNotEmpty()
            val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? android.app.ActivityManager
            val lowRam = am?.isLowRamDevice ?: false
            val memInfo = android.app.ActivityManager.MemoryInfo()
            val availOk = if (am != null) {
                am.getMemoryInfo(memInfo)
                memInfo.availMem >= 1_200L * 1024L * 1024L
            } else {
                true
            }
            return is64Bit && !lowRam && availOk
        }

        fun hasAccentsModel(context: Context): Boolean {
            val d = File(baseDir(context), "parakeet")
            val vad = File(baseDir(context), "silero_vad.onnx")
            val tok = File(d, "tokens.txt")
            return vad.isFile && vad.length() > 0L &&
                findFile(d, "encoder", ".onnx") != null &&
                findFile(d, "decoder", ".onnx") != null &&
                findFile(d, "joiner", ".onnx") != null &&
                tok.isFile && tok.length() > 0L
        }

        private fun findFile(dir: File, prefix: String, suffix: String): File? {
            if (!dir.isDirectory) return null
            val list = dir.listFiles() ?: return null
            // Prefer int8 quantized models for mobile speed & memory efficiency; skip zero-byte corrupt files
            return list.firstOrNull {
                it.isFile && it.length() > 0L &&
                    it.name.startsWith(prefix) && it.name.contains("int8") && it.name.endsWith(suffix)
            } ?: list.firstOrNull {
                it.isFile && it.length() > 0L &&
                    it.name.startsWith(prefix) && it.name.endsWith(suffix)
            }
        }
    }

    private val queue = ArrayBlockingQueue<FloatArray>(48)

    @Volatile
    private var running = false

    @Volatile
    private var activeMode: CaptionMode? = null

    @Volatile
    private var resetRequested = false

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

    /**
     * Immediately drops queued PCM and flags the active decoder loop to reset its
     * streaming state so previous-channel speech never leaks across a channel zap.
     */
    fun resetForChannelChange() {
        queue.clear()
        resetRequested = true
        onClear()
    }

    @Synchronized
    fun start(mode: CaptionMode): Boolean {
        if (running && activeMode == mode) return true
        stop()

        val accentsAllowed = canLoadAccentsModel(context)
        val targetMode = when {
            mode == CaptionMode.ACCENTS && hasAccentsModel(context) && accentsAllowed -> CaptionMode.ACCENTS
            mode == CaptionMode.ACCENTS && hasAccentsModel(context) && !accentsAllowed && hasFastModel(context) -> {
                onStatus("Low RAM / 32-bit device — using Fast captions")
                CaptionMode.FAST
            }
            mode == CaptionMode.FAST && hasFastModel(context) -> CaptionMode.FAST
            hasFastModel(context) -> CaptionMode.FAST
            hasAccentsModel(context) && accentsAllowed -> CaptionMode.ACCENTS
            mode == CaptionMode.ACCENTS && hasAccentsModel(context) && !accentsAllowed -> {
                onStatus("Accents model needs 64-bit & ≥1.2 GB free RAM")
                return false
            }
            else -> {
                onStatus("Offline caption models not found in ${baseDir(context).absolutePath}")
                return false
            }
        }

        activeMode = targetMode
        running = true
        resetRequested = false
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
                Thread.currentThread().interrupt()
            }
            // Only release native handles if the worker has actually exited;
            // otherwise its finally block owns releaseNative() (prevents native SIGSEGV use-after-free).
            if (!t.isAlive) {
                releaseNative()
            }
        } else {
            releaseNative()
        }
        onStatus(null)
        onClear()
    }

    private fun runZipformerLoop() {
        val d = File(baseDir(context), "zipformer")
        val encFile = findFile(d, "encoder", ".onnx")
        val decFile = findFile(d, "decoder", ".onnx")
        val joiFile = findFile(d, "joiner", ".onnx")
        val tokFile = File(d, "tokens.txt")
        if (encFile == null || decFile == null || joiFile == null || !tokFile.isFile || tokFile.length() == 0L) {
            onStatus("Zipformer caption model files missing or empty")
            return
        }
        val enc = encFile.absolutePath
        val dec = decFile.absolutePath
        val joi = joiFile.absolutePath
        val tok = tokFile.absolutePath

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
            if (resetRequested) {
                resetRequested = false
                queue.clear()
                rec.reset(stream)
                confirmedPrefix = ""
                lastEmitted = ""
                cleared = true
                onClear()
            }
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
        val vadFile = File(baseDir(context), "silero_vad.onnx")
        val encFile = findFile(d, "encoder", ".onnx")
        val decFile = findFile(d, "decoder", ".onnx")
        val joiFile = findFile(d, "joiner", ".onnx")
        val tokFile = File(d, "tokens.txt")
        if (!vadFile.isFile || vadFile.length() == 0L || encFile == null || decFile == null || joiFile == null || !tokFile.isFile || tokFile.length() == 0L) {
            onStatus("Parakeet caption model files missing or empty")
            return
        }
        val vadPath = vadFile.absolutePath
        val enc = encFile.absolutePath
        val dec = decFile.absolutePath
        val joi = joiFile.absolutePath
        val tok = tokFile.absolutePath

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

        // Primitive FloatArray rolling buffer avoids ~16k Float boxing allocations/sec
        val partialCap = SAMPLE_RATE * 5
        val partialKeep = SAMPLE_RATE * 4
        val partialBuf = FloatArray(partialCap)
        var partialLen = 0
        var lastPartialMs = SystemClock.elapsedRealtime()
        var lastSpeechMs = SystemClock.elapsedRealtime()
        var cleared = true

        while (running) {
            if (resetRequested) {
                resetRequested = false
                queue.clear()
                partialLen = 0
                v.reset()
                cleared = true
                onClear()
            }
            val chunk = try {
                queue.poll(180, TimeUnit.MILLISECONDS)
            } catch (_: InterruptedException) {
                break
            }
            val now = SystemClock.elapsedRealtime()

            if (chunk == null) {
                if (!cleared && now - lastSpeechMs > SILENCE_CLEAR_MS) {
                    onClear()
                    partialLen = 0
                    cleared = true
                }
                continue
            }

            // Feed Silero VAD for crisp utterance commits
            v.acceptWaveform(chunk)
            val chunkRms = rms(chunk)
            if (chunkRms > 0.008f || v.isSpeechDetected()) {
                if (partialLen + chunk.size > partialCap) {
                    val retain = (partialKeep - chunk.size).coerceAtLeast(0).coerceAtMost(partialLen)
                    if (retain > 0) {
                        System.arraycopy(partialBuf, partialLen - retain, partialBuf, 0, retain)
                    }
                    partialLen = retain
                }
                val copyLen = chunk.size.coerceAtMost(partialCap - partialLen)
                if (copyLen > 0) {
                    System.arraycopy(chunk, chunk.size - copyLen, partialBuf, partialLen, copyLen)
                    partialLen += copyLen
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
                val txt = try {
                    st.acceptWaveform(samples, SAMPLE_RATE)
                    rec.decode(st)
                    rec.getResult(st).text.trim().replace(Regex("\\s+"), " ")
                } finally {
                    st.release()
                }
                val decMs = SystemClock.elapsedRealtime() - tDec
                if (txt.isNotEmpty()) {
                    Log.d(TAG, "Parakeet commit (${samples.size / 16}ms audio in ${decMs}ms): $txt")
                    onCaption(tail(txt, MAX_DISPLAY_CHARS), "")
                    lastSpeechMs = SystemClock.elapsedRealtime()
                    cleared = false
                    committed = true
                }
                partialLen = 0
            }

            // 2. Fast live tail preview every ~950ms while user is still speaking (feels truly live!)
            if (!committed && partialLen >= SAMPLE_RATE && now - lastPartialMs > 950L) {
                lastPartialMs = now
                val snap = partialBuf.copyOf(partialLen)
                val tDec = SystemClock.elapsedRealtime()
                val st = rec.createStream()
                val live = try {
                    st.acceptWaveform(snap, SAMPLE_RATE)
                    rec.decode(st)
                    rec.getResult(st).text.trim().replace(Regex("\\s+"), " ")
                } finally {
                    st.release()
                }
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
