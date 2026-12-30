package com.naksh.liteiptv.player.timeshift

import android.content.Context
import android.util.Log
import com.naksh.liteiptv.data.NetworkConfig
import com.naksh.liteiptv.player.crypto.StreamCipherEngine
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.math.BigInteger
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL
import java.util.Collections
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong
import javax.crypto.Cipher
import javax.crypto.CipherInputStream
import javax.crypto.spec.IvParameterSpec
import javax.crypto.spec.SecretKeySpec

data class TimeshiftSegment(
    val sequenceNumber: Long,
    val durationSeconds: Double,
    val file: File,
    val remoteUrl: String
)

/**
 * TimeshiftRecorder — Hardened Rolling HLS Pause/Play Buffer (AES-128/CTR encrypted on disk).
 *
 * Fixes:
 * - Content-Type & 2MB manifest cap (zero OOM on raw MPEG-TS feeds)
 * - X-Vibe-Key header + cross-protocol redirect safety
 * - Upstream HLS AES-128-CBC decryption before CTR re-encryption
 * - Best-usable variant selection (<= 4.5 Mbps)
 * - Monotonic sequence numbers + bounded URL dedupe set (zero collisions/leaks)
 * - Session-scoped protected eviction & async cleanup off the UI thread
 */
class TimeshiftRecorder(
    context: Context? = null,
    private val cipherEngine: StreamCipherEngine,
    val maxBufferDurationSec: Double = 900.0, // 15-min rolling pause buffer
    private val userAgent: String = NetworkConfig.USER_AGENT,
    customDirectory: File? = null
) {

    private val context: Context? = context?.applicationContext

    private val TAG = "TimeshiftRecorder"
    private val scope = CoroutineScope(Dispatchers.IO + SupervisorJob())
    private var recordJob: Job? = null

    val timeshiftDir: File = (customDirectory ?: File(context!!.cacheDir, "timeshift")).apply { mkdirs() }
    val playlistFile: File = File(timeshiftDir, "timeshift.m3u8")

    private val downloadedUrls = Collections.newSetFromMap(ConcurrentHashMap<String, Boolean>())
    private val downloadedAudioUrls = Collections.newSetFromMap(ConcurrentHashMap<String, Boolean>())
    private val recordedSegments = Collections.synchronizedList(mutableListOf<TimeshiftSegment>())
    private val recordedAudioSegments = Collections.synchronizedList(mutableListOf<TimeshiftSegment>())
    private val keyCache = ConcurrentHashMap<String, ByteArray>()
    private val sessionToken = AtomicLong(0L)
    private val videoPlaylistFile: File get() = File(timeshiftDir, "video.m3u8")
    private val audioPlaylistFile: File get() = File(timeshiftDir, "audio.m3u8")

    @Volatile
    private var hasSeparateAudio: Boolean = false
    @Volatile
    private var audioLang: String = "eng"
    @Volatile
    private var audioName: String = "Audio"

    @Volatile
    var isPlaybackActive: Boolean = false

    @Volatile
    var captureStartEpochMs: Long = 0L
        private set

    /** Exact millisecond offset into seg_1000 matching the frame where Pause was pressed. */
    @Volatile
    var resumeSeekOffsetMs: Long = 0L
        private set

    /** How many milliseconds behind live edge the paused frame was when capture began. */
    @Volatile
    var anchorLiveOffsetMs: Long = 15_000L
        private set

    val isCapturing = AtomicBoolean(false)
    var onProgressUpdate: ((bufferedSeconds: Double, segmentCount: Int) -> Unit)? = null

    private data class HlsKeyInfo(val method: String, val keyUrl: String?, val ivHex: String?)
    private data class ParsedSegment(
        val url: String,
        val extinf: Double,
        val remoteSeqForIv: Long,
        val keyInfo: HlsKeyInfo?
    )

    fun startCapture(streamUrl: String, pauseLiveOffsetMs: Long = 15_000L) {
        if (!streamUrl.startsWith("http", ignoreCase = true)) return

        val oldJob = recordJob
        val myToken = sessionToken.incrementAndGet()
        isCapturing.set(true)
        isPlaybackActive = false
        captureStartEpochMs = System.currentTimeMillis()
        resumeSeekOffsetMs = 0L
        anchorLiveOffsetMs = pauseLiveOffsetMs.coerceIn(0L, 120_000L)
        oldJob?.cancel()

        recordJob = scope.launch {
            try {
                oldJob?.join()
            } catch (ce: kotlinx.coroutines.CancellationException) {
                throw ce
            } catch (_: Exception) {}
            if (sessionToken.get() != myToken || !isActive || !isCapturing.get()) return@launch

            clearStorageSync()
            Log.d(TAG, "Starting anchored timeshift capture (session=$myToken, liveOffsetMs=$anchorLiveOffsetMs) for ${streamUrl.substringBefore('?')}")
            var resolvedMediaUrl = streamUrl
            var resolvedAudioUrl: String? = null
            var isResolved = false
            var targetDuration = 6
            var monotonicSeq = 1000L
            var audioMonotonicSeq = 1000L
            var hasSeenMediaSeq = false
            var isFirstVideoPoll = true
            var isFirstAudioPoll = true
            var anchoredTailCount = 2
            hasSeparateAudio = false

            while (isActive && isCapturing.get() && sessionToken.get() == myToken) {
                try {
                    val manifestResp = fetchHttpTextWithFinalUrl(resolvedMediaUrl)
                    val manifestText = manifestResp?.body
                    if (manifestResp != null) {
                        // Preserve post-redirect base URL so relative HLS segment URIs resolve cleanly
                        resolvedMediaUrl = manifestResp.finalUrl
                    }
                    if (manifestText == null || !manifestText.contains("#EXTM3U")) {
                        delay(2500)
                        continue
                    }

                    if (!isResolved && manifestText.contains("#EXT-X-STREAM-INF")) {
                        val selection = extractBestVariantSelection(manifestText, resolvedMediaUrl)
                        if (selection != null) {
                            resolvedMediaUrl = selection.videoUrl
                            resolvedAudioUrl = selection.audioUrl
                            hasSeparateAudio = selection.audioUrl != null
                            audioLang = selection.audioLang ?: "eng"
                            audioName = selection.audioName ?: "Audio"
                            Log.i(TAG, "Timeshift variant selected: bw=${selection.bandwidth} ${selection.width}x${selection.height} sepAudio=${hasSeparateAudio}")
                            isResolved = true
                            continue
                        }
                    }
                    isResolved = true

                    var remoteMediaSeq = monotonicSeq
                    val lines = manifestText.lines()
                    for (line in lines) {
                        val trimmed = line.trim()
                        if (trimmed.startsWith("#EXT-X-TARGETDURATION:")) {
                            targetDuration = trimmed.substringAfter(":").trim().toIntOrNull() ?: 6
                        } else if (trimmed.startsWith("#EXT-X-MEDIA-SEQUENCE:")) {
                            val parsed = trimmed.substringAfter(":").trim().toLongOrNull()
                            if (parsed != null) {
                                remoteMediaSeq = parsed
                                hasSeenMediaSeq = true
                            }
                        }
                    }

                    val parsedSegments = mutableListOf<ParsedSegment>()
                    var currentExtinfDuration = 4.0
                    var currentKeyInfo: HlsKeyInfo? = null
                    var segIndexInPlaylist = 0L
                    for (line in lines) {
                        val trimmed = line.trim()
                        when {
                            trimmed.startsWith("#EXT-X-KEY:") -> {
                                currentKeyInfo = parseKeyTag(trimmed, resolvedMediaUrl)
                            }
                            trimmed.startsWith("#EXTINF:") -> {
                                val durStr = trimmed.substringAfter("#EXTINF:").substringBefore(",")
                                currentExtinfDuration = durStr.toDoubleOrNull() ?: 4.0
                            }
                            trimmed.isNotEmpty() && !trimmed.startsWith("#") -> {
                                val segmentRemoteUrl = resolveRelativeUrl(resolvedMediaUrl, trimmed)
                                val remoteSeqForIv = (if (hasSeenMediaSeq) remoteMediaSeq else 0L) + segIndexInPlaylist
                                segIndexInPlaylist++
                                parsedSegments.add(ParsedSegment(segmentRemoteUrl, currentExtinfDuration, remoteSeqForIv, currentKeyInfo))
                            }
                        }
                    }

                    // Anchor EXACTLY at the paused live frame on first poll — skip stale pre-pause segments!
                    var startIndex = 0
                    if (isFirstVideoPoll && parsedSegments.isNotEmpty()) {
                        isFirstVideoPoll = false
                        val totalDurMs = parsedSegments.sumOf { (it.extinf * 1000.0).toLong() }
                        val targetFromStartMs = (totalDurMs - anchorLiveOffsetMs)
                            .coerceIn(0L, (totalDurMs - 1000L).coerceAtLeast(0L))
                        var accMs = 0L
                        for (i in parsedSegments.indices) {
                            val segMs = (parsedSegments[i].extinf * 1000.0).toLong().coerceAtLeast(1000L)
                            if (accMs + segMs > targetFromStartMs) {
                                startIndex = i
                                resumeSeekOffsetMs = (targetFromStartMs - accMs).coerceAtLeast(0L)
                                break
                            }
                            accMs += segMs
                        }
                        for (i in 0 until startIndex) {
                            downloadedUrls.add(parsedSegments[i].url)
                        }
                        anchoredTailCount = (parsedSegments.size - startIndex).coerceAtLeast(1)
                        Log.i(TAG, "Anchored timeshift at seg[$startIndex/${parsedSegments.size}] seekOffset=${resumeSeekOffsetMs}ms (total=${totalDurMs}ms, liveOff=${anchorLiveOffsetMs}ms)")
                    }

                    for (i in startIndex until parsedSegments.size) {
                        if (sessionToken.get() != myToken || !isCapturing.get()) break
                        val seg = parsedSegments[i]
                        if (!downloadedUrls.contains(seg.url)) {
                            val localSeq = monotonicSeq++
                            val segFile = File(timeshiftDir, "seg_${localSeq}.enc")

                            var cdnKeyBytes: ByteArray? = null
                            var cdnIvBytes: ByteArray? = null
                            val ki = seg.keyInfo
                            if (ki != null && ki.method.equals("AES-128", ignoreCase = true) && ki.keyUrl != null) {
                                cdnKeyBytes = fetchKeyBytes(ki.keyUrl)
                                cdnIvBytes = if (ki.ivHex != null) hexToBytes(ki.ivHex) else sequenceToIv(seg.remoteSeqForIv)
                                if (cdnKeyBytes == null || cdnIvBytes == null) {
                                    Log.w(TAG, "Skipping encrypted segment because key fetch failed")
                                    continue
                                }
                            }

                            val success = downloadAndEncryptSegment(seg.url, segFile, cdnKeyBytes, cdnIvBytes)
                            if (success && sessionToken.get() == myToken) {
                                downloadedUrls.add(seg.url)
                                synchronized(recordedSegments) {
                                    recordedSegments.add(
                                        TimeshiftSegment(
                                            sequenceNumber = localSeq,
                                            durationSeconds = seg.extinf,
                                            file = segFile,
                                            remoteUrl = seg.url
                                        )
                                    )
                                }
                            } else {
                                segFile.delete()
                            }
                        }
                    }

                    // Capture matching demuxed audio rendition aligned to the same tail segment count
                    val audioUrl = resolvedAudioUrl
                    if (audioUrl != null && sessionToken.get() == myToken && isCapturing.get()) {
                        audioMonotonicSeq = captureDemuxedAudio(
                            audioUrl = audioUrl,
                            myToken = myToken,
                            startLocalSeq = audioMonotonicSeq,
                            anchorTailCount = if (isFirstAudioPoll) anchoredTailCount else null
                        )
                        isFirstAudioPoll = false
                    }

                    if (sessionToken.get() != myToken) break

                    // Only evict oldest segments while NOT actively playing back the buffer
                    if (!isPlaybackActive) {
                        pruneRollingBuffer()
                    }
                    generateTimeshiftPlaylist(targetDuration)

                    val totalDuration = getTotalBufferedDuration()
                    onProgressUpdate?.invoke(totalDuration, recordedSegments.size)

                    delay((targetDuration * 500L).coerceIn(1500L, 4000L))
                } catch (ce: kotlinx.coroutines.CancellationException) {
                    throw ce
                } catch (e: Exception) {
                    Log.w(TAG, "Timeshift capture loop warning: ${e.message}")
                    delay(2500)
                }
            }
        }
    }

    internal fun addSegmentForTesting(seg: TimeshiftSegment) {
        synchronized(recordedSegments) {
            recordedSegments.add(seg)
        }
    }

    private fun captureDemuxedAudio(
        audioUrl: String,
        myToken: Long,
        startLocalSeq: Long,
        anchorTailCount: Int? = null
    ): Long {
        var nextSeq = startLocalSeq
        val manifestText = fetchHttpText(audioUrl) ?: return nextSeq
        if (!manifestText.contains("#EXTM3U")) return nextSeq
        var remoteSeq = 0L
        var hasSeq = false
        val lines = manifestText.lines()
        for (line in lines) {
            val t = line.trim()
            if (t.startsWith("#EXT-X-MEDIA-SEQUENCE:")) {
                remoteSeq = t.substringAfter(":").trim().toLongOrNull() ?: 0L
                hasSeq = true
            }
        }
        val entries = mutableListOf<ParsedSegment>()
        var extinf = 4.0
        var keyInfo: HlsKeyInfo? = null
        var idx = 0L
        for (line in lines) {
            val t = line.trim()
            when {
                t.startsWith("#EXT-X-KEY:") -> keyInfo = parseKeyTag(t, audioUrl)
                t.startsWith("#EXTINF:") -> extinf = t.substringAfter("#EXTINF:").substringBefore(",").toDoubleOrNull() ?: 4.0
                t.isNotEmpty() && !t.startsWith("#") -> {
                    val segUrl = resolveRelativeUrl(audioUrl, t)
                    val ivSeq = (if (hasSeq) remoteSeq else 0L) + idx
                    idx++
                    entries.add(ParsedSegment(segUrl, extinf, ivSeq, keyInfo))
                }
            }
        }
        val startIdx = if (anchorTailCount != null && entries.size > anchorTailCount) {
            val skip = entries.size - anchorTailCount
            for (i in 0 until skip) downloadedAudioUrls.add(entries[i].url)
            skip
        } else 0

        for (i in startIdx until entries.size) {
            if (sessionToken.get() != myToken || !isCapturing.get()) break
            val seg = entries[i]
            if (!downloadedAudioUrls.contains(seg.url)) {
                val localSeq = nextSeq++
                val segFile = File(timeshiftDir, "aseg_${localSeq}.enc")
                var kBytes: ByteArray? = null
                var ivBytes: ByteArray? = null
                val ki = seg.keyInfo
                if (ki != null && ki.method.equals("AES-128", ignoreCase = true) && ki.keyUrl != null) {
                    kBytes = fetchKeyBytes(ki.keyUrl)
                    ivBytes = if (ki.ivHex != null) hexToBytes(ki.ivHex) else sequenceToIv(seg.remoteSeqForIv)
                    if (kBytes == null || ivBytes == null) continue
                }
                if (downloadAndEncryptSegment(seg.url, segFile, kBytes, ivBytes) && sessionToken.get() == myToken) {
                    downloadedAudioUrls.add(seg.url)
                    synchronized(recordedAudioSegments) {
                        recordedAudioSegments.add(TimeshiftSegment(localSeq, seg.extinf, segFile, seg.url))
                    }
                } else {
                    segFile.delete()
                }
            }
        }
        return nextSeq
    }

    internal fun pruneRollingBuffer() {
        synchronized(recordedSegments) {
            var totalDuration = recordedSegments.sumOf { it.durationSeconds }
            while (totalDuration > maxBufferDurationSec && recordedSegments.isNotEmpty()) {
                val oldest = recordedSegments.removeAt(0)
                downloadedUrls.remove(oldest.remoteUrl)
                try {
                    if (oldest.file.exists()) oldest.file.delete()
                } catch (_: Exception) {}
                totalDuration -= oldest.durationSeconds
            }
        }
        synchronized(recordedAudioSegments) {
            var totalDuration = recordedAudioSegments.sumOf { it.durationSeconds }
            while (totalDuration > maxBufferDurationSec && recordedAudioSegments.isNotEmpty()) {
                val oldest = recordedAudioSegments.removeAt(0)
                downloadedAudioUrls.remove(oldest.remoteUrl)
                try {
                    if (oldest.file.exists()) oldest.file.delete()
                } catch (_: Exception) {}
                totalDuration -= oldest.durationSeconds
            }
        }
        // Clean up any orphaned .tmp files left behind by interrupted atomic writes
        try {
            timeshiftDir.listFiles()?.forEach { f ->
                if (f.isFile && f.name.endsWith(".tmp")) {
                    f.delete()
                }
            }
        } catch (_: Exception) {}
    }

    fun generateTimeshiftPlaylist(targetDuration: Int) {
        val videoText = synchronized(recordedSegments) {
            if (recordedSegments.isEmpty()) return
            val firstSeq = recordedSegments.first().sequenceNumber
            buildString {
                append("#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-PLAYLIST-TYPE:EVENT\n")
                append("#EXT-X-TARGETDURATION:").append(targetDuration).append("\n")
                append("#EXT-X-MEDIA-SEQUENCE:").append(firstSeq).append("\n")
                for (seg in recordedSegments) {
                    append("#EXTINF:").append(seg.durationSeconds).append(",\n")
                    append(seg.file.name).append("\n")
                }
            }
        }

        val audioReady = if (hasSeparateAudio) {
            val audioText = synchronized(recordedAudioSegments) {
                if (recordedAudioSegments.isEmpty()) null else {
                    val firstSeq = recordedAudioSegments.first().sequenceNumber
                    buildString {
                        append("#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-PLAYLIST-TYPE:EVENT\n")
                        append("#EXT-X-TARGETDURATION:").append(targetDuration).append("\n")
                        append("#EXT-X-MEDIA-SEQUENCE:").append(firstSeq).append("\n")
                        for (seg in recordedAudioSegments) {
                            append("#EXTINF:").append(seg.durationSeconds).append(",\n")
                            append(seg.file.name).append("\n")
                        }
                    }
                }
            }
            if (audioText != null) {
                writeAtomic(audioPlaylistFile, audioText)
                true
            } else false
        } else false

        if (audioReady) {
            writeAtomic(videoPlaylistFile, videoText)
            val safeName = HlsManifestUtils.sanitizeAttributeValue(audioName).ifBlank { "Audio" }
            val safeLang = HlsManifestUtils.sanitizeAttributeValue(audioLang).ifBlank { "eng" }
            val master = buildString {
                append("#EXTM3U\n#EXT-X-VERSION:3\n")
                append("#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID=\"aud\",NAME=\"").append(safeName)
                append("\",LANGUAGE=\"").append(safeLang)
                append("\",DEFAULT=YES,AUTOSELECT=YES,URI=\"").append(audioPlaylistFile.name).append("\"\n")
                append("#EXT-X-STREAM-INF:BANDWIDTH=4500000,AUDIO=\"aud\"\n")
                append(videoPlaylistFile.name).append("\n")
            }
            writeAtomic(playlistFile, master)
        } else {
            writeAtomic(playlistFile, videoText)
        }
    }

    private fun writeAtomic(dest: File, content: String) {
        try {
            val tmp = File(timeshiftDir, "${dest.name}.tmp")
            tmp.writeText(content, Charsets.UTF_8)
            if (!tmp.renameTo(dest)) {
                dest.writeText(content, Charsets.UTF_8)
                tmp.delete()
            }
        } catch (e: Exception) {
            Log.e(TAG, "Failed writing ${dest.name}: ${e.message}")
        }
    }

    private fun openConnectionFollowingRedirects(urlStr: String, connectMs: Int, readMs: Int): HttpURLConnection? {
        var currentUrl = urlStr
        val workerBase = NetworkConfig.getWorkerBaseUrl(context).trimEnd('/')
        val apiKey = NetworkConfig.getWorkerApiKey(context)
        var redirects = 0
        while (redirects < 5) {
            val conn = URL(currentUrl).openConnection() as HttpURLConnection
            conn.connectTimeout = connectMs
            conn.readTimeout = readMs
            conn.setRequestProperty("User-Agent", userAgent)
            conn.setRequestProperty("Accept", "*/*")
            if (apiKey.isNotBlank() && workerBase.isNotBlank() && NetworkConfig.isSameOrigin(currentUrl, workerBase)) {
                conn.setRequestProperty("X-Vibe-Key", apiKey)
            }
            conn.instanceFollowRedirects = false
            val code = conn.responseCode
            if (code in 300..399) {
                val location = conn.getHeaderField("Location") ?: run {
                    conn.disconnect()
                    return null
                }
                currentUrl = resolveRelativeUrl(currentUrl, location)
                conn.disconnect()
                redirects++
            } else {
                return conn
            }
        }
        return null
    }

    private fun downloadAndEncryptSegment(
        urlStr: String,
        destFile: File,
        cdnKeyBytes: ByteArray? = null,
        cdnIvBytes: ByteArray? = null
    ): Boolean {
        var conn: HttpURLConnection? = null
        return try {
            conn = openConnectionFollowingRedirects(urlStr, 6000, 12000) ?: return false
            val code = conn.responseCode
            if (code in 200..299) {
                val rawIn = conn.inputStream
                val streamIn = if (cdnKeyBytes != null && cdnIvBytes != null) {
                    val cdnCipher = Cipher.getInstance("AES/CBC/PKCS5Padding").apply {
                        init(Cipher.DECRYPT_MODE, SecretKeySpec(cdnKeyBytes, "AES"), IvParameterSpec(cdnIvBytes))
                    }
                    CipherInputStream(rawIn, cdnCipher)
                } else {
                    rawIn
                }
                val tempFile = File(destFile.parentFile, "${destFile.name}.tmp")
                streamIn.use { inStream ->
                    FileOutputStream(tempFile).use { fileOut ->
                        cipherEngine.wrapSegmentEncryptingStream(fileOut).use { encOut ->
                            inStream.copyTo(encOut, 16384)
                        }
                    }
                }
                if (!tempFile.renameTo(destFile)) {
                    tempFile.copyTo(destFile, overwrite = true)
                    tempFile.delete()
                }
                destFile.exists() && destFile.length() > 0L
            } else {
                false
            }
        } catch (e: Exception) {
            Log.w(TAG, "Segment download error: ${e.message}")
            try { File(destFile.parentFile, "${destFile.name}.tmp").delete() } catch (_: Exception) {}
            false
        } finally {
            conn?.disconnect()
        }
    }

    private fun fetchHttpText(urlStr: String): String? = fetchHttpTextWithFinalUrl(urlStr)?.body

    private fun fetchHttpTextWithFinalUrl(urlStr: String): HlsManifestUtils.HttpTextResponse? {
        var conn: HttpURLConnection? = null
        return try {
            conn = openConnectionFollowingRedirects(urlStr, 4000, 4000) ?: return null
            if (conn.responseCode !in 200..299) return null
            val finalUrl = conn.url?.toString()?.takeIf { it.isNotBlank() } ?: urlStr
            val ct = (conn.contentType ?: "").lowercase()
            if (ct.contains("video/") || ct.contains("audio/") || ct.contains("octet-stream")) {
                Log.w(TAG, "Refusing non-HLS stream ($ct) in timeshift")
                return null
            }
            val maxBytes = 2 * 1024 * 1024
            val baos = ByteArrayOutputStream()
            val buf = ByteArray(8192)
            var total = 0
            conn.inputStream.use { ins ->
                while (true) {
                    val read = ins.read(buf)
                    if (read <= 0) break
                    total += read
                    if (total > maxBytes) return null
                    baos.write(buf, 0, read)
                }
            }
            HlsManifestUtils.HttpTextResponse(
                finalUrl = finalUrl,
                body = HlsManifestUtils.stripBom(baos.toString(Charsets.UTF_8.name()))
            )
        } catch (_: Exception) {
            null
        } finally {
            conn?.disconnect()
        }
    }

    private fun fetchKeyBytes(keyUrl: String): ByteArray? {
        keyCache[keyUrl]?.let { return it }
        var conn: HttpURLConnection? = null
        return try {
            conn = openConnectionFollowingRedirects(keyUrl, 4000, 4000) ?: return null
            if (conn.responseCode in 200..299) {
                val bytes = conn.inputStream.use { it.readBytes() }
                if (bytes.size == 16) {
                    if (keyCache.size >= 32) keyCache.clear()
                    keyCache[keyUrl] = bytes
                    bytes
                } else null
            } else null
        } catch (_: Exception) {
            null
        } finally {
            conn?.disconnect()
        }
    }

    private fun parseKeyTag(line: String, baseUrl: String): HlsKeyInfo? {
        val params = line.substringAfter("#EXT-X-KEY:").trim()
        val method = Regex("""METHOD=([^,]+)""").find(params)?.groupValues?.get(1)?.trim() ?: return null
        if (method.equals("NONE", ignoreCase = true)) return HlsKeyInfo("NONE", null, null)
        val rawUri = HlsManifestUtils.extractQuotedAttr(params, "URI") ?: return null
        val ivHex = Regex("""IV=([^,]+)""").find(params)?.groupValues?.get(1)?.trim()
        return HlsKeyInfo(method, resolveRelativeUrl(baseUrl, rawUri), ivHex)
    }

    private fun hexToBytes(hex: String): ByteArray? {
        val cleanHex = if (hex.startsWith("0x", true)) hex.substring(2) else hex
        if (cleanHex.isEmpty() || cleanHex.length > 32) return null
        val padded = cleanHex.padStart(32, '0')
        val bytes = ByteArray(16)
        for (i in 0 until 16) {
            val hi = Character.digit(padded[i * 2], 16)
            val lo = Character.digit(padded[i * 2 + 1], 16)
            if (hi == -1 || lo == -1) return null
            bytes[i] = ((hi shl 4) + lo).toByte()
        }
        return bytes
    }

    private fun sequenceToIv(seq: Long): ByteArray {
        val iv = ByteArray(16)
        val bi = BigInteger.valueOf(seq).toByteArray()
        val copyLen = minOf(bi.size, 16)
        System.arraycopy(bi, maxOf(0, bi.size - 16), iv, 16 - copyLen, copyLen)
        return iv
    }

    private data class VariantSelection(
        val videoUrl: String,
        val bandwidth: Long,
        val width: Int,
        val height: Int,
        val audioUrl: String?,
        val audioLang: String?,
        val audioName: String?
    )

    private fun extractBestVariantSelection(masterText: String, masterUrl: String): VariantSelection? {
        val lines = masterText.lines()
        val audioGroups = mutableMapOf<String, MutableList<Triple<String, String, Pair<Boolean, String>>>>()
        for (raw in lines) {
            val line = raw.trim()
            if (line.startsWith("#EXT-X-MEDIA:") && line.contains("TYPE=AUDIO")) {
                val group = HlsManifestUtils.extractQuotedAttr(line, "GROUP-ID") ?: continue
                val uri = HlsManifestUtils.extractQuotedAttr(line, "URI") ?: continue
                val lang = HlsManifestUtils.extractQuotedAttr(line, "LANGUAGE") ?: ""
                val name = HlsManifestUtils.extractQuotedAttr(line, "NAME") ?: "Audio"
                val auto = line.contains("AUTOSELECT=YES", true) || line.contains("DEFAULT=YES", true)
                audioGroups.getOrPut(group) { mutableListOf() }
                    .add(Triple(resolveRelativeUrl(masterUrl, uri), lang, auto to name))
            }
        }

        data class Cand(val url: String, val bw: Long, val w: Int, val h: Int, val audioGroup: String?)
        val candidates = mutableListOf<Cand>()
        for (i in lines.indices) {
            val line = lines[i].trim()
            if (line.startsWith("#EXT-X-STREAM-INF")) {
                var nextUrl: String? = null
                for (j in (i + 1) until lines.size) {
                    val c = lines[j].trim()
                    if (c.isNotEmpty() && !c.startsWith("#")) {
                        nextUrl = c
                        break
                    }
                }
                if (nextUrl != null) {
                    val bw = Regex("""BANDWIDTH=(\d+)""").find(line)?.groupValues?.get(1)?.toLongOrNull() ?: 0L
                    val res = Regex("""RESOLUTION=(\d+)x(\d+)""").find(line)
                    val w = res?.groupValues?.get(1)?.toIntOrNull() ?: 0
                    val h = res?.groupValues?.get(2)?.toIntOrNull() ?: 0
                    val aGroup = HlsManifestUtils.extractQuotedAttr(line, "AUDIO")
                    candidates.add(Cand(resolveRelativeUrl(masterUrl, nextUrl), bw, w, h, aGroup))
                }
            }
        }
        if (candidates.isEmpty()) return null

        val fits1080 = candidates.filter { (it.w == 0 || it.w <= 1920) && (it.h == 0 || it.h <= 1080) }
        val pool = if (fits1080.isNotEmpty()) fits1080 else candidates
        // Prefer highest usable <= 4.5 Mbps; if every 1080p variant exceeds 4.5 Mbps (e.g. Travelxp HEVC), pick lowest so player never drops 4K!
        val underCap = pool.filter { it.bw in 1..4_500_000L }
        val chosen = if (underCap.isNotEmpty()) {
            underCap.maxByOrNull { it.bw }!!
        } else {
            pool.minByOrNull { if (it.bw > 0L) it.bw else Long.MAX_VALUE }!!
        }

        val audioOptions = chosen.audioGroup?.let { audioGroups[it] }.orEmpty()
        val pickedAudio = audioOptions.firstOrNull { it.third.first }
            ?: audioOptions.firstOrNull { it.second.startsWith("en", true) || it.second.startsWith("hi", true) }
            ?: audioOptions.firstOrNull()

        return VariantSelection(
            videoUrl = chosen.url,
            bandwidth = chosen.bw,
            width = chosen.w,
            height = chosen.h,
            audioUrl = pickedAudio?.first,
            audioLang = pickedAudio?.second?.ifBlank { "eng" },
            audioName = pickedAudio?.third?.second
        )
    }

    private fun resolveRelativeUrl(baseUrl: String, segmentUrl: String): String {
        return try {
            if (segmentUrl.startsWith("http://") || segmentUrl.startsWith("https://")) segmentUrl
            else URI(baseUrl).resolve(segmentUrl).toString()
        } catch (_: Exception) {
            segmentUrl
        }
    }

    fun stopCapture() {
        sessionToken.incrementAndGet()
        isCapturing.set(false)
        isPlaybackActive = false
        recordJob?.cancel()
        recordJob = null
    }

    fun release() {
        stopCapture()
        clearStorageSync()
        scope.cancel()
    }

    fun clearStorageSync() {
        try {
            timeshiftDir.listFiles()?.forEach { it.delete() }
        } catch (_: Exception) {}
        synchronized(recordedSegments) {
            recordedSegments.clear()
        }
        synchronized(recordedAudioSegments) {
            recordedAudioSegments.clear()
        }
        downloadedUrls.clear()
        downloadedAudioUrls.clear()
        hasSeparateAudio = false
        keyCache.clear()
    }

    fun clearStorage() {
        scope.launch { clearStorageSync() }
    }

    fun hasPlayableBuffer(): Boolean {
        synchronized(recordedSegments) {
            return recordedSegments.isNotEmpty() && playlistFile.exists() && playlistFile.length() > 0L
        }
    }

    fun getTotalBufferedDuration(): Double {
        synchronized(recordedSegments) {
            return recordedSegments.sumOf { it.durationSeconds }
        }
    }
}
