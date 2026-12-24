package com.naksh.liteiptv

import com.naksh.liteiptv.player.crypto.StreamCipherEngine
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.util.Random

class StreamCipherEngineTest {

    private val testKey = ByteArray(16) { it.toByte() }
    private val cipherEngine = StreamCipherEngine(injectedKey = testKey)

    @Test
    fun testAesCtrEncryptionDecryptionRoundtrip() {
        val originalData = ByteArray(1024 * 64) // 64 KB test payload
        Random(42).nextBytes(originalData)

        val encryptedData = cipherEngine.encryptBytes(originalData)

        // Verify ciphertext differs from plaintext (zero plaintext leakage)
        assertFalse("Ciphertext must not match plaintext", originalData.contentEquals(encryptedData))
        assertEquals("Ciphertext length must equal plaintext length in CTR mode", originalData.size, encryptedData.size)

        val decryptedData = cipherEngine.decryptBytes(encryptedData, 0L)
        assertArrayEquals("Decrypted data must match original plaintext exactly", originalData, decryptedData)
    }

    @Test
    fun testStreamingEncryptionAndDecryptionStreams() {
        val originalData = "LiteIPTV Encrypted Stream Video Chunk 1080p".toByteArray(Charsets.UTF_8)

        // Encrypt via stream
        val baos = ByteArrayOutputStream()
        cipherEngine.wrapEncryptingStream(baos).use { outStream ->
            outStream.write(originalData)
        }
        val cipherBytes = baos.toByteArray()
        assertFalse(originalData.contentEquals(cipherBytes))

        // Decrypt via stream
        val bais = ByteArrayInputStream(cipherBytes)
        val decryptedBaos = ByteArrayOutputStream()
        cipherEngine.wrapDecryptingStream(bais).use { inStream ->
            inStream.copyTo(decryptedBaos)
        }
        val decryptedBytes = decryptedBaos.toByteArray()

        assertArrayEquals(originalData, decryptedBytes)
    }

    @Test
    fun testRandomAccessOffsetDecryption() {
        val payloadSize = 8192
        val originalData = ByteArray(payloadSize)
        Random(123).nextBytes(originalData)

        val fullCipherBytes = cipherEngine.encryptBytes(originalData)

        // Test arbitrary seeking offsets (both 16-byte aligned and unaligned)
        val offsetsToTest = listOf(0L, 16L, 17L, 1024L, 1035L, 4096L, 7777L)

        for (offset in offsetsToTest) {
            val length = Math.min(512, (payloadSize - offset).toInt())
            val cipherSlice = ByteArray(length)
            System.arraycopy(fullCipherBytes, offset.toInt(), cipherSlice, 0, length)

            val decryptCipher = cipherEngine.getDecryptingCipher(offset)
            val decryptedSlice = decryptCipher.doFinal(cipherSlice)

            val expectedPlainSlice = ByteArray(length)
            System.arraycopy(originalData, offset.toInt(), expectedPlainSlice, 0, length)

            assertArrayEquals(
                "Random-access decryption at offset $offset failed to match original plaintext",
                expectedPlainSlice,
                decryptedSlice
            )
        }
    }

    @Test
    fun testPerSegmentRandomIvProducesUniqueCiphertextAndRoundtrips() {
        val payload = "Identical MPEG-TS PAT/PMT header repeated twice!".toByteArray(Charsets.UTF_8)

        val out1 = ByteArrayOutputStream()
        cipherEngine.wrapSegmentEncryptingStream(out1).use { it.write(payload) }
        val seg1 = out1.toByteArray()

        val out2 = ByteArrayOutputStream()
        cipherEngine.wrapSegmentEncryptingStream(out2).use { it.write(payload) }
        val seg2 = out2.toByteArray()

        assertTrue(cipherEngine.isMagicHeader(seg1))
        assertTrue(cipherEngine.isMagicHeader(seg2))
        assertFalse("Identical payloads must produce unique ciphertexts with random IVs", seg1.contentEquals(seg2))

        val iv1 = seg1.copyOfRange(4, StreamCipherEngine.FULL_HEADER_SIZE)
        val cipherBody1 = seg1.copyOfRange(StreamCipherEngine.FULL_HEADER_SIZE, seg1.size)
        val decrypted1 = cipherEngine.getDecryptingCipher(0L, iv1).doFinal(cipherBody1)
        assertArrayEquals(payload, decrypted1)
    }
}
