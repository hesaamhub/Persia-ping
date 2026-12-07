import 'package:flutter/material.dart';

enum VpnConnectionState {
  disconnected,
  connecting,
  connected,
  error,
}

enum ConnectionMode {
  auto,
  manual,
}

enum SplitTunnelMode {
  off,
  exclude,
  include,
}

enum DnsPreset {
  defaultDoH(
    id: 'default',
    labelFa: 'پیش‌فرض امن (DoH)',
    labelEn: 'Default Secure (DoH)',
    dohUrl: 'https://1.1.1.1/dns-query',
  ),
  cloudflare(
    id: 'cloudflare',
    labelFa: 'کلودفلر (1.1.1.1)',
    labelEn: 'Cloudflare (1.1.1.1)',
    dohUrl: 'https://cloudflare-dns.com/dns-query',
  ),
  quad9(
    id: 'quad9',
    labelFa: 'کواد ۹ (امنیت بیشتر)',
    labelEn: 'Quad9 (Malware Filter)',
    dohUrl: 'https://dns.quad9.net/dns-query',
  ),
  google(
    id: 'google',
    labelFa: 'گوگل (8.8.8.8)',
    labelEn: 'Google (8.8.8.8)',
    dohUrl: 'https://dns.google/dns-query',
  ),
  adguard(
    id: 'adguard',
    labelFa: 'ادگارد (مسدودساز تبلیغات)',
    labelEn: 'AdGuard (Ad Blocking)',
    dohUrl: 'https://dns.adguard-dns.com/dns-query',
  );

  const DnsPreset({
    required this.id,
    required this.labelFa,
    required this.labelEn,
    required this.dohUrl,
  });

  final String id;
  final String labelFa;
  final String labelEn;
  final String dohUrl;

  static DnsPreset fromId(String? value) {
    for (final preset in DnsPreset.values) {
      if (preset.id == value) return preset;
    }
    return DnsPreset.defaultDoH;
  }
}

class ServerCategory {
  const ServerCategory({
    required this.slug,
    required this.labelFa,
    required this.labelEn,
    required this.count,
    this.subtitleFa,
    this.subtitleEn,
  });

  final String slug;
  final String labelFa;
  final String labelEn;
  final int count;
  final String? subtitleFa;
  final String? subtitleEn;

  String label(bool isFa) => isFa ? labelFa : labelEn;
  String? subtitle(bool isFa) => isFa ? subtitleFa : subtitleEn;

  factory ServerCategory.fromJson(Map<String, dynamic> json) {
    return ServerCategory(
      slug: (json['slug'] ?? 'all').toString(),
      labelFa: (json['label_fa'] ?? json['label'] ?? '').toString(),
      labelEn: (json['label_en'] ?? json['label'] ?? '').toString(),
      count: (json['count'] as num?)?.toInt() ?? 0,
      subtitleFa: json['subtitle_fa']?.toString(),
      subtitleEn: json['subtitle_en']?.toString(),
    );
  }

  Map<String, dynamic> toJson() => {
        'slug': slug,
        'label_fa': labelFa,
        'label_en': labelEn,
        'count': count,
        if (subtitleFa != null) 'subtitle_fa': subtitleFa,
        if (subtitleEn != null) 'subtitle_en': subtitleEn,
      };
}

class VpnServer {
  const VpnServer({
    required this.id,
    required this.countryCode,
    required this.countryFa,
    required this.countryEn,
    required this.cityFa,
    required this.cityEn,
    required this.displayLabelFa,
    required this.displayLabelEn,
    required this.flag,
    required this.isIranGateway,
    required this.categories,
    required this.configSection,
    required this.outbound,
    this.subtitleFa,
    this.subtitleEn,
    this.pingMs,
    this.pingUpdatedAtMs,
  });

  final String id;
  final String countryCode;
  final String countryFa;
  final String countryEn;
  final String cityFa;
  final String cityEn;
  final String displayLabelFa;
  final String displayLabelEn;

  /// Country flag emoji for non-Iran locations; empty string for Iran Gateway
  /// so a neutral shield icon is always rendered instead.
  final String flag;
  final bool isIranGateway;
  final String? subtitleFa;
  final String? subtitleEn;
  final List<String> categories;

  /// Either "outbounds" or "endpoints" (for sing-box 1.11+ WireGuard).
  final String configSection;
  final Map<String, dynamic> outbound;
  final int? pingMs;
  final int? pingUpdatedAtMs;

