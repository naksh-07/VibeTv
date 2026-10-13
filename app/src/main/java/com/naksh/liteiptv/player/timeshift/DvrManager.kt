package com.naksh.liteiptv.player.timeshift

import android.content.Context
import android.util.Log
import com.naksh.liteiptv.data.NetworkConfig
import com.naksh.liteiptv.model.Channel
import com.naksh.liteiptv.player.crypto.StreamCipherEngine
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.cancel
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.File
import java.io.FileOutputStream
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL
import java.util.UUID

data class DvrRecording(
    val id: String,
    val channelId: String,
    val channelName: String,
    val startTimestampMs: Long,
    var durationSeconds: Long,
    var fileSizeBytes: Long,
    val expiryTimestampMs: Long,
    val directoryPath: String
) {
    fun isExpired(): Boolean = System.currentTimeMillis() >= expiryTimestampMs
    fun getRemainingTtlSeconds(): Long =
        Math.max(0L, (expiryTimestampMs - System.currentTimeMillis()) / 1000L)
}

/**
 * DvrManager — Encrypted DVR Recording & 2-Hour Auto-Purge TTL Engine
 * Part of LiteIPTV (proj-liteiptv).
 *
 * 1. Captures live TV streams to private app storage (filesDir/dvr_vault/).
 * 2. Encrypts all video data on-the-fly with AES-128/CTR (.enc). Zero plaintext on disk.
 * 3. Enforces 2-Hour TTL: Recordings are auto-purged from storage 2 hours after creation.
 * 4. Storage Safety: Auto-evicts oldest recordings if device usable storage drops below 500MB.
 */
