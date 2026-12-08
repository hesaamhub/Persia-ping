/// Data models and strict request/response DTOs matching `backend/app/schemas/api.py`.
class RiskSignalsPayload {
  final bool isRooted;
  final bool isEmulator;
  final bool isDebuggerAttached;
  final bool isHookingDetected;

  const RiskSignalsPayload({
    this.isRooted = false,
    this.isEmulator = false,
    this.isDebuggerAttached = false,
    this.isHookingDetected = false,
  });

  factory RiskSignalsPayload.fromMap(Map<String, dynamic> raw) {
    return RiskSignalsPayload(
      isRooted: raw['is_rooted'] == true,
      isEmulator: raw['is_emulator'] == true,
      isDebuggerAttached: raw['is_debugger_attached'] == true,
      isHookingDetected: raw['is_hooking_detected'] == true,
    );
  }

  Map<String, dynamic> toJson() => {
        'is_rooted': isRooted,
        'is_emulator': isEmulator,
        'is_debugger_attached': isDebuggerAttached,
        'is_hooking_detected': isHookingDetected,
      };
}

class AttestNonceResponse {
  final String nonce;
  final int expiresInSeconds;

  const AttestNonceResponse({
    required this.nonce,
    this.expiresInSeconds = 300,
  });

  factory AttestNonceResponse.fromJson(Map<String, dynamic> json) {
    return AttestNonceResponse(
      nonce: (json['nonce'] ?? '').toString(),
      expiresInSeconds: (json['expires_in_seconds'] as num?)?.toInt() ?? 300,
    );
  }
}

class GoogleAuthRequest {
  final String idToken;
  final String deviceId;
  final String deviceLabel;
  final String? integrityToken;
  final String? integrityNonce;
  final RiskSignalsPayload riskSignals;

  const GoogleAuthRequest({
    required this.idToken,
    required this.deviceId,
    this.deviceLabel = 'Android Device',
    this.integrityToken,
    this.integrityNonce,
    this.riskSignals = const RiskSignalsPayload(),
  });

  Map<String, dynamic> toJson() => {
        'id_token': idToken,
        'device_id': deviceId,
        'device_label': _sanitizeDeviceLabel(deviceLabel),
        if (integrityToken != null && integrityToken!.isNotEmpty)
          'integrity_token': integrityToken,
        if (integrityNonce != null && integrityNonce!.isNotEmpty)
          'integrity_nonce': integrityNonce,
        'risk_signals': riskSignals.toJson(),
      };
}

class EmailOtpRequest {
  final String email;
  final String deviceId;

  const EmailOtpRequest({
    required this.email,
    required this.deviceId,
  });

  Map<String, dynamic> toJson() => {
        'email': email.trim(),
        'device_id': deviceId,
      };
}

class EmailOtpRequestResponse {
  final bool sent;
  final int expiresInSeconds;
  final int resendCooldownSeconds;

  const EmailOtpRequestResponse({
    required this.sent,
    this.expiresInSeconds = 600,
    this.resendCooldownSeconds = 60,
  });

  factory EmailOtpRequestResponse.fromJson(Map<String, dynamic> json) {
    return EmailOtpRequestResponse(
      sent: json['sent'] == true,
      expiresInSeconds: (json['expires_in_seconds'] as num?)?.toInt() ?? 600,
      resendCooldownSeconds:
          (json['resend_cooldown_seconds'] as num?)?.toInt() ?? 60,
    );
  }
}

class EmailOtpVerifyRequest {
  final String email;
  final String code;
  final String deviceId;
  final String deviceLabel;
  final String? integrityToken;
  final String? integrityNonce;
  final RiskSignalsPayload riskSignals;

  const EmailOtpVerifyRequest({
    required this.email,
    required this.code,
    required this.deviceId,
    this.deviceLabel = 'Android Device',
    this.integrityToken,
    this.integrityNonce,
    this.riskSignals = const RiskSignalsPayload(),
  });

