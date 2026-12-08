import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:url_launcher/url_launcher.dart';
import '../core/config/app_env.dart';
import '../data/api_client.dart';
import '../data/auth_storage.dart';
import '../data/models.dart';
import '../data/native_bridge.dart';

class AppController extends ChangeNotifier {
  final ApiClient api;
  final AuthStorage storage;
  final NativeBridge nativeBridge;

  AppController({
    ApiClient? api,
    AuthStorage? storage,
    NativeBridge? nativeBridge,
  })  : nativeBridge = nativeBridge ?? NativeBridge(),
        storage = storage ?? AuthStorage(),
        api = api ?? ApiClient(nativeBridge: nativeBridge);

  bool initialized = false;
  bool onboardingSeen = false;
  bool isPersian = true;
  bool isDark = false;
  bool autoReconnect = true;
  bool killSwitch = true;

  bool busy = false;
  String? errorMessage;
  String? infoMessage;

  RemoteAppConfig remoteConfig = const RemoteAppConfig();
  NativeAppVersion appVersion = const NativeAppVersion();
  AuthSession? session;
  UserEntitlement entitlement = const UserEntitlement();
  List<VpnServerNode> servers = ApiClient.defaultServerNodes;
  List<SubscriptionPlan> plans = const [];
  VpnServerNode selectedServer = ApiClient.defaultServerNodes.first;

  VpnConnectionPhase vpnPhase = VpnConnectionPhase.disconnected;
  DateTime? connectedSince;
  bool runningSpeedTest = false;
  SpeedTestResult? lastSpeedTest;

  bool otpRequested = false;

  bool get isAuthenticated => session != null;

  Future<void> bootstrap() async {
    isPersian = await storage.readIsPersian();
    isDark = await storage.readIsDark();
    onboardingSeen = await storage.hasSeenOnboarding();
    appVersion = await nativeBridge.getAppVersion();
    session = await storage.readSession();
    remoteConfig = await api.fetchRemoteConfig();

    if (session != null) {
      await refreshUserData();
    } else {
      await refreshPublicData();
    }

    initialized = true;
    notifyListeners();
  }

  Future<void> completeOnboarding() async {
    onboardingSeen = true;
    await storage.setOnboardingSeen();
    notifyListeners();
  }

  Future<void> toggleLanguage() async {
    isPersian = !isPersian;
    await storage.saveIsPersian(isPersian);
    notifyListeners();
  }

  Future<void> toggleTheme() async {
    isDark = !isDark;
    await storage.saveIsDark(isDark);
    notifyListeners();
  }

  void setAutoReconnect(bool value) {
    autoReconnect = value;
    notifyListeners();
  }

  void setKillSwitch(bool value) {
    killSwitch = value;
    notifyListeners();
  }

  void clearMessages() {
    errorMessage = null;
    infoMessage = null;
    notifyListeners();
  }

  Future<void> refreshPublicData() async {
    try {
      plans = await api.fetchPlans();
    } catch (_) {}
    notifyListeners();
  }

  Future<void> refreshUserData() async {
    final activeSession = session;
    if (activeSession == null) return;
    try {
      entitlement = await api.fetchEntitlement(activeSession.accessToken);
    } catch (_) {}
    try {
      servers = await api.fetchServers(activeSession.accessToken);
      if (servers.isNotEmpty && !servers.any((s) => s.id == selectedServer.id)) {
        selectedServer = servers.first;
      }
    } catch (_) {}
    try {
      plans = await api.fetchPlans();
    } catch (_) {}
    notifyListeners();
  }

  Future<void> signInWithGoogle() async {
    if (!api.isConfigured) {
      errorMessage = isPersian
          ? 'API_BASE_URL تنظیم نشده است.'
          : 'API_BASE_URL is not configured.';
      notifyListeners();
      return;
    }
    busy = true;
    errorMessage = null;
    notifyListeners();
    try {
      final googleSignIn = GoogleSignIn(
        scopes: const ['email', 'profile'],
        serverClientId: AppEnv.googleWebClientId.isNotEmpty
            ? AppEnv.googleWebClientId
            : null,
      );
      final account = await googleSignIn.signIn();
      if (account == null) {
        busy = false;
        notifyListeners();
        return;
      }
      final auth = await account.authentication;
      final idToken = auth.idToken;
      if (idToken == null || idToken.isEmpty) {
        throw Exception(
          isPersian
              ? 'توکن گوگل دریافت نشد. تنظیمات Web Client ID و SHA-1 را بررسی کنید.'
              : 'Google id_token missing. Verify Web Client ID and Android SHA-1.',
        );
      }
      final deviceId = await storage.getOrCreateDeviceId();
      final newSession = await api.signInWithGoogle(
        idToken: idToken,
        deviceId: deviceId,
      );
      session = newSession;
      await storage.saveSession(newSession);
      await refreshUserData();
    } catch (e) {
      errorMessage = e.toString();
    } finally {
      busy = false;
      notifyListeners();
    }
  }

  Future<void> requestEmailOtp(String email) async {
    if (!remoteConfig.emailOtpEnabled) return;
    busy = true;
    errorMessage = null;
    notifyListeners();
    try {
      await api.requestEmailOtp(email: email);
      otpRequested = true;
      infoMessage = isPersian
          ? 'کد تأیید به ایمیل شما ارسال شد.'
          : 'Verification code sent to your email.';
    } catch (e) {
      errorMessage = e.toString();
    } finally {
      busy = false;
      notifyListeners();
    }
  }

