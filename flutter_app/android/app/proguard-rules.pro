-keep class com.persiaping.app.** { *; }
-keep class com.google.android.play.core.integrity.** { *; }
-keep class io.nekohasekai.libbox.** { *; }
-keep class go.** { *; }
-dontwarn okhttp3.**
-dontwarn okio.**
-dontwarn io.nekohasekai.libbox.**
# Strip android.util.Log calls in release builds: the app must not leak
# server/panel details through device logs.
-assumenosideeffects class android.util.Log
