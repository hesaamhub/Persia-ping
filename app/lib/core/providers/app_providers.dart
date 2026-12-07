import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_custom_tabs/flutter_custom_tabs.dart' as custom_tabs;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../models/models.dart';
import '../network/api_client.dart';
import '../security/security_channel.dart';
import '../storage/secure_storage.dart';
import '../vpn/singbox_config_builder.dart';
import '../vpn/vpn_channel.dart';

// ── Singletons ────────────────────────────────────────────────────────────────

final secureVaultProvider = Provider<SecureVault>((ref) => SecureVault());

final vpnChannelProvider = Provider<VpnPlatformChannel>(
  (ref) => const VpnPlatformChannel(),
);

final securityChannelProvider = Provider<SecurityPlatformChannel>(
  (ref) => const SecurityPlatformChannel(),
);

final apiClientProvider = Provider<PersiaApiClient>(
  (ref) => PersiaApiClient(vault: ref.watch(secureVaultProvider)),
);

// ── Settings Provider ─────────────────────────────────────────────────────────

final settingsProvider =
    StateNotifierProvider<SettingsNotifier, AppSettingsState>(
  (ref) => SettingsNotifier()..load(),
);

class SettingsNotifier extends StateNotifier<AppSettingsState> {
  SettingsNotifier() : super(const AppSettingsState());

  static const _kLocale = 'pp_locale';
  static const _kTheme = 'pp_theme';
  static const _kConnMode = 'pp_conn_mode';
  static const _kAutoConnect = 'pp_auto_connect';
  static const _kDns = 'pp_dns_preset';
  static const _kSplitMode = 'pp_split_mode';
  static const _kSplitPkgs = 'pp_split_pkgs';
  static const _kOnboarding = 'pp_onboarding_done';

  Future<void> load() async {
    final prefs = await SharedPreferences.getInstance();
    final locale = prefs.getString(_kLocale) ?? 'fa';
    final themeIndex = prefs.getInt(_kTheme) ?? ThemeMode.system.index;
    final modeIndex = prefs.getInt(_kConnMode) ?? ConnectionMode.auto.index;
    final splitIndex = prefs.getInt(_kSplitMode) ?? SplitTunnelMode.off.index;

    state = AppSettingsState(
      localeCode: locale,
      themeMode: ThemeMode.values[themeIndex.clamp(0, ThemeMode.values.length - 1)],
      connectionMode: ConnectionMode.values[modeIndex.clamp(0, ConnectionMode.values.length - 1)],
      autoConnectOnLaunch: prefs.getBool(_kAutoConnect) ?? false,
      dnsPreset: DnsPreset.fromId(prefs.getString(_kDns)),
      splitTunnelMode: SplitTunnelMode.values[splitIndex.clamp(0, SplitTunnelMode.values.length - 1)],
      splitTunnelPackages: prefs.getStringList(_kSplitPkgs) ?? const [],
      onboardingCompleted: prefs.getBool(_kOnboarding) ?? false,
    );
  }

  Future<void> setLocale(String localeCode) async {
    state = state.copyWith(localeCode: localeCode);
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_kLocale, localeCode);
  }

  Future<void> setThemeMode(ThemeMode mode) async {
    state = state.copyWith(themeMode: mode);
    final prefs = await SharedPreferences.getInstance();
    await prefs.setInt(_kTheme, mode.index);
  }

  Future<void> setConnectionMode(ConnectionMode mode) async {
    state = state.copyWith(connectionMode: mode);
    final prefs = await SharedPreferences.getInstance();
    await prefs.setInt(_kConnMode, mode.index);
  }

  Future<void> setAutoConnect(bool enabled) async {
    state = state.copyWith(autoConnectOnLaunch: enabled);
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_kAutoConnect, enabled);
  }

  Future<void> setDnsPreset(DnsPreset preset) async {
    state = state.copyWith(dnsPreset: preset);
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_kDns, preset.id);
  }

  Future<void> setSplitTunnel({
    required SplitTunnelMode mode,
    required List<String> packages,
  }) async {
    state = state.copyWith(
      splitTunnelMode: mode,
      splitTunnelPackages: packages,
    );
    final prefs = await SharedPreferences.getInstance();
    await prefs.setInt(_kSplitMode, mode.index);
    await prefs.setStringList(_kSplitPkgs, packages);
  }

  Future<void> completeOnboarding() async {
    state = state.copyWith(onboardingCompleted: true);
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_kOnboarding, true);
  }
}

