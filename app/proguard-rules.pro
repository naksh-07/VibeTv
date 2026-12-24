# Data Models (JSON serialization safety)
-keep class com.naksh.liteiptv.model.** { *; }

# Keep only native JNI entry points referenced by NextLib; let R8 shrink unused Media3/UI classes
-keepclasseswithmembernames class io.github.anilbeesetti.nextlib.** {
    native <methods>;
}

# Don't warn on optional codecs/extensions
-dontwarn androidx.media3.**
-dontwarn org.checkerframework.**
-dontwarn com.google.errorprone.annotations.**