  String countryName(bool isFa) => isFa ? countryFa : countryEn;
  String cityName(bool isFa) => isFa ? cityFa : cityEn;
  String displayLabel(bool isFa) => isFa ? displayLabelFa : displayLabelEn;
  String? subtitle(bool isFa) => isFa ? subtitleFa : subtitleEn;

  /// Defensively strips any forbidden flag character before rendering.
  static String _sanitizeFlag(String rawFlag, bool isIranGateway, String countryCode) {
    if (isIranGateway || countryCode.toUpperCase() == 'IR') {
      return '';
    }
    const forbiddenFlag = '\u{1F1EE}\u{1F1F7}';
    return rawFlag.replaceAll(forbiddenFlag, '').trim();
  }

  VpnServer copyWith({
    int? pingMs,
    int? pingUpdatedAtMs,
  }) {
    return VpnServer(
      id: id,
      countryCode: countryCode,
      countryFa: countryFa,
      countryEn: countryEn,
      cityFa: cityFa,
      cityEn: cityEn,
      displayLabelFa: displayLabelFa,
      displayLabelEn: displayLabelEn,
      flag: flag,
      isIranGateway: isIranGateway,
      subtitleFa: subtitleFa,
      subtitleEn: subtitleEn,
      categories: categories,
      configSection: configSection,
      outbound: outbound,
      pingMs: pingMs ?? this.pingMs,
      pingUpdatedAtMs: pingUpdatedAtMs ?? this.pingUpdatedAtMs,
    );
  }

  factory VpnServer.fromJson(Map<String, dynamic> json) {
    final countryCode = (json['country_code'] ?? 'UN').toString().toUpperCase();
    final isIran = (json['is_iran_gateway'] == true) ||
        countryCode == 'IR' ||
        ((json['categories'] as List<dynamic>?)
                ?.map((e) => e.toString())
                .contains('iran') ??
            false);

    return VpnServer(
      id: (json['id'] ?? '').toString(),
      countryCode: countryCode,
      countryFa: (json['country_fa'] ?? json['country'] ?? '').toString(),
      countryEn: (json['country_en'] ?? json['country'] ?? '').toString(),
      cityFa: (json['city_fa'] ?? json['city'] ?? '').toString(),
      cityEn: (json['city_en'] ?? json['city'] ?? '').toString(),
      displayLabelFa:
          (json['display_label_fa'] ?? json['city_fa'] ?? json['country_fa'] ?? '')
              .toString(),
      displayLabelEn:
          (json['display_label_en'] ?? json['city_en'] ?? json['country_en'] ?? '')
              .toString(),
      flag: _sanitizeFlag((json['flag'] ?? '').toString(), isIran, countryCode),
      isIranGateway: isIran,
      subtitleFa: json['subtitle_fa']?.toString() ??
          (isIran ? 'ویژه ایرانیان خارج از کشور' : null),
      subtitleEn: json['subtitle_en']?.toString() ??
          (isIran ? 'For Iranians abroad' : null),
      categories: ((json['categories'] as List<dynamic>?) ?? const [])
          .map((e) => e.toString())
          .toList(),
      configSection: (json['config_section'] ?? 'outbounds').toString(),
      outbound: Map<String, dynamic>.from(
        (json['outbound'] as Map<dynamic, dynamic>?) ?? const {},
      ),
      pingMs: (json['ping_ms'] as num?)?.toInt(),
      pingUpdatedAtMs: (json['ping_updated_at_ms'] as num?)?.toInt(),
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'country_code': countryCode,
        'country_fa': countryFa,
        'country_en': countryEn,
        'city_fa': cityFa,
        'city_en': cityEn,
        'display_label_fa': displayLabelFa,
        'display_label_en': displayLabelEn,
        'flag': flag,
        'is_iran_gateway': isIranGateway,
        if (subtitleFa != null) 'subtitle_fa': subtitleFa,
        if (subtitleEn != null) 'subtitle_en': subtitleEn,
        'categories': categories,
        'config_section': configSection,
        'outbound': outbound,
        if (pingMs != null) 'ping_ms': pingMs,
        if (pingUpdatedAtMs != null) 'ping_updated_at_ms': pingUpdatedAtMs,
      };
}

class SubscriptionInfo {
  const SubscriptionInfo({
    required this.status,
    required this.planNameFa,
    required this.planNameEn,
    required this.isTrial,
    required this.daysLeft,
    required this.deviceLimit,
    required this.usedBytes,
    this.limitBytes,
    this.expiresAt,
  });

