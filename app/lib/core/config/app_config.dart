/// Runtime application configuration injected via --dart-define at build time.
///
/// The client communicates exclusively with the first-party backend defined by
/// API_DOMAIN and never embeds upstream service names, URLs, or secrets.
class AppConfig {
  const AppConfig._();

  static const String appNameEn = 'Persia Ping';
  static const String appNameFa = 'پرشیا پینگ';

  static const String apiDomain = String.fromEnvironment(
    'API_DOMAIN',
    defaultValue: 'api.example.com',
  );

  /// Primary and backup SHA-256 SPKI pins injected via --dart-define at release build time.
  /// Must match the `<pin-set>` entries configured in `android/app/src/main/res/xml/network_security_config.xml`.
  static const String spkiPinPrimary = String.fromEnvironment(
    'SPKI_PIN_PRIMARY',
    defaultValue: '',
  );
  static const String spkiPinBackup = String.fromEnvironment(
    'SPKI_PIN_BACKUP',
    defaultValue: '',
  );

  /// Google Cloud project number used for Android Play Integrity attestation tokens.
  static const int playIntegrityCloudProjectNumber = int.fromEnvironment(
    'PLAY_INTEGRITY_CLOUD_PROJECT_NUMBER',
    defaultValue: 0,
  );

  /// Controls visibility of the "No activity logs" security chip.
  /// Must remain true only when the backend enforces zero browsing/connection logs.
  static const bool showNoLogsClaim = bool.fromEnvironment(
    'SHOW_NO_LOGS_CLAIM',
    defaultValue: true,
  );

  static const String supportHandle = '@Echclub_Admin';
  static const String supportUrl = 'https://t.me/Echclub_Admin';
  static const String appVersion = '1.0.0';

  static String get baseApiUrl => 'https://$apiDomain/v1';

  static Uri get speedFileUri => Uri.https(apiDomain, '/v1/speedfile');

  /// Validates that an incoming payment callback URI strictly matches our
  /// registered custom scheme or verified HTTPS App Link domain.
  static bool isValidPaymentReturnUri(Uri uri) {
    if (uri.scheme == 'persiaping' &&
        uri.host == 'payment' &&
        uri.path.startsWith('/return')) {
      return true;
    }
    if (uri.scheme == 'https' &&
        uri.host.toLowerCase() == apiDomain.toLowerCase() &&
        uri.path.startsWith('/payment/return')) {
      return true;
    }
    return false;
  }

  /// Validates that a server-configured Telegram support link uses HTTPS on an
  /// official Telegram domain (`t.me` or `telegram.me`) with a safe handle path.
  static bool isValidTelegramSupportUrl(String? raw) {
    if (raw == null || raw.trim().isEmpty) return false;
    final uri = Uri.tryParse(raw.trim());
    if (uri == null || uri.scheme.toLowerCase() != 'https') return false;
    final host = uri.host.toLowerCase();
    if (host != 't.me' && host != 'telegram.me') return false;
    final path = uri.path.replaceFirst(RegExp(r'^/+'), '').replaceFirst(RegExp(r'/+$'), '');
    if (path.isEmpty) return false;
    return RegExp(r'^[A-Za-z0-9_+/\-]{3,64}$').hasMatch(path);
  }
}
