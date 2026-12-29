-keep class com.persiaping.app.** { *; }
-keep class com.google.android.play.core.integrity.** { *; }
-keep class io.nekohasekai.libbox.** { *; }
-keep class go.** { *; }
-dontwarn okhttp3.**
-dontwarn okio.**
-dontwarn io.nekohasekai.libbox.**
# Strip android.util.Log calls in release builds: the app must not leak
# server/panel details through device logs.
#
# The member signatures are mandatory, not cosmetic. A bare
# `-assumenosideeffects class android.util.Log` applies to *every* member, which lets R8
# discard results of helper methods that legitimately have no logging side effect at all
# (Log.getStackTraceString(Throwable) builds an error string, Log.isLoggable() queries a
# level). Only the emission methods may be assumed side-effect-free, so exactly those are
# listed. verify-release-apk.sh asserts the same list against the shipped dex.
-assumenosideeffects class android.util.Log {
    public static int v(...);
    public static int d(...);
    public static int i(...);
    public static int w(...);
    public static int e(...);
    public static int wtf(...);
    public static int println(...);
}