// ── Auth Provider ─────────────────────────────────────────────────────────────

enum AuthStatus { unknown, unauthenticated, authenticated }

class AuthState {
  const AuthState({
    this.status = AuthStatus.unknown,
    this.isBusy = false,
    this.errorMessage,
    this.pendingEmail,
  });

  final AuthStatus status;
  final bool isBusy;
  final String? errorMessage;
  final String? pendingEmail;

  AuthState copyWith({
    AuthStatus? status,
    bool? isBusy,
    String? errorMessage,
    String? pendingEmail,
    bool clearError = false,
    bool clearEmail = false,
  }) {
    return AuthState(
      status: status ?? this.status,
      isBusy: isBusy ?? this.isBusy,
      errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
      pendingEmail: clearEmail ? null : (pendingEmail ?? this.pendingEmail),
    );
  }
}

final authProvider = StateNotifierProvider<AuthNotifier, AuthState>(
  (ref) => AuthNotifier(ref)..restoreSession(),
);

class AuthNotifier extends StateNotifier<AuthState> {
  AuthNotifier(this._ref) : super(const AuthState());

  final Ref _ref;
  final GoogleSignIn _googleSignIn = GoogleSignIn(scopes: const ['email']);

  Future<void> restoreSession() async {
    final token = await _ref.read(secureVaultProvider).getAccessToken();
    if (token != null && token.isNotEmpty) {
      state = state.copyWith(status: AuthStatus.authenticated, clearError: true);
    } else {
      state = state.copyWith(status: AuthStatus.unauthenticated, clearError: true);
    }
  }

  Future<bool> signInWithGoogle() async {
    state = state.copyWith(isBusy: true, clearError: true);
    try {
      final account = await _googleSignIn.signIn();
      if (account == null) {
        state = state.copyWith(isBusy: false);
        return false;
      }
      final auth = await account.authentication;
      final idToken = auth.idToken;
      if (idToken == null || idToken.isEmpty) {
        throw StateError('Google sign-in did not return an ID token');
      }
      final api = _ref.read(apiClientProvider);
      final security = _ref.read(securityChannelProvider);
      final nonce = await api.fetchAttestationNonce();
      final integrityToken =
          nonce != null ? await security.requestPlayIntegrityToken(nonce) : null;
      final risk = await security.getRiskSignals();

      await api.loginWithGoogle(
        idToken: idToken,
        deviceLabel: 'Android',
        integrityToken: integrityToken,
        riskSignals: risk,
      );
      state = state.copyWith(
        status: AuthStatus.authenticated,
        isBusy: false,
        clearError: true,
      );
      return true;
    } catch (_) {
      state = state.copyWith(
        isBusy: false,
        errorMessage: 'google_signin_failed',
      );
      return false;
    }
  }

  Future<bool> requestEmailOtp(String email) async {
    state = state.copyWith(isBusy: true, clearError: true);
    try {
      await _ref.read(apiClientProvider).requestEmailCode(email);
      state = state.copyWith(
        isBusy: false,
        pendingEmail: email.trim().toLowerCase(),
        clearError: true,
      );
      return true;
    } catch (_) {
      state = state.copyWith(
        isBusy: false,
        errorMessage: 'otp_request_failed',
      );
      return false;
    }
  }

  Future<bool> verifyEmailOtp(String code) async {
    final email = state.pendingEmail;
    if (email == null || email.isEmpty) return false;

    state = state.copyWith(isBusy: true, clearError: true);
    try {
      final api = _ref.read(apiClientProvider);
      final security = _ref.read(securityChannelProvider);
      final nonce = await api.fetchAttestationNonce();
      final integrityToken =
          nonce != null ? await security.requestPlayIntegrityToken(nonce) : null;
      final risk = await security.getRiskSignals();

      await api.verifyEmailCode(
        email: email,
        code: code,
        deviceLabel: 'Android',
        integrityToken: integrityToken,
        riskSignals: risk,
      );
      state = state.copyWith(
        status: AuthStatus.authenticated,
        isBusy: false,
        clearEmail: true,
        clearError: true,
      );
      return true;
    } catch (_) {
      state = state.copyWith(
        isBusy: false,
        errorMessage: 'otp_verify_failed',
      );
      return false;
    }
  }

