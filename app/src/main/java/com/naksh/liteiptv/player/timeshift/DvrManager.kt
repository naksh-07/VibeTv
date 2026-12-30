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
import java.math.BigInteger
import java.util.concurrent.ConcurrentHashMap
import javax.crypto.Cipher
import javax.crypto.CipherInputStream
import javax.crypto.spec.IvParameterSpec
import javax.crypto.spec.SecretKeySpec




data class DvrRecording(

    val id: String,

    val channelId: String,

    val channelName: String,

    val startTimestampMs: Long,

    var durationSeconds: Long,

    var fileSizeBytes: Long,

    var expiryTimestampMs: Long,

    val directoryPath: String,

    val showTitle: String? = null,

    var retentionMode: String = RETENTION_QUICK_2H,

    var watched: Boolean = false

) {

    fun isExpired(): Boolean = retentionMode != RETENTION_PINNED && System.currentTimeMillis() >= expiryTimestampMs

    fun getRemainingTtlSeconds(): Long =
        if (retentionMode == RETENTION_PINNED) Long.MAX_VALUE
        else Math.max(0L, (expiryTimestampMs - System.currentTimeMillis()) / 1000L)

    companion object {
        const val RETENTION_QUICK_2H = "QUICK_2H"
        const val RETENTION_WATCH_LATER = "WATCH_LATER"
        const val RETENTION_PINNED = "PINNED"
        const val WATCH_LATER_TTL_MS = 7L * 24L * 60L * 60L * 1000L
    }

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

    context: Context? = null,

    private val cipherEngine: StreamCipherEngine,

    val defaultTtlMillis: Long = 2 * 60 * 60 * 1000L, // 2 Hours TTL

    private val userAgent: String = NetworkConfig.USER_AGENT,

    customVaultDir: File? = null

) {



    private val TAG = "DvrManager"

    private val appContext: Context? = context?.applicationContext

    private val scope = CoroutineScope(Dispatchers.IO + SupervisorJob())

    val vaultDir: File = (customVaultDir ?: File(appContext?.filesDir ?: File(System.getProperty("java.io.tmpdir", "."), "dvr_vault"), "dvr_vault")).apply { mkdirs() }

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



    @Volatile
    private var currentActiveRecording: DvrRecording? = null

    @Volatile
    var activePlaybackRecordingId: String? = null

    @Volatile
    var storageBudgetBytes: Long = 2L * 1024L * 1024L * 1024L

    var onRecordingProgress: ((recording: DvrRecording, elapsedSeconds: Long) -> Unit)? = null
    var onRecordingFinished: ((recording: DvrRecording) -> Unit)? = null
    var onRecordingError: ((recording: DvrRecording, reason: String) -> Unit)? = null
    var onRecordingsRemoved: ((removedIds: List<String>) -> Unit)? = null
    var onRegistrySynced: ((activeIds: Set<String>) -> Unit)? = null



    init {

        loadRegistry()

        startPeriodicJanitor()

    }



    /**

     * Loads existing recordings from JSON registry and runs initial expiry check.

     */

    private fun loadRegistry() {

        synchronized(recordingsList) {
            recordingsList.clear()
            if (registryFile.exists()) {
                try {
                    val vaultCanonical = vaultDir.canonicalPath + File.separator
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
                            directoryPath = obj.getString("directoryPath"),
                            showTitle = obj.optString("showTitle", "").ifBlank { null },
                            retentionMode = obj.optString("retentionMode", DvrRecording.RETENTION_QUICK_2H),
                            watched = obj.optBoolean("watched", false)
                        )
                        val dir = File(rec.directoryPath)
                        if (dir.exists() && dir.canonicalPath.startsWith(vaultCanonical)) {
                            recordingsList.add(rec)
                        }
                    }
                } catch (e: Exception) {
                    Log.e(TAG, "Error reading recordings registry: ${e.message}")
                }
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
        val activeIds = synchronized(recordingsList) { recordingsList.map { it.id }.toSet() }
        onRegistrySynced?.invoke(activeIds)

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

                        put("showTitle", rec.showTitle ?: "")

                        put("retentionMode", rec.retentionMode)

                        put("watched", rec.watched)

                    }

                    jsonArr.put(obj)

                }

            }

            val tmp = File(vaultDir, "${registryFile.name}.tmp")
            tmp.writeText(jsonArr.toString(2), Charsets.UTF_8)
            if (!tmp.renameTo(registryFile)) {
                registryFile.writeText(jsonArr.toString(2), Charsets.UTF_8)
                tmp.delete()
            }

        } catch (e: Exception) {

            Log.e(TAG, "Failed writing recordings registry: ${e.message}")

        }

    }



    /**
     * Smart zero-waste janitor: sleeps until the earliest non-pinned recording expires.
     * Exits immediately when no expiring recordings exist (ZERO 60s idle CPU wakeups!).
     */
    private fun startPeriodicJanitor() {
        janitorJob?.cancel()
        janitorJob = scope.launch {
            while (isActive) {
                purgeExpiredRecordings()
                val nextExpiryMs = synchronized(recordingsList) {
                    recordingsList
                        .filter { it.retentionMode != DvrRecording.RETENTION_PINNED && it.id != currentActiveRecording?.id }
                        .minOfOrNull { it.expiryTimestampMs }
                } ?: break
                val waitMs = (nextExpiryMs - System.currentTimeMillis()).coerceIn(60_000L, 6L * 3600L * 1000L)
                delay(waitMs)
            }
        }
    }



    /**

     * Purges expired recordings and evicts oldest items if storage is < 500MB.

     */

    fun purgeExpiredRecordings() {
        val removedIds = mutableListOf<String>()

        synchronized(recordingsList) {

            val now = System.currentTimeMillis()

            val iterator = recordingsList.iterator()

            var modified = false



            while (iterator.hasNext()) {

                val rec = iterator.next()
                if (rec.id == activePlaybackRecordingId || rec.id == currentActiveRecording?.id) continue

                if (rec.isExpired()) {

                    Log.d(TAG, "Purging expired DVR recording ${rec.id} (${rec.channelName})")

                    deleteRecordingFiles(rec)
                    removedIds.add(rec.id)

                    iterator.remove()

                    modified = true

                }

            }



            // Storage guards: respect both device free-space (< 500MB) and user vault budget
            val freeBytes = vaultDir.usableSpace
            val minFreeBytes = 500L * 1024L * 1024L
            val overBudget = {
                recordingsList.sumOf { it.fileSizeBytes } > storageBudgetBytes ||
                    vaultDir.usableSpace < minFreeBytes
            }

            if (overBudget() && recordingsList.isNotEmpty()) {
                Log.w(TAG, "Storage limit reached (free=$freeBytes, budget=$storageBudgetBytes). Evicting oldest non-pinned...")
                val evictCandidates = recordingsList
                    .filter { it.id != activePlaybackRecordingId && it.id != currentActiveRecording?.id && it.retentionMode != DvrRecording.RETENTION_PINNED }
                    .sortedWith(compareBy<DvrRecording> { !it.watched }.thenBy { it.startTimestampMs })
                for (oldest in evictCandidates) {
                    if (!overBudget()) break
                    deleteRecordingFiles(oldest)
                    removedIds.add(oldest.id)
                    recordingsList.remove(oldest)
                    modified = true
                }
            }



            if (modified) {

                saveRegistry()

            }

        }

        if (removedIds.isNotEmpty()) {
            onRecordingsRemoved?.invoke(removedIds)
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



    fun startRecording(channel: Channel): DvrRecording {
        return startRecording(
            channel = channel,
            overrideStreamUrl = null,
            showTitle = null,
            retentionMode = DvrRecording.RETENTION_QUICK_2H,
            maxDurationSeconds = defaultTtlMillis / 1000L
        )
    }

    fun startRecording(
        channel: Channel,
        overrideStreamUrl: String?,
        showTitle: String?,
        retentionMode: String = DvrRecording.RETENTION_QUICK_2H,
        maxDurationSeconds: Long? = null
    ): DvrRecording {

        stopRecording() // Stop any ongoing recording

        val recId = UUID.randomUUID().toString().substring(0, 8)
        val now = System.currentTimeMillis()
        val recDir = File(vaultDir, "rec_$recId").apply { mkdirs() }
        val vaultReady = vaultDir.isDirectory && vaultDir.canWrite() && vaultDir.usableSpace >= 500L * 1024L * 1024L
        val targetUrl = overrideStreamUrl?.takeIf { it.startsWith("http", true) } ?: channel.streamUrl
        val ttlMs = when (retentionMode) {
            DvrRecording.RETENTION_WATCH_LATER -> DvrRecording.WATCH_LATER_TTL_MS
            DvrRecording.RETENTION_PINNED -> DvrRecording.WATCH_LATER_TTL_MS * 52L
            else -> defaultTtlMillis
        }

        val recording = DvrRecording(
            id = recId,
            channelId = channel.id.toString(),
            channelName = channel.name,
            startTimestampMs = now,
            durationSeconds = 0L,
            fileSizeBytes = 0L,
            expiryTimestampMs = now + ttlMs,
            directoryPath = recDir.absolutePath,
            showTitle = showTitle?.takeIf { it.isNotBlank() },
            retentionMode = retentionMode,
            watched = false
        )

        if (!vaultReady) {
            Log.e(TAG, "DVR vault is not writable or low on space: ${vaultDir.absolutePath}")
            recDir.deleteRecursively()
            onRecordingError?.invoke(recording, "Storage unavailable or low space for recording")
            return recording
        }

        currentActiveRecording = recording
        synchronized(recordingsList) {
            recordingsList.add(recording)
        }
        saveRegistry()

        val capSeconds = maxDurationSeconds ?: (defaultTtlMillis / 1000L)
        activeRecordingJob = scope.launch {
            recordChannelStream(targetUrl, recording, recDir, capSeconds)
        }
        startPeriodicJanitor()

        return recording
    }

    fun setRetentionMode(recordingId: String, mode: String): Boolean {
        synchronized(recordingsList) {
            val rec = recordingsList.find { it.id == recordingId } ?: return false
            rec.retentionMode = mode
            rec.expiryTimestampMs = when (mode) {
                DvrRecording.RETENTION_WATCH_LATER -> System.currentTimeMillis() + DvrRecording.WATCH_LATER_TTL_MS
                DvrRecording.RETENTION_PINNED -> System.currentTimeMillis() + DvrRecording.WATCH_LATER_TTL_MS * 52L
                else -> System.currentTimeMillis() + defaultTtlMillis
            }
            saveRegistry()
            startPeriodicJanitor()
            return true
        }
    }

    fun markWatched(recordingId: String) {
        synchronized(recordingsList) {
            val rec = recordingsList.find { it.id == recordingId } ?: return
            rec.watched = true
            saveRegistry()
        }
    }

    fun getTotalUsedBytes(): Long {
        synchronized(recordingsList) {
            return recordingsList.sumOf { it.fileSizeBytes }
        }
    }

    fun cleanNonPinnedNow(): Int {
        val removedIds = mutableListOf<String>()
        synchronized(recordingsList) {
            val toDelete = recordingsList.filter {
                it.id != activePlaybackRecordingId &&
                    it.id != currentActiveRecording?.id &&
                    (it.watched || it.isExpired() || it.retentionMode == DvrRecording.RETENTION_QUICK_2H)
            }
            for (rec in toDelete) {
                deleteRecordingFiles(rec)
                removedIds.add(rec.id)
                recordingsList.remove(rec)
            }
            if (removedIds.isNotEmpty()) saveRegistry()
        }
        if (removedIds.isNotEmpty()) {
            onRecordingsRemoved?.invoke(removedIds)
        }
        return removedIds.size
    }



    /**

     * Stops the active recording and finalizes playlist with #EXT-X-ENDLIST.

     */

    private fun appendEndListAtomic(file: File) {
        if (!file.exists()) return
        val content = file.readText(Charsets.UTF_8).trim()
        if (content.contains("#EXT-X-ENDLIST") || content.contains("#EXT-X-STREAM-INF")) return
        val tmp = File(file.parentFile, "${file.name}.tmp")
        tmp.writeText("$content\n#EXT-X-ENDLIST\n", Charsets.UTF_8)
        if (!tmp.renameTo(file)) {
            file.writeText("$content\n#EXT-X-ENDLIST\n", Charsets.UTF_8)
            tmp.delete()
        }
    }

    fun stopRecording(): DvrRecording? {
        val rec: DvrRecording
        val jobToJoin: Job?
        synchronized(recordingsList) {
            rec = currentActiveRecording ?: return null
            currentActiveRecording = null
            jobToJoin = activeRecordingJob
            activeRecordingJob = null
        }

        // Wait briefly for any in-flight segment write to finish cleanly (only off the Main thread)
        if (jobToJoin != null) {
            jobToJoin.cancel()
            val onMainThread = runCatching {
                android.os.Looper.myLooper() == android.os.Looper.getMainLooper()
            }.getOrDefault(false)
            if (!onMainThread) {
                runCatching {
                    kotlinx.coroutines.runBlocking {
                        kotlinx.coroutines.withTimeoutOrNull(1_500L) { jobToJoin.join() }
                    }
                }
            }
        }

        synchronized(recordingsList) {
            // Reconcile fileSizeBytes with finalized on-disk segments & append #EXT-X-ENDLIST atomically
            val dir = File(rec.directoryPath)
            val playlistFile = File(dir, "playlist.m3u8")
            if (playlistFile.exists()) {
                val head = playlistFile.readText(Charsets.UTF_8)
                if (head.contains("#EXT-X-STREAM-INF")) {
                    appendEndListAtomic(File(dir, "video.m3u8"))
                    appendEndListAtomic(File(dir, "audio.m3u8"))
                } else {
                    appendEndListAtomic(playlistFile)
                }
            }
            if (dir.isDirectory) {
                val totalBytes = dir.listFiles()?.filter { it.isFile && it.name.endsWith(".enc") }?.sumOf { it.length() } ?: 0L
                if (totalBytes > 0L) rec.fileSizeBytes = totalBytes
            }
        }

        saveRegistry()
        onRecordingFinished?.invoke(rec)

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
        if (recordingId == activePlaybackRecordingId) {
            Log.w(TAG, "Refusing to delete recording $recordingId while it is actively playing")
            return false
        }
        if (recordingId == currentActiveRecording?.id) {
            Log.w(TAG, "Refusing to delete recording $recordingId while capture is active")
            return false
        }

        val removed = synchronized(recordingsList) {

            val rec = recordingsList.find { it.id == recordingId } ?: return false

            deleteRecordingFiles(rec)

            recordingsList.remove(rec)

            saveRegistry()

            true

        }
        if (removed) {
            onRecordingsRemoved?.invoke(listOf(recordingId))
        }
        return removed

    }



    data class HlsKeyInfo(
        val method: String,
        val keyUrl: String?,
        val ivHex: String?
    )

    private val keyCache = ConcurrentHashMap<String, ByteArray>()

    internal fun parseKeyTag(line: String, baseUrl: String): HlsKeyInfo? {
        if (!line.startsWith("#EXT-X-KEY:")) return null
        val params = line.substringAfter("#EXT-X-KEY:").trim()
        val methodMatch = Regex("""METHOD=([^,]+)""").find(params)
        val method = methodMatch?.groupValues?.get(1)?.trim() ?: return null
        if (method.equals("NONE", ignoreCase = true)) {
            return HlsKeyInfo("NONE", null, null)
        }
        val rawUri = HlsManifestUtils.extractQuotedAttr(params, "URI") ?: return null
        val fullUri = resolveUrl(baseUrl, rawUri)
        val ivMatch = Regex("""IV=([^,]+)""").find(params)
        val ivHex = ivMatch?.groupValues?.get(1)?.trim()
        return HlsKeyInfo(method, fullUri, ivHex)
    }

    internal fun hexToBytes(hex: String): ByteArray? {
        val cleanHex = if (hex.startsWith("0x", true) || hex.startsWith("0X", true)) hex.substring(2) else hex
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

    internal fun sequenceToIv(seq: Long): ByteArray {
        val iv = ByteArray(16)
        val bi = BigInteger.valueOf(seq).toByteArray()
        val copyLen = minOf(bi.size, 16)
        System.arraycopy(bi, maxOf(0, bi.size - 16), iv, 16 - copyLen, copyLen)
        return iv
    }

    private fun fetchKeyBytes(keyUrl: String): ByteArray? {
        keyCache[keyUrl]?.let { return it }
        var conn: HttpURLConnection? = null
        var currentUrl = keyUrl
        var redirects = 0
        return try {
            while (redirects < 5) {
                val url = URL(currentUrl)
                conn = url.openConnection() as HttpURLConnection
                conn.connectTimeout = 4000
                conn.readTimeout = 4000
                conn.setRequestProperty("User-Agent", userAgent)
                val workerBase = NetworkConfig.getWorkerBaseUrl(appContext).trimEnd('/')
                val apiKey = NetworkConfig.getWorkerApiKey(appContext)
                if (apiKey.isNotBlank() && workerBase.isNotBlank() && NetworkConfig.isSameOrigin(currentUrl, workerBase)) {
                    conn.setRequestProperty("X-Vibe-Key", apiKey)
                }
                conn.instanceFollowRedirects = false
                val code = conn.responseCode
                if (code in 300..399) {
                    val location = conn.getHeaderField("Location") ?: break
                    currentUrl = resolveUrl(currentUrl, location)
                    conn.disconnect()
                    redirects++
                } else if (code in 200..299) {
                    val bytes = conn.inputStream.use { it.readBytes() }
                    if (bytes.size == 16) {
                        if (keyCache.size >= 64) keyCache.clear()
                        keyCache[keyUrl] = bytes
                        return bytes
                    }
                    return null
                } else {
                    return null
                }
            }
            null
        } catch (e: Exception) {
            Log.w(TAG, "Failed fetching HLS key from ${keyUrl.substringBefore('?')}: ${e.message}")
            null
        } finally {
            conn?.disconnect()
        }
    }

    private suspend fun recordChannelStream(
        streamUrl: String,
        recording: DvrRecording,
        recDir: File,
        maxDurationSeconds: Long = defaultTtlMillis / 1000L
    ) {
        val downloadedSegments = mutableSetOf<String>()
        val segments = mutableListOf<Pair<Double, File>>()
        val audioSegments = mutableListOf<Pair<Double, File>>()
        val downloadedAudioSegments = mutableSetOf<String>()
        val playlistFile = File(recDir, "playlist.m3u8")
        val videoPlaylistFile = File(recDir, "video.m3u8")
        val audioPlaylistFile = File(recDir, "audio.m3u8")

        var resolvedUrl = streamUrl
        var resolvedAudioUrl: String? = null
        var audioLang = "eng"
        var audioName = "Audio"
        var isResolved = false
        var targetDuration = 6
        var seqNumber = 1000L
        var audioSeqNumber = 1000L
        var consecutiveNullManifests = 0

        while (kotlinx.coroutines.currentCoroutineContext()[Job]?.isActive != false && currentActiveRecording?.id == recording.id) {
            try {
                val manifestResp = fetchHttpWithFinalUrl(resolvedUrl)
                val manifestText = manifestResp?.body
                if (manifestResp != null) {
                    // Preserve post-redirect URL so relative segment paths resolve on the final CDN host
                    resolvedUrl = manifestResp.finalUrl
                }
                if (manifestText == null || !manifestText.contains("#EXTM3U")) {
                    consecutiveNullManifests++
                    if (consecutiveNullManifests >= 6 && segments.isEmpty()) {
                        onRecordingError?.invoke(recording, "Stream format is not recordable right now")
                        stopRecording()
                        break
                    }
                    delay(2500)
                    continue
                }
                consecutiveNullManifests = 0

                if (!isResolved && manifestText.contains("#EXT-X-STREAM-INF")) {
                    val sel = extractVariantSelection(manifestText, resolvedUrl)
                    if (sel != null) {
                        resolvedUrl = sel.videoUrl
                        resolvedAudioUrl = sel.audioUrl
                        audioLang = sel.audioLang ?: "eng"
                        audioName = sel.audioName ?: "Audio"
                        Log.i(TAG, "DVR variant selected: bw=${sel.bandwidth} ${sel.width}x${sel.height} sepAudio=${sel.audioUrl != null}")
                        isResolved = true
                        continue
                    }
                }
                isResolved = true

                // Capture count before loop to avoid rewriting recordings.json on idle ticks
                val prevSize = segments.size + audioSegments.size
                var currentExtinf = 4.0
                var mediaSequence = 0L
                var currentKeyInfo: HlsKeyInfo? = null
                var segmentIndexInManifest = 0L

                for (line in manifestText.lines()) {
                    val trimmed = line.trim()
                    if (trimmed.startsWith("#EXT-X-TARGETDURATION:")) {
                        targetDuration = trimmed.substringAfter(":").trim().toIntOrNull() ?: 6
                    } else if (trimmed.startsWith("#EXT-X-MEDIA-SEQUENCE:")) {
                        mediaSequence = trimmed.substringAfter(":").trim().toLongOrNull() ?: 0L
                    } else if (trimmed.startsWith("#EXT-X-KEY:")) {
                        currentKeyInfo = parseKeyTag(trimmed, resolvedUrl)
                    } else if (trimmed.startsWith("#EXTINF:")) {
                        currentExtinf = trimmed.substringAfter("#EXTINF:").substringBefore(",").toDoubleOrNull() ?: 4.0
                    } else if (trimmed.isNotEmpty() && !trimmed.startsWith("#")) {
                        val segUrl = resolveUrl(resolvedUrl, trimmed)
                        val segSeq = mediaSequence + segmentIndexInManifest
                        segmentIndexInManifest++

                        if (!downloadedSegments.contains(segUrl)) {
                            val segFile = File(recDir, "dvr_${seqNumber++}.enc")
                            var cdnKeyBytes: ByteArray? = null
                            var cdnIvBytes: ByteArray? = null

                            val keyInfo = currentKeyInfo
                            if (keyInfo != null && keyInfo.method.equals("AES-128", ignoreCase = true) && keyInfo.keyUrl != null) {
                                cdnKeyBytes = fetchKeyBytes(keyInfo.keyUrl)
                                val ivHex = keyInfo.ivHex
                                cdnIvBytes = if (ivHex != null) {
                                    hexToBytes(ivHex)
                                } else {
                                    sequenceToIv(segSeq)
                                }
                                if (cdnKeyBytes == null || cdnIvBytes == null) {
                                    Log.w(TAG, "Skipping encrypted DVR segment because key fetch failed")
                                    continue
                                }
                            }

                            if (downloadAndEncrypt(segUrl, segFile, cdnKeyBytes, cdnIvBytes)) {
                                downloadedSegments.add(segUrl)
                                segments.add(Pair(currentExtinf, segFile))
                                synchronized(recordingsList) {
                                    recording.durationSeconds = segments.sumOf { it.first }.toLong()
                                    recording.fileSizeBytes += segFile.length()
                                }
                            }
                        }
                    }
                }

                // Capture matching demuxed audio rendition when present (e.g. Travelxp HD)
                val aUrl = resolvedAudioUrl
                if (aUrl != null && currentActiveRecording?.id == recording.id) {
                    val audioManifest = fetchHttp(aUrl)
                    if (audioManifest != null && audioManifest.contains("#EXTM3U")) {
                        var aExtinf = 4.0
                        var aMediaSeq = 0L
                        var aKeyInfo: HlsKeyInfo? = null
                        var aIdx = 0L
                        for (line in audioManifest.lines()) {
                            if (currentActiveRecording?.id != recording.id) break
                            val t = line.trim()
                            when {
                                t.startsWith("#EXT-X-MEDIA-SEQUENCE:") -> aMediaSeq = t.substringAfter(":").trim().toLongOrNull() ?: 0L
                                t.startsWith("#EXT-X-KEY:") -> aKeyInfo = parseKeyTag(t, aUrl)
                                t.startsWith("#EXTINF:") -> aExtinf = t.substringAfter("#EXTINF:").substringBefore(",").toDoubleOrNull() ?: 4.0
                                t.isNotEmpty() && !t.startsWith("#") -> {
                                    val segUrl = resolveUrl(aUrl, t)
                                    val segSeq = aMediaSeq + aIdx++
                                    if (!downloadedAudioSegments.contains(segUrl)) {
                                        val segFile = File(recDir, "advr_${audioSeqNumber++}.enc")
                                        var kBytes: ByteArray? = null
                                        var ivBytes: ByteArray? = null
                                        val ki = aKeyInfo
                                        if (ki != null && ki.method.equals("AES-128", true) && ki.keyUrl != null) {
                                            kBytes = fetchKeyBytes(ki.keyUrl)
                                            ivBytes = if (ki.ivHex != null) hexToBytes(ki.ivHex) else sequenceToIv(segSeq)
                                            if (kBytes == null || ivBytes == null) continue
                                        }
                                        if (downloadAndEncrypt(segUrl, segFile, kBytes, ivBytes)) {
                                            downloadedAudioSegments.add(segUrl)
                                            audioSegments.add(Pair(aExtinf, segFile))
                                            synchronized(recordingsList) {
                                                recording.fileSizeBytes += segFile.length()
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                synchronized(recordingsList) {
                    if (segments.isNotEmpty() && currentActiveRecording?.id == recording.id) {
                        if (audioSegments.isNotEmpty()) {
                            writeDvrPlaylist(videoPlaylistFile, targetDuration, segments)
                            writeDvrPlaylist(audioPlaylistFile, targetDuration, audioSegments)
                            writeDvrMasterPlaylist(playlistFile, videoPlaylistFile.name, audioPlaylistFile.name, audioLang, audioName)
                        } else {
                            writeDvrPlaylist(playlistFile, targetDuration, segments)
                        }
                        onRecordingProgress?.invoke(recording, recording.durationSeconds)
                    }
                }

                if (segments.size + audioSegments.size != prevSize) {
                    saveRegistry()
                }

                // Enforce recording duration cap and low-storage safety guard (500MB)
                val freeBytes = vaultDir.usableSpace
                val minSafetyBytes = 500L * 1024L * 1024L
                if (recording.durationSeconds >= maxDurationSeconds || freeBytes < minSafetyBytes) {
                    Log.w(TAG, "Auto-stopping DVR recording: duration cap (${maxDurationSeconds}s) or storage safety ceiling reached")
                    stopRecording()
                    break
                }

                delay((targetDuration * 500L).coerceIn(1500L, 4000L))
            } catch (ce: kotlinx.coroutines.CancellationException) {
                throw ce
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
        sb.append("#EXT-X-PLAYLIST-TYPE:VOD\n")
        for (seg in segments) {
            sb.append("#EXTINF:").append(seg.first).append(",\n")
            sb.append(seg.second.name).append("\n")
        }
        try {
            synchronized(recordingsList) {
                val tmp = File(file.parentFile, "${file.name}.tmp")
                tmp.writeText(sb.toString(), Charsets.UTF_8)
                if (!tmp.renameTo(file)) {
                    file.writeText(sb.toString(), Charsets.UTF_8)
                    tmp.delete()
                }
            }
        } catch (_: Exception) {}
    }

    private fun writeDvrMasterPlaylist(file: File, videoName: String, audioName: String, lang: String, name: String) {
        val safeName = HlsManifestUtils.sanitizeAttributeValue(name).ifBlank { "Audio" }
        val safeLang = HlsManifestUtils.sanitizeAttributeValue(lang).ifBlank { "eng" }
        val sb = StringBuilder()
        sb.append("#EXTM3U\n#EXT-X-VERSION:3\n")
        sb.append("#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID=\"aud\",NAME=\"").append(safeName)
        sb.append("\",LANGUAGE=\"").append(safeLang)
        sb.append("\",DEFAULT=YES,AUTOSELECT=YES,URI=\"").append(audioName).append("\"\n")
        sb.append("#EXT-X-STREAM-INF:BANDWIDTH=4500000,AUDIO=\"aud\"\n")
        sb.append(videoName).append("\n")
        try {
            synchronized(recordingsList) {
                val tmp = File(file.parentFile, "${file.name}.tmp")
                tmp.writeText(sb.toString(), Charsets.UTF_8)
                if (!tmp.renameTo(file)) {
                    file.writeText(sb.toString(), Charsets.UTF_8)
                    tmp.delete()
                }
            }
        } catch (_: Exception) {}
    }

    private fun downloadAndEncrypt(
        urlStr: String,
        destFile: File,
        cdnKeyBytes: ByteArray? = null,
        cdnIvBytes: ByteArray? = null
    ): Boolean {
        var conn: HttpURLConnection? = null
        var currentUrl = urlStr
        var redirects = 0
        return try {
            while (redirects < 5) {
                val url = URL(currentUrl)
                conn = url.openConnection() as HttpURLConnection
                conn.connectTimeout = 6000
                conn.readTimeout = 12000
                conn.setRequestProperty("User-Agent", userAgent)
                val workerBase = NetworkConfig.getWorkerBaseUrl(appContext).trimEnd('/')
                val apiKey = NetworkConfig.getWorkerApiKey(appContext)
                if (apiKey.isNotBlank() && workerBase.isNotBlank() && NetworkConfig.isSameOrigin(currentUrl, workerBase)) {
                    conn.setRequestProperty("X-Vibe-Key", apiKey)
                }
                conn.instanceFollowRedirects = false
                val code = conn.responseCode
                if (code in 300..399) {
                    val location = conn.getHeaderField("Location") ?: break
                    currentUrl = resolveUrl(currentUrl, location)
                    conn.disconnect()
                    redirects++
                } else if (code in 200..299) {
                    val rawIn = conn.inputStream
                    val streamToRead = if (cdnKeyBytes != null && cdnIvBytes != null) {
                        val cdnCipher = Cipher.getInstance("AES/CBC/PKCS5Padding").apply {
                            init(
                                Cipher.DECRYPT_MODE,
                                SecretKeySpec(cdnKeyBytes, "AES"),
                                IvParameterSpec(cdnIvBytes)
                            )
                        }
                        CipherInputStream(rawIn, cdnCipher)
                    } else {
                        rawIn
                    }

                    val tmpFile = File(destFile.parentFile, "${destFile.name}.tmp")
                    streamToRead.use { inStream ->
                        FileOutputStream(tmpFile).use { fileOut ->
                            cipherEngine.wrapSegmentEncryptingStream(fileOut).use { encOut ->
                                inStream.copyTo(encOut, 16384)
                            }
                        }
                    }
                    if (!tmpFile.renameTo(destFile)) {
                        tmpFile.copyTo(destFile, overwrite = true)
                        tmpFile.delete()
                    }
                    return destFile.exists() && destFile.length() > 0L
                } else {
                    return false
                }
            }
            false
        } catch (e: Exception) {
            Log.e(TAG, "downloadAndEncrypt failed for ${urlStr.substringBefore('?')}: ${e.message}")
            try { File(destFile.parentFile, "${destFile.name}.tmp").delete() } catch (_: Exception) {}
            false
        } finally {
            conn?.disconnect()
        }
    }

    private fun fetchHttp(urlStr: String): String? = fetchHttpWithFinalUrl(urlStr)?.body

    private fun fetchHttpWithFinalUrl(urlStr: String): HlsManifestUtils.HttpTextResponse? {
        var conn: HttpURLConnection? = null
        var currentUrl = urlStr
        var redirects = 0
        return try {
            while (redirects < 5) {
                val url = URL(currentUrl)
                conn = url.openConnection() as HttpURLConnection
                conn.connectTimeout = 4000
                conn.readTimeout = 4000
                conn.setRequestProperty("User-Agent", userAgent)
                val workerBase = NetworkConfig.getWorkerBaseUrl(appContext).trimEnd('/')
                val apiKey = NetworkConfig.getWorkerApiKey(appContext)
                if (apiKey.isNotBlank() && workerBase.isNotBlank() && NetworkConfig.isSameOrigin(currentUrl, workerBase)) {
                    conn.setRequestProperty("X-Vibe-Key", apiKey)
                }
                conn.instanceFollowRedirects = false
                val code = conn.responseCode
                if (code in 300..399) {
                    val location = conn.getHeaderField("Location") ?: break
                    currentUrl = resolveUrl(currentUrl, location)
                    conn.disconnect()
                    redirects++
                } else if (code in 200..299) {
                    val contentType = (conn.contentType ?: "").lowercase()
                    if (contentType.contains("video/") || contentType.contains("audio/") || contentType.contains("octet-stream")) {
                        Log.w(TAG, "Refusing to buffer non-playlist stream ($contentType) in fetchHttp: ${currentUrl.substringBefore('?')}")
                        return null
                    }
                    val maxBytes = 2 * 1024 * 1024 // 2 MB manifest cap prevents OOM on unchunked MPEG-TS
                    val baos = java.io.ByteArrayOutputStream()
                    val buf = ByteArray(8192)
                    var total = 0
                    conn.inputStream.use { ins ->
                        while (true) {
                            val read = ins.read(buf)
                            if (read <= 0) break
                            total += read
                            if (total > maxBytes) {
                                Log.w(TAG, "Manifest exceeded 2 MB cap, aborting: ${currentUrl.substringBefore('?')}")
                                return null
                            }
                            baos.write(buf, 0, read)
                        }
                    }
                    return HlsManifestUtils.HttpTextResponse(
                        finalUrl = currentUrl,
                        body = HlsManifestUtils.stripBom(baos.toString(Charsets.UTF_8.name()))
                    )
                } else {
                    return null
                }
            }
            null
        } catch (e: Exception) {
            null
        } finally {
            conn?.disconnect()
        }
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

    private fun extractVariantSelection(masterText: String, masterUrl: String): VariantSelection? {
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
                    .add(Triple(resolveUrl(masterUrl, uri), lang, auto to name))
            }
        }

        data class Cand(val url: String, val bw: Long, val w: Int, val h: Int, val audioGroup: String?)
        val candidates = mutableListOf<Cand>()
        for (i in lines.indices) {
            val line = lines[i].trim()
            if (line.startsWith("#EXT-X-STREAM-INF")) {
                var nextUrl: String? = null
                for (j in (i + 1) until lines.size) {
                    val candidate = lines[j].trim()
                    if (candidate.isNotEmpty() && !candidate.startsWith("#")) {
                        nextUrl = candidate
                        break
                    }
                }
                if (nextUrl != null) {
                    val bw = Regex("""BANDWIDTH=(\d+)""").find(line)?.groupValues?.get(1)?.toLongOrNull() ?: 0L
                    val res = Regex("""RESOLUTION=(\d+)x(\d+)""").find(line)
                    val w = res?.groupValues?.get(1)?.toIntOrNull() ?: 0
                    val h = res?.groupValues?.get(2)?.toIntOrNull() ?: 0
                    val aGroup = HlsManifestUtils.extractQuotedAttr(line, "AUDIO")
                    candidates.add(Cand(resolveUrl(masterUrl, nextUrl), bw, w, h, aGroup))
                }
            }
        }
        if (candidates.isEmpty()) return null

        val fits1080 = candidates.filter { (it.w == 0 || it.w <= 1920) && (it.h == 0 || it.h <= 1080) }
        val pool = if (fits1080.isNotEmpty()) fits1080 else candidates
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

    fun release() {

        stopRecording()

        janitorJob?.cancel()

        scope.cancel()

    }

}

