package com.naksh.liteiptv.mobile.captions

import android.content.Context

enum class CaptionMode(val id: String, val label: String, val shortLabel: String) {
    FAST("fast", "Live Fast (Zipformer · ~250ms)", "Fast"),
    ACCENTS("accents", "Best Accents (Parakeet TDT v2)", "Accents");

    companion object {
        fun fromId(id: String?): CaptionMode =
            entries.firstOrNull { it.id == id } ?: FAST
    }
}

object CaptionPrefs {
    private const val PREFS = "vibetv_captions"
    private const val KEY_ENABLED = "ai_captions_enabled"
    private const val KEY_MODE = "ai_captions_mode"

    fun isEnabled(context: Context): Boolean =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(KEY_ENABLED, false)

    fun setEnabled(context: Context, enabled: Boolean) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().putBoolean(KEY_ENABLED, enabled).apply()
    }

    fun getMode(context: Context): CaptionMode {
        val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_MODE, null)
        return CaptionMode.fromId(raw)
    }

    fun setMode(context: Context, mode: CaptionMode) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().putString(KEY_MODE, mode.id).apply()
    }
}
