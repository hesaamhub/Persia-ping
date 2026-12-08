import 'dart:math';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'models.dart';

class AuthStorage {
  static const _kAccessToken = 'pp_access_token';
  static const _kRefreshToken = 'pp_refresh_token';
  static const _kUserId = 'pp_user_id';
  static const _kEmail = 'pp_email';
  static const _kDisplayName = 'pp_display_name';
  static const _kDeviceId = 'pp_device_id';
  static const _kOnboardingSeen = 'pp_onboarding_seen';
  static const _kLangFa = 'pp_lang_fa';
  static const _kDarkMode = 'pp_dark_mode';

  final FlutterSecureStorage _secure = const FlutterSecureStorage(
    aOptions: AndroidOptions(encryptedSharedPreferences: true),
  );

  Future<void> saveSession(AuthSession session) async {
    await _secure.write(key: _kAccessToken, value: session.accessToken);
    await _secure.write(key: _kRefreshToken, value: session.refreshToken);
    await _secure.write(key: _kUserId, value: session.userId);
    await _secure.write(key: _kEmail, value: session.email);
    if (session.displayName != null) {
      await _secure.write(key: _kDisplayName, value: session.displayName);
    }
  }

  Future<AuthSession?> readSession() async {
    final access = await _secure.read(key: _kAccessToken);
    final refresh = await _secure.read(key: _kRefreshToken);
    final userId = await _secure.read(key: _kUserId);
    final email = await _secure.read(key: _kEmail);
    final displayName = await _secure.read(key: _kDisplayName);
    if (access == null || access.isEmpty) return null;
    return AuthSession(
      accessToken: access,
      refreshToken: refresh ?? '',
      userId: userId ?? '',
      email: email ?? '',
      displayName: displayName,
    );
  }

  Future<void> clearSession() async {
    await _secure.delete(key: _kAccessToken);
    await _secure.delete(key: _kRefreshToken);
    await _secure.delete(key: _kUserId);
    await _secure.delete(key: _kEmail);
    await _secure.delete(key: _kDisplayName);
  }

  Future<String> getOrCreateDeviceId() async {
    final existing = await _secure.read(key: _kDeviceId);
    if (existing != null && existing.isNotEmpty) return existing;
    final rand = Random.secure();
    final bytes = List<int>.generate(16, (_) => rand.nextInt(256));
    final hex = bytes.map((b) => b.toRadixString(16).padLeft(2, '0')).join();
    final id = 'and-$hex';
    await _secure.write(key: _kDeviceId, value: id);
    return id;
  }

  Future<bool> hasSeenOnboarding() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getBool(_kOnboardingSeen) ?? false;
  }

  Future<void> setOnboardingSeen() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_kOnboardingSeen, true);
  }

  Future<bool> readIsPersian() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getBool(_kLangFa) ?? true;
  }

  Future<void> saveIsPersian(bool fa) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_kLangFa, fa);
  }

  Future<bool> readIsDark() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getBool(_kDarkMode) ?? false;
  }

  Future<void> saveIsDark(bool dark) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_kDarkMode, dark);
  }
}
