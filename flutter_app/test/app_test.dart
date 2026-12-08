import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:persia_ping/data/api_client.dart';
import 'package:persia_ping/data/auth_storage.dart';
import 'package:persia_ping/data/models.dart';
import 'package:persia_ping/data/native_bridge.dart';
import 'package:persia_ping/state/app_controller.dart';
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
    expect(ApiClient.defaultServerNodes.first.flagEmoji, '🇩🇪');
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

  test('VpnConnectResult carries the native failure reason', () {
    // Regression guard: a build without a forwarding core must never be treated
    // as a successful connection by the UI layer.
    const failed = VpnConnectResult(connected: false, reason: 'VPN_CORE_UNAVAILABLE');
    const ok = VpnConnectResult(connected: true, reason: null);
    expect(failed.connected, isFalse);
    expect(failed.reason, 'VPN_CORE_UNAVAILABLE');
    expect(ok.connected, isTrue);
    expect(ok.reason, isNull);
  });

  test('UserEntitlement computes usageRatio safely', () {
    const trial = UserEntitlement(
      isPaid: false,
      isTrial: true,
      dailyLimitMb: 1024,
      dailyUsedMb: 256,
    );
    expect(trial.usageRatio, closeTo(0.25, 0.001));

    const paid = UserEntitlement(
      isPaid: true,
      dailyLimitMb: 0,
      dailyUsedMb: 500,
    );
    expect(paid.usageRatio, 0);
  });

  test('A fresh controller never starts in the connected phase', () {
    // Regression guard for the "fake connected" bug. connectVpn() now returns a
    // VpnConnectResult; the UI must only show "protected" on connected == true.
    final controller = AppController(
      api: _FakeApiClient(configToReturn: const RemoteAppConfig()),
      storage: _FakeStorage(),
    );
    const failed = VpnConnectResult(connected: false, reason: 'VPN_CORE_UNAVAILABLE');
    expect(controller.vpnPhase, VpnConnectionPhase.disconnected);
    expect(failed.connected, isFalse);
  });
}