  Map<String, dynamic> toJson() => {
        'email': email.trim(),
        'code': code.trim(),
        'device_id': deviceId,
        'device_label': _sanitizeDeviceLabel(deviceLabel),
        if (integrityToken != null && integrityToken!.isNotEmpty)
          'integrity_token': integrityToken,
        if (integrityNonce != null && integrityNonce!.isNotEmpty)
          'integrity_nonce': integrityNonce,
        'risk_signals': riskSignals.toJson(),
      };
}

class RefreshTokenRequest {
  final String refreshToken;
  final String deviceId;

  const RefreshTokenRequest({
    required this.refreshToken,
    required this.deviceId,
  });

  Map<String, dynamic> toJson() => {
        'refresh_token': refreshToken,
        'device_id': deviceId,
      };
}

class LogoutRequest {
  final String? refreshToken;

  const LogoutRequest({this.refreshToken});

  Map<String, dynamic> toJson() => {
        if (refreshToken != null && refreshToken!.isNotEmpty)
          'refresh_token': refreshToken,
      };
}

class TrialClaimRequest {
  final String? integrityToken;
  final String? integrityNonce;
  final RiskSignalsPayload riskSignals;

  const TrialClaimRequest({
    this.integrityToken,
    this.integrityNonce,
    this.riskSignals = const RiskSignalsPayload(),
  });

  Map<String, dynamic> toJson() => {
        if (integrityToken != null && integrityToken!.isNotEmpty)
          'integrity_token': integrityToken,
        if (integrityNonce != null && integrityNonce!.isNotEmpty)
          'integrity_nonce': integrityNonce,
        'risk_signals': riskSignals.toJson(),
      };
}

class TrialClaimResponse {
  final bool claimed;
  final String kind;
  final DateTime? expiresAt;
  final int? dataLimitBytes;
  final int maxDevices;
  final bool hasGaming;

  const TrialClaimResponse({
    required this.claimed,
    required this.kind,
    this.expiresAt,
    this.dataLimitBytes,
    this.maxDevices = 1,
    this.hasGaming = false,
  });

  factory TrialClaimResponse.fromJson(Map<String, dynamic> json) {
    return TrialClaimResponse(
      claimed: json['claimed'] == true,
      kind: (json['kind'] ?? 'trial').toString(),
      expiresAt: json['expires_at'] != null
          ? DateTime.tryParse(json['expires_at'].toString())
          : null,
      dataLimitBytes: (json['data_limit_bytes'] as num?)?.toInt(),
      maxDevices: (json['max_devices'] as num?)?.toInt() ?? 1,
      hasGaming: json['has_gaming'] == true,
    );
  }
}

class CreateOrderRequest {
  final String planId;

  const CreateOrderRequest({required this.planId});

  Map<String, dynamic> toJson() => {
        'plan_id': planId,
      };
}

class OrderInfo {
  final String id;
  final String orderCode;
  final String planId;
  final int amountToman;
  final int amountRial;
  final String currency;
  final String status;
  final String? paymentUrl;
  final DateTime? expiresAt;
  final DateTime? paidAt;

  const OrderInfo({
    required this.id,
    required this.orderCode,
    required this.planId,
    required this.amountToman,
    required this.amountRial,
    this.currency = 'IRR',
    required this.status,
    this.paymentUrl,
    this.expiresAt,
    this.paidAt,
  });

  factory OrderInfo.fromJson(Map<String, dynamic> json) {
    return OrderInfo(
      id: (json['id'] ?? '').toString(),
      orderCode: (json['order_code'] ?? '').toString(),
      planId: (json['plan_id'] ?? '').toString(),
      amountToman: (json['amount_toman'] as num?)?.toInt() ?? 0,
      amountRial: (json['amount_rial'] as num?)?.toInt() ?? 0,
      currency: (json['currency'] ?? 'IRR').toString(),
      status: (json['status'] ?? 'pending').toString(),
      paymentUrl: json['payment_url']?.toString(),
      expiresAt: json['expires_at'] != null
          ? DateTime.tryParse(json['expires_at'].toString())
          : null,
      paidAt: json['paid_at'] != null
          ? DateTime.tryParse(json['paid_at'].toString())
          : null,
    );
  }
}