  final String status;
  final String planNameFa;
  final String planNameEn;
  final bool isTrial;
  final int daysLeft;
  final int deviceLimit;
  final int usedBytes;
  final int? limitBytes;
  final DateTime? expiresAt;

  bool get isActive => status == 'active' || status == 'trial';

  double? get remainingGb {
    if (limitBytes == null || limitBytes == 0) return null;
    final left = (limitBytes! - usedBytes).clamp(0, limitBytes!);
    return left / (1024 * 1024 * 1024);
  }

  double? get totalGb {
    if (limitBytes == null || limitBytes == 0) return null;
    return limitBytes! / (1024 * 1024 * 1024);
  }

  factory SubscriptionInfo.fromJson(Map<String, dynamic> json) {
    return SubscriptionInfo(
      status: (json['status'] ?? 'none').toString(),
      planNameFa: (json['plan_name_fa'] ?? json['plan_name'] ?? 'بدون اشتراک').toString(),
      planNameEn: (json['plan_name_en'] ?? json['plan_name'] ?? 'No Active Plan').toString(),
      isTrial: json['is_trial'] == true || json['status'] == 'trial',
      daysLeft: (json['days_left'] as num?)?.toInt() ?? 0,
      deviceLimit: (json['device_limit'] as num?)?.toInt() ?? 1,
      usedBytes: (json['used_bytes'] as num?)?.toInt() ?? 0,
      limitBytes: (json['limit_bytes'] as num?)?.toInt(),
      expiresAt: json['expires_at'] != null
          ? DateTime.tryParse(json['expires_at'].toString())
          : null,
    );
  }
}

class UserProfile {
  const UserProfile({
    required this.id,
    required this.email,
    required this.trialEligible,
    required this.subscription,
    this.supportTelegramUrl,
  });

  final String id;
  final String email;
  final bool trialEligible;
  final SubscriptionInfo subscription;
  final String? supportTelegramUrl;

  factory UserProfile.fromJson(Map<String, dynamic> json) {
    final rawSupport = json['support_telegram_url']?.toString().trim();
    return UserProfile(
      id: (json['id'] ?? '').toString(),
      email: (json['email'] ?? '').toString(),
      trialEligible: json['trial_eligible'] == true,
      supportTelegramUrl:
          (rawSupport != null && rawSupport.isNotEmpty) ? rawSupport : null,
      subscription: SubscriptionInfo.fromJson(
        Map<String, dynamic>.from(
          (json['subscription'] as Map<dynamic, dynamic>?) ?? const {},
        ),
      ),
    );
  }
}

class DeviceSlot {
  const DeviceSlot({
    required this.id,
    required this.label,
    required this.platform,
    required this.isCurrent,
    required this.lastSeenAt,
  });

  final String id;
  final String label;
  final String platform;
  final bool isCurrent;
  final DateTime? lastSeenAt;

  factory DeviceSlot.fromJson(Map<String, dynamic> json) {
    return DeviceSlot(
      id: (json['id'] ?? '').toString(),
      label: (json['device_label'] ?? json['label'] ?? 'Android').toString(),
      platform: (json['platform'] ?? 'android').toString(),
      isCurrent: json['is_current'] == true,
      lastSeenAt: json['last_seen_at'] != null
          ? DateTime.tryParse(json['last_seen_at'].toString())
          : null,
    );
  }
}

class PlanItem {
  const PlanItem({
    required this.id,
    required this.code,
    required this.titleFa,
    required this.titleEn,
    required this.durationDays,
    required this.deviceLimit,
    required this.priceToman,
    required this.isUnlimited,
  });

  final String id;
  final String code;
  final String titleFa;
  final String titleEn;
  final int durationDays;
  final int deviceLimit;
  final int priceToman;
  final bool isUnlimited;

  String title(bool isFa) => isFa ? titleFa : titleEn;

  factory PlanItem.fromJson(Map<String, dynamic> json) {
    return PlanItem(
      id: (json['id'] ?? '').toString(),
      code: (json['code'] ?? '').toString(),
      titleFa: (json['title_fa'] ?? json['name'] ?? '').toString(),
      titleEn: (json['title_en'] ?? json['name'] ?? '').toString(),
      durationDays: (json['duration_days'] as num?)?.toInt() ?? 30,
      deviceLimit: (json['device_limit'] as num?)?.toInt() ?? 1,
      priceToman: (json['price_toman'] as num?)?.toInt() ?? 0,
      isUnlimited: json['is_unlimited'] != false,
    );
  }
}

class OrderStatus {
  const OrderStatus({
    required this.id,
    required this.status,
    this.checkoutUrl,
    this.amountToman,
  });

