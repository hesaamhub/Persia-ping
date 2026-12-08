import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:url_launcher/url_launcher.dart';
import '../core/config/app_env.dart';
import '../data/api_client.dart';
import '../data/auth_storage.dart';
import '../data/models.dart';
import '../data/native_bridge.dart';
import '../data/singbox_config_builder.dart';

class AppController extends ChangeNotifier {
  final ApiClient api;
  final AuthStorage storage;
  final NativeBridge nativeBridge;

  StreamSubscription<VpnConnectResult>? _vpnEventSub;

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
  List<VpnServerNode> servers = const [];
  List<SubscriptionPlan> plans = const [];
  List<UserDevice> devices = const [];
  VpnServerNode? selectedServer;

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

    _vpnEventSub?.cancel();
    _vpnEventSub = nativeBridge.vpnEvents().listen(_handleNativeVpnEvent);

    final initialVpn = await nativeBridge.getVpnStatus();
    _handleNativeVpnEvent(initialVpn, notify: false);

    if (session != null) {
      await refreshUserData();
    } else {
      await refreshPublicData();
    }

    initialized = true;
    notifyListeners();
  }

  @override
  void dispose() {
    _vpnEventSub?.cancel();
    super.dispose();
  }

  void _handleNativeVpnEvent(VpnConnectResult event, {bool notify = true}) {
    if (event.connected && event.state == 'connected') {
      vpnPhase = VpnConnectionPhase.connected;
      connectedSince =
          event.connectedSinceMs != null && event.connectedSinceMs! > 0
              ? DateTime.fromMillisecondsSinceEpoch(event.connectedSinceMs!)
              : (connectedSince ?? DateTime.now());
      errorMessage = null;
    } else if (event.state == 'connecting') {
      vpnPhase = VpnConnectionPhase.connecting;
    } else if (event.state == 'error') {
      vpnPhase = VpnConnectionPhase.disconnected;
      connectedSince = null;
      errorMessage = event.displayError;
    } else {
      vpnPhase = VpnConnectionPhase.disconnected;
      connectedSince = null;
    }
    if (notify) {
      notifyListeners();
    }
  }

  Future<T> _withAuthenticatedCall<T>(
    Future<T> Function(String accessToken) fn,
  ) async {
    final active = session;
    if (active == null) {
      throw const ApiException(401, 'Not authenticated');
    }
    try {
      return await fn(active.accessToken);
    } on ApiException catch (e) {
      if (e.statusCode == 401 && active.refreshToken.length >= 20) {
        final deviceId = await storage.getOrCreateDeviceId();
        final rotated = await api.refreshSession(
          refreshToken: active.refreshToken,
          deviceId: deviceId,
          fallbackUserId: active.userId,
          fallbackEmail: active.email,
          fallbackDisplayName: active.displayName,
        );
        session = rotated;
        await storage.saveSession(rotated);
        return await fn(rotated.accessToken);
      }
      rethrow;
    }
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
      final ent = await _withAuthenticatedCall(api.fetchEntitlement);
      entitlement = ent;
      final cur = session;
      if (cur != null &&
          ((ent.userId.isNotEmpty && ent.userId != cur.userId) ||
              (ent.email.isNotEmpty && ent.email != cur.email))) {
        final updated = cur.copyWith(
          userId: ent.userId.isNotEmpty ? ent.userId : cur.userId,
          email: ent.email.isNotEmpty ? ent.email : cur.email,
        );
        session = updated;
        await storage.saveSession(updated);
      }
    } catch (_) {}

    final currentEnt = entitlement;
    final hasActiveSubscription = currentEnt.isPaid || currentEnt.isTrial;

    try {
      servers = await _withAuthenticatedCall(api.fetchServers);
      if (servers.isEmpty) {
        selectedServer = null;
      } else if (selectedServer == null ||
          !servers.any((s) => s.id == selectedServer!.id)) {
        selectedServer = servers.firstWhere(
          (s) => s.hasRealOutbound,
          orElse: () => servers.first,
        );
      }
    } on ApiException catch (e) {
      if (e.statusCode == 403 && !hasActiveSubscription) {
        servers = const [];
        selectedServer = null;
      } else {
        errorMessage = isPersian
            ? 'دریافت لیست سرورها ناموفق بود: $e'
            : 'Failed to load servers: $e';
      }
    } catch (e) {
      errorMessage = isPersian
          ? 'دریافت لیست سرورها ناموفق بود: $e'
          : 'Failed to load servers: $e';
    }

    try {
      devices = await _withAuthenticatedCall(api.fetchDevices);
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
        fallbackEmail: account.email,
        fallbackDisplayName: account.displayName,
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
      final deviceId = await storage.getOrCreateDeviceId();
      await api.requestEmailOtp(email: email, deviceId: deviceId);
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
      entitlement = await _withAuthenticatedCall(
        (token) => api.claimFreeTrial(accessToken: token),
      );
      infoMessage = isPersian
          ? 'تست رایگان ۳ روزه برای شما فعال شد.'
          : 'Your 3-day free trial is now active.';
      await refreshUserData();
    } catch (e) {
      errorMessage = e.toString();
    } finally {
      busy = false;
      notifyListeners();
    }
  }

  Future<void> removeDevice(String targetDeviceId) async {
    final activeSession = session;
    if (activeSession == null) return;
    busy = true;
    errorMessage = null;
    notifyListeners();
    try {
      await _withAuthenticatedCall(
        (token) => api.deleteDevice(
          accessToken: token,
          deviceId: targetDeviceId,
        ),
      );
      await refreshUserData();
    } catch (e) {
      errorMessage = e.toString();
    } finally {
      busy = false;
      notifyListeners();
    }
  }

  Future<void> verifyReturnedOrder(String? orderId) async {
    if (session == null) return;
    if (orderId != null && orderId.trim().isNotEmpty) {
      try {
        await _withAuthenticatedCall(
          (token) => api.getOrderStatus(
            accessToken: token,
            orderId: orderId.trim(),
          ),
        );
      } catch (_) {}
    }
    api.clearServerCache();
    await refreshUserData();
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

    final target = selectedServer;
    if (target == null) {
      vpnPhase = VpnConnectionPhase.disconnected;
      connectedSince = null;
      errorMessage = isPersian
          ? 'هیچ سروری انتخاب نشده است. لطفاً ابتدا لیست سرورها را به‌روزرسانی کنید.'
          : 'No server selected. Please refresh the server list first.';
      notifyListeners();
      return;
    }

    String configJson;
    try {
      configJson = SingboxConfigBuilder.buildConfigJson(
        target,
        killSwitch: killSwitch,
      );
    } catch (e) {
      vpnPhase = VpnConnectionPhase.disconnected;
      connectedSince = null;
      errorMessage = e.toString();
      notifyListeners();
      return;
    }

    vpnPhase = VpnConnectionPhase.connecting;
    errorMessage = null;
    notifyListeners();

    final serverDisplayName = isPersian
        ? (target.labelFa.isNotEmpty ? target.labelFa : target.countryNameFa)
        : (target.labelEn.isNotEmpty ? target.labelEn : target.countryName);

    final result = await nativeBridge.connectVpn(
      serverName: serverDisplayName,
      configJson: configJson,
    );

    if (result.connected && result.state == 'connected') {
      vpnPhase = VpnConnectionPhase.connected;
      connectedSince =
          result.connectedSinceMs != null && result.connectedSinceMs! > 0
              ? DateTime.fromMillisecondsSinceEpoch(result.connectedSinceMs!)
              : DateTime.now();
      errorMessage = null;
    } else {
      vpnPhase = VpnConnectionPhase.disconnected;
      connectedSince = null;
      errorMessage = result.displayError;
    }
    notifyListeners();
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

    final avgLatency =
        (samples.reduce((a, b) => a + b) / samples.length).round();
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
      final order = await _withAuthenticatedCall(
        (token) => api.createOrder(
          accessToken: token,
          planId: plan.id,
        ),
      );
      final url = order.paymentUrl;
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
    final active = session;
    if (active != null && active.accessToken.isNotEmpty) {
      try {
        await api.logout(
          accessToken: active.accessToken,
          refreshToken:
              active.refreshToken.isNotEmpty ? active.refreshToken : null,
        );
      } catch (_) {}
    }
    await nativeBridge.disconnectVpn();
    await storage.clearSession();
    api.clearServerCache();
    vpnPhase = VpnConnectionPhase.disconnected;
    connectedSince = null;
    session = null;
    servers = const [];
    devices = const [];
    selectedServer = null;
    otpRequested = false;
    notifyListeners();
  }
}
