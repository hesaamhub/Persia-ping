import 'dart:convert';
import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:persia_ping/core/theme/app_theme.dart';
import 'package:persia_ping/data/api_client.dart';
import 'package:persia_ping/data/auth_storage.dart';
import 'package:persia_ping/data/models.dart';
import 'package:persia_ping/data/native_bridge.dart';
import 'package:persia_ping/data/singbox_config_builder.dart';
import 'package:persia_ping/main.dart';
import 'package:persia_ping/state/app_controller.dart';
import 'package:persia_ping/ui/screens/home_screen.dart';
import 'package:persia_ping/ui/screens/login_screen.dart';

class _FakeStorage extends AuthStorage {
  AuthSession? _session;
  bool _seen = true;
  bool _fa = true;
  bool _dark = false;
  final String _deviceId = 'test-device-001';

  @override
  Future<AuthSession?> readSession() async => _session;
  @override
  Future<void> saveSession(AuthSession session) async => _session = session;
  @override
  Future<void> clearSession() async => _session = null;
  @override
  Future<String> getOrCreateDeviceId() async => _deviceId;
  @override
  Future<bool> hasSeenOnboarding() async => _seen;
  @override
  Future<void> setOnboardingSeen() async => _seen = true;
  @override
  Future<bool> readIsPersian() async => _fa;
  @override
  Future<void> saveIsPersian(bool fa) async => _fa = fa;
  @override
  Future<bool> readIsDark() async => _dark;
  @override
  Future<void> saveIsDark(bool dark) async => _dark = dark;
}

class _FakeApiClient extends ApiClient {
  final RemoteAppConfig configToReturn;

  _FakeApiClient({
    required this.configToReturn,
  }) : super(
          nativeBridge: _FakeNativeBridge(),
          baseUrlOverride: 'https://api.persiaping.test',
        );

  @override
  Future<RemoteAppConfig> fetchRemoteConfig() async => configToReturn;

  @override
  Future<List<SubscriptionPlan>> fetchPlans() async => const [];
}

class _FakeNativeBridge extends NativeBridge {
  VpnConnectResult nextConnectResult;
  int connectCalls = 0;
  String? lastConfigJson;

  _FakeNativeBridge({
    this.nextConnectResult = const VpnConnectResult(
      connected: false,
      state: 'error',
      errorCode: 'CORE_START_FAILED',
      errorMessage: 'Simulated sing-box startup error',
    ),
  });

  @override
  Future<VpnConnectResult> connectVpn({
    required String serverName,
    required String configJson,
  }) async {
    connectCalls += 1;
    lastConfigJson = configJson;
    return nextConnectResult;
  }

  @override
  Future<VpnConnectResult> getVpnStatus() async =>
      const VpnConnectResult(connected: false, state: 'disconnected');

  @override
  Stream<VpnConnectResult> vpnEvents() => const Stream.empty();

  @override
  Future<void> disconnectVpn() async {}

  @override
  Future<NativeHttpResponse?> httpRequest({
    required String method,
    required String url,
    required Map<String, String> headers,
    String? body,
  }) async =>
      null;

  @override
  Future<NativeByteDownloadResponse?> httpDownloadBytes({
    required String url,
    required Map<String, String> headers,
  }) async =>
      null;

  @override
  Future<NativeAppVersion> getAppVersion() async =>
      const NativeAppVersion(versionName: '1.0.0', versionCode: 1);
}

VpnServerNode _vlessNode() => const VpnServerNode(
      id: 'de-fra-01',
      countryCode: 'DE',
      countryName: 'Germany',
      countryNameFa: 'آلمان',
      city: 'Frankfurt',
      cityFa: 'فرانکفورت',
      host: 'de.example.com',
      port: 443,
      latencyMs: 52,
      loadPercent: 24,
      singboxSection: 'outbounds',
      singboxConfig: {
        'type': 'vless',
        'server': 'de.example.com',
        'server_port': 443,
        'uuid': '11111111-1111-1111-1111-111111111111',
      },
    );

