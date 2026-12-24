package com.naksh.liteiptv.player.timeshift

import android.content.Context
import android.util.Log
import com.naksh.liteiptv.data.NetworkConfig
import com.naksh.liteiptv.player.crypto.StreamCipherEngine
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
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
    private val context: Context? = null,
    private val cipherEngine: StreamCipherEngine,
    val maxBufferDurationSec: Double = 900.0, // 15-min rolling pause buffer
    private val userAgent: String = NetworkConfig.USER_AGENT,
    customDirectory: File? = null
) {

    private val TAG = "TimeshiftRecorder"
    private val scope = CoroutineScope(Dispatchers.IO + SupervisorJob())
    private var recordJob: Job? = null

    val timeshiftDir: File = (customDirectory ?: File(context!!.cacheDir, "timeshift")).apply { mkdirs() }
    val playlistFile: File = File(timeshiftDir, "timeshift.m3u8")

    private val downloadedUrls = Collections.newSetFromMap(ConcurrentHashMap<String, Boolean>())
    private val recordedSegments = Collections.synchronizedList(mutableListOf<TimeshiftSegment>())
    private val keyCache = ConcurrentHashMap<String, ByteArray>()
    private val sessionToken = AtomicLong(0L)

    @Volatile
    var isPlaybackActive: Boolean = false

    @Volatile
    var captureStartEpochMs: Long = 0L
        private set

    val isCapturing = AtomicBoolean(false)
    var onProgressUpdate: ((bufferedSeconds: Double, segmentCount: Int) -> Unit)? = null

    private data class HlsKeyInfo(val method: String, val keyUrl: String?, val ivHex: String?)

    fun startCapture(streamUrl: String) {
        if (!streamUrl.startsWith("http", ignoreCase = true)) return

        val oldJob = recordJob
        val myToken = sessionToken.incrementAndGet()
        isCapturing.set(true)
        isPlaybackActive = false
        captureStartEpochMs = System.currentTimeMillis()
        oldJob?.cancel()

        recordJob = scope.launch {
            try {
                oldJob?.join()
            } catch (_: Exception) {}
            if (sessionToken.get() != myToken || !isActive || !isCapturing.get()) return@launch

            clearStorageSync()
            Log.d(TAG, "Starting timeshift capture (session=$myToken) for $streamUrl")
            var resolvedMediaUrl = streamUrl
            var isResolved = false
            var targetDuration = 6
            var monotonicSeq = 1000L
            var hasSeenMediaSeq = false

            while (isActive && isCapturing.get() && sessionToken.get() == myToken) {
                try {
                    val manifestText = fetchHttpText(resolvedMediaUrl)
                    if (manifestText == null || !manifestText.contains("#EXTM3U")) {
                        delay(2500)
                        continue
                    }

                    if (!isResolved && manifestText.contains("#EXT-X-STREAM-INF")) {
                        val variantUrl = extractBestVariantUrl(manifestText, resolvedMediaUrl)
                        if (variantUrl != null) {
                            resolvedMediaUrl = variantUrl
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

                    var currentExtinfDuration = 4.0
                    var currentKeyInfo: HlsKeyInfo? = null
                    var segIndexInPlaylist = 0L

                    for (line in lines) {
                        if (sessionToken.get() != myToken || !isCapturing.get()) break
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

                                if (!downloadedUrls.contains(segmentRemoteUrl)) {
                                    val localSeq = monotonicSeq++
                                    val segFile = File(timeshiftDir, "seg_${localSeq}.enc")

                                    var cdnKeyBytes: ByteArray? = null
                                    var cdnIvBytes: ByteArray? = null
                                    val ki = currentKeyInfo
                                    if (ki != null && ki.method.equals("AES-128", ignoreCase = true) && ki.keyUrl != null) {
                                        cdnKeyBytes = fetchKeyBytes(ki.keyUrl)
                                        cdnIvBytes = if (ki.ivHex != null) hexToBytes(ki.ivHex) else sequenceToIv(remoteSeqForIv)
                                    }

                                    val success = downloadAndEncryptSegment(segmentRemoteUrl, segFile, cdnKeyBytes, cdnIvBytes)
                                    if (success && sessionToken.get() == myToken) {
                                        downloadedUrls.add(segmentRemoteUrl)
                                        synchronized(recordedSegments) {
                                            recordedSegments.add(
                                                TimeshiftSegment(
                                                    sequenceNumber = localSeq,
                                                    durationSeconds = currentExtinfDuration,
                                                    file = segFile,
                                                    remoteUrl = segmentRemoteUrl
                                                )
                                            )
                                        }
                                    } else {
                                        segFile.delete()
                                    }
                                }
                            }
                        }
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
    }

    fun generateTimeshiftPlaylist(targetDuration: Int) {
        synchronized(recordedSegments) {
            if (recordedSegments.isEmpty()) return

            val firstSeq = recordedSegments.first().sequenceNumber
            val sb = StringBuilder()
            sb.append("#EXTM3U\n")
            sb.append("#EXT-X-VERSION:3\n")
            sb.append("#EXT-X-PLAYLIST-TYPE:EVENT\n")
            sb.append("#EXT-X-TARGETDURATION:").append(targetDuration).append("\n")
            sb.append("#EXT-X-MEDIA-SEQUENCE:").append(firstSeq).append("\n")

            for (seg in recordedSegments) {
                sb.append("#EXTINF:").append(seg.durationSeconds).append(",\n")
                sb.append(seg.file.name).append("\n")
            }

            try {
                val tmp = File(timeshiftDir, "${playlistFile.name}.tmp")
                tmp.writeText(sb.toString(), Charsets.UTF_8)
                if (!tmp.renameTo(playlistFile)) {
                    playlistFile.writeText(sb.toString(), Charsets.UTF_8)
                    tmp.delete()
                }
                Unit
            } catch (e: Exception) {
                Log.e(TAG, "Failed writing timeshift.m3u8: ${e.message}")
            }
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
            if (apiKey.isNotBlank() && workerBase.isNotBlank() && currentUrl.startsWith(workerBase)) {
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
            conn = openConnectionFollowingRedirects(urlStr, 5000, 7000) ?: return false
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

    private fun fetchHttpText(urlStr: String): String? {
        var conn: HttpURLConnection? = null
        return try {
            conn = openConnectionFollowingRedirects(urlStr, 4000, 4000) ?: return null
            if (conn.responseCode !in 200..299) return null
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
            baos.toString(Charsets.UTF_8.name())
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
        val rawUri = Regex("""URI="([^"]+)"""").find(params)?.groupValues?.get(1) ?: return null
        val ivHex = Regex("""IV=([^,]+)""").find(params)?.groupValues?.get(1)?.trim()
        return HlsKeyInfo(method, resolveRelativeUrl(baseUrl, rawUri), ivHex)
    }

    private fun hexToBytes(hex: String): ByteArray {
        val cleanHex = if (hex.startsWith("0x", true)) hex.substring(2) else hex
        val padded = cleanHex.padStart(32, '0')
        return ByteArray(16) { i ->
            ((Character.digit(padded[i * 2], 16) shl 4) + Character.digit(padded[i * 2 + 1], 16)).toByte()
        }
    }

    private fun sequenceToIv(seq: Long): ByteArray {
        val iv = ByteArray(16)
        val bi = BigInteger.valueOf(seq).toByteArray()
        val copyLen = minOf(bi.size, 16)
        System.arraycopy(bi, maxOf(0, bi.size - 16), iv, 16 - copyLen, copyLen)
        return iv
    }

    private fun extractBestVariantUrl(masterText: String, masterUrl: String): String? {
        val lines = masterText.lines()
        var bestUrl: String? = null
        var bestBw = -1L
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
                    if (bw in 1..4_500_000L && bw > bestBw) {
                        bestBw = bw
                        bestUrl = resolveRelativeUrl(masterUrl, nextUrl)
                    } else if (bestUrl == null) {
                        bestUrl = resolveRelativeUrl(masterUrl, nextUrl)
                    }
                }
            }
        }
        return bestUrl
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

    fun clearStorageSync() {
        try {
            timeshiftDir.listFiles()?.forEach { it.delete() }
        } catch (_: Exception) {}
        synchronized(recordedSegments) {
            recordedSegments.clear()
        }
        downloadedUrls.clear()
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
