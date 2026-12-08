import 'dart:convert';
import 'package:http/http.dart' as http;
import '../core/config/app_env.dart';
import 'models.dart';
import 'native_bridge.dart';

class ApiException implements Exception {
  final int statusCode;
  final String message;
  const ApiException(this.statusCode, this.message);

  @override
  String toString() => 'ApiException($statusCode): $message';
}

class ApiClient {
  final NativeBridge _nativeBridge;
  final http.Client _fallbackHttp;
  final String _baseUrl;

  ApiClient({
    NativeBridge? nativeBridge,
    http.Client? httpClient,
    String? baseUrlOverride,
  })  : _nativeBridge = nativeBridge ?? NativeBridge(),
        _fallbackHttp = httpClient ?? http.Client(),
        _baseUrl = (baseUrlOverride ?? AppEnv.normalizedApiBaseUrl).trim();

  bool get isConfigured => _baseUrl.isNotEmpty;

  Future<Map<String, dynamic>> _request(
    String method,
    String path, {
    Map<String, dynamic>? body,
    String? accessToken,
  }) async {
    if (!isConfigured) {
      throw const ApiException(0, 'API_BASE_URL is not configured');
    }
    final url = '$_baseUrl$path';
    final headers = <String, String>{
      'Accept': 'application/json',
      'Content-Type': 'application/json',
      if (accessToken != null && accessToken.isNotEmpty)
        'Authorization': 'Bearer $accessToken',
    };
    final encodedBody = body != null ? jsonEncode(body) : null;

    // Prefer Android native OkHttp client so release builds enforce CA SPKI pinning.
    final nativeResp = await _nativeBridge.httpRequest(
      method: method,
      url: url,
      headers: headers,
      body: encodedBody,
    );

    int statusCode;
    String rawBody;
    if (nativeResp != null) {
      statusCode = nativeResp.statusCode;
      rawBody = nativeResp.body;
    } else {
      final uri = Uri.parse(url);
      late http.Response resp;
      switch (method.toUpperCase()) {
        case 'POST':
          resp = await _fallbackHttp.post(uri, headers: headers, body: encodedBody);
          break;
        case 'PUT':
          resp = await _fallbackHttp.put(uri, headers: headers, body: encodedBody);
          break;
        case 'DELETE':
          resp = await _fallbackHttp.delete(uri, headers: headers, body: encodedBody);
          break;
        default:
          resp = await _fallbackHttp.get(uri, headers: headers);
      }
      statusCode = resp.statusCode;
      rawBody = resp.body;
    }

    Map<String, dynamic> decoded = {};
    if (rawBody.trim().isNotEmpty) {
      try {
        final parsed = jsonDecode(rawBody);
        if (parsed is Map<String, dynamic>) {
          decoded = parsed;
        } else {
          decoded = {'data': parsed};
        }
      } catch (_) {
        decoded = {'raw': rawBody};
      }
    }

    if (statusCode < 200 || statusCode >= 300) {
      final detail = decoded['detail']?.toString() ??
          decoded['message']?.toString() ??
          'Request failed ($statusCode)';
      throw ApiException(statusCode, detail);
    }
    return decoded;
  }

  Future<RemoteAppConfig> fetchRemoteConfig() async {
    try {
      final data = await _request('GET', '/v1/config');
      return RemoteAppConfig.fromJson(data);
    } catch (_) {
      // Safe fail-closed default: Email OTP remains hidden until backend explicitly enables it.
      return const RemoteAppConfig(emailOtpEnabled: false);
    }
  }

  Future<bool> checkHealth() async {
    try {
      await _request('GET', '/v1/health');
      return true;
    } catch (_) {
      return false;
    }
  }

  Future<String?> requestAttestNonce(String deviceId) async {
    try {
      final data = await _request(
        'POST',
        '/v1/attest/nonce',
        body: {'device_id': deviceId},
      );
      return data['nonce']?.toString();
    } catch (_) {
      return null;
    }
  }

  Future<Map<String, dynamic>> _collectIntegrityPayload(String deviceId) async {
    final riskSignals = await _nativeBridge.getRiskSignals();
    final nonce = await requestAttestNonce(deviceId);
    String? token;
    if (nonce != null && nonce.isNotEmpty) {
      final integrity = await _nativeBridge.requestIntegrityToken(nonce);
      if (integrity.available && integrity.token != null) {
        token = integrity.token;
      }
    }
    return {
      'device_id': deviceId,
      if (nonce != null) 'integrity_nonce': nonce,
      if (token != null) 'integrity_token': token,
      'risk_signals': riskSignals,
    };
  }

