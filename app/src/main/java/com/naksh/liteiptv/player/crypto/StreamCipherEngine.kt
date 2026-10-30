package com.naksh.liteiptv.player.crypto

import android.content.Context
import java.io.InputStream
import java.io.OutputStream
import java.math.BigInteger
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.CipherInputStream
import javax.crypto.CipherOutputStream
import javax.crypto.spec.IvParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * StreamCipherEngine — AES-128/CTR Anti-Piracy Stream Encryption & Decryption Engine
 * Part of LiteIPTV (proj-liteiptv).
 *
 * Invariants:
 * 1. Zero Plaintext on Disk: All live TV chunks are written as AES-128/CTR encrypted bytes (.enc).
 * 2. O(1) Random Access Decryption: CTR mode enables arbitrary byte-offset seeking without reading preceding bytes.
 * 3. App-Private Key Vault: 128-bit symmetric key generated and bound to app-private SharedPreferences.
 */
class StreamCipherEngine(
    context: Context? = null,
    injectedKey: ByteArray? = null
) {

    private val secretKeyBytes: ByteArray = injectedKey ?: getOrCreateSecretKey(context!!)
    private val baseIvBytes: ByteArray = ByteArray(16).apply {
        // Domain-separated IV derivation prevents key material exposure
        val md = java.security.MessageDigest.getInstance("SHA-256")
        val hash = md.digest(secretKeyBytes + "vibetv_ctr_iv_salt".toByteArray())
        System.arraycopy(hash, 0, this, 0, 16)
    }

    private fun getOrCreateSecretKey(context: Context): ByteArray {
        val prefs = context.getSharedPreferences("liteiptv_sec_vault", Context.MODE_PRIVATE)
        val existingHex = prefs.getString("k_aes", null)
        if (existingHex != null && existingHex.length == 32) {
            return hexToBytes(existingHex)
        }
        val randomBytes = ByteArray(16)
        SecureRandom().nextBytes(randomBytes)
        prefs.edit().putString("k_aes", bytesToHex(randomBytes)).apply()
        return randomBytes
    }

    /**
     * Initializes an encrypting Cipher starting at byte 0.
     */
    fun getEncryptingCipher(): Cipher {
        val cipher = Cipher.getInstance("AES/CTR/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, SecretKeySpec(secretKeyBytes, "AES"), IvParameterSpec(baseIvBytes))
        return cipher
    }

    /**
     * Initializes a decrypting Cipher starting at an arbitrary byte offset.
     * Uses CTR counter incrementation + intra-block offset discard for perfect byte-level seeking.
     */
    fun getDecryptingCipher(byteOffset: Long = 0L): Cipher {
        val blockOffset = byteOffset / 16
        val intraBlockOffset = (byteOffset % 16).toInt()

        val offsetIv = calculateCounterIv(baseIvBytes, blockOffset)
        val cipher = Cipher.getInstance("AES/CTR/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, SecretKeySpec(secretKeyBytes, "AES"), IvParameterSpec(offsetIv))

        if (intraBlockOffset > 0) {
            // Discard the initial intra-block bytes to align cipher keystream
            val dummy = ByteArray(intraBlockOffset)
            cipher.update(dummy)
        }

        return cipher
    }

    /**
     * Calculates IV + blockOffset as a 128-bit unsigned big integer.
     */
    private fun calculateCounterIv(base: ByteArray, blockOffset: Long): ByteArray {
        if (blockOffset == 0L) return base.clone()

        val bi = BigInteger(1, base).add(BigInteger.valueOf(blockOffset))
        val raw = bi.toByteArray()
        val result = ByteArray(16)

        if (raw.size >= 16) {
            System.arraycopy(raw, raw.size - 16, result, 0, 16)
        } else {
            System.arraycopy(raw, 0, result, 16 - raw.size, raw.size)
        }
        return result
    }

    /**
     * Wraps an OutputStream with AES-128/CTR encryption.
     */
    fun wrapEncryptingStream(output: OutputStream): CipherOutputStream {
        return CipherOutputStream(output, getEncryptingCipher())
    }

    /**
     * Wraps an InputStream with AES-128/CTR decryption starting at byte 0.
     */
    fun wrapDecryptingStream(input: InputStream): CipherInputStream {
        return CipherInputStream(input, getDecryptingCipher(0L))
    }

    /**
     * In-memory buffer encryption helper.
     */
    fun encryptBytes(plainBytes: ByteArray): ByteArray {
        val cipher = getEncryptingCipher()
        return cipher.doFinal(plainBytes)
    }

    /**
     * In-memory buffer decryption helper with byte offset.
     */
    fun decryptBytes(cipherBytes: ByteArray, byteOffset: Long = 0L): ByteArray {
        val cipher = getDecryptingCipher(byteOffset)
        return cipher.doFinal(cipherBytes)
    }

    private fun bytesToHex(bytes: ByteArray): String =
        bytes.joinToString("") { "%02x".format(it) }

    private fun hexToBytes(hex: String): ByteArray {
        val len = hex.length
        val data = ByteArray(len / 2)
        for (i in 0 until len step 2) {
            data[i / 2] = ((Character.digit(hex[i], 16) shl 4) + Character.digit(hex[i + 1], 16)).toByte()
        }
        return data
    }
}