  void clearPendingEmail() {
    state = state.copyWith(clearEmail: true, clearError: true);
  }

  Future<void> logout() async {
    state = state.copyWith(isBusy: true);
    await _ref.read(vpnControllerProvider.notifier).disconnect();
    await _ref.read(apiClientProvider).logout();
    try {
      await _googleSignIn.signOut();
    } catch (_) {}
    _ref.invalidate(serversProvider);
    _ref.invalidate(accountProvider);
    state = const AuthState(status: AuthStatus.unauthenticated);
  }

  Future<bool> deleteAccount() async {
    state = state.copyWith(isBusy: true, clearError: true);
    try {
      await _ref.read(vpnControllerProvider.notifier).disconnect();
      await _ref.read(apiClientProvider).deleteAccount();
      _ref.invalidate(serversProvider);
      _ref.invalidate(accountProvider);
      state = const AuthState(status: AuthStatus.unauthenticated);
      return true;
    } catch (_) {
      state = state.copyWith(isBusy: false, errorMessage: 'delete_failed');
      return false;
    }
  }
}

// ── Servers Provider (ETag + 2-min URL-test Ping Cache + Favorites) ──────────

class ServersState {
  const ServersState({
    this.categories = const [],
    this.servers = const [],
    this.favorites = const <String>{},
    this.selectedServerId,
    this.isLoading = false,
    this.recentlyUpdated = false,
    this.errorMessage,
  });

  final List<ServerCategory> categories;
  final List<VpnServer> servers;
  final Set<String> favorites;
  final String? selectedServerId;
  final bool isLoading;
  final bool recentlyUpdated;
  final String? errorMessage;

  VpnServer? get selectedServer {
    if (servers.isEmpty) return null;
    if (selectedServerId != null) {
      for (final s in servers) {
        if (s.id == selectedServerId) return s;
      }
    }
    return bestAutoServer;
  }

  /// Auto mode selects the non-Iran server with the lowest measured ping.
  VpnServer? get bestAutoServer {
    if (servers.isEmpty) return null;
    final candidates = servers.where((s) => !s.isIranGateway).toList();
    final pool = candidates.isNotEmpty ? candidates : List<VpnServer>.from(servers);
    pool.sort((a, b) => (a.pingMs ?? 9999).compareTo(b.pingMs ?? 9999));
    return pool.first;
  }

  ServersState copyWith({
    List<ServerCategory>? categories,
    List<VpnServer>? servers,
    Set<String>? favorites,
    String? selectedServerId,
    bool clearSelected = false,
    bool? isLoading,
    bool? recentlyUpdated,
    String? errorMessage,
    bool clearError = false,
  }) {
    return ServersState(
      categories: categories ?? this.categories,
      servers: servers ?? this.servers,
      favorites: favorites ?? this.favorites,
      selectedServerId:
          clearSelected ? null : (selectedServerId ?? this.selectedServerId),
      isLoading: isLoading ?? this.isLoading,
      recentlyUpdated: recentlyUpdated ?? this.recentlyUpdated,
      errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
    );
  }
}

final serversProvider = StateNotifierProvider<ServersNotifier, ServersState>(
  (ref) => ServersNotifier(ref),
);

class ServersNotifier extends StateNotifier<ServersState> {
  ServersNotifier(this._ref) : super(const ServersState());

  final Ref _ref;
  static const int _pingCacheTtlMs = 120000; // 2 minutes

  Future<void> loadInitial() async {
    final vault = _ref.read(secureVaultProvider);
    final favs = await vault.readFavorites();
    final cached = await _ref.read(apiClientProvider).readCachedServers();
    if (cached != null) {
      state = state.copyWith(
        categories: cached.categories,
        servers: cached.servers,
        favorites: favs,
      );
    } else {
      state = state.copyWith(favorites: favs);
    }
    await refresh(force: false);
  }