  Future<void> verifyEmailOtp(String email, String code) async {
    if (!remoteConfig.emailOtpEnabled) return;
    busy = true;
    errorMessage = null;
    notifyListeners();
    try {
      final deviceId = await storage.getOrCreateDeviceId();
      final newSession = await api.verifyEmailOtp(
        email: email,
        code: code,
        deviceId: deviceId,
      );
      session = newSession;
      otpRequested = false;
      await storage.saveSession(newSession);
      await refreshUserData();
    } catch (e) {
      errorMessage = e.toString();
    } finally {
      busy = false;
      notifyListeners();
    }
  }

  Future<void> claimTrial() async {
    final activeSession = session;
    if (activeSession == null) return;
    busy = true;
    errorMessage = null;
    notifyListeners();
    try {
      final deviceId = await storage.getOrCreateDeviceId();
      entitlement = await api.claimFreeTrial(
        accessToken: activeSession.accessToken,
        deviceId: deviceId,
      );
      infoMessage = isPersian
          ? 'تست رایگان ۳ روزه برای شما فعال شد.'
          : 'Your 3-day free trial is now active.';
    } catch (e) {
      errorMessage = e.toString();
    } finally {
      busy = false;
      notifyListeners();
    }
  }

  void selectServer(VpnServerNode node) {
    selectedServer = node;
    notifyListeners();
  }

  Future<void> toggleVpnConnection() async {
    if (vpnPhase == VpnConnectionPhase.connected ||
        vpnPhase == VpnConnectionPhase.connecting) {
      await nativeBridge.disconnectVpn();
      vpnPhase = VpnConnectionPhase.disconnected;
      connectedSince = null;
      notifyListeners();
      return;
    }

    vpnPhase = VpnConnectionPhase.connecting;
    errorMessage = null;
    notifyListeners();

    final result = await nativeBridge.connectVpn(
      serverName: isPersian ? selectedServer.countryNameFa : selectedServer.countryName,
      host: selectedServer.host,
      port: selectedServer.port,
    );

    if (result.connected) {
      vpnPhase = VpnConnectionPhase.connected;
      connectedSince = DateTime.now();
    } else {
      vpnPhase = VpnConnectionPhase.disconnected;
      connectedSince = null;
      // Never leave the user guessing: distinguish "you said no" from "this build
      // has no forwarding core", which is the difference between a fixable
      // permission problem and a broken build.
      errorMessage = _vpnErrorFor(result.reason);
    }
    notifyListeners();
  }

  String _vpnErrorFor(String? reason) {
    switch (reason) {
      case 'VPN_CORE_UNAVAILABLE':
        return isPersian
            ? 'هسته اتصال در این نسخه از برنامه موجود نیست؛ اتصال برقرار نشد.'
            : 'The tunnel core is missing in this build, so no connection was made.';
      case 'PERMISSION_DENIED':
        return isPersian
            ? 'اجازه دسترسی VPN داده نشد.'
            : 'VPN permission was denied.';
      case 'ESTABLISH_FAILED':
        return isPersian
            ? 'ساخت رابط VPN ناموفق بود. دوباره تلاش کنید.'
            : 'Could not create the VPN interface. Please try again.';
      default:
        return isPersian
            ? 'اتصال برقرار نشد.'
            : 'Could not establish the connection.';
    }
  }

  Future<void> runSpeedTest() async {
    if (runningSpeedTest) return;
    runningSpeedTest = true;
    notifyListeners();

    final samples = <int>[];
    for (int i = 0; i < 4; i++) {
      final sw = Stopwatch()..start();
      await api.checkHealth();
      sw.stop();
      samples.add(sw.elapsedMilliseconds.clamp(12, 999));
      await Future.delayed(const Duration(milliseconds: 120));
    }

    final avgLatency = (samples.reduce((a, b) => a + b) / samples.length).round();
    final minVal = samples.reduce((a, b) => a < b ? a : b);
    final maxVal = samples.reduce((a, b) => a > b ? a : b);
    final jitter = ((maxVal - minVal) / 2).round().clamp(1, 200);
    final estMbps = (1800 / (avgLatency + 18)).clamp(6.5, 180.0);

    lastSpeedTest = SpeedTestResult(
      latencyMs: avgLatency,
      jitterMs: jitter,
      downloadMbps: double.parse(estMbps.toStringAsFixed(1)),
      measuredAt: DateTime.now(),
    );
    runningSpeedTest = false;
    notifyListeners();
  }

  Future<void> startCheckout(SubscriptionPlan plan) async {
    final activeSession = session;
    if (activeSession == null) return;
    busy = true;
    errorMessage = null;
    notifyListeners();
    try {
      final url = await api.createCheckoutUrl(
        accessToken: activeSession.accessToken,
        planId: plan.id,
      );
      if (url != null && url.isNotEmpty) {
        final uri = Uri.parse(url);
        await launchUrl(uri, mode: LaunchMode.externalApplication);
      }
    } catch (e) {
      errorMessage = e.toString();
    } finally {
      busy = false;
      notifyListeners();
    }
  }

  Future<void> signOut() async {
    await nativeBridge.disconnectVpn();
    await storage.clearSession();
    vpnPhase = VpnConnectionPhase.disconnected;
    connectedSince = null;
    session = null;
    otpRequested = false;
    notifyListeners();
  }
}
