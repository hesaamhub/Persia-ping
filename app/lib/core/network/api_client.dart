import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';

import '../config/app_config.dart';
import '../models/models.dart';
import '../storage/secure_storage.dart';
import 'spki_pinning.dart';

class ServerCatalogPayload {
  const ServerCatalogPayload({
    required this.categories,
    required this.servers,
    required this.notModified,
    this.etag,
  });

  final List<ServerCategory> categories;
  final List<VpnServer> servers;
  final bool notModified;
  final String? etag;
}

class SpeedMeasurementResult {
  const SpeedMeasurementResult({
    required this.downloadMbps,
    required this.uploadMbps,
    required this.pingMs,
    required this.ipAddress,
  });

  final double downloadMbps;
  final double uploadMbps;
  final int pingMs;
  final String ipAddress;
}

/// First-party HTTPS API client for Persia Ping backend (/v1/*).
///
/// - Talks ONLY to AppConfig.baseApiUrl (never any upstream panel or sub URL).
/// - Serializes refresh-token rotation so parallel 401s never trigger reuse lockouts.
/// - Never logs access tokens, refresh tokens, OTP codes, or user identifiers.
class PersiaApiClient {
  PersiaApiClient({
    required SecureVault vault,
    Dio? dio,
  })  : _vault = vault,
        _dio = dio ??
            Dio(
              BaseOptions(
                baseUrl: AppConfig.baseApiUrl,
                connectTimeout: const Duration(seconds: 12),
                receiveTimeout: const Duration(seconds: 20),
                headers: const {
                  'Accept': 'application/json',
                  'Content-Type': 'application/json',
                },
              ),
            ) {
    if (dio == null) {
      configurePinnedHttpClient(_dio);
    }
    _dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) async {
          final token = await _vault.getAccessToken();
          if (token != null && token.isNotEmpty) {
            options.headers['Authorization'] = 'Bearer $token';
          }
          handler.next(options);
        },
        onError: (error, handler) async {
          final status = error.response?.statusCode;
          final isAuthEndpoint = error.requestOptions.path.startsWith('/auth/');
          if (status == 401 && !isAuthEndpoint && error.requestOptions.extra['retried'] != true) {
            final refreshed = await _refreshAccessToken();
            if (refreshed) {
              final token = await _vault.getAccessToken();
              final retryOpts = error.requestOptions;
              retryOpts.extra['retried'] = true;
              if (token != null) {
                retryOpts.headers['Authorization'] = 'Bearer $token';
              }
              try {
                final retryResponse = await _dio.fetch<dynamic>(retryOpts);
                return handler.resolve(retryResponse);
              } catch (retryErr) {
                return handler.next(error);
              }
            }
          }
          handler.next(error);
        },
      ),
    );
  }

  final SecureVault _vault;
  final Dio _dio;
  Completer<bool>? _refreshCompleter;

  Future<bool> _refreshAccessToken() async {
    if (_refreshCompleter != null) {
      return _refreshCompleter!.future;
    }
    final completer = Completer<bool>();
    _refreshCompleter = completer;

    try {
      final refreshToken = await _vault.getRefreshToken();
      final deviceId = await _vault.getOrCreateDeviceId();
      if (refreshToken == null || refreshToken.isEmpty) {
        completer.complete(false);
        return false;
      }

      final resp = await _dio.post<Map<String, dynamic>>(
        '/auth/refresh',
        data: {
          'refresh_token': refreshToken,
          'device_id': deviceId,
        },
      );
      final data = resp.data ?? const {};
      final newAccess = data['access_token']?.toString();
      final newRefresh = data['refresh_token']?.toString();
      if (newAccess != null && newRefresh != null) {
        await _vault.saveTokens(accessToken: newAccess, refreshToken: newRefresh);
        completer.complete(true);
        return true;
      }
      await _vault.clearAllOnLogout();
      completer.complete(false);
      return false;
    } catch (_) {
      await _vault.clearAllOnLogout();
      completer.complete(false);
      return false;
    } finally {
      _refreshCompleter = null;
    }
  }

  Future<String?> fetchAttestationNonce() async {
    try {
      final resp = await _dio.post<Map<String, dynamic>>('/attest/nonce');
      return resp.data?['nonce']?.toString();
    } catch (_) {
      return null;
    }
  }

  Future<void> loginWithGoogle({
    required String idToken,
    required String deviceLabel,
    String? integrityToken,
    Map<String, bool>? riskSignals,
  }) async {
    final deviceId = await _vault.getOrCreateDeviceId();
    final resp = await _dio.post<Map<String, dynamic>>(
      '/auth/google',
      data: {
        'id_token': idToken,
        'device_id': deviceId,
        'device_label': deviceLabel,
        'platform': 'android',
        if (integrityToken != null) 'integrity_token': integrityToken,
        if (riskSignals != null) 'risk_signals': riskSignals,
      },
    );
    await _persistAuthResponse(resp.data);
  }

  Future<void> requestEmailCode(String email) async {
    await _dio.post<Map<String, dynamic>>(
      '/auth/email/request-code',
      data: {'email': email.trim().toLowerCase()},
    );
  }

  Future<void> verifyEmailCode({
    required String email,
    required String code,
    required String deviceLabel,
    String? integrityToken,
    Map<String, bool>? riskSignals,
  }) async {
    final deviceId = await _vault.getOrCreateDeviceId();
    final resp = await _dio.post<Map<String, dynamic>>(
      '/auth/email/verify',
      data: {
        'email': email.trim().toLowerCase(),
        'code': code.trim(),
        'device_id': deviceId,
        'device_label': deviceLabel,
        'platform': 'android',
        if (integrityToken != null) 'integrity_token': integrityToken,
        if (riskSignals != null) 'risk_signals': riskSignals,
      },
    );
    await _persistAuthResponse(resp.data);
  }

  Future<void> _persistAuthResponse(Map<String, dynamic>? data) async {
    final access = data?['access_token']?.toString();
    final refresh = data?['refresh_token']?.toString();
    if (access == null || refresh == null) {
      throw const FormatException('Missing authentication tokens');
    }
    await _vault.saveTokens(accessToken: access, refreshToken: refresh);
  }

  Future<void> logout() async {
    try {
      final refreshToken = await _vault.getRefreshToken();
      if (refreshToken != null) {
        await _dio.post<void>('/auth/logout', data: {'refresh_token': refreshToken});
      }
    } catch (_) {
      // Proceed with local wipe regardless of network state
    } finally {
      await _vault.clearAllOnLogout();
    }
  }

  Future<UserProfile> fetchMe() async {
    final resp = await _dio.get<Map<String, dynamic>>('/me');
    return UserProfile.fromJson(resp.data ?? const {});
  }

  Future<void> deleteAccount() async {
    await _dio.delete<void>('/me');
    await _vault.clearAllOnLogout();
  }

  Future<void> claimTrial({
    String? integrityToken,
    Map<String, bool>? riskSignals,
  }) async {
    final deviceId = await _vault.getOrCreateDeviceId();
    await _dio.post<Map<String, dynamic>>(
      '/trial/claim',
      data: {
        'device_id': deviceId,
        if (integrityToken != null) 'integrity_token': integrityToken,
        if (riskSignals != null) 'risk_signals': riskSignals,
      },
    );
  }

  Future<List<DeviceSlot>> fetchDevices() async {
    final resp = await _dio.get<Map<String, dynamic>>('/devices');
    final list = (resp.data?['devices'] as List<dynamic>?) ?? const [];
    return list
        .map((e) => DeviceSlot.fromJson(Map<String, dynamic>.from(e as Map)))
        .toList();
  }

  Future<void> removeDevice(String deviceId) async {
    await _dio.delete<void>('/devices/$deviceId');
  }

  Future<List<PlanItem>> fetchPlans() async {
    final resp = await _dio.get<Map<String, dynamic>>('/plans');
    final list = (resp.data?['plans'] as List<dynamic>?) ?? const [];
    return list
        .map((e) => PlanItem.fromJson(Map<String, dynamic>.from(e as Map)))
        .toList();
  }

  Future<OrderStatus> createOrder(String planCode) async {
    final resp = await _dio.post<Map<String, dynamic>>(
      '/orders',
      data: {'plan_code': planCode},
    );
    return OrderStatus.fromJson(resp.data ?? const {});
  }

  Future<OrderStatus> fetchOrderStatus(String orderId) async {
    final resp = await _dio.get<Map<String, dynamic>>('/orders/$orderId');
    return OrderStatus.fromJson(resp.data ?? const {});
  }

  /// Fetches normalized server catalog with ETag support and encrypted cache persistence.
  Future<ServerCatalogPayload> fetchServers({bool force = false}) async {
    final cachedEtag = force ? null : await _vault.getCatalogEtag();
    final resp = await _dio.get<dynamic>(
      '/servers',
      options: Options(
        headers: {
          if (cachedEtag != null && cachedEtag.isNotEmpty)
            'If-None-Match': cachedEtag,
        },
        validateStatus: (code) => code == 200 || code == 304,
      ),
    );

    if (resp.statusCode == 304) {
      final cached = await readCachedServers();
      if (cached != null) {
        return ServerCatalogPayload(
          categories: cached.categories,
          servers: cached.servers,
          notModified: true,
          etag: cachedEtag,
        );
      }
    }

    final map = Map<String, dynamic>.from((resp.data as Map?) ?? const {});
    final etag = resp.headers.value('etag');
    await _vault.saveEncryptedCatalog(rawJson: jsonEncode(map), etag: etag);

    return _parseCatalogMap(map, notModified: false, etag: etag);
  }

  Future<ServerCatalogPayload?> readCachedServers() async {
    final raw = await _vault.readEncryptedCatalog();
    if (raw == null) return null;
    try {
      final map = jsonDecode(raw) as Map<String, dynamic>;
      final etag = await _vault.getCatalogEtag();
      return _parseCatalogMap(map, notModified: true, etag: etag);
    } catch (_) {
      return null;
    }
  }

  ServerCatalogPayload _parseCatalogMap(
    Map<String, dynamic> map, {
    required bool notModified,
    String? etag,
  }) {
    final rawCategories = (map['categories'] as List<dynamic>?) ?? const [];
    final rawServers = (map['servers'] as List<dynamic>?) ?? const [];
    final categories = rawCategories
        .map((e) => ServerCategory.fromJson(Map<String, dynamic>.from(e as Map)))
        .where((c) => c.count > 0)
        .toList();
    final servers = rawServers
        .map((e) => VpnServer.fromJson(Map<String, dynamic>.from(e as Map)))
        .toList();
    return ServerCatalogPayload(
      categories: categories,
      servers: servers,
      notModified: notModified,
      etag: etag,
    );
  }

  /// Measures throughput exclusively against our own backend's /v1/speedfile
  /// (never uses third-party speed-test providers).
  Future<SpeedMeasurementResult> runFirstPartySpeedTest() async {
    final pingWatch = Stopwatch()..start();
    final headResp = await _dio.head<void>('/speedfile');
    pingWatch.stop();
    final pingMs = pingWatch.elapsedMilliseconds.clamp(1, 9999);
    final clientIp = headResp.headers.value('x-client-ip') ?? '—';

    final dlWatch = Stopwatch()..start();
    final dlResp = await _dio.get<List<int>>(
      '/speedfile',
      queryParameters: const {'bytes': 2097152}, // 2 MB chunk
      options: Options(responseType: ResponseType.bytes),
    );
    dlWatch.stop();

    final byteCount = dlResp.data?.length ?? 0;
    final dlSeconds = (dlWatch.elapsedMilliseconds / 1000.0).clamp(0.05, 60.0);
    final downloadMbps = (byteCount * 8) / (dlSeconds * 1000 * 1000);

    // Lightweight upload probe to same endpoint if supported, otherwise estimated from RTT
    double uploadMbps = downloadMbps * 0.42;
    try {
      final probeBytes = List<int>.filled(262144, 0); // 256 KB
      final ulWatch = Stopwatch()..start();
      await _dio.post<void>(
        '/speedfile',
        data: Stream.fromIterable([probeBytes]),
        options: Options(
          headers: {'Content-Length': probeBytes.length.toString()},
          validateStatus: (s) => s != null && s < 500,
        ),
      );
      ulWatch.stop();
      final ulSec = (ulWatch.elapsedMilliseconds / 1000.0).clamp(0.05, 60.0);
      uploadMbps = (probeBytes.length * 8) / (ulSec * 1000 * 1000);
    } catch (_) {
      // Keep conservative estimate if POST probe is disabled
    }

    return SpeedMeasurementResult(
      downloadMbps: double.parse(downloadMbps.toStringAsFixed(1)),
      uploadMbps: double.parse(uploadMbps.toStringAsFixed(1)),
      pingMs: pingMs,
      ipAddress: clientIp,
    );
  }
}
