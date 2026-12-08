import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:persia_ping/data/api_client.dart';
import 'package:persia_ping/data/models.dart';
import 'package:persia_ping/data/native_bridge.dart';

/// Exact field sets mirrored from `backend/app/schemas/api.py` (`extra="forbid"`).
class BackendSchemaFields {
  static const Set<String> riskSignals = {
    'is_rooted',
    'is_emulator',
    'is_debugger_attached',
    'is_hooking_detected',
  };

  static const Set<String> googleAuthRequest = {
    'id_token',
    'device_id',
    'device_label',
    'integrity_token',
    'integrity_nonce',
    'risk_signals',
  };

  static const Set<String> googleAuthRequired = {
    'id_token',
    'device_id',
  };

  static const Set<String> emailOtpRequest = {
    'email',
    'device_id',
  };

  static const Set<String> emailOtpVerifyRequest = {
    'email',
    'code',
    'device_id',
    'device_label',
    'integrity_token',
    'integrity_nonce',
    'risk_signals',
  };

  static const Set<String> emailOtpVerifyRequired = {
    'email',
    'code',
    'device_id',
  };

  static const Set<String> refreshTokenRequest = {
    'refresh_token',
    'device_id',
  };

  static const Set<String> logoutRequest = {
    'refresh_token',
  };

  static const Set<String> trialClaimRequest = {
    'integrity_token',
    'integrity_nonce',
    'risk_signals',
  };

  static const Set<String> createOrderRequest = {
    'plan_id',
  };
}

class _ContractNativeBridge extends NativeBridge {
  final RiskSignalsPayload signals;
  final String label;
  final NativeIntegrityResult integrity;

  _ContractNativeBridge({
    this.signals = const RiskSignalsPayload(
      isRooted: false,
      isEmulator: false,
      isDebuggerAttached: false,
      isHookingDetected: false,
    ),
    this.label = 'Samsung SM-S918B',
    this.integrity = const NativeIntegrityResult(
      available: true,
      token: 'play-integrity-jws-token-value',
      reason: 'ok',
    ),
  });

  @override
  Future<NativeHttpResponse?> httpRequest({
    required String method,
    required String url,
    required Map<String, String> headers,
    String? body,
  }) async =>
      null; // Route through MockClient in tests so we inspect exact wire requests.

  @override
  Future<RiskSignalsPayload> getRiskSignals() async => signals;

  @override
  Future<String> getDeviceLabel() async => label;

  @override
  Future<NativeIntegrityResult> requestIntegrityToken(String nonce) async =>
      integrity;
}

class _CapturedCall {
  final String method;
  final String path;
  final Map<String, String> headers;
  final String rawBody;

  const _CapturedCall({
    required this.method,
    required this.path,
    required this.headers,
    required this.rawBody,
  });

  Map<String, dynamic> get jsonBody =>
      rawBody.isEmpty ? const {} : jsonDecode(rawBody) as Map<String, dynamic>;
}

void _assertSchemaCompliance(
  Map<String, dynamic> payload, {
  required Set<String> allowedKeys,
  Set<String> requiredKeys = const {},
}) {
  final keys = payload.keys.toSet();
  final forbiddenExtras = keys.difference(allowedKeys);
  expect(
    forbiddenExtras,
    isEmpty,
    reason: 'Payload contains extra_forbidden keys: $forbiddenExtras',
  );
  for (final req in requiredKeys) {
    expect(
      payload.containsKey(req),
      isTrue,
      reason: 'Payload is missing required key: $req',
    );
  }
  if (payload.containsKey('risk_signals')) {
    final rs = payload['risk_signals'] as Map<String, dynamic>;
    expect(rs.keys.toSet(), equals(BackendSchemaFields.riskSignals));
    for (final v in rs.values) {
      expect(v, isA<bool>());
    }
  }
}