class UserDevice {
  final String id;
  final String deviceLabel;
  final String platform;
  final int? slotIndex;
  final bool isCurrent;
  final DateTime? lastSeenAt;

  const UserDevice({
    required this.id,
    required this.deviceLabel,
    required this.platform,
    this.slotIndex,
    this.isCurrent = false,
    this.lastSeenAt,
  });

  factory UserDevice.fromJson(Map<String, dynamic> json) {
    return UserDevice(
      id: (json['id'] ?? '').toString(),
      deviceLabel: (json['device_label'] ?? 'Android Device').toString(),
      platform: (json['platform'] ?? 'android').toString(),
      slotIndex: (json['slot_index'] as num?)?.toInt(),
      isCurrent: json['is_current'] == true,
      lastSeenAt: json['last_seen_at'] != null
          ? DateTime.tryParse(json['last_seen_at'].toString())
          : null,
    );
  }
}

class RemoteAppConfig {
  final bool emailOtpEnabled;
  final bool playIntegrityEnforced;
  final bool showNoLogsClaim;
  final String minSupportedVersion;
  final String latestVersion;
  final bool forceUpdate;
  final bool maintenanceMode;
  final String maintenanceMessage;
  final bool broadcastBannerEnabled;
  final String broadcastBannerFa;
  final String broadcastBannerEn;
  final String supportHandle;
  final String supportTelegramUrl;

  const RemoteAppConfig({
    this.emailOtpEnabled = false,
    this.playIntegrityEnforced = false,
    this.showNoLogsClaim = false,
    this.minSupportedVersion = '1.0.0',
    this.latestVersion = '1.0.0',
    this.forceUpdate = false,
    this.maintenanceMode = false,
    this.maintenanceMessage = '',
    this.broadcastBannerEnabled = false,
    this.broadcastBannerFa = '',
    this.broadcastBannerEn = '',
    this.supportHandle = '@Echclub_Admin',
    this.supportTelegramUrl = 'https://t.me/Echclub_Admin',
  });

  String get minAppVersion => minSupportedVersion;

  factory RemoteAppConfig.fromJson(Map<String, dynamic> json) {
    return RemoteAppConfig(
      emailOtpEnabled: json['email_otp_enabled'] == true,
      playIntegrityEnforced: json['play_integrity_enforce'] == true ||
          json['play_integrity_enforced'] == true,
      showNoLogsClaim: json['show_no_logs_claim'] == true,
      minSupportedVersion:
          (json['min_supported_version'] ?? json['min_app_version'] ?? '1.0.0')
              .toString(),
      latestVersion: (json['latest_version'] ?? '1.0.0').toString(),
      forceUpdate: json['force_update'] == true,
      maintenanceMode: json['maintenance_mode'] == true,
      maintenanceMessage: (json['maintenance_message'] ?? '').toString(),
      broadcastBannerEnabled: json['broadcast_banner_enabled'] == true,
      broadcastBannerFa: (json['broadcast_banner_fa'] ?? '').toString(),
      broadcastBannerEn: (json['broadcast_banner_en'] ?? '').toString(),
      supportHandle: (json['support_handle'] ?? '@Echclub_Admin').toString(),
      supportTelegramUrl:
          (json['support_telegram_url'] ?? 'https://t.me/Echclub_Admin')
              .toString(),
    );
  }
}

class AuthSession {
  final String accessToken;
  final String refreshToken;
  final String tokenType;
  final int expiresInSeconds;
  final String userId;
  final String email;
  final String? displayName;

  const AuthSession({
    required this.accessToken,
    required this.refreshToken,
    this.tokenType = 'bearer',
    this.expiresInSeconds = 900,
    required this.userId,
    required this.email,
    this.displayName,
  });

