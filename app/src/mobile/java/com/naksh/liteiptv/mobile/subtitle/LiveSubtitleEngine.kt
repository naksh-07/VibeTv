package com.naksh.liteiptv.mobile.subtitle

import android.util.Log
import com.google.mlkit.common.model.DownloadConditions
import com.google.mlkit.nl.translate.TranslateLanguage
import com.google.mlkit.nl.translate.Translation
import com.google.mlkit.nl.translate.Translator
import com.google.mlkit.nl.translate.TranslatorOptions
import com.naksh.liteiptv.model.Channel
import java.util.concurrent.ConcurrentHashMap

/**
 * On-Device Subtitle Translation Helper for VibeTV Mobile.
 *
 * Wraps Google ML Kit Translation (com.google.mlkit.nl.translate.*) to translate
 * real embedded subtitle/caption text to English offline without simulated captions.
 */
class LiveSubtitleEngine {

    companion object {
        private const val TAG = "LiveSubtitleEngine"
    }

    // Thread-safe map of cached translators per source language
    private val translators = ConcurrentHashMap<String, Translator>()

    /**
     * Resolves and normalizes any language representation (code or name) to an ML Kit TranslateLanguage constant.
     */
    fun resolveLanguageTag(language: String?): String {
        if (language.isNullOrBlank()) return TranslateLanguage.JAPANESE
        val clean = language.trim().lowercase()
        return when {
            clean == "ja" || clean == "jp" || clean == "jpn" || clean.contains("japan") -> TranslateLanguage.JAPANESE
            clean == "it" || clean == "ita" || clean.contains("ital") -> TranslateLanguage.ITALIAN
            clean == "de" || clean == "deu" || clean.contains("german") || clean == "ger" -> TranslateLanguage.GERMAN
            clean == "fr" || clean == "fra" || clean.contains("french") -> TranslateLanguage.FRENCH
            else -> TranslateLanguage.fromLanguageTag(clean) ?: TranslateLanguage.JAPANESE
        }
    }

    /**
     * Retrieves or lazily creates a thread-safe ML Kit Translator instance for the specified source language to English.
     */
    fun getOrCreateTranslator(sourceLang: String): Translator {
        val canonicalLang = resolveLanguageTag(sourceLang)
        return translators.computeIfAbsent(canonicalLang) { lang ->
            val options = TranslatorOptions.Builder()
                .setSourceLanguage(lang)
                .setTargetLanguage(TranslateLanguage.ENGLISH)
                .build()
            Translation.getClient(options)
        }
    }

    /**
     * Pre-downloads or verifies the on-device ML model for the specified language.
     */
    fun downloadModelIfNeeded(
        sourceLang: String,
        onSuccess: () -> Unit = {},
        onError: (Exception) -> Unit = {}
    ) {
        val translator = getOrCreateTranslator(sourceLang)
        val conditions = DownloadConditions.Builder().build()
        translator.downloadModelIfNeeded(conditions)
            .addOnSuccessListener {
                Log.i(TAG, "ML Kit translation model for $sourceLang ready.")
                onSuccess()
            }
            .addOnFailureListener { ex ->
                Log.w(TAG, "ML Kit model download failed for $sourceLang: ${ex.message}")
                onError(ex)
            }
    }

    /**
     * Thread-safe translation method.
     *
     * Translates [text] from [sourceLang] to English via Google ML Kit.
     * Automatically verifies/downloads the on-device model if not present.
     */
    fun translate(
        text: String,
        sourceLang: String,
        onResult: (String) -> Unit,
        onError: (Exception) -> Unit
    ) {
        if (text.isBlank()) {
            onResult("")
            return
        }

        val canonicalLang = resolveLanguageTag(sourceLang)
        val translator = getOrCreateTranslator(canonicalLang)
        val conditions = DownloadConditions.Builder().build()

        translator.downloadModelIfNeeded(conditions)
            .addOnSuccessListener {
                translator.translate(text)
                    .addOnSuccessListener { translatedText ->
                        onResult(translatedText)
                    }
                    .addOnFailureListener { ex ->
                        Log.e(TAG, "Translation error for language $canonicalLang: ${ex.message}")
                        onError(ex)
                    }
            }
            .addOnFailureListener { ex ->
                Log.e(TAG, "Model download failed for language $canonicalLang: ${ex.message}")
                onError(ex)
            }
    }

    /**
     * Automatically detects source language from channel metadata.
     */
    fun detectSourceLanguage(channel: Channel): String {
        val name = channel.name.lowercase()
        val country = channel.country?.uppercase() ?: ""
        val lang = channel.language?.lowercase() ?: ""

        return when {
            country == "JP" || lang == "jpn" || name.contains("tokyo") || name.contains("anime") ||
                    name.contains("naruto") || name.contains("one piece") || name.contains("crunchyroll") ||
                    name.contains("fuji") || name.contains("nhk") -> TranslateLanguage.JAPANESE

            country == "IT" || lang == "ita" || name.contains("rai") -> TranslateLanguage.ITALIAN

            country == "DE" || lang == "deu" || name.contains("dw") || name.contains("deluxe") ||
                    name.contains("curiosity") || name.contains("terra mater") -> TranslateLanguage.GERMAN

            country == "FR" || lang == "fra" || name.contains("euronews") -> TranslateLanguage.FRENCH

            else -> TranslateLanguage.JAPANESE
        }
    }

    /**
     * Releases all cached ML Kit translator instances.
     */
    fun release() {
        for ((_, translator) in translators) {
            try {
                translator.close()
            } catch (e: Exception) {
                Log.w(TAG, "Error closing translator: ${e.message}")
            }
        }
        translators.clear()
    }
}
