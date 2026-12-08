import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:persia_ping/core/theme/app_theme.dart';
import 'package:persia_ping/data/api_client.dart';
import 'package:persia_ping/data/auth_storage.dart';
import 'package:persia_ping/data/models.dart';
import 'package:persia_ping/data/native_bridge.dart';
import 'package:persia_ping/data/singbox_config_builder.dart';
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
          nativeBridge: NativeBridge(),
          baseUrlOverride: 'https://api.echshop.dpdns.org',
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
}