  AuthSession copyWith({
    String? accessToken,
    String? refreshToken,
    String? tokenType,
    int? expiresInSeconds,
    String? userId,
    String? email,
    String? displayName,
  }) {
    return AuthSession(
      accessToken: accessToken ?? this.accessToken,
      refreshToken: refreshToken ?? this.refreshToken,
      tokenType: tokenType ?? this.tokenType,
      expiresInSeconds: expiresInSeconds ?? this.expiresInSeconds,
      userId: userId ?? this.userId,
      email: email ?? this.email,
      displayName: displayName ?? this.displayName,
    );
  }

  factory AuthSession.fromJson(
    Map<String, dynamic> json, {
    String fallbackUserId = '',
    String fallbackEmail = '',
    String? fallbackDisplayName,
  }) {
    final user = (json['user'] as Map<String, dynamic>?) ?? const {};
    return AuthSession(
      accessToken: (json['access_token'] ?? '').toString(),
      refreshToken: (json['refresh_token'] ?? '').toString(),
      tokenType: (json['token_type'] ?? 'bearer').toString(),
      expiresInSeconds:
          (json['expires_in_seconds'] as num?)?.toInt() ?? 900,
      userId: (user['id'] ?? json['user_id'] ?? fallbackUserId).toString(),
      email: (user['email'] ?? json['email'] ?? fallbackEmail).toString(),
      displayName: user['display_name']?.toString() ??
          user['name']?.toString() ??
          json['display_name']?.toString() ??
          fallbackDisplayName,
    );
  }
}

class UserEntitlement {
  final String userId;
  final String email;
  final String planName;
  final String planNameFa;
  final String status;
  final bool isPaid;
  final bool isTrial;
  final bool trialEligible;
  final int trialDay;
  final int trialTotalDays;
  final int dailyLimitMb;
  final int dailyUsedMb;
  final int devicesUsed;
  final int maxDevices;
  final bool hasGaming;
  final bool showNoLogsClaim;
  final String supportHandle;
  final String supportTelegramUrl;
  final DateTime? expiresAt;

  const UserEntitlement({
    this.userId = '',
    this.email = '',
    this.planName = 'Free Tier',
    this.planNameFa = 'رایگان',
    this.status = 'free',
    this.isPaid = false,
    this.isTrial = false,
    this.trialEligible = false,
    this.trialDay = 1,
    this.trialTotalDays = 3,
    this.dailyLimitMb = 100,
    this.dailyUsedMb = 0,
    this.devicesUsed = 0,
    this.maxDevices = 0,
    this.hasGaming = false,
    this.showNoLogsClaim = true,
    this.supportHandle = '@Echclub_Admin',
    this.supportTelegramUrl = 'https://t.me/Echclub_Admin',
    this.expiresAt,
  });

  double get usageRatio {
    if (isPaid || dailyLimitMb <= 0) return 0;
    return (dailyUsedMb / dailyLimitMb).clamp(0.0, 1.0);
  }

