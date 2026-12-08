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

class _RawApiResponse {
  final int statusCode;
  final Map<String, dynamic> data;
  final Map<String, String> headers;

  const _RawApiResponse({
    required this.statusCode,
    required this.data,
    required this.headers,
  });
}

class _IntegritySnapshot {
  final String? nonce;
  final String? token;
  final RiskSignalsPayload riskSignals;

  const _IntegritySnapshot({
    this.nonce,
    this.token,
    required this.riskSignals,
  });
}

class ApiClient {
  final NativeBridge _nativeBridge;
  final http.Client _fallbackHttp;
  final String _baseUrl;

  String? _serversEtag;
  List<VpnServerNode>? _cachedServers;

  ApiClient({
    NativeBridge? nativeBridge,
    http.Client? httpClient,
    String? baseUrlOverride,
  })  : _nativeBridge = nativeBridge ?? NativeBridge(),
        _fallbackHttp = httpClient ?? http.Client(),
        _baseUrl = (baseUrlOverride ?? AppEnv.normalizedApiBaseUrl).trim();

  bool get isConfigured => _baseUrl.isNotEmpty;

  Future<_RawApiResponse> _requestRaw(
    String method,
    String path, {
    Map<String, dynamic>? body,
    String? accessToken,
    Map<String, String>? extraHeaders,
    bool allow304 = false,
  }) async {
    if (!isConfigured) {
      throw const ApiException(0, 'API_BASE_URL is not configured');
    }
    final url = '$_baseUrl$path';
    final encodedBody = body != null ? jsonEncode(body) : null;
    final headers = <String, String>{
      'Accept': 'application/json',
      if (encodedBody != null) 'Content-Type': 'application/json',
      if (accessToken != null && accessToken.isNotEmpty)
        'Authorization': 'Bearer $accessToken',
      if (extraHeaders != null) ...extraHeaders,
    };

    // Prefer Android native OkHttp client so release builds enforce CA SPKI pinning.
    final nativeResp = await _nativeBridge.httpRequest(
      method: method,
      url: url,
      headers: headers,
      body: encodedBody,
    );

    int statusCode;
    String rawBody;
    Map<String, String> respHeaders = {};
    if (nativeResp != null) {
      statusCode = nativeResp.statusCode;
      rawBody = nativeResp.body;
      respHeaders = nativeResp.headers;
    } else {
      final uri = Uri.parse(url);
      late http.Response resp;
      switch (method.toUpperCase()) {
        case 'POST':
          resp = await _fallbackHttp.post(
            uri,
            headers: headers,
            body: encodedBody,
          );
          break;
        case 'PUT':
          resp = await _fallbackHttp.put(
            uri,
            headers: headers,
            body: encodedBody,
          );
          break;
        case 'DELETE':
          resp = await _fallbackHttp.delete(
            uri,
            headers: headers,
            body: encodedBody,
          );
          break;
        default:
          resp = await _fallbackHttp.get(uri, headers: headers);
      }
      statusCode = resp.statusCode;
      rawBody = resp.body;
      resp.headers.forEach((k, v) {
        respHeaders[k.toLowerCase()] = v;
      });
    }

    if (allow304 && statusCode == 304) {
      return _RawApiResponse(
        statusCode: 304,
        data: const {},
        headers: respHeaders,
      );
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

    return _RawApiResponse(
      statusCode: statusCode,
      data: decoded,
      headers: respHeaders,
    );
  }

  Future<Map<String, dynamic>> _request(
    String method,
    String path, {
    Map<String, dynamic>? body,
    String? accessToken,
    Map<String, String>? extraHeaders,
  }) async {
    final resp = await _requestRaw(
      method,
      path,
      body: body,
      accessToken: accessToken,
      extraHeaders: extraHeaders,
    );
    return resp.data;
  }

  /// GET `/v1/config` -> `AppConfigResponse`
  Future<RemoteAppConfig> fetchRemoteConfig() async {
    try {
      final data = await _request('GET', '/v1/config');
      return RemoteAppConfig.fromJson(data);
    } catch (_) {
      // Safe fail-closed default: Email OTP remains hidden until backend explicitly enables it.
      return const RemoteAppConfig(emailOtpEnabled: false);
    }
  }

  /// GET `/v1/health`
  Future<bool> checkHealth() async {
    try {
      await _request('GET', '/v1/health');
      return true;
    } catch (_) {
      return false;
    }
  }

  /// POST `/v1/attest/nonce` (no request body) -> `AttestNonceResponse`
  Future<AttestNonceResponse?> requestAttestNonce() async {
    try {
      final data = await _request('POST', '/v1/attest/nonce');
      final parsed = AttestNonceResponse.fromJson(data);
      return parsed.nonce.isNotEmpty ? parsed : null;
    } catch (_) {
      return null;
    }
  }

  Future<_IntegritySnapshot> _collectIntegritySnapshot() async {
    final riskSignals = await _nativeBridge.getRiskSignals();
    final nonceResp = await requestAttestNonce();
    final nonce = nonceResp?.nonce;
    String? token;
    if (nonce != null && nonce.isNotEmpty) {
      final integrity = await _nativeBridge.requestIntegrityToken(nonce);
      if (integrity.available &&
          integrity.token != null &&
          integrity.token!.isNotEmpty) {
        token = integrity.token;
      }
    }
    return _IntegritySnapshot(
      nonce: nonce,
      token: token,
      riskSignals: riskSignals,
    );
  }

  /// POST `/v1/auth/google` (`GoogleAuthRequest` -> `AuthTokenResponse`)
  Future<AuthSession> signInWithGoogle({
    required String idToken,
    required String deviceId,
    String? deviceLabel,
    String? fallbackEmail,
    String? fallbackDisplayName,
  }) async {
    final snap = await _collectIntegritySnapshot();
    final resolvedLabel =
        deviceLabel ?? await _nativeBridge.getDeviceLabel();
    final payload = GoogleAuthRequest(
      idToken: idToken,
      deviceId: deviceId,
      deviceLabel: resolvedLabel,
      integrityToken: snap.token,
      integrityNonce: snap.nonce,
      riskSignals: snap.riskSignals,
    );
    final data = await _request(
      'POST',
      '/v1/auth/google',
      body: payload.toJson(),
    );
    return AuthSession.fromJson(
      data,
      fallbackEmail: fallbackEmail ?? '',
      fallbackDisplayName: fallbackDisplayName,
    );
  }

  /// POST `/v1/auth/email/request` (`EmailOtpRequest` -> 202 Accepted)
  Future<EmailOtpRequestResponse> requestEmailOtp({
    required String email,
    required String deviceId,
  }) async {
    final payload = EmailOtpRequest(
      email: email,
      deviceId: deviceId,
    );
    final data = await _request(
      'POST',
      '/v1/auth/email/request',
      body: payload.toJson(),
    );
    return EmailOtpRequestResponse.fromJson(data);
  }

  /// POST `/v1/auth/email/verify` (`EmailOtpVerifyRequest` -> `AuthTokenResponse`)
  Future<AuthSession> verifyEmailOtp({
    required String email,
    required String code,
    required String deviceId,
    String? deviceLabel,
  }) async {
    final snap = await _collectIntegritySnapshot();
    final resolvedLabel =
        deviceLabel ?? await _nativeBridge.getDeviceLabel();
    final payload = EmailOtpVerifyRequest(
      email: email,
      code: code,
      deviceId: deviceId,
      deviceLabel: resolvedLabel,
      integrityToken: snap.token,
      integrityNonce: snap.nonce,
      riskSignals: snap.riskSignals,
    );
    final data = await _request(
      'POST',
      '/v1/auth/email/verify',
      body: payload.toJson(),
    );
    return AuthSession.fromJson(
      data,
      fallbackEmail: email.trim(),
    );
  }

  /// POST `/v1/auth/refresh` (`RefreshTokenRequest` -> `AuthTokenResponse`)
  Future<AuthSession> refreshSession({
    required String refreshToken,
    required String deviceId,
    String fallbackUserId = '',
    String fallbackEmail = '',
    String? fallbackDisplayName,
  }) async {
    final payload = RefreshTokenRequest(
      refreshToken: refreshToken,
      deviceId: deviceId,
    );
    final data = await _request(
      'POST',
      '/v1/auth/refresh',
      body: payload.toJson(),
    );
    return AuthSession.fromJson(
      data,
      fallbackUserId: fallbackUserId,
      fallbackEmail: fallbackEmail,
      fallbackDisplayName: fallbackDisplayName,
    );
  }

  /// POST `/v1/auth/logout` (`LogoutRequest` -> 204 No Content)
  Future<void> logout({
    required String accessToken,
    String? refreshToken,
  }) async {
    final payload = LogoutRequest(refreshToken: refreshToken);
    await _request(
      'POST',
      '/v1/auth/logout',
      accessToken: accessToken,
      body: payload.toJson(),
    );
    clearServerCache();
  }

  /// GET `/v1/me` -> `MeResponse`
  Future<UserEntitlement> fetchEntitlement(String accessToken) async {
    final data = await _request('GET', '/v1/me', accessToken: accessToken);
    final ent = (data['entitlement'] as Map<String, dynamic>?) ?? data;
    return UserEntitlement.fromJson(ent);
  }

  /// POST `/v1/trial/claim` (`TrialClaimRequest` -> 201 Created)
  Future<UserEntitlement> claimFreeTrial({
    required String accessToken,
  }) async {
    final snap = await _collectIntegritySnapshot();
    final payload = TrialClaimRequest(
      integrityToken: snap.token,
      integrityNonce: snap.nonce,
      riskSignals: snap.riskSignals,
    );
    final data = await _request(
      'POST',
      '/v1/trial/claim',
      accessToken: accessToken,
      body: payload.toJson(),
    );
    final ent = (data['entitlement'] as Map<String, dynamic>?) ?? data;
    return UserEntitlement.fromJson(ent);
  }

  /// GET `/v1/plans` -> `list[PlanResponse]`
  Future<List<SubscriptionPlan>> fetchPlans() async {
    final data = await _request('GET', '/v1/plans');
    final list = (data['data'] as List?) ??
        (data['plans'] as List?) ??
        (data['items'] as List?) ??
        const [];
    return list
        .whereType<Map>()
        .map((m) => SubscriptionPlan.fromJson(
              Map<String, dynamic>.from(
                m.map((k, v) => MapEntry(k.toString(), v)),
              ),
            ))
        .toList();
  }

  /// GET `/v1/servers` (supports `If-None-Match` ETag / 304 Not Modified).
  /// Never substitutes fake servers without real proxy credentials.
  Future<List<VpnServerNode>> fetchServers(
    String accessToken, {
    bool forceRefresh = false,
  }) async {
    final extraHeaders = <String, String>{
      if (!forceRefresh &&
          _serversEtag != null &&
          _serversEtag!.isNotEmpty &&
          _cachedServers != null)
        'If-None-Match': _serversEtag!,
    };

    final resp = await _requestRaw(
      'GET',
      '/v1/servers',
      accessToken: accessToken,
      extraHeaders: extraHeaders.isEmpty ? null : extraHeaders,
      allow304: true,
    );

    if (resp.statusCode == 304 && _cachedServers != null) {
      return _cachedServers!;
    }

    final catalog = ServerCatalogResponse.fromJson(
      resp.data,
      etag: resp.headers['etag'],
    );
    _serversEtag = catalog.etag;
    _cachedServers = catalog.servers;
    return catalog.servers;
  }

  void clearServerCache() {
    _serversEtag = null;
    _cachedServers = null;
  }

  /// GET `/v1/devices` -> `list[DeviceResponse]`
  Future<List<UserDevice>> fetchDevices(String accessToken) async {
    final data = await _request('GET', '/v1/devices', accessToken: accessToken);
    final list = (data['data'] as List?) ??
        (data['devices'] as List?) ??
        (data['items'] as List?) ??
        const [];
    return list
        .whereType<Map>()
        .map((m) => UserDevice.fromJson(
              Map<String, dynamic>.from(
                m.map((k, v) => MapEntry(k.toString(), v)),
              ),
            ))
        .toList();
  }

  /// DELETE `/v1/devices/{device_id}` -> 204 No Content
  Future<void> deleteDevice({
    required String accessToken,
    required String deviceId,
  }) async {
    await _request(
      'DELETE',
      '/v1/devices/$deviceId',
      accessToken: accessToken,
    );
  }

  /// POST `/v1/orders` (`CreateOrderRequest` -> `OrderResponse`)
  Future<OrderInfo> createOrder({
    required String accessToken,
    required String planId,
  }) async {
    final payload = CreateOrderRequest(planId: planId);
    final data = await _request(
      'POST',
      '/v1/orders',
      accessToken: accessToken,
      body: payload.toJson(),
    );
    return OrderInfo.fromJson(data);
  }

  /// GET `/v1/orders/{order_id}` -> `OrderResponse`
  Future<OrderInfo> getOrderStatus({
    required String accessToken,
    required String orderId,
  }) async {
    final data = await _request(
      'GET',
      '/v1/orders/$orderId',
      accessToken: accessToken,
    );
    return OrderInfo.fromJson(data);
  }

  Future<String?> createCheckoutUrl({
    required String accessToken,
    required String planId,
  }) async {
    final order = await createOrder(
      accessToken: accessToken,
      planId: planId,
    );
    return order.paymentUrl;
  }
}
