/// Compile-time environment configuration passed via `--dart-define`.
/// Never hardcode API base URLs or OAuth client IDs in Dart source code.
class AppEnv {
  AppEnv._();

  static const String apiBaseUrl = String.fromEnvironment('API_BASE_URL');

  static const String googleWebClientId =
      String.fromEnvironment('GOOGLE_WEB_CLIENT_ID');

  static bool get isApiConfigured => apiBaseUrl.trim().isNotEmpty;

  static String get normalizedApiBaseUrl {
    final trimmed = apiBaseUrl.trim();
    if (trimmed.endsWith('/')) {
      return trimmed.substring(0, trimmed.length - 1);
    }
    return trimmed;
  }
}
