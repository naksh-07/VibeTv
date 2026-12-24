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
import java.io.BufferedReader
import java.io.File
import java.io.FileOutputStream
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL
import java.util.Collections
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean

data class TimeshiftSegment(
    val sequenceNumber: Long,
    val durationSeconds: Double,
    val file: File,
    val remoteUrl: String
)

/**
 * TimeshiftRecorder — Background Rolling HLS Segment Capture & Encrypted Buffer Engine
 * Part of LiteIPTV (proj-liteiptv).
 *
 * 1. Captures live HLS stream segments in background on Dispatchers.IO.
 * 2. Writes chunks to disk encrypted with AES-128/CTR (.enc) via StreamCipherEngine.
 * 3. Maintains a rolling 15–20 minute buffer cap (auto-evicts oldest segments to protect storage).
 * 4. Dynamically publishes and updates local `timeshift.m3u8` playlist for seamless ExoPlayer playback.
 */
class TimeshiftRecorder(
    private val context: Context? = null,
    private val cipherEngine: StreamCipherEngine,
    val maxBufferDurationSec: Double = 300.0, // 5-minute automatic rolling pause buffer (zero manual record needed)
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

    val isCapturing = AtomicBoolean(false)
    var onProgressUpdate: ((bufferedSeconds: Double, segmentCount: Int) -> Unit)? = null

    /**
     * Starts timeshift capture for the given live stream URL.
     */
    fun startCapture(streamUrl: String) {
        if (isCapturing.get()) {
            stopCapture()
        }

        clearStorageSync()
        downloadedUrls.clear()
        recordedSegments.clear()
        isCapturing.set(true)

        recordJob = scope.launch {
            Log.d(TAG, "Starting timeshift capture for $streamUrl")
            var resolvedMediaUrl = streamUrl
            var isResolved = false

            var targetDuration = 6
            var seqCounter = 1000L

            while (isActive && isCapturing.get()) {
                try {
                    // 1. Fetch manifest
                    val manifestText = fetchHttpText(resolvedMediaUrl)
                    if (manifestText == null) {
                        delay(2500)
                        continue
                    }

                    // 2. Resolve multivariant master playlist if applicable
                    if (!isResolved && manifestText.contains("#EXT-X-STREAM-INF")) {
                        val variantUrl = extractFirstVariantUrl(manifestText, resolvedMediaUrl)
                        if (variantUrl != null) {
                            resolvedMediaUrl = variantUrl
                            isResolved = true
                            continue
                        }
                    }
                    isResolved = true

                    // 3. Parse target duration & media sequence
                    var currentMediaSeq = seqCounter
                    val lines = manifestText.lines()
                    for (line in lines) {
                        val trimmed = line.trim()
                        if (trimmed.startsWith("#EXT-X-TARGETDURATION:")) {
                            targetDuration = trimmed.substringAfter(":").trim().toIntOrNull() ?: 6
                        } else if (trimmed.startsWith("#EXT-X-MEDIA-SEQUENCE:")) {
                            currentMediaSeq = trimmed.substringAfter(":").trim().toLongOrNull() ?: currentMediaSeq
                        }
                    }

                    // 4. Parse and capture new segments
                    var currentExtinfDuration = 4.0
                    var segIndexInPlaylist = 0

                    for (line in lines) {
                        val trimmed = line.trim()
                        if (trimmed.startsWith("#EXTINF:")) {
                            val durStr = trimmed.substringAfter("#EXTINF:").substringBefore(",")
                            currentExtinfDuration = durStr.toDoubleOrNull() ?: 4.0
                        } else if (trimmed.isNotEmpty() && !trimmed.startsWith("#")) {
                            val segmentRemoteUrl = resolveRelativeUrl(resolvedMediaUrl, trimmed)
                            val segSeq = currentMediaSeq + segIndexInPlaylist
                            segIndexInPlaylist++

                            if (!downloadedUrls.contains(segmentRemoteUrl)) {
                                val segFile = File(timeshiftDir, "seg_${segSeq}.enc")
                                val success = downloadAndEncryptSegment(segmentRemoteUrl, segFile)
                                if (success) {
                                    downloadedUrls.add(segmentRemoteUrl)
                                    val newSegment = TimeshiftSegment(
                                        sequenceNumber = segSeq,
                                        durationSeconds = currentExtinfDuration,
                                        file = segFile,
                                        remoteUrl = segmentRemoteUrl
                                    )
                                    recordedSegments.add(newSegment)
                                    Log.d(TAG, "Captured segment #$segSeq (${currentExtinfDuration}s) -> ${segFile.name}")
                                }
                            }
                        }
                    }

                    // 5. Rolling Window Eviction (Purge segments older than 20 mins)
                    pruneRollingBuffer()

                    // 6. Regenerate local timeshift.m3u8 playlist
                    generateTimeshiftPlaylist(targetDuration)

                    val totalDuration = recordedSegments.sumOf { it.durationSeconds }
                    onProgressUpdate?.invoke(totalDuration, recordedSegments.size)

                    // Poll at half the target duration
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

    /**
     * Evicts oldest segments when total duration exceeds the rolling cap.
     */
    internal fun pruneRollingBuffer() {
        synchronized(recordedSegments) {
            var totalDuration = recordedSegments.sumOf { it.durationSeconds }
            while (totalDuration > maxBufferDurationSec && recordedSegments.isNotEmpty()) {
                val oldest = recordedSegments.removeAt(0)
                try {
                    if (oldest.file.exists()) {
                        oldest.file.delete()
                    }
                } catch (_: Exception) {}
                totalDuration -= oldest.durationSeconds
                Log.d(TAG, "Pruned old timeshift segment #${oldest.sequenceNumber} to stay under ${maxBufferDurationSec}s cap")
            }
        }
    }

    /**
     * Generates a valid HLS media playlist referencing local .enc files.
     */
    fun generateTimeshiftPlaylist(targetDuration: Int) {
        synchronized(recordedSegments) {
            if (recordedSegments.isEmpty()) return

            val firstSeq = recordedSegments.first().sequenceNumber
            val sb = StringBuilder()
            sb.append("#EXTM3U\n")
            sb.append("#EXT-X-VERSION:3\n")
            sb.append("#EXT-X-TARGETDURATION:").append(targetDuration).append("\n")
            sb.append("#EXT-X-MEDIA-SEQUENCE:").append(firstSeq).append("\n")

            for (seg in recordedSegments) {
                sb.append("#EXTINF:").append(seg.durationSeconds).append(",\n")
                sb.append(seg.file.name).append("\n")
            }

            try {
                // Atomic write prevents ExoPlayer ParserException from reading half-written playlist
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

    /**
     * Downloads a segment via HTTP and writes encrypted bytes to destFile.
     */
    private fun downloadAndEncryptSegment(urlStr: String, destFile: File): Boolean {
        var conn: HttpURLConnection? = null
        return try {
            val url = URL(urlStr)
            conn = url.openConnection() as HttpURLConnection
            conn.connectTimeout = 4000
            conn.readTimeout = 4000
            conn.setRequestProperty("User-Agent", userAgent)
            conn.setRequestProperty("Accept", "*/*")
            conn.instanceFollowRedirects = true

            val code = conn.responseCode
            if (code in 200..299) {
                val tempFile = File(destFile.parentFile, "${destFile.name}.tmp")
                conn.inputStream.use { inStream ->
                    FileOutputStream(tempFile).use { fileOut ->
                        cipherEngine.wrapSegmentEncryptingStream(fileOut).use { encOut ->
                            inStream.copyTo(encOut, 16384)
                        }
                    }
                }
                val renamed = if (tempFile.exists()) tempFile.renameTo(destFile) else false
                if (!renamed && tempFile.exists()) {
                    try { tempFile.delete() } catch (_: Exception) {}
                }
                renamed
            } else {
                Log.w(TAG, "Failed downloading segment HTTP $code: $urlStr")
                false
            }
        } catch (e: Exception) {
            Log.w(TAG, "Segment download error: ${e.message}")
            try {
                val tempFile = File(destFile.parentFile, "${destFile.name}.tmp")
                if (tempFile.exists()) tempFile.delete()
            } catch (_: Exception) {}
            false
        } finally {
            conn?.disconnect()
        }
    }

    private fun fetchHttpText(urlStr: String): String? {
        var conn: HttpURLConnection? = null
        return try {
            val url = URL(urlStr)
            conn = url.openConnection() as HttpURLConnection
            conn.connectTimeout = 4000
            conn.readTimeout = 4000
            conn.setRequestProperty("User-Agent", userAgent)
            conn.setRequestProperty("Accept", "*/*")
            conn.instanceFollowRedirects = true

            if (conn.responseCode in 200..299) {
                BufferedReader(InputStreamReader(conn.inputStream, Charsets.UTF_8)).use {
                    it.readText()
                }
            } else null
        } catch (e: Exception) {
            null
        } finally {
            conn?.disconnect()
        }
    }

    private fun extractFirstVariantUrl(masterText: String, masterUrl: String): String? {
        val lines = masterText.lines()
        for (i in lines.indices) {
            val line = lines[i].trim()
            if (line.startsWith("#EXT-X-STREAM-INF")) {
                if (i + 1 < lines.size) {
                    val nextLine = lines[i + 1].trim()
                    if (nextLine.isNotEmpty() && !nextLine.startsWith("#")) {
                        return resolveRelativeUrl(masterUrl, nextLine)
                    }
                }
            }
        }
        return null
    }

    private fun resolveRelativeUrl(baseUrl: String, segmentUrl: String): String {
        return try {
            if (segmentUrl.startsWith("http://") || segmentUrl.startsWith("https://")) {
                segmentUrl
            } else {
                val base = URI(baseUrl)
                base.resolve(segmentUrl).toString()
            }
        } catch (e: Exception) {
            segmentUrl
        }
    }

    fun stopCapture() {
        isCapturing.set(false)
        recordJob?.cancel()
        recordJob = null
        Log.d(TAG, "Timeshift capture stopped.")
    }

    fun clearStorageSync() {
        try {
            timeshiftDir.listFiles()?.forEach { it.delete() }
        } catch (_: Exception) {}
        synchronized(recordedSegments) {
            recordedSegments.clear()
        }
        downloadedUrls.clear()
    }

    fun clearStorage() {
        scope.launch {
            clearStorageSync()
        }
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