  factory UserEntitlement.fromJson(Map<String, dynamic> json) {
    // Handle backend MeResponse (`subscription` nested dict) as well as
    // TrialClaimResponse (`claimed: true, kind: 'trial'`) and direct maps.
    final rawSub = json['subscription'];
    if (rawSub is Map) {
      final sub = Map<String, dynamic>.from(
        rawSub.map((k, v) => MapEntry(k.toString(), v)),
      );
      final kind = (sub['kind'] ?? '').toString().toLowerCase();
      final subStatus = (sub['status'] ?? 'active').toString().toLowerCase();
      final isTrial = kind == 'trial';
      final isPaid = kind == 'paid' || (!isTrial && subStatus == 'active');
      final daysLeft = (sub['days_left'] as num?)?.toInt() ?? 0;
      const trialTotalDays = 3;
      final computedTrialDay = isTrial
          ? (trialTotalDays - daysLeft + 1).clamp(1, trialTotalDays)
          : 1;
      final usedBytes = (sub['used_traffic_bytes'] as num?)?.toInt() ?? 0;
      final usedMb = (usedBytes / (1024 * 1024)).round();

      return UserEntitlement(
        userId: (json['user_id'] ?? '').toString(),
        email: (json['email'] ?? '').toString(),
        planName: (sub['plan_name_en'] ??
                (isPaid ? 'Pro Unlimited' : 'Free Trial'))
            .toString(),
        planNameFa:
            (sub['plan_name_fa'] ?? (isPaid ? 'اشتراک ویژه' : 'آزمایشی رایگان'))
                .toString(),
        status: isTrial ? 'trial' : (isPaid ? 'paid' : subStatus),
        isPaid: isPaid,
        isTrial: isTrial,
        trialEligible: json['trial_eligible'] == true,
        trialDay: computedTrialDay,
        trialTotalDays: trialTotalDays,
        dailyLimitMb: isPaid ? 0 : (isTrial ? 1024 : 100),
        dailyUsedMb: usedMb,
        devicesUsed: (json['devices_used'] as num?)?.toInt() ?? 0,
        maxDevices: (sub['max_devices'] as num?)?.toInt() ??
            (json['max_devices'] as num?)?.toInt() ??
            1,
        hasGaming: sub['has_gaming'] == true,
        showNoLogsClaim: json['show_no_logs_claim'] != false,
        supportHandle: (json['support_handle'] ?? '@Echclub_Admin').toString(),
        supportTelegramUrl:
            (json['support_telegram_url'] ?? 'https://t.me/Echclub_Admin')
                .toString(),
        expiresAt: sub['expires_at'] != null
            ? DateTime.tryParse(sub['expires_at'].toString())
            : null,
      );
    }

    if (json['claimed'] == true || json['kind'] == 'trial') {
      return UserEntitlement(
        planName: 'Free Trial',
        planNameFa: 'آزمایشی رایگان',
        status: 'trial',
        isPaid: false,
        isTrial: true,
        trialEligible: false,
        trialDay: 1,
        trialTotalDays: 3,
        dailyLimitMb: 1024,
        dailyUsedMb: 0,
        maxDevices: (json['max_devices'] as num?)?.toInt() ?? 1,
        hasGaming: json['has_gaming'] == true,
        expiresAt: json['expires_at'] != null
            ? DateTime.tryParse(json['expires_at'].toString())
            : null,
      );
    }

    // MeResponse with subscription == null (free / post-trial tier) or legacy map
    final status = (json['status'] ?? 'free').toString().toLowerCase();
    final isPaid =
        status == 'active' || status == 'paid' || json['is_paid'] == true;
    final isTrial = status == 'trial' || json['is_trial'] == true;
    return UserEntitlement(
      userId: (json['user_id'] ?? '').toString(),
      email: (json['email'] ?? '').toString(),
      planName: (json['plan_name'] ??
              (isPaid
                  ? 'Pro Unlimited'
                  : isTrial
                      ? 'Free Trial'
                      : 'Free Tier'))
          .toString(),
      planNameFa: (json['plan_name_fa'] ??
              (isPaid
                  ? 'اشتراک ویژه'
                  : isTrial
                      ? 'آزمایشی رایگان'
                      : 'رایگان'))
          .toString(),
      status: status,
      isPaid: isPaid,
      isTrial: isTrial,
      trialEligible: json['trial_eligible'] == true,
      trialDay: (json['trial_day'] as num?)?.toInt() ?? 1,
      trialTotalDays: (json['trial_total_days'] as num?)?.toInt() ?? 3,
      dailyLimitMb: (json['daily_limit_mb'] as num?)?.toInt() ??
          (isTrial ? 1024 : 100),
      dailyUsedMb: (json['daily_used_mb'] as num?)?.toInt() ?? 0,
      devicesUsed: (json['devices_used'] as num?)?.toInt() ?? 0,
      maxDevices: (json['max_devices'] as num?)?.toInt() ?? 0,
      showNoLogsClaim: json['show_no_logs_claim'] != false,
      supportHandle: (json['support_handle'] ?? '@Echclub_Admin').toString(),
      supportTelegramUrl:
          (json['support_telegram_url'] ?? 'https://t.me/Echclub_Admin')
              .toString(),
      expiresAt: json['expires_at'] != null
          ? DateTime.tryParse(json['expires_at'].toString())
          : null,
    );
  }
}