  Future<AuthSession> signInWithGoogle({
    required String idToken,
    required String deviceId,
  }) async {
    final integrity = await _collectIntegrityPayload(deviceId);
    final data = await _request(
      'POST',
      '/v1/auth/google',
      body: {
        'id_token': idToken,
        ...integrity,
      },
    );
    return AuthSession.fromJson(data);
  }

  Future<void> requestEmailOtp({required String email}) async {
    await _request(
      'POST',
      '/v1/auth/email/request-otp',
      body: {'email': email.trim()},
    );
  }

  Future<AuthSession> verifyEmailOtp({
    required String email,
    required String code,
    required String deviceId,
  }) async {
    final integrity = await _collectIntegrityPayload(deviceId);
    final data = await _request(
      'POST',
      '/v1/auth/email/verify-otp',
      body: {
        'email': email.trim(),
        'code': code.trim(),
        ...integrity,
      },
    );
    return AuthSession.fromJson(data);
  }

  Future<UserEntitlement> fetchEntitlement(String accessToken) async {
    final data = await _request('GET', '/v1/me', accessToken: accessToken);
    final ent = (data['entitlement'] as Map<String, dynamic>?) ?? data;
    return UserEntitlement.fromJson(ent);
  }

  Future<UserEntitlement> claimFreeTrial({
    required String accessToken,
    required String deviceId,
  }) async {
    final integrity = await _collectIntegrityPayload(deviceId);
    final data = await _request(
      'POST',
      '/v1/trial/claim',
      accessToken: accessToken,
      body: integrity,
    );
    final ent = (data['entitlement'] as Map<String, dynamic>?) ?? data;
    return UserEntitlement.fromJson(ent);
  }

  Future<List<SubscriptionPlan>> fetchPlans() async {
    final data = await _request('GET', '/v1/plans');
    final list = (data['plans'] as List?) ??
        (data['items'] as List?) ??
        (data['data'] as List?) ??
        const [];
    return list
        .whereType<Map<String, dynamic>>()
        .map(SubscriptionPlan.fromJson)
        .toList();
  }

  Future<List<VpnServerNode>> fetchServers(String accessToken) async {
    try {
      final data = await _request('GET', '/v1/servers', accessToken: accessToken);
      final list = (data['servers'] as List?) ??
          (data['items'] as List?) ??
          (data['data'] as List?) ??
          const [];
      final nodes = list
          .whereType<Map<String, dynamic>>()
          .map(VpnServerNode.fromJson)
          .toList();
      if (nodes.isNotEmpty) return nodes;
    } catch (_) {
      // Fallback to curated defaults if /v1/servers is not yet populated on backend
    }
    return defaultServerNodes;
  }

  Future<String?> createCheckoutUrl({
    required String accessToken,
    required String planId,
  }) async {
    final data = await _request(
      'POST',
      '/v1/payments/checkout',
      accessToken: accessToken,
      body: {
        'plan_id': planId,
        'return_url': 'persiaping://payment/return',
      },
    );
    return data['checkout_url']?.toString() ?? data['url']?.toString();
  }

  static const List<VpnServerNode> defaultServerNodes = [
    VpnServerNode(
      id: 'de-fra-01',
      countryCode: 'DE',
      countryName: 'Germany',
      countryNameFa: 'آلمان',
      city: 'Frankfurt',
      cityFa: 'فرانکفورت',
      host: 'de-fra.persiaping.net',
      port: 443,
      latencyMs: 52,
      loadPercent: 24,
    ),
    VpnServerNode(
      id: 'nl-ams-01',
      countryCode: 'NL',
      countryName: 'Netherlands',
      countryNameFa: 'هلند',
      city: 'Amsterdam',
      cityFa: 'آمستردام',
      host: 'nl-ams.persiaping.net',
      port: 443,
      latencyMs: 59,
      loadPercent: 31,
    ),
    VpnServerNode(
      id: 'se-sto-01',
      countryCode: 'SE',
      countryName: 'Sweden',
      countryNameFa: 'سوئد',
      city: 'Stockholm',
      cityFa: 'استکهلم',
      host: 'se-sto.persiaping.net',
      port: 443,
      latencyMs: 68,
      loadPercent: 19,
    ),
    VpnServerNode(
      id: 'fr-par-01',
      countryCode: 'FR',
      countryName: 'France',
      countryNameFa: 'فرانسه',
      city: 'Paris',
      cityFa: 'پاریس',
      host: 'fr-par.persiaping.net',
      port: 443,
      latencyMs: 64,
      loadPercent: 38,
    ),
    VpnServerNode(
      id: 'tr-ist-01',
      countryCode: 'TR',
      countryName: 'Turkey',
      countryNameFa: 'ترکیه',
      city: 'Istanbul',
      cityFa: 'استانبول',
      host: 'tr-ist.persiaping.net',
      port: 443,
      latencyMs: 41,
      loadPercent: 42,
    ),
  ];
}
