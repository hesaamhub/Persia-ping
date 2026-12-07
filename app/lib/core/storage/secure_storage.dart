import 'dart:convert';
import 'dart:math';

import 'package:cryptography/cryptography.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Keystore-backed secure persistence for auth tokens, device ID, and
/// AES-256-GCM encrypted server catalog cache. Wiped completely on logout.
class SecureVault {
  SecureVault({FlutterSecureStorage? storage})
      : _storage = storage ??
            const FlutterSecureStorage(
              aOptions: AndroidOptions(
                encryptedSharedPreferences: true,
                resetOnError: true,
              ),
            );

  final FlutterSecureStorage _storage;
  final AesGcm _aesGcm = AesGcm.with256bits();

  static const _kAccessToken = 'pp_access_token';
  static const _kRefreshToken = 'pp_refresh_token';
  static const _kDeviceId = 'pp_device_id';
  static const _kCacheKey = 'pp_catalog_aes_key';
  static const _kEncryptedCatalog = 'pp_catalog_enc_v1';
  static const _kCatalogEtag = 'pp_catalog_etag';
  static const _kFavorites = 'pp_favorites_v1';

  Future<String?> getAccessToken() => _storage.read(key: _kAccessToken);
  Future<String?> getRefreshToken() => _storage.read(key: _kRefreshToken);

  Future<void> saveTokens({
    required String accessToken,
    required String refreshToken,
  }) async {
    await _storage.write(key: _kAccessToken, value: accessToken);
    await _storage.write(key: _kRefreshToken, value: refreshToken);
  }

  /// Returns a stable per-install pseudonymous device identifier (never IMEI/hardware ID).
  Future<String> getOrCreateDeviceId() async {
    final existing = await _storage.read(key: _kDeviceId);
    if (existing != null && existing.length >= 16) {
      return existing;
    }
    final rng = Random.secure();
    final bytes = List<int>.generate(16, (_) => rng.nextInt(256));
    final generated = base64UrlEncode(bytes).replaceAll('=', '');
    await _storage.write(key: _kDeviceId, value: generated);
    return generated;
  }

  Future<String?> getCatalogEtag() => _storage.read(key: _kCatalogEtag);

  Future<void> saveEncryptedCatalog({
    required String rawJson,
    String? etag,
  }) async {
    final key = await _getOrCreateCatalogKey();
    final nonce = _aesGcm.newNonce();
    final secretBox = await _aesGcm.encrypt(
      utf8.encode(rawJson),
      secretKey: key,
      nonce: nonce,
    );
    final envelope = jsonEncode({
      'n': base64Encode(secretBox.nonce),
      'c': base64Encode(secretBox.cipherText),
      'm': base64Encode(secretBox.mac.bytes),
    });
    await _storage.write(key: _kEncryptedCatalog, value: envelope);
    if (etag != null && etag.isNotEmpty) {
      await _storage.write(key: _kCatalogEtag, value: etag);
    }
  }

  Future<String?> readEncryptedCatalog() async {
    final envelopeStr = await _storage.read(key: _kEncryptedCatalog);
    if (envelopeStr == null || envelopeStr.isEmpty) return null;
    try {
      final key = await _getOrCreateCatalogKey();
      final decoded = jsonDecode(envelopeStr) as Map<String, dynamic>;
      final box = SecretBox(
        base64Decode(decoded['c'] as String),
        nonce: base64Decode(decoded['n'] as String),
        mac: Mac(base64Decode(decoded['m'] as String)),
      );
      final plain = await _aesGcm.decrypt(box, secretKey: key);
      return utf8.decode(plain);
    } catch (_) {
      await _storage.delete(key: _kEncryptedCatalog);
      return null;
    }
  }

  Future<Set<String>> readFavorites() async {
    final raw = await _storage.read(key: _kFavorites);
    if (raw == null || raw.isEmpty) return <String>{};
    try {
      final list = (jsonDecode(raw) as List<dynamic>).map((e) => e.toString());
      return list.toSet();
    } catch (_) {
      return <String>{};
    }
  }

  Future<void> saveFavorites(Set<String> serverIds) async {
    await _storage.write(key: _kFavorites, value: jsonEncode(serverIds.toList()));
  }

  /// Wipes tokens, encrypted server cache, cache key, ETag, and favorites on logout.
  Future<void> clearAllOnLogout() async {
    await _storage.delete(key: _kAccessToken);
    await _storage.delete(key: _kRefreshToken);
    await _storage.delete(key: _kEncryptedCatalog);
    await _storage.delete(key: _kCatalogEtag);
    await _storage.delete(key: _kCacheKey);
    await _storage.delete(key: _kFavorites);
  }

  Future<SecretKey> _getOrCreateCatalogKey() async {
    final existing = await _storage.read(key: _kCacheKey);
    if (existing != null && existing.isNotEmpty) {
      return SecretKey(base64Decode(existing));
    }
    final generated = await _aesGcm.newSecretKey();
    final rawBytes = await generated.extractBytes();
    await _storage.write(key: _kCacheKey, value: base64Encode(rawBytes));
    return generated;
  }
}