class ServerCategory {
  final String slug;
  final String nameFa;
  final String nameEn;
  final String? subtitleFa;
  final String? subtitleEn;
  final int count;

  const ServerCategory({
    required this.slug,
    required this.nameFa,
    required this.nameEn,
    this.subtitleFa,
    this.subtitleEn,
    this.count = 0,
  });

  factory ServerCategory.fromJson(Map<String, dynamic> json) {
    return ServerCategory(
      slug: (json['slug'] ?? '').toString(),
      nameFa: (json['name_fa'] ?? '').toString(),
      nameEn: (json['name_en'] ?? '').toString(),
      subtitleFa: json['subtitle_fa']?.toString(),
      subtitleEn: json['subtitle_en']?.toString(),
      count: (json['count'] as num?)?.toInt() ?? 0,
    );
  }
}

class ServerCatalogResponse {
  final bool stale;
  final String? updatedAt;
  final List<ServerCategory> categories;
  final List<VpnServerNode> servers;
  final String? etag;

  const ServerCatalogResponse({
    this.stale = false,
    this.updatedAt,
    this.categories = const [],
    this.servers = const [],
    this.etag,
  });

  factory ServerCatalogResponse.fromJson(
    Map<String, dynamic> json, {
    String? etag,
  }) {
    final rawCats = (json['categories'] as List?) ?? const [];
    final rawServers = (json['servers'] as List?) ??
        (json['items'] as List?) ??
        (json['data'] as List?) ??
        const [];
    return ServerCatalogResponse(
      stale: json['stale'] == true,
      updatedAt: json['updated_at']?.toString(),
      categories: rawCats
          .whereType<Map>()
          .map((m) => ServerCategory.fromJson(
                Map<String, dynamic>.from(
                  m.map((k, v) => MapEntry(k.toString(), v)),
                ),
              ))
          .toList(),
      servers: rawServers
          .whereType<Map>()
          .map((m) => VpnServerNode.fromJson(
                Map<String, dynamic>.from(
                  m.map((k, v) => MapEntry(k.toString(), v)),
                ),
              ))
          .toList(),
      etag: etag,
    );
  }
}

class VpnServerNode {
  static const Set<String> _nonProxyTypes = {
    'direct',
    'block',
    'dns',
    'selector',
    'urltest',
  };

  final String id;
  final String countryCode;
  final String countryName;
  final String countryNameFa;
  final String city;
  final String cityFa;
  final String labelEn;
  final String labelFa;
  final String? flag;
  final String iconType;
  final String? subtitleFa;
  final String? subtitleEn;
  final List<String> categories;
  final String host;
  final int port;
  final int latencyMs;
  final int loadPercent;
  final bool premiumOnly;
  final String singboxSection;
  final Map<String, dynamic> singboxConfig;

  const VpnServerNode({
    required this.id,
    required this.countryCode,
    required this.countryName,
    required this.countryNameFa,
    required this.city,
    required this.cityFa,
    this.labelEn = '',
    this.labelFa = '',
    this.flag,
    this.iconType = 'flag',
    this.subtitleFa,
    this.subtitleEn,
    this.categories = const ['all'],
    required this.host,
    required this.port,
    required this.latencyMs,
    required this.loadPercent,
    this.premiumOnly = false,
    this.singboxSection = 'outbounds',
    this.singboxConfig = const {},
  });

  /// True only when this server node carries a real proxy outbound/endpoint
  /// configuration that sing-box can actually forward traffic through.
  bool get hasRealOutbound {
    if (singboxConfig.isEmpty) return false;
    final type = (singboxConfig['type'] ?? '').toString().trim().toLowerCase();
    if (type.isEmpty) return false;
    if (singboxSection == 'endpoints') return true;
    return !_nonProxyTypes.contains(type);
  }