  final String id;
  final String status;
  final String? checkoutUrl;
  final int? amountToman;

  bool get isPaid => status == 'paid';
  bool get isFailed => status == 'failed' || status == 'expired' || status == 'cancelled';

  factory OrderStatus.fromJson(Map<String, dynamic> json) {
    return OrderStatus(
      id: (json['order_id'] ?? json['id'] ?? '').toString(),
      status: (json['status'] ?? 'pending').toString(),
      checkoutUrl: json['checkout_url']?.toString(),
      amountToman: (json['amount_toman'] as num?)?.toInt(),
    );
  }
}

class VpnStats {
  const VpnStats({
    this.state = VpnConnectionState.disconnected,
    this.connectedSinceMs = 0,
    this.downloadBps = 0,
    this.uploadBps = 0,
    this.totalDownloadBytes = 0,
    this.totalUploadBytes = 0,
    this.errorCode,
  });

  final VpnConnectionState state;
  final int connectedSinceMs;
  final int downloadBps;
  final int uploadBps;
  final int totalDownloadBytes;
  final int totalUploadBytes;
  final String? errorCode;

  VpnStats copyWith({
    VpnConnectionState? state,
    int? connectedSinceMs,
    int? downloadBps,
    int? uploadBps,
    int? totalDownloadBytes,
    int? totalUploadBytes,
    String? errorCode,
  }) {
    return VpnStats(
      state: state ?? this.state,
      connectedSinceMs: connectedSinceMs ?? this.connectedSinceMs,
      downloadBps: downloadBps ?? this.downloadBps,
      uploadBps: uploadBps ?? this.uploadBps,
      totalDownloadBytes: totalDownloadBytes ?? this.totalDownloadBytes,
      totalUploadBytes: totalUploadBytes ?? this.totalUploadBytes,
      errorCode: errorCode,
    );
  }

  static VpnConnectionState parseState(String? raw) {
    switch (raw) {
      case 'connecting':
        return VpnConnectionState.connecting;
      case 'connected':
        return VpnConnectionState.connected;
      case 'error':
        return VpnConnectionState.error;
      default:
        return VpnConnectionState.disconnected;
    }
  }
}

class InstalledAppInfo {
  const InstalledAppInfo({
    required this.packageName,
    required this.label,
  });

  final String packageName;
  final String label;
}

class AppSettingsState {
  const AppSettingsState({
    this.localeCode = 'fa',
    this.themeMode = ThemeMode.system,
    this.connectionMode = ConnectionMode.auto,
    this.autoConnectOnLaunch = false,
    this.dnsPreset = DnsPreset.defaultDoH,
    this.splitTunnelMode = SplitTunnelMode.off,
    this.splitTunnelPackages = const [],
    this.onboardingCompleted = false,
  });

  final String localeCode;
  final ThemeMode themeMode;
  final ConnectionMode connectionMode;
  final bool autoConnectOnLaunch;
  final DnsPreset dnsPreset;
  final SplitTunnelMode splitTunnelMode;
  final List<String> splitTunnelPackages;
  final bool onboardingCompleted;

  Locale get locale => Locale(localeCode);
  bool get isFa => localeCode == 'fa';

  AppSettingsState copyWith({
    String? localeCode,
    ThemeMode? themeMode,
    ConnectionMode? connectionMode,
    bool? autoConnectOnLaunch,
    DnsPreset? dnsPreset,
    SplitTunnelMode? splitTunnelMode,
    List<String>? splitTunnelPackages,
    bool? onboardingCompleted,
  }) {
    return AppSettingsState(
      localeCode: localeCode ?? this.localeCode,
      themeMode: themeMode ?? this.themeMode,
      connectionMode: connectionMode ?? this.connectionMode,
      autoConnectOnLaunch: autoConnectOnLaunch ?? this.autoConnectOnLaunch,
      dnsPreset: dnsPreset ?? this.dnsPreset,
      splitTunnelMode: splitTunnelMode ?? this.splitTunnelMode,
      splitTunnelPackages: splitTunnelPackages ?? this.splitTunnelPackages,
      onboardingCompleted: onboardingCompleted ?? this.onboardingCompleted,
    );
  }
}
