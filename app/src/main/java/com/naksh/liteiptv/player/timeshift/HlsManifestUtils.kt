package com.naksh.liteiptv.player.timeshift

/**
 * Pure Kotlin helpers for safe HLS manifest and JSON/M3U text parsing.
 */
object HlsManifestUtils {

    data class HttpTextResponse(val finalUrl: String, val body: String)

    /**
     * Strips a leading UTF-8 Byte Order Mark (`\uFEFF`) if present.
     */
    fun stripBom(text: String): String {
        return if (text.startsWith('\uFEFF')) text.substring(1) else text
    }

    /**
     * Extracts a quoted attribute value (e.g. `GROUP-ID="aud"`, `AUDIO="eng"`) while enforcing a
     * strict delimiter boundary (`:`, `,`, space, tab) immediately before [attrName] so prefixed
     * keys like `MYGROUP-ID=` or `SUB-AUDIO=` cannot false-match.
     */
    fun extractQuotedAttr(line: String, attrName: String): String? {
        val needle = "$attrName=\""
        var searchFrom = 0
        while (searchFrom < line.length) {
            val idx = line.indexOf(needle, searchFrom)
            if (idx == -1) return null
            val boundaryOk = idx == 0 || when (line[idx - 1]) {
                ':', ',', ' ', '\t' -> true
                else -> false
            }
            if (boundaryOk) {
                val valueStart = idx + needle.length
                val valueEnd = line.indexOf('"', valueStart)
                return if (valueEnd != -1) line.substring(valueStart, valueEnd) else null
            }
            searchFrom = idx + needle.length
        }
        return null
    }

    /**
     * Strips quotes and control/newline characters from HLS attribute values before interpolating
     * them back into generated local `.m3u8` playlists (prevents playlist tag injection).
     */
    fun sanitizeAttributeValue(value: String): String {
        return value.replace("\r", " ")
            .replace("\n", " ")
            .replace("\"", "")
            .trim()
    }
}