  /// Returns a flag emoji for standard server locations.
  /// Guards against mislabeling Iran or invalid 2-letter codes.
  String get flagEmoji {
    final code = countryCode.trim().toUpperCase();
    if (iconType == 'shield' || code.length != 2 || code == 'IR') {
      return '🌐';
    }
    if (flag != null && flag!.isNotEmpty && !flag!.contains('🇮🇷')) {
      return flag!;
    }
    final first = code.codeUnitAt(0) - 0x41 + 0x1F1E6;
    final second = code.codeUnitAt(1) - 0x41 + 0x1F1E6;
    return String.fromCharCodes([first, second]);
  }

  factory VpnServerNode.fromJson(Map<String, dynamic> json) {
    final code = (json['country_code'] ?? '').toString().trim().toUpperCase();
    final countryEn =
        (json['country_en'] ?? json['country'] ?? json['country_name'] ?? code)
            .toString();
    final cityEn = (json['city_en'] ?? json['city'] ?? json['name'] ?? '')
        .toString();
    final rawSection =
        (json['config_section'] ?? json['singbox_section'] ?? 'outbounds')
            .toString();
    final section = rawSection == 'endpoints' ? 'endpoints' : 'outbounds';

    Map<String, dynamic> sbConfig = const {};
    final candidate = json['singbox_config'] ?? json['outbound'];
    if (candidate is Map) {
      sbConfig = Map<String, dynamic>.from(
        candidate.map((k, v) => MapEntry(k.toString(), v)),
      );
    }

    String resolvedHost =
        (json['host'] ?? json['endpoint'] ?? sbConfig['server'] ?? '')
            .toString();
    int resolvedPort = (json['port'] as num?)?.toInt() ??
        (sbConfig['server_port'] as num?)?.toInt() ??
        443;

    if (resolvedHost.isEmpty && sbConfig['peers'] is List) {
      final peers = sbConfig['peers'] as List;
      if (peers.isNotEmpty && peers.first is Map) {
        final firstPeer = peers.first as Map;
        resolvedHost = (firstPeer['address'] ?? '').toString();
        resolvedPort =
            (firstPeer['port'] as num?)?.toInt() ?? resolvedPort;
      }
    }

    final rawCategories = json['categories'];
    final categories = rawCategories is List
        ? rawCategories.map((e) => e.toString()).toList()
        : const <String>['all'];

    return VpnServerNode(
      id: (json['id'] ?? json['server_id'] ?? '$code-$cityEn').toString(),
      countryCode: code,
      countryName: countryEn.isNotEmpty ? countryEn : code,
      countryNameFa:
          (json['country_fa'] ?? _persianCountry(code, countryEn)).toString(),
      city: cityEn,
      cityFa: (json['city_fa'] ?? cityEn).toString(),
      labelEn: (json['label_en'] ?? '').toString(),
      labelFa: (json['label_fa'] ?? '').toString(),
      flag: json['flag']?.toString(),
      iconType: (json['icon_type'] ?? (code == 'IR' ? 'shield' : 'flag'))
          .toString(),
      subtitleFa: json['subtitle_fa']?.toString(),
      subtitleEn: json['subtitle_en']?.toString(),
      categories: categories,
      host: resolvedHost,
      port: resolvedPort,
      latencyMs: (json['latency_ms'] as num?)?.toInt() ?? 0,
      loadPercent: (json['load_percent'] as num?)?.toInt() ?? 0,
      premiumOnly: json['premium_only'] == true || json['tier'] == 'paid',
      singboxSection: section,
      singboxConfig: sbConfig,
    );
  }

  static String _persianCountry(String code, String fallback) {
    switch (code) {
      case 'DE':
        return 'آلمان';
      case 'NL':
        return 'هلند';
      case 'SE':
        return 'سوئد';
      case 'FR':
        return 'فرانسه';
      case 'TR':
        return 'ترکیه';
      case 'FI':
        return 'فنلاند';
      case 'GB':
        return 'بریتانیا';
      case 'US':
        return 'آمریکا';
      case 'AE':
        return 'امارات';
      default:
        return fallback;
    }
  }
}

