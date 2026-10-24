package com.naksh.liteiptv.model

data class Channel(
    val id: Int,
    val name: String,
    val category: String,
    val streamUrl: String,
    val logo: String? = null,
    val jioId: Int? = null,
    val tvgId: String? = null,
    val country: String? = null,
    val language: String? = null,
    val target_lang: String? = null,
    val quality: String? = null,
    val source: String? = null,
    val isSubtitled: Boolean = false,
    val backupUrls: List<String> = emptyList(),
    val isHealthy: Boolean = true,
    val stream_preset: String? = null
)