class DvrManager(
    private val context: Context? = null,
    private val cipherEngine: StreamCipherEngine,
    val defaultTtlMillis: Long = 2 * 60 * 60 * 1000L, // 2 Hours TTL
    private val userAgent: String = NetworkConfig.USER_AGENT,
    customVaultDir: File? = null
) {

    private val TAG = "DvrManager"
    private val scope = CoroutineScope(Dispatchers.IO + SupervisorJob())
    val vaultDir: File = (customVaultDir ?: File(context!!.filesDir, "dvr_vault")).apply { mkdirs() }
    val registryFile: File = File(vaultDir, "recordings.json")

    private val recordingsList = mutableListOf<DvrRecording>()
    private var activeRecordingJob: Job? = null
    private var janitorJob: Job? = null

    internal fun addRecordingForTesting(rec: DvrRecording) {
        synchronized(recordingsList) {
            recordingsList.add(rec)
        }
        saveRegistry()
    }

    private var currentActiveRecording: DvrRecording? = null
    var onRecordingProgress: ((recording: DvrRecording, elapsedSeconds: Long) -> Unit)? = null

    init {
        loadRegistry()
        startPeriodicJanitor()
    }

    /**
     * Loads existing recordings from JSON registry and runs initial expiry check.
     */
    private fun loadRegistry() {
        recordingsList.clear()
        if (registryFile.exists()) {
            try {
                val jsonStr = registryFile.readText(Charsets.UTF_8)
                val jsonArr = JSONArray(jsonStr)
                for (i in 0 until jsonArr.length()) {
                    val obj = jsonArr.getJSONObject(i)
                    val rec = DvrRecording(
                        id = obj.getString("id"),
                        channelId = obj.getString("channelId"),
                        channelName = obj.getString("channelName"),
                        startTimestampMs = obj.getLong("startTimestampMs"),
                        durationSeconds = obj.getLong("durationSeconds"),
                        fileSizeBytes = obj.getLong("fileSizeBytes"),
                        expiryTimestampMs = obj.getLong("expiryTimestampMs"),
                        directoryPath = obj.getString("directoryPath")
                    )
                    if (File(rec.directoryPath).exists()) {
                        recordingsList.add(rec)
                    }
                }
            } catch (e: Exception) {
                Log.e(TAG, "Error reading recordings registry: ${e.message}")
            }
        }
        // P1-6: Reconcile physical vault directories to prune orphaned ghost recordings if registry was lost/corrupted
        try {
            val registeredPaths = recordingsList.map { it.directoryPath }.toSet()
            vaultDir.listFiles()?.filter { it.isDirectory && it.name.startsWith("rec_") }?.forEach { folder ->
                if (!registeredPaths.contains(folder.absolutePath)) {
                    val lastModified = folder.lastModified()
                    if (System.currentTimeMillis() - lastModified > defaultTtlMillis) {
                        Log.i(TAG, "Pruning orphaned ghost DVR directory: ${folder.name}")
                        folder.deleteRecursively()
                    }
                }
            }
        } catch (_: Exception) {}
        purgeExpiredRecordings()
    }

    private fun saveRegistry() {
        try {
            val jsonArr = JSONArray()
            synchronized(recordingsList) {
                for (rec in recordingsList) {
                    val obj = JSONObject().apply {
                        put("id", rec.id)
                        put("channelId", rec.channelId)
                        put("channelName", rec.channelName)
                        put("startTimestampMs", rec.startTimestampMs)
                        put("durationSeconds", rec.durationSeconds)
                        put("fileSizeBytes", rec.fileSizeBytes)
                        put("expiryTimestampMs", rec.expiryTimestampMs)
                        put("directoryPath", rec.directoryPath)
                    }
                    jsonArr.put(obj)
                }
            }
            registryFile.writeText(jsonArr.toString(2), Charsets.UTF_8)
        } catch (e: Exception) {
            Log.e(TAG, "Failed writing recordings registry: ${e.message}")
        }
    }

    /**
     * Starts periodic background janitor to enforce 2-hour TTL and low-storage guards.
     */
    private fun startPeriodicJanitor() {
        janitorJob?.cancel()
        janitorJob = scope.launch {
            while (isActive) {
                purgeExpiredRecordings()
                delay(60_000L) // Check every 60 seconds
            }
        }
    }

    /**
     * Purges expired recordings and evicts oldest items if storage is < 500MB.
     */
    fun purgeExpiredRecordings() {
        synchronized(recordingsList) {
            val now = System.currentTimeMillis()
            val iterator = recordingsList.iterator()
            var modified = false

            while (iterator.hasNext()) {
                val rec = iterator.next()
                if (now >= rec.expiryTimestampMs) {
                    Log.d(TAG, "Purging expired DVR recording ${rec.id} (${rec.channelName})")
                    deleteRecordingFiles(rec)
                    iterator.remove()
                    modified = true
                }
            }

            // Storage check (< 500MB free)
            val freeBytes = vaultDir.usableSpace
            val minFreeBytes = 500L * 1024L * 1024L
            if (freeBytes < minFreeBytes && recordingsList.isNotEmpty()) {
                Log.w(TAG, "Low disk space ($freeBytes bytes). Evicting oldest DVR recordings...")
                recordingsList.sortBy { it.startTimestampMs }
                while (vaultDir.usableSpace < minFreeBytes && recordingsList.isNotEmpty()) {
                    val oldest = recordingsList.removeAt(0)
                    deleteRecordingFiles(oldest)
                    modified = true
                }
            }

            if (modified) {
                saveRegistry()
            }
        }
    }

    private fun deleteRecordingFiles(rec: DvrRecording) {
        try {
            val dir = File(rec.directoryPath)
            if (dir.exists()) {
                dir.deleteRecursively()
            }
        } catch (e: Exception) {
            Log.e(TAG, "Error deleting recording files: ${e.message}")
        }
    }

    /**
     * Starts an explicit DVR recording for a channel.
     */
    fun startRecording(channel: Channel): DvrRecording {
        stopRecording() // Stop any ongoing recording

        val recId = UUID.randomUUID().toString().substring(0, 8)
        val now = System.currentTimeMillis()
        val recDir = File(vaultDir, "rec_$recId").apply { mkdirs() }

        val recording = DvrRecording(
            id = recId,
            channelId = channel.id.toString(),
            channelName = channel.name,
            startTimestampMs = now,
            durationSeconds = 0L,
            fileSizeBytes = 0L,
            expiryTimestampMs = now + defaultTtlMillis,
            directoryPath = recDir.absolutePath
        )

        currentActiveRecording = recording
        synchronized(recordingsList) {
            recordingsList.add(recording)
        }
        saveRegistry()

        // Launch recording capture worker
        activeRecordingJob = scope.launch {
            recordChannelStream(channel.streamUrl, recording, recDir)
        }

        return recording
    }

    /**
     * Stops the active recording and finalizes playlist with #EXT-X-ENDLIST.
     */
    fun stopRecording(): DvrRecording? {
        val rec = currentActiveRecording ?: return null
        activeRecordingJob?.cancel()
        activeRecordingJob = null
        currentActiveRecording = null

        // Finalize playlist with #EXT-X-ENDLIST
        val playlistFile = File(rec.directoryPath, "playlist.m3u8")
        if (playlistFile.exists()) {
            val content = playlistFile.readText(Charsets.UTF_8)
            if (!content.contains("#EXT-X-ENDLIST")) {
                playlistFile.appendText("\n#EXT-X-ENDLIST\n", Charsets.UTF_8)
            }
        }

        saveRegistry()
        Log.d(TAG, "Finalized recording ${rec.id} (${rec.durationSeconds}s, ${rec.fileSizeBytes} bytes)")
        return rec
    }

    fun isRecordingActive(): Boolean = currentActiveRecording != null
    fun getActiveRecording(): DvrRecording? = currentActiveRecording
    fun getAllRecordings(): List<DvrRecording> {
        purgeExpiredRecordings()
        synchronized(recordingsList) {
            return recordingsList.toList()
        }
    }

    fun deleteRecording(recordingId: String): Boolean {
        synchronized(recordingsList) {
            val rec = recordingsList.find { it.id == recordingId } ?: return false
            deleteRecordingFiles(rec)
            recordingsList.remove(rec)
            saveRegistry()
            return true
        }
    }

    private suspend fun recordChannelStream(streamUrl: String, recording: DvrRecording, recDir: File) {
        val downloadedSegments = mutableSetOf<String>()
        val segments = mutableListOf<Pair<Double, File>>()
        val playlistFile = File(recDir, "playlist.m3u8")

        var resolvedUrl = streamUrl
        var isResolved = false
        var targetDuration = 6
        var seqNumber = 1000L

        while (scope.isActive && currentActiveRecording?.id == recording.id) {
            try {
                val manifestText = fetchHttp(resolvedUrl)
                if (manifestText == null) {
                    delay(2500)
                    continue
                }

                if (!isResolved && manifestText.contains("#EXT-X-STREAM-INF")) {
                    val variant = extractVariantUrl(manifestText, resolvedUrl)
                    if (variant != null) {
                        resolvedUrl = variant
                        isResolved = true
                        continue
                    }
                }
                isResolved = true

                var currentExtinf = 4.0
                for (line in manifestText.lines()) {
                    val trimmed = line.trim()
                    if (trimmed.startsWith("#EXT-X-TARGETDURATION:")) {
                        targetDuration = trimmed.substringAfter(":").trim().toIntOrNull() ?: 6
                    } else if (trimmed.startsWith("#EXTINF:")) {
                        currentExtinf = trimmed.substringAfter("#EXTINF:").substringBefore(",").toDoubleOrNull() ?: 4.0
                    } else if (trimmed.isNotEmpty() && !trimmed.startsWith("#")) {
                        val segUrl = resolveUrl(resolvedUrl, trimmed)
                        if (!downloadedSegments.contains(segUrl)) {
                            val segFile = File(recDir, "dvr_${seqNumber++}.enc")
                            if (downloadAndEncrypt(segUrl, segFile)) {
                                downloadedSegments.add(segUrl)
                                segments.add(Pair(currentExtinf, segFile))
                                recording.durationSeconds = segments.sumOf { it.first }.toLong()
                                recording.fileSizeBytes += segFile.length()

                                // Update playlist
                                writeDvrPlaylist(playlistFile, targetDuration, segments)
                                onRecordingProgress?.invoke(recording, recording.durationSeconds)
                            }
                        }
                    }
                }

                saveRegistry()

                // P0-MED-04: Enforce max 2-hour duration cap and low-storage safety guard (500MB)
                val freeBytes = vaultDir.usableSpace
                val minSafetyBytes = 500L * 1024L * 1024L
                if (recording.durationSeconds >= (defaultTtlMillis / 1000L) || freeBytes < minSafetyBytes) {
                    Log.w(TAG, "Auto-stopping DVR recording: maximum TTL limit or storage safety ceiling reached")
                    stopRecording()
                    break
                }

                delay((targetDuration * 500L).coerceIn(1500L, 4000L))
            } catch (e: Exception) {
                Log.w(TAG, "DVR recording exception: ${e.message}")
                delay(2500)
            }
        }
    }

    private fun writeDvrPlaylist(file: File, targetDuration: Int, segments: List<Pair<Double, File>>) {
        val sb = StringBuilder()
        sb.append("#EXTM3U\n")
        sb.append("#EXT-X-VERSION:3\n")
        sb.append("#EXT-X-TARGETDURATION:").append(targetDuration).append("\n")
        sb.append("#EXT-X-MEDIA-SEQUENCE:0\n")
        for (seg in segments) {
            sb.append("#EXTINF:").append(seg.first).append(",\n")
            sb.append(seg.second.name).append("\n")
        }
        try {
            file.writeText(sb.toString(), Charsets.UTF_8)
        } catch (_: Exception) {}
    }

    private fun downloadAndEncrypt(urlStr: String, destFile: File): Boolean {
        var conn: HttpURLConnection? = null
        return try {
            val url = URL(urlStr)
            conn = url.openConnection() as HttpURLConnection
            conn.connectTimeout = 4000
            conn.readTimeout = 4000
            conn.setRequestProperty("User-Agent", userAgent)
            conn.instanceFollowRedirects = true

            if (conn.responseCode in 200..299) {
                conn.inputStream.use { inStream ->
                    FileOutputStream(destFile).use { fileOut ->
                        cipherEngine.wrapEncryptingStream(fileOut).use { encOut ->
                            inStream.copyTo(encOut, 16384)
                        }
                    }
                }
                true
            } else false
        } catch (e: Exception) {
            false
        } finally {
            conn?.disconnect()
        }
    }

    private fun fetchHttp(urlStr: String): String? {
        var conn: HttpURLConnection? = null
        return try {
            val url = URL(urlStr)
            conn = url.openConnection() as HttpURLConnection
            conn.connectTimeout = 4000
            conn.readTimeout = 4000
            conn.setRequestProperty("User-Agent", userAgent)
            if (conn.responseCode in 200..299) {
                BufferedReader(InputStreamReader(conn.inputStream, Charsets.UTF_8)).use { it.readText() }
            } else null
        } catch (e: Exception) {
            null
        } finally {
            conn?.disconnect()
        }
    }

    private fun extractVariantUrl(masterText: String, masterUrl: String): String? {
        val lines = masterText.lines()
        for (i in lines.indices) {
            val line = lines[i].trim()
            if (line.startsWith("#EXT-X-STREAM-INF") && i + 1 < lines.size) {
                val next = lines[i + 1].trim()
                if (next.isNotEmpty() && !next.startsWith("#")) {
                    return resolveUrl(masterUrl, next)
                }
            }
        }
        return null
    }

    private fun resolveUrl(baseUrl: String, segmentUrl: String): String {
        return try {
            if (segmentUrl.startsWith("http://") || segmentUrl.startsWith("https://")) {
                segmentUrl
            } else {
                URI(baseUrl).resolve(segmentUrl).toString()
            }
        } catch (e: Exception) {
            segmentUrl
        }
    }

    /**
     * P1-14: Explicitly releases DVR resources, stops active recording, and cancels background janitor.
     */
    fun release() {
        stopRecording()
        janitorJob?.cancel()
        scope.cancel()
    }
}