class VpnConnectResult {
  final bool connected;
  final String state;
  final String? errorCode;
  final String? errorMessage;
  final String? coreVersion;
  final String? serverName;
  final int? connectedSinceMs;

  const VpnConnectResult({
    required this.connected,
    required this.state,
    this.errorCode,
    this.errorMessage,
    this.coreVersion,
    this.serverName,
    this.connectedSinceMs,
  });

  factory VpnConnectResult.fromMap(Map<String, dynamic> map) {
    final state = (map['state'] ?? 'disconnected').toString();
    final connected = map['connected'] == true && state == 'connected';
    return VpnConnectResult(
      connected: connected,
      state: state,
      errorCode: map['errorCode']?.toString(),
      errorMessage: map['errorMessage']?.toString(),
      coreVersion: map['coreVersion']?.toString(),
      serverName: map['serverName']?.toString(),
      connectedSinceMs: (map['connectedSinceMs'] as num?)?.toInt(),
    );
  }

  String get displayError {
    final code = errorCode?.trim();
    final msg = errorMessage?.trim();
    if (code != null && code.isNotEmpty && msg != null && msg.isNotEmpty) {
      return '$code: $msg';
    }
    if (msg != null && msg.isNotEmpty) return msg;
    if (code != null && code.isNotEmpty) return code;
    return 'VPN tunnel failed to start.';
  }
}

class SubscriptionPlan {
  final String id;
  final String code;
  final String nameEn;
  final String nameFa;
  final String description;
  final int durationDays;
  final int priceToman;
  final String currency;
  final int maxDevices;
  final bool isUnlimited;

  const SubscriptionPlan({
    required this.id,
    required this.code,
    required this.nameEn,
    this.nameFa = '',
    this.description = '',
    required this.durationDays,
    required this.priceToman,
    this.currency = 'تومان',
    required this.maxDevices,
    this.isUnlimited = true,
  });

  String get name => nameEn;
  int get priceAmount => priceToman;

  String localizedName(bool isPersian) {
    if (isPersian && nameFa.isNotEmpty) return nameFa;
    if (nameEn.isNotEmpty) return nameEn;
    return nameFa.isNotEmpty ? nameFa : 'Plan';
  }

  String localizedPrice(bool isPersian) {
    return isPersian ? '$priceToman تومان' : '$priceToman Toman';
  }

  factory SubscriptionPlan.fromJson(Map<String, dynamic> json) {
    final nameEn = (json['name_en'] ?? json['name'] ?? 'Plan').toString();
    final nameFa = (json['name_fa'] ?? nameEn).toString();
    final priceToman = (json['price_toman'] as num?)?.toInt() ??
        (json['price_amount'] as num?)?.toInt() ??
        (((json['price_irr'] as num?)?.toInt() ?? 0) ~/ 10);
    return SubscriptionPlan(
      id: (json['id'] ?? '').toString(),
      code: (json['code'] ?? json['slug'] ?? '').toString(),
      nameEn: nameEn,
      nameFa: nameFa,
      description: (json['description'] ?? '').toString(),
      durationDays: (json['duration_days'] as num?)?.toInt() ?? 30,
      priceToman: priceToman,
      currency: (json['currency'] ?? 'Toman').toString(),
      maxDevices: (json['max_devices'] as num?)?.toInt() ?? 1,
      isUnlimited: json['is_unlimited'] != false,
    );
  }
}

class SpeedTestResult {
  final int latencyMs;
  final int jitterMs;
  final double downloadMbps;
  final DateTime measuredAt;

  const SpeedTestResult({
    required this.latencyMs,
    required this.jitterMs,
    required this.downloadMbps,
    required this.measuredAt,
  });
}

enum VpnConnectionPhase {
  disconnected,
  connecting,
  connected,
}

String _sanitizeDeviceLabel(String raw) {
  final trimmed = raw.trim();
  if (trimmed.isEmpty) return 'Android Device';
  if (trimmed.length > 100) return trimmed.substring(0, 100);
  return trimmed;
}