  Future<void> refresh({bool force = false}) async {
    state = state.copyWith(isLoading: true, clearError: true);
    try {
      final payload = await _ref.read(apiClientProvider).fetchServers(force: force);
      // Preserve recently cached live pings (< 2 min) across catalog refreshes
      final existingById = {for (final s in state.servers) s.id: s};
      final nowMs = DateTime.now().millisecondsSinceEpoch;
      final merged = payload.servers.map((server) {
        final prev = existingById[server.id];
        if (prev?.pingMs != null &&
            prev?.pingUpdatedAtMs != null &&
            (nowMs - prev!.pingUpdatedAtMs!) < _pingCacheTtlMs) {
          return server.copyWith(
            pingMs: prev.pingMs,
            pingUpdatedAtMs: prev.pingUpdatedAtMs,
          );
        }
        return server;
      }).toList();

      state = state.copyWith(
        categories: payload.categories,
        servers: merged,
        isLoading: false,
        recentlyUpdated: !payload.notModified,
      );

      if (!payload.notModified) {
        unawaited(
          Future<void>.delayed(const Duration(seconds: 3), () {
            if (mounted) {
              state = state.copyWith(recentlyUpdated: false);
            }
          }),
        );
      }
      unawaited(measurePingsIfStale());
    } catch (_) {
      state = state.copyWith(isLoading: false, errorMessage: 'servers_fetch_failed');
    }
  }

  /// Measures latency via core URL-test and caches results for 2 minutes.
  Future<void> measurePingsIfStale({bool force = false}) async {
    if (state.servers.isEmpty) return;
    final nowMs = DateTime.now().millisecondsSinceEpoch;
    final vpn = _ref.read(vpnChannelProvider);
    final updated = List<VpnServer>.from(state.servers);
    bool changed = false;

    for (int i = 0; i < updated.length; i++) {
      final srv = updated[i];
      final isFresh = !force &&
          srv.pingMs != null &&
          srv.pingUpdatedAtMs != null &&
          (nowMs - srv.pingUpdatedAtMs!) < _pingCacheTtlMs;
      if (isFresh) continue;

      final ping = await vpn.runUrlTest();
      if (ping != null) {
        updated[i] = srv.copyWith(pingMs: ping, pingUpdatedAtMs: nowMs);
        changed = true;
      }
    }
    if (changed && mounted) {
      state = state.copyWith(servers: updated);
    }
  }

  void selectServer(String? serverId) {
    if (serverId == null) {
      state = state.copyWith(clearSelected: true);
    } else {
      state = state.copyWith(selectedServerId: serverId);
    }
  }

  Future<void> toggleFavorite(String serverId) async {
    final next = Set<String>.from(state.favorites);
    if (next.contains(serverId)) {
      next.remove(serverId);
    } else {
      next.add(serverId);
    }
    state = state.copyWith(favorites: next);
    await _ref.read(secureVaultProvider).saveFavorites(next);
  }
}

// ── VPN Controller Provider ───────────────────────────────────────────────────

final vpnControllerProvider = StateNotifierProvider<VpnController, VpnStats>(
  (ref) => VpnController(ref),
);

class VpnController extends StateNotifier<VpnStats> {
  VpnController(this._ref) : super(const VpnStats()) {
    _init();
  }

  final Ref _ref;
  StreamSubscription<VpnStats>? _sub;

  Future<void> _init() async {
    final channel = _ref.read(vpnChannelProvider);
    state = await channel.getState();
    _sub = channel.watchStats().listen((stats) {
      final prev = state.state;
      state = stats;
      // On any connection failure, trigger an immediate catalog refresh in case nodes changed
      if (stats.state == VpnConnectionState.error && prev != VpnConnectionState.error) {
        unawaited(_ref.read(serversProvider.notifier).refresh(force: true));
      }
    });
  }

