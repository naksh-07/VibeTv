package com.naksh.liteiptv.model

import androidx.media3.common.TrackGroup

data class TrackItem(
    val id: String,
    val title: String,
    val trackGroup: TrackGroup?,
    val trackIndex: Int,
    val isSelected: Boolean
)