void main() {
  group('DTO serialization strictly matches backend Pydantic schemas', () {
    test('RiskSignalsPayload strips legacy Android keys and emits only 4 booleans', () {
      final parsed = RiskSignalsPayload.fromMap({
        'is_rooted': true,
        'is_emulator': false,
        'is_debugger_attached': true,
        'is_hooking_detected': false,
        // Legacy extra keys that previously triggered HTTP 422 extra_forbidden:
        'rooted': true,
        'emulator': true,
        'adb_enabled': true,
        'debug_build': true,
        'sdk_int': 35,
        'manufacturer': 'Google',
        'model': 'Pixel 9',
        'platform': 'non_android',
      });
      final json = jsonDecode(jsonEncode(parsed.toJson())) as Map<String, dynamic>;
      expect(json.keys.toSet(), equals(BackendSchemaFields.riskSignals));
      expect(json['is_rooted'], isTrue);
      expect(json['is_emulator'], isFalse);
      expect(json['is_debugger_attached'], isTrue);
      expect(json['is_hooking_detected'], isFalse);
    });

    test('GoogleAuthRequest serializes only GoogleAuthRequest fields', () {
      const req = GoogleAuthRequest(
        idToken: 'eyJhbGciOiJSUzI1NiIsImtpZCI6IjEyMzQ1NiJ9.valid_google_token',
        deviceId: 'and-0123456789abcdef0123456789abcdef',
        deviceLabel: 'Pixel 9 Pro',
        integrityToken: 'integrity-token-xyz',
        integrityNonce: 'nonce-12345',
        riskSignals: RiskSignalsPayload(isRooted: false, isEmulator: false),
      );
      final json = jsonDecode(jsonEncode(req.toJson())) as Map<String, dynamic>;
      _assertSchemaCompliance(
        json,
        allowedKeys: BackendSchemaFields.googleAuthRequest,
        requiredKeys: BackendSchemaFields.googleAuthRequired,
      );
      expect((json['id_token'] as String).length, greaterThanOrEqualTo(20));
      expect((json['device_id'] as String).length, greaterThanOrEqualTo(8));
      expect((json['device_label'] as String).length, inInclusiveRange(1, 100));
    });

    test('EmailOtpRequest serializes email and device_id', () {
      const req = EmailOtpRequest(
        email: 'user@example.com',
        deviceId: 'and-0123456789abcdef0123456789abcdef',
      );
      final json = jsonDecode(jsonEncode(req.toJson())) as Map<String, dynamic>;
      _assertSchemaCompliance(
        json,
        allowedKeys: BackendSchemaFields.emailOtpRequest,
        requiredKeys: BackendSchemaFields.emailOtpRequest,
      );
    });

    test('EmailOtpVerifyRequest serializes only EmailOtpVerifyRequest fields', () {
      const req = EmailOtpVerifyRequest(
        email: 'user@example.com',
        code: '123456',
        deviceId: 'and-0123456789abcdef0123456789abcdef',
        deviceLabel: 'Pixel 9 Pro',
        integrityToken: 'integrity-token-xyz',
        integrityNonce: 'nonce-12345',
      );
      final json = jsonDecode(jsonEncode(req.toJson())) as Map<String, dynamic>;
      _assertSchemaCompliance(
        json,
        allowedKeys: BackendSchemaFields.emailOtpVerifyRequest,
        requiredKeys: BackendSchemaFields.emailOtpVerifyRequired,
      );
      expect(RegExp(r'^\d{6}$').hasMatch(json['code'] as String), isTrue);
    });

    test('RefreshTokenRequest serializes refresh_token and device_id', () {
      const req = RefreshTokenRequest(
        refreshToken: 'refresh_token_at_least_twenty_characters_long',
        deviceId: 'and-0123456789abcdef0123456789abcdef',
      );
      final json = jsonDecode(jsonEncode(req.toJson())) as Map<String, dynamic>;
      _assertSchemaCompliance(
        json,
        allowedKeys: BackendSchemaFields.refreshTokenRequest,
        requiredKeys: BackendSchemaFields.refreshTokenRequest,
      );
    });

    test('LogoutRequest serializes only optional refresh_token', () {
      const withToken = LogoutRequest(refreshToken: 'rt_12345678901234567890');
      final jsonWith =
          jsonDecode(jsonEncode(withToken.toJson())) as Map<String, dynamic>;
      _assertSchemaCompliance(
        jsonWith,
        allowedKeys: BackendSchemaFields.logoutRequest,
      );
      expect(jsonWith['refresh_token'], 'rt_12345678901234567890');

      const empty = LogoutRequest();
      final jsonEmpty =
          jsonDecode(jsonEncode(empty.toJson())) as Map<String, dynamic>;
      _assertSchemaCompliance(
        jsonEmpty,
        allowedKeys: BackendSchemaFields.logoutRequest,
      );
      expect(jsonEmpty, isEmpty);
    });

    test('TrialClaimRequest excludes device_id and sends only allowed fields', () {
      const req = TrialClaimRequest(
        integrityToken: 'integrity-token-xyz',
        integrityNonce: 'nonce-12345',
        riskSignals: RiskSignalsPayload(),
      );
      final json = jsonDecode(jsonEncode(req.toJson())) as Map<String, dynamic>;
      _assertSchemaCompliance(
        json,
        allowedKeys: BackendSchemaFields.trialClaimRequest,
      );
      expect(json.containsKey('device_id'), isFalse);
    });

    test('CreateOrderRequest sends only plan_id (no return_url)', () {
      const req = CreateOrderRequest(planId: 'monthly_1u');
      final json = jsonDecode(jsonEncode(req.toJson())) as Map<String, dynamic>;
      _assertSchemaCompliance(
        json,
        allowedKeys: BackendSchemaFields.createOrderRequest,
        requiredKeys: BackendSchemaFields.createOrderRequest,
      );
      expect(json.containsKey('return_url'), isFalse);
    });
  });

  group('ApiClient end-to-end wire contract for every endpoint', () {
    late List<_CapturedCall> calls;
    late ApiClient api;

    setUp(() {
      calls = [];
      final mockHttp = MockClient((http.Request req) async {
        final lowerHeaders = <String, String>{};
        req.headers.forEach((k, v) => lowerHeaders[k.toLowerCase()] = v);
        calls.add(
          _CapturedCall(
            method: req.method,
            path: req.url.path,
            headers: lowerHeaders,
            rawBody: req.body,
          ),
        );

        switch ('${req.method} ${req.url.path}') {
          case 'POST /v1/attest/nonce':
            return http.Response(
              jsonEncode({'nonce': 'srv-nonce-abc', 'expires_in_seconds': 300}),
              200,
              headers: {'content-type': 'application/json'},
            );
          case 'POST /v1/auth/google':
          case 'POST /v1/auth/email/verify':
          case 'POST /v1/auth/refresh':
            return http.Response(
              jsonEncode({
                'access_token': 'jwt_access_token_value',
                'refresh_token': 'refresh_token_0123456789abcdef',
                'token_type': 'bearer',
                'expires_in_seconds': 900,
              }),
              200,
              headers: {'content-type': 'application/json'},
            );
          case 'POST /v1/auth/email/request':
            return http.Response(
              jsonEncode({
                'sent': true,
                'expires_in_seconds': 600,
                'resend_cooldown_seconds': 60,
              }),
              202,
              headers: {'content-type': 'application/json'},
            );
          case 'POST /v1/auth/logout':
            return http.Response('', 204);
          case 'POST /v1/trial/claim':
            return http.Response(
              jsonEncode({
                'claimed': true,
                'kind': 'trial',
                'expires_at': '2026-12-11T12:00:00+00:00',
                'data_limit_bytes': 3221225472,
                'max_devices': 1,
                'has_gaming': false,
              }),
              201,
              headers: {'content-type': 'application/json'},
            );
          case 'POST /v1/orders':
          case 'GET /v1/orders/ord-123':
            return http.Response(
              jsonEncode({
                'id': 'ord-123',
                'order_code': 'PP-1700000000-ABCD1234',
                'plan_id': 'plan-pro-1m',
                'amount_toman': 189000,
                'amount_rial': 1890000,
                'currency': 'IRR',
                'status': 'pending',
                'payment_url': 'https://tetrapay.online/pay/tok_123',
                'expires_at': '2026-12-08T17:30:00+00:00',
                'paid_at': null,
              }),
              req.method == 'POST' ? 201 : 200,
              headers: {'content-type': 'application/json'},
            );
          case 'GET /v1/devices':
            return http.Response(
              jsonEncode([
                {
                  'id': 'dev-uuid-1',
                  'device_label': 'Samsung SM-S918B',
                  'platform': 'android',
                  'slot_index': 1,
                  'is_current': true,
                  'last_seen_at': '2026-12-08T16:00:00+00:00',
                },
              ]),
              200,
              headers: {'content-type': 'application/json'},
            );
          case 'DELETE /v1/devices/dev-uuid-2':
            return http.Response('', 204);
          case 'GET /v1/servers':
            if (lowerHeaders['if-none-match'] == 'W/"etag-v1"') {
              return http.Response('', 304, headers: {'etag': 'W/"etag-v1"'});
            }
            return http.Response(
              jsonEncode({
                'stale': false,
                'updated_at': '2026-12-08T16:00:00+00:00',
                'categories': [
                  {
                    'slug': 'all',
                    'name_fa': 'همه',
                    'name_en': 'All',
                    'subtitle_fa': null,
                    'subtitle_en': null,
                    'count': 1,
                  },
                ],
                'countries': [
                  {
                    'country_code': 'DE',
                    'country_en': 'Germany',
                    'country_fa': 'آلمان',
                    'flag': '🇩🇪',
                    'icon_type': 'flag',
                    'subtitle_fa': null,
                    'subtitle_en': null,
                    'server_count': 1,
                  },
                ],
                'servers': [
                  {
                    'id': 'srv_abcdef1234567890',
                    'label_en': 'Frankfurt 1',
                    'label_fa': 'فرانکفورت ۱',
                    'city_en': 'Frankfurt',
                    'city_fa': 'فرانکفورت',
                    'country_code': 'DE',
                    'country_en': 'Germany',
                    'country_fa': 'آلمان',
                    'flag': '🇩🇪',
                    'icon_type': 'flag',
                    'subtitle_fa': null,
                    'subtitle_en': null,
                    'categories': ['all'],
                    'config_section': 'outbounds',
                    'outbound': {
                      'type': 'vless',
                      'tag': 'srv_abcdef1234567890',
                      'server': 'de.example.com',
                      'server_port': 443,
                      'uuid': '11111111-1111-1111-1111-111111111111',
                    },
                  },
                ],
              }),
              200,
              headers: {
                'content-type': 'application/json',
                'etag': 'W/"etag-v1"',
              },
            );
          case 'GET /v1/config':
            return http.Response(
              jsonEncode({
                'email_otp_enabled': true,
                'play_integrity_enforce': true,
                'show_no_logs_claim': true,
                'min_supported_version': '1.0.2',
                'latest_version': '1.1.0',
                'force_update': false,
                'maintenance_mode': false,
                'maintenance_message': '',
                'broadcast_banner_enabled': true,
                'broadcast_banner_fa': 'خوش آمدید',
                'broadcast_banner_en': 'Welcome',
                'support_handle': '@Echclub_Admin',
                'support_telegram_url': 'https://t.me/Echclub_Admin',
              }),
              200,
              headers: {'content-type': 'application/json'},
            );
          case 'GET /v1/me':
            return http.Response(
              jsonEncode({
                'user_id': 'usr-001',
                'email': 'alice@gmail.com',
                'subscription': {
                  'kind': 'trial',
                  'status': 'active',
                  'plan_name_fa': 'آزمایشی رایگان',
                  'plan_name_en': 'Free Trial',
                  'days_left': 3,
                  'expires_at': '2026-12-11T16:00:00+00:00',
                  'is_unlimited': false,
                  'data_limit_bytes': 3221225472,
                  'used_traffic_bytes': 268435456,
                  'max_devices': 1,
                  'has_gaming': false,
                },
                'trial_eligible': false,
                'devices_used': 1,
                'max_devices': 1,
                'show_no_logs_claim': true,
                'support_handle': '@Echclub_Admin',
                'support_telegram_url': 'https://t.me/Echclub_Admin',
              }),
              200,
              headers: {'content-type': 'application/json'},
            );
          case 'GET /v1/plans':
            return http.Response(
              jsonEncode([
                {
                  'id': 'plan-pro-1m',
                  'code': 'monthly_1u',
                  'name_fa': 'یک‌ماهه نامحدود',
                  'name_en': '1 Month Unlimited',
                  'duration_days': 30,
                  'max_devices': 2,
                  'is_unlimited': true,
                  'price_toman': 189000,
                },
              ]),
              200,
              headers: {'content-type': 'application/json'},
            );
          default:
            return http.Response('Not found', 404);
        }
      });

      api = ApiClient(
        nativeBridge: _ContractNativeBridge(),
        httpClient: mockHttp,
        baseUrlOverride: 'https://api.echshop.dpdns.org',
      );
    });

    test('POST /v1/attest/nonce sends empty body and parses nonce', () async {
      final res = await api.requestAttestNonce();
      expect(res, isNotNull);
      expect(res!.nonce, 'srv-nonce-abc');
      expect(res.expiresInSeconds, 300);

      expect(calls.single.method, 'POST');
      expect(calls.single.path, '/v1/attest/nonce');
      expect(calls.single.rawBody, isEmpty);
    });

    test('POST /v1/auth/google matches GoogleAuthRequest & AuthTokenResponse', () async {
      final session = await api.signInWithGoogle(
        idToken: 'eyJhbGciOiJSUzI1NiIsImtpZCI6IjEyMyJ9.payload_long_enough',
        deviceId: 'and-0123456789abcdef0123456789abcdef',
        fallbackEmail: 'alice@gmail.com',
      );
      expect(session.accessToken, 'jwt_access_token_value');
      expect(session.refreshToken, 'refresh_token_0123456789abcdef');
      expect(session.email, 'alice@gmail.com');

      final authCall = calls.last;
      expect(authCall.method, 'POST');
      expect(authCall.path, '/v1/auth/google');
      _assertSchemaCompliance(
        authCall.jsonBody,
        allowedKeys: BackendSchemaFields.googleAuthRequest,
        requiredKeys: BackendSchemaFields.googleAuthRequired,
      );
      expect(authCall.jsonBody['device_label'], 'Samsung SM-S918B');
      expect(authCall.jsonBody['integrity_nonce'], 'srv-nonce-abc');
      expect(
        authCall.jsonBody['integrity_token'],
        'play-integrity-jws-token-value',
      );
    });

    test('POST /v1/auth/email/request matches EmailOtpRequest', () async {
      final resp = await api.requestEmailOtp(
        email: 'alice@gmail.com',
        deviceId: 'and-0123456789abcdef0123456789abcdef',
      );
      expect(resp.sent, isTrue);
      expect(resp.expiresInSeconds, 600);
      expect(resp.resendCooldownSeconds, 60);

      expect(calls.single.method, 'POST');
      expect(calls.single.path, '/v1/auth/email/request');
      _assertSchemaCompliance(
        calls.single.jsonBody,
        allowedKeys: BackendSchemaFields.emailOtpRequest,
        requiredKeys: BackendSchemaFields.emailOtpRequest,
      );
    });

    test('POST /v1/auth/email/verify matches EmailOtpVerifyRequest', () async {
      final session = await api.verifyEmailOtp(
        email: 'alice@gmail.com',
        code: '654321',
        deviceId: 'and-0123456789abcdef0123456789abcdef',
      );
      expect(session.accessToken, 'jwt_access_token_value');

      final verifyCall = calls.last;
      expect(verifyCall.method, 'POST');
      expect(verifyCall.path, '/v1/auth/email/verify');
      _assertSchemaCompliance(
        verifyCall.jsonBody,
        allowedKeys: BackendSchemaFields.emailOtpVerifyRequest,
        requiredKeys: BackendSchemaFields.emailOtpVerifyRequired,
      );
    });

    test('POST /v1/auth/refresh matches RefreshTokenRequest', () async {
      final session = await api.refreshSession(
        refreshToken: 'refresh_token_0123456789abcdef',
        deviceId: 'and-0123456789abcdef0123456789abcdef',
      );
      expect(session.accessToken, 'jwt_access_token_value');

      expect(calls.single.method, 'POST');
      expect(calls.single.path, '/v1/auth/refresh');
      _assertSchemaCompliance(
        calls.single.jsonBody,
        allowedKeys: BackendSchemaFields.refreshTokenRequest,
        requiredKeys: BackendSchemaFields.refreshTokenRequest,
      );
    });

    test('POST /v1/auth/logout matches LogoutRequest and handles 204', () async {
      await api.logout(
        accessToken: 'jwt_access_token_value',
        refreshToken: 'refresh_token_0123456789abcdef',
      );
      expect(calls.single.method, 'POST');
      expect(calls.single.path, '/v1/auth/logout');
      expect(calls.single.headers['authorization'], 'Bearer jwt_access_token_value');
      _assertSchemaCompliance(
        calls.single.jsonBody,
        allowedKeys: BackendSchemaFields.logoutRequest,
      );
    });

    test('POST /v1/trial/claim matches TrialClaimRequest (no device_id)', () async {
      final ent = await api.claimFreeTrial(accessToken: 'jwt_access_token_value');
      expect(ent.isTrial, isTrue);
      expect(ent.dailyLimitMb, 1024);

      final claimCall = calls.last;
      expect(claimCall.method, 'POST');
      expect(claimCall.path, '/v1/trial/claim');
      expect(
        claimCall.headers['authorization'],
        'Bearer jwt_access_token_value',
      );
      _assertSchemaCompliance(
        claimCall.jsonBody,
        allowedKeys: BackendSchemaFields.trialClaimRequest,
      );
      expect(claimCall.jsonBody.containsKey('device_id'), isFalse);
    });

    test('POST /v1/orders and GET /v1/orders/{id} match CreateOrderRequest & OrderResponse',
        () async {
      final order = await api.createOrder(
        accessToken: 'jwt_access_token_value',
        planId: 'plan-pro-1m',
      );
      expect(order.id, 'ord-123');
      expect(order.amountToman, 189000);
      expect(order.amountRial, 1890000);
      expect(order.paymentUrl, 'https://tetrapay.online/pay/tok_123');

      final createCall = calls.single;
      expect(createCall.method, 'POST');
      expect(createCall.path, '/v1/orders');
      _assertSchemaCompliance(
        createCall.jsonBody,
        allowedKeys: BackendSchemaFields.createOrderRequest,
        requiredKeys: BackendSchemaFields.createOrderRequest,
      );

      final status = await api.getOrderStatus(
        accessToken: 'jwt_access_token_value',
        orderId: order.id,
      );
      expect(status.orderCode, 'PP-1700000000-ABCD1234');
      expect(calls.last.method, 'GET');
      expect(calls.last.path, '/v1/orders/ord-123');
      expect(calls.last.rawBody, isEmpty);
    });

    test('GET /v1/devices and DELETE /v1/devices/{id} match DeviceResponse & 204',
        () async {
      final devices = await api.fetchDevices('jwt_access_token_value');
      expect(devices, hasLength(1));
      expect(devices.single.id, 'dev-uuid-1');
      expect(devices.single.deviceLabel, 'Samsung SM-S918B');
      expect(devices.single.isCurrent, isTrue);
      expect(calls.single.method, 'GET');
      expect(calls.single.path, '/v1/devices');

      await api.deleteDevice(
        accessToken: 'jwt_access_token_value',
        deviceId: 'dev-uuid-2',
      );
      expect(calls.last.method, 'DELETE');
      expect(calls.last.path, '/v1/devices/dev-uuid-2');
      expect(calls.last.rawBody, isEmpty);
    });

    test('GET /v1/servers parses catalog and caches via If-None-Match / 304',
        () async {
      final first = await api.fetchServers('jwt_access_token_value');
      expect(first, hasLength(1));
      expect(first.single.id, 'srv_abcdef1234567890');
      expect(first.single.hasRealOutbound, isTrue);
      expect(calls.single.headers.containsKey('if-none-match'), isFalse);

      final second = await api.fetchServers('jwt_access_token_value');
      expect(second, hasLength(1));
      expect(second.single.id, 'srv_abcdef1234567890');
      expect(calls.last.headers['if-none-match'], 'W/"etag-v1"');
    });

    test('GET /v1/config, GET /v1/me, and GET /v1/plans parse exact backend responses',
        () async {
      final cfg = await api.fetchRemoteConfig();
      expect(cfg.emailOtpEnabled, isTrue);
      expect(cfg.playIntegrityEnforced, isTrue);
      expect(cfg.minSupportedVersion, '1.0.2');
      expect(cfg.latestVersion, '1.1.0');
      expect(cfg.broadcastBannerEnabled, isTrue);

      final me = await api.fetchEntitlement('jwt_access_token_value');
      expect(me.userId, 'usr-001');
      expect(me.email, 'alice@gmail.com');
      expect(me.isTrial, isTrue);
      expect(me.dailyLimitMb, 1024);
      expect(me.dailyUsedMb, 256);
      expect(me.devicesUsed, 1);
      expect(me.maxDevices, 1);

      final plans = await api.fetchPlans();
      expect(plans, hasLength(1));
      expect(plans.single.id, 'plan-pro-1m');
      expect(plans.single.nameEn, '1 Month Unlimited');
      expect(plans.single.nameFa, 'یک‌ماهه نامحدود');
      expect(plans.single.priceToman, 189000);
      expect(plans.single.maxDevices, 2);
      expect(plans.single.isUnlimited, isTrue);
    });
  });
}
