package com.naksh.liteiptv.player.timeshift

import android.content.Context
import android.net.Uri
import androidx.media3.common.C
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.TransferListener
import com.naksh.liteiptv.player.crypto.StreamCipherEngine
import java.io.File
import java.io.FileInputStream
import java.io.RandomAccessFile
import javax.crypto.Cipher

/**
 * EncryptedMediaDataSource — AndroidX Media3 DataSource for AES-128/CTR Encrypted Video Streams
 * Part of LiteIPTV (proj-liteiptv).
 *
 * 1. Intercepts local `.enc` files and decrypts on-the-fly using StreamCipherEngine.
 * 2. Supports arbitrary byte-offset seeking in media files via AES-CTR block counter offsets.
 * 3. Serves local plaintext `.m3u8` playlists directly from disk.
 * 4. Delegates remote HTTP/HTTPS requests to upstream DataSource (DefaultHttpDataSource).
 */
class EncryptedMediaDataSource(
    private val context: Context,
    private val cipherEngine: StreamCipherEngine,
    private val upstreamDataSource: DataSource
) : DataSource {

    class Factory(
        private val context: Context,
        private val cipherEngine: StreamCipherEngine,
        private val upstreamFactory: DataSource.Factory
    ) : DataSource.Factory {
        override fun createDataSource(): DataSource {
            return EncryptedMediaDataSource(
                context,
                cipherEngine,
                upstreamFactory.createDataSource()
            )
        }
    }

    private var currentDataSpec: DataSpec? = null
    private var isEncryptedLocalFile = false
    private var isPlainLocalFile = false

    private var randomAccessFile: RandomAccessFile? = null
    private var plainFileInputStream: FileInputStream? = null
    private var decryptCipher: Cipher? = null
    private var bytesRemaining: Long = C.LENGTH_UNSET.toLong()

    override fun addTransferListener(transferListener: TransferListener) {
        upstreamDataSource.addTransferListener(transferListener)
    }

    override fun open(dataSpec: DataSpec): Long {
        currentDataSpec = dataSpec
        val uri = dataSpec.uri
        val scheme = uri.scheme
        val isHttpOrHttps = scheme.equals("http", ignoreCase = true) || scheme.equals("https", ignoreCase = true)

        if (!isHttpOrHttps && (scheme == "file" || scheme == null || uri.toString().startsWith("/"))) {
            val rawPath = uri.path ?: uri.toString()
            val path = rawPath
            val file = File(path)
            if (!file.exists()) {
                throw java.io.FileNotFoundException("Timeshift file not found: $path")
            }

            val canonicalPath = file.canonicalPath
            val allowedVault = java.io.File(context.filesDir, "dvr_vault").canonicalPath + File.separator
            val allowedTimeshift = java.io.File(context.cacheDir, "timeshift").canonicalPath + File.separator
            val isInsideSandbox = canonicalPath.startsWith(allowedVault) || canonicalPath.startsWith(allowedTimeshift)
            if (!isInsideSandbox) {
                throw SecurityException("Access to local path outside DVR sandbox denied: $path")
            }

            if (path.endsWith(".enc")) {
                // Encrypted segment file (supports VTC1 + 16B per-segment IV header and legacy headerless files)
                isEncryptedLocalFile = true
                isPlainLocalFile = false

                val raf = RandomAccessFile(file, "r")
                try {
                    val fileLength = raf.length()
                    val header = ByteArray(StreamCipherEngine.FULL_HEADER_SIZE)
                    val hasVtcHeader = if (fileLength >= StreamCipherEngine.FULL_HEADER_SIZE) {
                        raf.seek(0L)
                        raf.readFully(header)
                        cipherEngine.isMagicHeader(header)
                    } else false

                    val dataOffset = if (hasVtcHeader) StreamCipherEngine.FULL_HEADER_SIZE.toLong() else 0L
                    val payloadLength = fileLength - dataOffset
                    val position = dataSpec.position

                    if (position < 0 || position > payloadLength) {
                        throw java.io.EOFException("Invalid position $position for payload length $payloadLength")
                    }

                    raf.seek(dataOffset + position)
                    decryptCipher = if (hasVtcHeader) {
                        val iv = header.copyOfRange(4, StreamCipherEngine.FULL_HEADER_SIZE)
                        cipherEngine.getDecryptingCipher(position, iv)
                    } else {
                        cipherEngine.getDecryptingCipher(position)
                    }
                    randomAccessFile = raf

                    bytesRemaining = if (dataSpec.length != C.LENGTH_UNSET.toLong()) {
                        minOf(dataSpec.length, payloadLength - position)
                    } else {
                        payloadLength - position
                    }
                    return bytesRemaining
                } catch (e: Exception) {
                    try { raf.close() } catch (_: Exception) {}
                    throw e
                }
            } else {
                // Plain local file (e.g. timeshift.m3u8 playlist)
                isEncryptedLocalFile = false
                isPlainLocalFile = true

                val fileLength = file.length()
                val position = dataSpec.position
                if (position < 0L || position > fileLength) {
                    throw java.io.EOFException("Invalid position $position for file length $fileLength")
                }

                val fis = FileInputStream(file)
                try {
                    if (position > 0L) {
                        var remainingToSkip = position
                        while (remainingToSkip > 0L) {
                            val skipped = fis.skip(remainingToSkip)
                            if (skipped <= 0L) break
                            remainingToSkip -= skipped
                        }
                    }
                    plainFileInputStream = fis
                    bytesRemaining = if (dataSpec.length != C.LENGTH_UNSET.toLong()) {
                        minOf(dataSpec.length, fileLength - position)
                    } else {
                        fileLength - position
                    }
                    return bytesRemaining
                } catch (e: Exception) {
                    try { fis.close() } catch (_: Exception) {}
                    throw e
                }
            }
        }

        // Remote network stream
        isEncryptedLocalFile = false
        isPlainLocalFile = false
        return upstreamDataSource.open(dataSpec)
    }

    override fun read(buffer: ByteArray, offset: Int, length: Int): Int {
        if (length == 0) return 0

        if (isEncryptedLocalFile) {
            val raf = randomAccessFile ?: return C.RESULT_END_OF_INPUT
            if (bytesRemaining == 0L) return C.RESULT_END_OF_INPUT

            val bytesToRead = if (bytesRemaining != C.LENGTH_UNSET.toLong()) {
                Math.min(bytesRemaining, length.toLong()).toInt()
            } else {
                length
            }

            // Read encrypted bytes directly into destination buffer
            val bytesRead = raf.read(buffer, offset, bytesToRead)
            if (bytesRead == -1) return C.RESULT_END_OF_INPUT

            // In-place AES-CTR keystream decryption
            val cipher = decryptCipher
            if (cipher != null) {
                cipher.update(buffer, offset, bytesRead, buffer, offset)
            }

            if (bytesRemaining != C.LENGTH_UNSET.toLong()) {
                bytesRemaining -= bytesRead
            }
            return bytesRead
        }

        if (isPlainLocalFile) {
            val fis = plainFileInputStream ?: return C.RESULT_END_OF_INPUT
            if (bytesRemaining == 0L) return C.RESULT_END_OF_INPUT

            val bytesToRead = if (bytesRemaining != C.LENGTH_UNSET.toLong()) {
                Math.min(bytesRemaining, length.toLong()).toInt()
            } else {
                length
            }

            val bytesRead = fis.read(buffer, offset, bytesToRead)
            if (bytesRead == -1) return C.RESULT_END_OF_INPUT

            if (bytesRemaining != C.LENGTH_UNSET.toLong()) {
                bytesRemaining -= bytesRead
            }
            return bytesRead
        }

        return upstreamDataSource.read(buffer, offset, length)
    }

    override fun getUri(): Uri? {
        // For network streams, upstreamDataSource.uri returns the final post-redirect URI
        // which is required for Media3 HLS parsing to correctly resolve relative URIs.
        return if (isEncryptedLocalFile || isPlainLocalFile) {
            currentDataSpec?.uri
        } else {
            upstreamDataSource.uri ?: currentDataSpec?.uri
        }
    }

    override fun close() {
        try {
            randomAccessFile?.close()
        } catch (_: Exception) {}
        randomAccessFile = null

        try {
            plainFileInputStream?.close()
        } catch (_: Exception) {}
        plainFileInputStream = null

        decryptCipher = null
        currentDataSpec = null
        isEncryptedLocalFile = false
        isPlainLocalFile = false
        bytesRemaining = C.LENGTH_UNSET.toLong()

        try {
            upstreamDataSource.close()
        } catch (_: Exception) {}
    }
}
