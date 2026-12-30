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
        // Legacy fallback IV for existing tests/in-memory callers; file segments use random per-segment IV headers.
        val md = java.security.MessageDigest.getInstance("SHA-256")
        val hash = md.digest(secretKeyBytes + "vibetv_ctr_iv_salt".toByteArray())
        System.arraycopy(hash, 0, this, 0, 16)
    }

    private val secureRandom = SecureRandom()

    companion object {
        const val SEGMENT_IV_HEADER_SIZE = 16
        private val MAGIC_HEADER = byteArrayOf('V'.code.toByte(), 'T'.code.toByte(), 'C'.code.toByte(), '1'.code.toByte())
        const val FULL_HEADER_SIZE = 20 // 4-byte magic ("VTC1") + 16-byte random IV
        private const val KEYSTORE_ALIAS = "vibetv_dvr_master_v1"
        private const val PREF_KEY_LEGACY = "k_aes"
        private const val PREF_KEY_WRAPPED = "k_aes_wrapped"
        private val KEY_LOCK = Any()
    }

    fun generateRandomIv(): ByteArray = ByteArray(SEGMENT_IV_HEADER_SIZE).also { secureRandom.nextBytes(it) }

    private fun getOrCreateKeystoreMasterKey(): javax.crypto.SecretKey {
        val ks = java.security.KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (ks.getKey(KEYSTORE_ALIAS, null) as? javax.crypto.SecretKey)?.let { return it }
        val gen = javax.crypto.KeyGenerator.getInstance(
            android.security.keystore.KeyProperties.KEY_ALGORITHM_AES,
            "AndroidKeyStore"
        )
        gen.init(
            android.security.keystore.KeyGenParameterSpec.Builder(
                KEYSTORE_ALIAS,
                android.security.keystore.KeyProperties.PURPOSE_ENCRYPT or
                    android.security.keystore.KeyProperties.PURPOSE_DECRYPT
            )
                .setBlockModes(android.security.keystore.KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(android.security.keystore.KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
        )
        return gen.generateKey()
    }

    private fun wrapWithKeystore(plainKey: ByteArray): String? = runCatching {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKeystoreMasterKey())
        val ct = cipher.doFinal(plainKey)
        val combined = ByteArray(1 + cipher.iv.size + ct.size)
        combined[0] = cipher.iv.size.toByte()
        System.arraycopy(cipher.iv, 0, combined, 1, cipher.iv.size)
        System.arraycopy(ct, 0, combined, 1 + cipher.iv.size, ct.size)
        android.util.Base64.encodeToString(combined, android.util.Base64.NO_WRAP)
    }.getOrNull()

    private fun unwrapWithKeystore(encoded: String): ByteArray? = runCatching {
        val combined = android.util.Base64.decode(encoded, android.util.Base64.NO_WRAP)
        val ivLen = combined[0].toInt() and 0xFF
        val iv = combined.copyOfRange(1, 1 + ivLen)
        val ct = combined.copyOfRange(1 + ivLen, combined.size)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, getOrCreateKeystoreMasterKey(), javax.crypto.spec.GCMParameterSpec(128, iv))
        val plain = cipher.doFinal(ct)
        if (plain.size == 16) plain else null
    }.getOrNull()

    private fun getOrCreateSecretKey(context: Context): ByteArray = synchronized(KEY_LOCK) {
        val prefs = context.getSharedPreferences("liteiptv_sec_vault", Context.MODE_PRIVATE)
        val wrapped = prefs.getString(PREF_KEY_WRAPPED, null)
        if (!wrapped.isNullOrBlank()) {
            unwrapWithKeystore(wrapped)?.let { return it }
        }
        val existingHex = prefs.getString(PREF_KEY_LEGACY, null)
        if (existingHex != null && existingHex.length == 32) {
            val legacyBytes = hexToBytes(existingHex)
            // One-time migration: wrap legacy plaintext key with Android Keystore & delete plaintext
            wrapWithKeystore(legacyBytes)?.let { enc ->
                prefs.edit().putString(PREF_KEY_WRAPPED, enc).remove(PREF_KEY_LEGACY).commit()
            }
            return legacyBytes
        }
        val randomBytes = ByteArray(16)
        SecureRandom().nextBytes(randomBytes)
        val editor = prefs.edit()
        val enc = wrapWithKeystore(randomBytes)
        if (enc != null) {
            editor.putString(PREF_KEY_WRAPPED, enc).remove(PREF_KEY_LEGACY)
        } else {
            // Fallback only if Keystore is unavailable (e.g. broken emulator TEE)
            editor.putString(PREF_KEY_LEGACY, bytesToHex(randomBytes))
        }
        // commit() once on initial key generation guarantees key is persisted before encrypting any segment
        editor.commit()
        return randomBytes
    }

    /**
     * Initializes an encrypting Cipher starting at byte 0 using the given IV (or legacy derived IV if omitted).
     */
    fun getEncryptingCipher(iv: ByteArray = baseIvBytes): Cipher {
        val cipher = Cipher.getInstance("AES/CTR/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, SecretKeySpec(secretKeyBytes, "AES"), IvParameterSpec(iv))
        return cipher
    }

    /**
     * Initializes a decrypting Cipher starting at an arbitrary byte offset using the given IV (or legacy IV if omitted).
     * Uses CTR counter incrementation + intra-block offset discard for perfect byte-level seeking.
     */
    fun getDecryptingCipher(byteOffset: Long = 0L, iv: ByteArray = baseIvBytes): Cipher {
        val blockOffset = byteOffset / 16
        val intraBlockOffset = (byteOffset % 16).toInt()

        val offsetIv = calculateCounterIv(iv, blockOffset)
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
     * Wraps an OutputStream with a unique per-segment random IV header ("VTC1" + 16B IV) + AES-128/CTR.
     */
    fun wrapSegmentEncryptingStream(output: OutputStream): CipherOutputStream {
        val iv = generateRandomIv()
        output.write(MAGIC_HEADER)
        output.write(iv)
        return CipherOutputStream(output, getEncryptingCipher(iv))
    }

    fun isMagicHeader(header: ByteArray): Boolean =
        header.size >= FULL_HEADER_SIZE &&
            header[0] == MAGIC_HEADER[0] &&
            header[1] == MAGIC_HEADER[1] &&
            header[2] == MAGIC_HEADER[2] &&
            header[3] == MAGIC_HEADER[3]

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