  Future<void> toggleConnection() async {
    if (state.state == VpnConnectionState.connected ||
        state.state == VpnConnectionState.connecting) {
      await disconnect();
    } else {
      await connect();
    }
  }

  Future<void> connect({VpnServer? explicitServer}) async {
    final settings = _ref.read(settingsProvider);
    final serversState = _ref.read(serversProvider);

    final target = explicitServer ??
        (settings.connectionMode == ConnectionMode.auto
            ? serversState.bestAutoServer
            : serversState.selectedServer);

    if (target == null) {
      await _ref.read(serversProvider.notifier).refresh(force: true);
      return;
    }

    if (explicitServer != null) {
      _ref.read(serversProvider.notifier).selectServer(explicitServer.id);
    }

    state = state.copyWith(state: VpnConnectionState.connecting);
    try {
      final configJson = SingboxConfigBuilder.buildConfigJson(
        server: target,
        dnsPreset: settings.dnsPreset,
        splitTunnelMode: settings.splitTunnelMode,
        splitTunnelPackages: settings.splitTunnelPackages,
      );

      final includes = settings.splitTunnelMode == SplitTunnelMode.include
          ? settings.splitTunnelPackages
          : const <String>[];
      final excludes = settings.splitTunnelMode == SplitTunnelMode.exclude
          ? settings.splitTunnelPackages
          : const <String>[];

      await _ref.read(vpnChannelProvider).connect(
            configJson: configJson,
            serverLabel: target.displayLabel(settings.isFa),
            includePackages: includes,
            excludePackages: excludes,
          );
    } catch (_) {
      state = state.copyWith(
        state: VpnConnectionState.error,
        errorCode: 'CONNECT_FAILED',
      );
      unawaited(_ref.read(serversProvider.notifier).refresh(force: true));
    }
  }

  Future<void> disconnect() async {
    try {
      await _ref.read(vpnChannelProvider).disconnect();
    } finally {
      state = const VpnStats(state: VpnConnectionState.disconnected);
    }
  }

  @override
  void dispose() {
    unawaited(_sub?.cancel());
    super.dispose();
  }
}

// ── Account & Payments Provider ───────────────────────────────────────────────

class AccountState {
  const AccountState({
    this.profile,
    this.devices = const [],
    this.plans = const [],
    this.isLoading = false,
    this.activeOrderId,
    this.paymentBanner,
  });

  final UserProfile? profile;
  final List<DeviceSlot> devices;
  final List<PlanItem> plans;
  final bool isLoading;
  final String? activeOrderId;
  final String? paymentBanner;

  AccountState copyWith({
    UserProfile? profile,
    List<DeviceSlot>? devices,
    List<PlanItem>? plans,
    bool? isLoading,
    String? activeOrderId,
    String? paymentBanner,
    bool clearBanner = false,
  }) {
    return AccountState(
      profile: profile ?? this.profile,
      devices: devices ?? this.devices,
      plans: plans ?? this.plans,
      isLoading: isLoading ?? this.isLoading,
      activeOrderId: activeOrderId ?? this.activeOrderId,
      paymentBanner: clearBanner ? null : (paymentBanner ?? this.paymentBanner),
    );
  }
}

final accountProvider = StateNotifierProvider<AccountNotifier, AccountState>(
  (ref) => AccountNotifier(ref),
);

class AccountNotifier extends StateNotifier<AccountState> {
  AccountNotifier(this._ref) : super(const AccountState());

  final Ref _ref;

  Future<void> refreshAll() async {
    state = state.copyWith(isLoading: true);
    try {
      final api = _ref.read(apiClientProvider);
      final results = await Future.wait<dynamic>([
        api.fetchMe(),
        api.fetchDevices(),
        api.fetchPlans(),
      ]);
      state = state.copyWith(
        profile: results[0] as UserProfile,
        devices: results[1] as List<DeviceSlot>,
        plans: results[2] as List<PlanItem>,
        isLoading: false,
      );
    } catch (_) {
      state = state.copyWith(isLoading: false);
    }
  }

