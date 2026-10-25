package com.naksh.liteiptv.model

import androidx.media3.common.TrackGroup

data class TrackItem(
    val id: String,
    val title: String,
    val trackGroup: TrackGroup?,
    val trackIndex: Int,
    val isSelected: Boolean,
    val language: String? = null,
    val bitrate: Int = 0
)
