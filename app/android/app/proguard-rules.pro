# ==============================================================================
# Persia Ping — Production R8 / ProGuard Hardening Rules (Phase 3)
# ==============================================================================

-optimizationpasses 5
-dontusemixedcaseclassnames
-repackageclasses 'p'
-allowaccessmodification
-keepattributes SourceFile,LineNumberTable,*Annotation*,Signature,InnerClasses,EnclosingMethod
-renamesourcefileattribute SourceFile

# Strip verbose debug logging in release builds so zero tokens/config ever hit logcat
-assumenosideeffects class android.util.Log {
    public static boolean isLoggable(java.lang.String, int);
    public static int v(...);
    public static int d(...);
    public static int i(...);
}

# 1. Flutter Engine & Embedding
-keep class io.flutter.app.** { *; }
-keep class io.flutter.plugin.** { *; }
-keep class io.flutter.util.** { *; }
-keep class io.flutter.view.** { *; }
-keep class io.flutter.** { *; }
-keep class io.flutter.plugins.** { *; }
-dontwarn io.flutter.embedding.**

# 2. sing-box Native Core (libbox.aar) — invoked via JNI & reflection from PersiaPingVpnService
-keep class io.nekohasekai.libbox.** { *; }
-keep interface io.nekohasekai.libbox.** { *; }
-keep class go.** { *; }
-dontwarn io.nekohasekai.libbox.**
-dontwarn go.**

# 3. Persia Ping Android Entry Points & VpnService
-keep class com.persiaping.app.MainActivity { *; }
-keep class com.persiaping.app.PersiaPingVpnService { *; }
-keep class com.persiaping.app.CoreUrlTester { *; }

# 4. Google Play Integrity API & Play Services Auth (Google Sign-In)
-keep class com.google.android.play.core.integrity.** { *; }
-keep class com.google.android.gms.auth.** { *; }
-keep class com.google.android.gms.common.** { *; }
-dontwarn com.google.android.play.core.**
-dontwarn com.google.android.gms.**

# 5. AndroidX Security Crypto (EncryptedSharedPreferences / Tink Keyset)
-keep class androidx.security.crypto.** { *; }
-keep class com.google.crypto.tink.** { *; }
-dontwarn com.google.crypto.tink.**
-dontwarn com.google.errorprone.annotations.**

# 6. AndroidX Browser (Chrome Custom Tabs) & WorkManager
-keep class androidx.browser.customtabs.** { *; }
-keep class androidx.work.** { *; }
-keep class * extends androidx.work.Worker
-keep class * extends androidx.work.ListenableWorker

# 7. Kotlin Coroutines
-keepnames class kotlinx.coroutines.internal.MainDispatcherFactory {}
-keepnames class kotlinx.coroutines.CoroutineExceptionHandler {}
-keepclassmembers class kotlinx.coroutines.** {
    volatile <fields>;
}
-dontwarn kotlinx.coroutines.**