VpnServerNode _wireguardEndpointNode() => const VpnServerNode(
      id: 'nl-wg-01',
      countryCode: 'NL',
      countryName: 'Netherlands',
      countryNameFa: 'هلند',
      city: 'Amsterdam',
      cityFa: 'آمستردام',
      host: 'nl.example.com',
      port: 51820,
      latencyMs: 49,
      loadPercent: 18,
      singboxSection: 'endpoints',
      singboxConfig: {
        'type': 'wireguard',
        'address': ['10.7.0.2/32'],
        'private_key': 'test-private-key',
        'peers': [
          {
            'address': 'nl.example.com',
            'port': 51820,
            'public_key': 'test-public-key',
            'allowed_ips': ['0.0.0.0/0', '::/0'],
          },
        ],
      },
    );

void main() {
  test('RemoteAppConfig defaults emailOtpEnabled to false', () {
    const cfg = RemoteAppConfig();
    expect(cfg.emailOtpEnabled, isFalse);
    final parsed = RemoteAppConfig.fromJson({'email_otp_enabled': true});
    expect(parsed.emailOtpEnabled, isTrue);
  });

  test('VpnServerNode guards against Iran flag mislabeling', () {
    const irNode = VpnServerNode(
      id: 'ir-1',
      countryCode: 'IR',
      countryName: 'Iran',
      countryNameFa: 'ایران',
      city: 'Tehran',
      cityFa: 'تهران',
      host: 'ir.example.com',
      port: 443,
      latencyMs: 12,
      loadPercent: 10,
    );
    expect(irNode.flagEmoji, '🌐');
    expect(_vlessNode().flagEmoji, '🇩🇪');
  });

  test('SingboxConfigBuilder produces valid sing-box 1.11 JSON for VLESS outbound', () {
    final raw = SingboxConfigBuilder.buildConfigJson(
      _vlessNode(),
      killSwitch: true,
    );
    final decoded = jsonDecode(raw) as Map<String, dynamic>;
    expect(decoded['log']['disabled'], isTrue);

    final inbounds = decoded['inbounds'] as List;
    expect(inbounds.first['type'], 'tun');
    expect(inbounds.first['auto_route'], isTrue);
    expect(inbounds.first['strict_route'], isTrue);
    expect(inbounds.first['address'], contains('172.19.0.1/30'));
    expect(inbounds.first['address'], contains('fdfe:dcba:9876::1/126'));

    final outbounds = decoded['outbounds'] as List;
    expect(outbounds.first['type'], 'vless');
    expect(outbounds.first['tag'], 'proxy');
    expect(outbounds.any((o) => o['type'] == 'direct'), isTrue);
    expect(decoded.containsKey('endpoints'), isFalse);
  });

  test('SingboxConfigBuilder supports WireGuard endpoints section', () {
    final raw = SingboxConfigBuilder.buildConfigJson(
      _wireguardEndpointNode(),
      killSwitch: false,
    );
    final decoded = jsonDecode(raw) as Map<String, dynamic>;
    final endpoints = decoded['endpoints'] as List;
    expect(endpoints.length, 1);
    expect(endpoints.first['type'], 'wireguard');
    expect(endpoints.first['tag'], 'proxy');
    expect(decoded['route']['final'], 'proxy');
    expect((decoded['inbounds'] as List).first['strict_route'], isFalse);
  });

  test('SingboxConfigBuilder fails closed when server has no real proxy outbound', () {
    const stubNode = VpnServerNode(
      id: 'stub-1',
      countryCode: 'DE',
      countryName: 'Germany',
      countryNameFa: 'آلمان',
      city: 'Frankfurt',
      cityFa: 'فرانکفورت',
      host: 'de.example.com',
      port: 443,
      latencyMs: 50,
      loadPercent: 10,
      singboxConfig: {},
    );
    expect(stubNode.hasRealOutbound, isFalse);
    expect(
      () => SingboxConfigBuilder.buildConfigJson(stubNode),
      throwsA(isA<StateError>()),
    );
  });

  test('AppController fails closed and surfaces native error reason on VPN failure', () async {
    final fakeNative = _FakeNativeBridge(
      nextConnectResult: const VpnConnectResult(
        connected: false,
        state: 'error',
        errorCode: 'TUN_NOT_ATTACHED',
        errorMessage: 'sing-box core started without opening a live TUN interface.',
      ),
    );
    final controller = AppController(
      api: _FakeApiClient(configToReturn: const RemoteAppConfig()),
      storage: _FakeStorage(),
      nativeBridge: fakeNative,
    );
    controller.selectServer(_vlessNode());

    await controller.toggleVpnConnection();

    expect(fakeNative.connectCalls, 1);
    expect(fakeNative.lastConfigJson, contains('"type":"vless"'));
    expect(controller.vpnPhase, VpnConnectionPhase.disconnected);
    expect(controller.connectedSince, isNull);
    expect(controller.errorMessage, contains('TUN_NOT_ATTACHED'));
  });

  test('AppController fails closed before calling native when server lacks outbound', () async {
    final fakeNative = _FakeNativeBridge(
      nextConnectResult: const VpnConnectResult(
        connected: true,
        state: 'connected',
      ),
    );
    final controller = AppController(
      api: _FakeApiClient(configToReturn: const RemoteAppConfig()),
      storage: _FakeStorage(),
      nativeBridge: fakeNative,
    );
    controller.selectServer(const VpnServerNode(
      id: 'bad-node',
      countryCode: 'DE',
      countryName: 'Germany',
      countryNameFa: 'آلمان',
      city: 'Berlin',
      cityFa: 'برلین',
      host: 'de.example.com',
      port: 443,
      latencyMs: 40,
      loadPercent: 12,
    ));

    await controller.toggleVpnConnection();

    expect(fakeNative.connectCalls, 0);
    expect(controller.vpnPhase, VpnConnectionPhase.disconnected);
    expect(controller.errorMessage, contains('NO_OUTBOUND_CONFIG'));
  });

  test('AppController marks connected ONLY when native confirms live tunnel', () async {
    final fakeNative = _FakeNativeBridge(
      nextConnectResult: const VpnConnectResult(
        connected: true,
        state: 'connected',
        coreVersion: '1.11.15',
      ),
    );
    final controller = AppController(
      api: _FakeApiClient(configToReturn: const RemoteAppConfig()),
      storage: _FakeStorage(),
      nativeBridge: fakeNative,
    );
    controller.selectServer(_vlessNode());

    await controller.toggleVpnConnection();

    expect(fakeNative.connectCalls, 1);
    expect(controller.vpnPhase, VpnConnectionPhase.connected);
    expect(controller.connectedSince, isNotNull);
    expect(controller.errorMessage, isNull);
  });

  testWidgets('HomeScreen displays real VPN error banner when connection fails closed',
      (tester) async {
    final fakeNative = _FakeNativeBridge(
      nextConnectResult: const VpnConnectResult(
        connected: false,
        state: 'error',
        errorCode: 'INVALID_SINGBOX_CONFIG',
        errorMessage: 'bad outbound uuid',
      ),
    );
    final controller = AppController(
      api: _FakeApiClient(configToReturn: const RemoteAppConfig()),
      storage: _FakeStorage(),
      nativeBridge: fakeNative,
    );
    controller.servers = [_vlessNode()];
    controller.selectServer(_vlessNode());
    await controller.toggleVpnConnection();

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: HomeScreen(
            controller: controller,
            onOpenLocations: () {},
            onOpenAccount: () {},
          ),
        ),
      ),
    );

    expect(find.byKey(const Key('vpn_error_banner')), findsOneWidget);
    expect(find.textContaining('INVALID_SINGBOX_CONFIG'), findsOneWidget);
  });

  testWidgets('LoginScreen hides Email OTP when remote flag is false',
      (tester) async {
    final controller = AppController(
      api: _FakeApiClient(
        configToReturn: const RemoteAppConfig(emailOtpEnabled: false),
      ),
      storage: _FakeStorage(),
    );
    await controller.bootstrap();

    await tester.pumpWidget(
      MaterialApp(home: LoginScreen(controller: controller)),
    );

    expect(find.byKey(const Key('google_signin_btn')), findsOneWidget);
    expect(find.byKey(const Key('email_otp_input')), findsNothing);
  });

  testWidgets('LoginScreen reveals Email OTP when remote flag is true',
      (tester) async {
    final controller = AppController(
      api: _FakeApiClient(
        configToReturn: const RemoteAppConfig(emailOtpEnabled: true),
      ),
      storage: _FakeStorage(),
    );
    await controller.bootstrap();

    await tester.pumpWidget(
      MaterialApp(home: LoginScreen(controller: controller)),
    );

    expect(find.byKey(const Key('google_signin_btn')), findsOneWidget);
    expect(find.byKey(const Key('email_otp_input')), findsOneWidget);
    expect(find.byKey(const Key('request_otp_btn')), findsOneWidget);
  });

  test('UserEntitlement computes usageRatio safely (3d 1GiB trial -> 100MiB free)', () {
    const trial = UserEntitlement(
      isPaid: false,
      isTrial: true,
      trialTotalDays: 3,
      dailyLimitMb: 1024,
      dailyUsedMb: 256,
    );
    expect(trial.usageRatio, closeTo(0.25, 0.001));

    const free = UserEntitlement();
    expect(free.trialTotalDays, 3);
    expect(free.dailyLimitMb, 100);

    const paid = UserEntitlement(
      isPaid: true,
      dailyLimitMb: 0,
      dailyUsedMb: 500,
    );
    expect(paid.usageRatio, 0);
  });

  test('PersiaTheme uses bundled Vazirmatn and PlusJakartaSans font families', () {
    final faTheme = PersiaTheme.buildTheme(
      brightness: Brightness.light,
      isPersian: true,
    );
    expect(faTheme.textTheme.bodyMedium?.fontFamily, PersiaTheme.persianFontFamily);
    expect(faTheme.textTheme.bodyMedium?.fontFamily, 'Vazirmatn');
    expect(
      faTheme.textTheme.bodyMedium?.fontFamilyFallback,
      contains('PlusJakartaSans'),
    );

    final enTheme = PersiaTheme.buildTheme(
      brightness: Brightness.dark,
      isPersian: false,
    );
    expect(enTheme.textTheme.bodyMedium?.fontFamily, PersiaTheme.latinFontFamily);
    expect(enTheme.textTheme.bodyMedium?.fontFamily, 'PlusJakartaSans');
    expect(
      enTheme.textTheme.bodyMedium?.fontFamilyFallback,
      contains('Vazirmatn'),
    );
  });

  test('VpnServerNode.fromJson parses backend config_section and outbound', () {
    final node = VpnServerNode.fromJson({
      'id': 'nl-wg-live',
      'country_code': 'NL',
      'country_name': 'Netherlands',
      'city': 'Amsterdam',
      'host': 'nl.example.com',
      'port': 51820,
      'latency_ms': 42,
      'load_percent': 19,
      'config_section': 'endpoints',
      'outbound': {
        'type': 'wireguard',
        'tag': 'nl-wg-live',
        'address': ['10.7.0.2/32'],
        'private_key': 'priv-key',
        'peers': [
          {
            'address': 'nl.example.com',
            'port': 51820,
            'public_key': 'pub-key',
          },
        ],
      },
    });
    expect(node.singboxSection, 'endpoints');
    expect(node.hasRealOutbound, isTrue);
    expect(node.singboxConfig['type'], 'wireguard');
  });

  test('NativeBridge.normalizeRiskSignals maps strictly to backend 4 boolean keys', () {
    final normalized = NativeBridge.normalizeRiskSignals({
      'rooted': true,
      'emulator': false,
      'adb_enabled': true,
      'hooking_detected': false,
      'extra_unsupported_key': 'drop-me',
    });
    expect(normalized.keys.toSet(), {
      'is_rooted',
      'is_emulator',
      'is_debugger_attached',
      'is_hooking_detected',
    });
    expect(normalized['is_rooted'], isTrue);
    expect(normalized['is_emulator'], isFalse);
    expect(normalized['is_debugger_attached'], isTrue);
    expect(normalized['is_hooking_detected'], isFalse);
  });

  test('UserEntitlement.fromJson parses nested /v1/me subscription payload', () {
    final trial = UserEntitlement.fromJson({
      'user_id': 'u-1',
      'email': 'test@example.com',
      'trial_eligible': false,
      'subscription': {
        'kind': 'trial',
        'status': 'active',
        'plan_name_en': 'Free Trial',
        'days_left': 2,
        'is_unlimited': false,
        'data_limit_bytes': 3 * 1024 * 1024 * 1024,
        'used_traffic_bytes': 512 * 1024 * 1024,
        'has_gaming': false,
      },
    });
    expect(trial.isTrial, isTrue);
    expect(trial.isPaid, isFalse);
    expect(trial.dailyLimitMb, 3072);
    expect(trial.dailyUsedMb, 512);
    expect(trial.daysLeft, 2);

    final paid = UserEntitlement.fromJson({
      'user_id': 'u-2',
      'subscription': {
        'kind': 'paid',
        'status': 'active',
        'plan_name_en': 'Monthly Pro',
        'days_left': 29,
        'is_unlimited': true,
        'has_gaming': true,
      },
    });
    expect(paid.isPaid, isTrue);
    expect(paid.dailyLimitMb, 0);
    expect(paid.planName, 'Monthly Pro');
  });

  test('ApiClient serializes concurrent 401 refresh and retries both callers', () async {
    int refreshCalls = 0;
    AuthSession? currentSession = const AuthSession(
      accessToken: 'expired-access-1',
      refreshToken: 'refresh-token-1',
      userId: 'user-1',
      email: 'u@example.com',
    );
    int expiredCallbacks = 0;

    final mockHttp = MockClient((request) async {
      if (request.url.path == '/v1/auth/refresh') {
        refreshCalls += 1;
        await Future<void>.delayed(const Duration(milliseconds: 25));
        return http.Response(
          jsonEncode({
            'access_token': 'fresh-access-2',
            'refresh_token': 'refresh-token-2',
            'expires_in_seconds': 900,
            'user': {'id': 'user-1', 'email': 'u@example.com'},
          }),
          200,
        );
      }
      if (request.headers['Authorization'] == 'Bearer expired-access-1') {
        return http.Response(jsonEncode({'detail': 'Token expired'}), 401);
      }
      if (request.headers['Authorization'] == 'Bearer fresh-access-2') {
        return http.Response(
          jsonEncode({
            'user_id': 'user-1',
            'email': 'u@example.com',
            'subscription': {'kind': 'paid', 'days_left': 30, 'is_unlimited': true},
          }),
          200,
        );
      }
      return http.Response('unexpected', 500);
    });

    final client = ApiClient(
      nativeBridge: _FakeNativeBridge(),
      httpClient: mockHttp,
      baseUrlOverride: 'https://api.persiaping.test',
      sessionGetter: () => currentSession,
      deviceIdGetter: () async => 'device-abc-12345',
      onSessionUpdated: (updated) async {
        currentSession = updated;
      },
      onSessionExpired: () async {
        expiredCallbacks += 1;
      },
    );

    final results = await Future.wait([
      client.fetchEntitlement('expired-access-1'),
      client.fetchEntitlement('expired-access-1'),
    ]);

    expect(refreshCalls, 1);
    expect(expiredCallbacks, 0);
    expect(currentSession?.accessToken, 'fresh-access-2');
    expect(currentSession?.refreshToken, 'refresh-token-2');
    expect(results.every((e) => e.isPaid), isTrue);
  });

  test('ApiClient triggers onSessionExpired when refresh returns 401', () async {
    int expiredCallbacks = 0;
    const initialSession = AuthSession(
      accessToken: 'expired-access',
      refreshToken: 'revoked-refresh',
      userId: 'user-1',
      email: 'u@example.com',
    );

    final mockHttp = MockClient((request) async {
      if (request.url.path == '/v1/auth/refresh') {
        return http.Response(jsonEncode({'detail': 'Session revoked'}), 401);
      }
      return http.Response(jsonEncode({'detail': 'Expired'}), 401);
    });

    final client = ApiClient(
      nativeBridge: _FakeNativeBridge(),
      httpClient: mockHttp,
      baseUrlOverride: 'https://api.persiaping.test',
      sessionGetter: () => initialSession,
      deviceIdGetter: () async => 'device-abc-12345',
      onSessionUpdated: (_) async {},
      onSessionExpired: () async {
        expiredCallbacks += 1;
      },
    );

    await expectLater(
      () => client.fetchEntitlement('expired-access'),
      throwsA(isA<ApiException>()),
    );
    expect(expiredCallbacks, 1);
  });

  test('AppController.runSpeedTest measures real /v1/speedfile bytes and fails clearly on error', () async {
    bool failSpeedfile = false;
    final mockHttp = MockClient((request) async {
      if (request.url.path == '/v1/health') {
        return http.Response(jsonEncode({'status': 'ok'}), 200);
      }
      if (request.url.path == '/v1/speedfile') {
        if (failSpeedfile) {
          return http.Response('unavailable', 503);
        }
        return http.Response.bytes(Uint8List(256 * 1024), 200);
      }
      return http.Response('{}', 200);
    });

    final storage = _FakeStorage();
    await storage.saveSession(const AuthSession(
      accessToken: 'valid-token',
      refreshToken: 'valid-refresh',
      userId: 'user-1',
      email: 'u@example.com',
    ));

    final api = ApiClient(
      nativeBridge: _FakeNativeBridge(),
      httpClient: mockHttp,
      baseUrlOverride: 'https://api.persiaping.test',
    );
    final controller = AppController(
      api: api,
      storage: storage,
      nativeBridge: _FakeNativeBridge(),
    );
    controller.session = await storage.readSession();

    await controller.runSpeedTest();
    expect(controller.errorMessage, isNull);
    expect(controller.lastSpeedTest, isNotNull);
    expect(controller.lastSpeedTest!.isMeasured, isTrue);
    expect(controller.lastSpeedTest!.bytesDownloaded, 256 * 1024);
    expect(controller.lastSpeedTest!.downloadMbps, greaterThan(0));

    // Error path must surface failure message and not fabricate a new speed test
    final prevResult = controller.lastSpeedTest;
    failSpeedfile = true;
    await controller.runSpeedTest();
    expect(controller.errorMessage, isNotNull);
    expect(controller.lastSpeedTest, same(prevResult));
  });

  testWidgets('PersiaPingApp shows maintenance gate when maintenanceMode is true',
      (tester) async {
    final controller = AppController(
      api: _FakeApiClient(
        configToReturn: const RemoteAppConfig(
          maintenanceMode: true,
          maintenanceMessage: 'Scheduled upgrade in progress.',
        ),
      ),
      storage: _FakeStorage(),
      nativeBridge: _FakeNativeBridge(),
    );

    await tester.pumpWidget(PersiaPingApp(controller: controller));
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('maintenance_gate_screen')), findsOneWidget);
    expect(find.text('Scheduled upgrade in progress.'), findsOneWidget);
  });

  testWidgets('PersiaPingApp shows force-update gate when minSupportedVersion exceeds app version',
      (tester) async {
    final controller = AppController(
      api: _FakeApiClient(
        configToReturn: const RemoteAppConfig(
          minSupportedVersion: '2.0.0',
          latestVersion: '2.0.0',
        ),
      ),
      storage: _FakeStorage(),
      nativeBridge: _FakeNativeBridge(),
    );

    await tester.pumpWidget(PersiaPingApp(controller: controller));
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('force_update_gate_screen')), findsOneWidget);
  });
}