  Future<bool> claimFreeTrial() async {
    state = state.copyWith(isLoading: true, clearBanner: true);
    try {
      final api = _ref.read(apiClientProvider);
      final security = _ref.read(securityChannelProvider);
      final nonce = await api.fetchAttestationNonce();
      final token =
          nonce != null ? await security.requestPlayIntegrityToken(nonce) : null;
      final risk = await security.getRiskSignals();
      await api.claimTrial(integrityToken: token, riskSignals: risk);
      await refreshAll();
      await _ref.read(serversProvider.notifier).refresh(force: true);
      return true;
    } catch (_) {
      state = state.copyWith(isLoading: false);
      return false;
    }
  }

  Future<void> removeDevice(String deviceId) async {
    await _ref.read(apiClientProvider).removeDevice(deviceId);
    await refreshAll();
  }

  /// Creates a backend payment order and opens checkout in Android Custom Tabs
  /// (never an embedded WebView).
  Future<void> startPlanCheckout(String planCode) async {
    state = state.copyWith(isLoading: true, clearBanner: true);
    try {
      final order = await _ref.read(apiClientProvider).createOrder(planCode);
      state = state.copyWith(isLoading: false, activeOrderId: order.id);
      final url = order.checkoutUrl;
      if (url != null && url.startsWith('https://')) {
        await custom_tabs.launchUrl(
          Uri.parse(url),
          customTabsOptions: const custom_tabs.CustomTabsOptions(
            showTitle: true,
            urlBarHidingEnabled: true,
          ),
        );
      }
    } catch (_) {
      state = state.copyWith(isLoading: false);
    }
  }

  /// Polls backend order verification after returning via verified deep link.
  Future<void> verifyOrderAfterReturn(String? orderIdFromLink) async {
    final orderId = orderIdFromLink ?? state.activeOrderId;
    if (orderId == null || orderId.isEmpty) return;

    final api = _ref.read(apiClientProvider);
    for (int attempt = 0; attempt < 8; attempt++) {
      try {
        final order = await api.fetchOrderStatus(orderId);
        if (order.isPaid) {
          state = state.copyWith(paymentBanner: 'paid');
          await refreshAll();
          await _ref.read(serversProvider.notifier).refresh(force: true);
          return;
        }
        if (order.isFailed) {
          state = state.copyWith(paymentBanner: 'failed');
          return;
        }
      } catch (_) {}
      await Future<void>.delayed(const Duration(seconds: 2));
    }
  }
}

// ── Speed Test Provider ───────────────────────────────────────────────────────

class SpeedTestState {
  const SpeedTestState({
    this.isRunning = false,
    this.downloadMbps = 0.0,
    this.uploadMbps = 0.0,
    this.pingMs,
    this.ipAddress = '—',
  });

  final bool isRunning;
  final double downloadMbps;
  final double uploadMbps;
  final int? pingMs;
  final String ipAddress;

  SpeedTestState copyWith({
    bool? isRunning,
    double? downloadMbps,
    double? uploadMbps,
    int? pingMs,
    String? ipAddress,
  }) {
    return SpeedTestState(
      isRunning: isRunning ?? this.isRunning,
      downloadMbps: downloadMbps ?? this.downloadMbps,
      uploadMbps: uploadMbps ?? this.uploadMbps,
      pingMs: pingMs ?? this.pingMs,
      ipAddress: ipAddress ?? this.ipAddress,
    );
  }
}

final speedTestProvider =
    StateNotifierProvider<SpeedTestNotifier, SpeedTestState>(
  (ref) => SpeedTestNotifier(ref),
);

class SpeedTestNotifier extends StateNotifier<SpeedTestState> {
  SpeedTestNotifier(this._ref) : super(const SpeedTestState());

  final Ref _ref;

  Future<void> startTest() async {
    if (state.isRunning) return;
    state = state.copyWith(isRunning: true);
    try {
      final result =
          await _ref.read(apiClientProvider).runFirstPartySpeedTest();
      state = SpeedTestState(
        isRunning: false,
        downloadMbps: result.downloadMbps,
        uploadMbps: result.uploadMbps,
        pingMs: result.pingMs,
        ipAddress: result.ipAddress,
      );
    } catch (_) {
      state = state.copyWith(isRunning: false);
    }
  }
}
