# Media3 ExoPlayer
-keep class androidx.media3.exoplayer.** { *; }
-keep class androidx.media3.exoplayer.hls.** { *; }
-keep class androidx.media3.ui.** { *; }
-keep class androidx.media3.common.** { *; }

# Leanback & UI
-keep class androidx.leanback.** { *; }
-keep class androidx.recyclerview.widget.** { *; }

# Data Models
-keep class com.naksh.liteiptv.model.** { *; }

# NextLib Media3 FFmpeg native decoders
-keep class io.github.anilbeesetti.nextlib.** { *; }

# Don't warn on optional codecs/extensions
-dontwarn androidx.media3.**
-dontwarn org.checkerframework.**
-dontwarn com.google.errorprone.annotations.**
