# Data Models (JSON serialization safety)
-keep class com.naksh.liteiptv.model.** { *; }

# Keep only native JNI entry points referenced by NextLib; let R8 shrink unused Media3/UI classes
-keepclasseswithmembernames class io.github.anilbeesetti.nextlib.** {
    native <methods>;
}

# sherpa-onnx offline AI captions JNI & Kotlin config classes (mobile flavor)
-keep class com.k2fsa.sherpa.onnx.** { *; }
-dontwarn com.k2fsa.sherpa.onnx.**

# Strip verbose/debug/info logs (including URL/diagnostic traces) in release builds
-assumenosideeffects class android.util.Log {
    public static int v(...);
    public static int d(...);
    public static int i(...);
}

# Don't warn on optional codecs/extensions
-dontwarn androidx.media3.**
-dontwarn org.checkerframework.**
-dontwarn com.google.errorprone.annotations.**
