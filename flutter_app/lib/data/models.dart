class RemoteAppConfig {
  final bool emailOtpEnabled;
  final bool playIntegrityEnforced;
  final String? minAppVersion;
  final bool maintenanceMode;
  final bool showNoLogsClaim;

  const RemoteAppConfig({
    this.emailOtpEnabled = false,
    this.playIntegrityEnforced = false,
    this.minAppVersion,
    this.maintenanceMode = false,
    this.showNoLogsClaim = false,
  });

  factory RemoteAppConfig.fromJson(Map<String, dynamic> json) {
    return RemoteAppConfig(
      emailOtpEnabled: json['email_otp_enabled'] == true,
      playIntegrityEnforced: json['play_integrity_enforced'] == true,
      minAppVersion: json['min_app_version']?.toString(),
      maintenanceMode: json['maintenance_mode'] == true,
      showNoLogsClaim: json['show_no_logs_claim'] == true,
    );
  }
}

class AuthSession {
  final String accessToken;
  final String refreshToken;
  final String userId;
  final String email;
  final String? displayName;

  const AuthSession({
    required this.accessToken,
    required this.refreshToken,
    required this.userId,
    required this.email,
    this.displayName,
  });

  factory AuthSession.fromJson(Map<String, dynamic> json) {
    final user = (json['user'] as Map<String, dynamic>?) ?? const {};
    return AuthSession(
      accessToken: (json['access_token'] ?? '').toString(),
      refreshToken: (json['refresh_token'] ?? '').toString(),
      userId: (user['id'] ?? json['user_id'] ?? '').toString(),
      email: (user['email'] ?? json['email'] ?? '').toString(),
      displayName: user['display_name']?.toString() ??
          user['name']?.toString() ??
          json['display_name']?.toString(),
    );
  }
}

class UserEntitlement {
  final String planName;
  final String status;
  final bool isPaid;
  final bool isTrial;
  final int trialDay;
  final int trialTotalDays;
  final int dailyLimitMb;
  final int dailyUsedMb;
  final DateTime? expiresAt;

  const UserEntitlement({
    this.planName = 'Free Tier',
    this.status = 'free',
    this.isPaid = false,
    this.isTrial = false,
    this.trialDay = 1,
    this.trialTotalDays = 3,
    this.dailyLimitMb = 100,
    this.dailyUsedMb = 0,
    this.expiresAt,
  });

  double get usageRatio {
    if (isPaid || dailyLimitMb <= 0) return 0;
    return (dailyUsedMb / dailyLimitMb).clamp(0.0, 1.0);
  }

  factory UserEntitlement.fromJson(Map<String, dynamic> json) {
    final status = (json['status'] ?? 'free').toString().toLowerCase();
    final isPaid = status == 'active' ||
        status == 'paid' ||
        json['is_paid'] == true;
    final isTrial = status == 'trial' || json['is_trial'] == true;
    return UserEntitlement(
      planName: (json['plan_name'] ??
              (isPaid
                  ? 'Pro Unlimited'
                  : isTrial
                      ? 'Free Trial'
                      : 'Free Tier'))
          .toString(),
      status: status,
      isPaid: isPaid,
      isTrial: isTrial,
      trialDay: (json['trial_day'] as num?)?.toInt() ?? 1,
      trialTotalDays: (json['trial_total_days'] as num?)?.toInt() ?? 3,
      dailyLimitMb: (json['daily_limit_mb'] as num?)?.toInt() ??
          (isTrial ? 1024 : 100),
      dailyUsedMb: (json['daily_used_mb'] as num?)?.toInt() ?? 0,
      expiresAt: json['expires_at'] != null
          ? DateTime.tryParse(json['expires_at'].toString())
          : null,
    );
  }
}

class VpnServerNode {
  final String id;
  final String countryCode;
  final String countryName;
  final String countryNameFa;
  final String city;
  final String cityFa;
  final String host;
  final int port;
  final int latencyMs;
  final int loadPercent;
  final bool premiumOnly;

  const VpnServerNode({
    required this.id,
    required this.countryCode,
    required this.countryName,
    required this.countryNameFa,
    required this.city,
    required this.cityFa,
    required this.host,
    required this.port,
    required this.latencyMs,
    required this.loadPercent,
    this.premiumOnly = false,
  });

  /// Returns a flag emoji for standard server locations.
  /// Guards against mislabeling Iran or invalid 2-letter codes.
  String get flagEmoji {
    final code = countryCode.trim().toUpperCase();
    if (code.length != 2 || code == 'IR') {
      return '🌐';
    }
    final first = code.codeUnitAt(0) - 0x41 + 0x1F1E6;
    final second = code.codeUnitAt(1) - 0x41 + 0x1F1E6;
    return String.fromCharCodes([first, second]);
  }

  factory VpnServerNode.fromJson(Map<String, dynamic> json) {
    final code = (json['country_code'] ?? 'DE').toString().toUpperCase();
    final country = (json['country'] ?? json['country_name'] ?? code).toString();
    final city = (json['city'] ?? json['name'] ?? 'Node').toString();
    return VpnServerNode(
      id: (json['id'] ?? json['server_id'] ?? '$code-$city').toString(),
      countryCode: code,
      countryName: country,
      countryNameFa: (json['country_fa'] ?? _persianCountry(code, country)).toString(),
      city: city,
      cityFa: (json['city_fa'] ?? city).toString(),
      host: (json['host'] ?? json['endpoint'] ?? '').toString(),
      port: (json['port'] as num?)?.toInt() ?? 443,
      latencyMs: (json['latency_ms'] as num?)?.toInt() ?? 58,
      loadPercent: (json['load_percent'] as num?)?.toInt() ?? 28,
      premiumOnly: json['premium_only'] == true || json['tier'] == 'paid',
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

class SubscriptionPlan {
  final String id;
  final String code;
  final String name;
  final String description;
  final int durationDays;
  final int priceAmount;
  final String currency;
  final int maxDevices;

  const SubscriptionPlan({
    required this.id,
    required this.code,
    required this.name,
    required this.description,
    required this.durationDays,
    required this.priceAmount,
    required this.currency,
    required this.maxDevices,
  });

  factory SubscriptionPlan.fromJson(Map<String, dynamic> json) {
    return SubscriptionPlan(
      id: (json['id'] ?? '').toString(),
      code: (json['code'] ?? json['slug'] ?? '').toString(),
      name: (json['name'] ?? 'Plan').toString(),
      description: (json['description'] ?? '').toString(),
      durationDays: (json['duration_days'] as num?)?.toInt() ?? 30,
      priceAmount: (json['price_amount'] as num?)?.toInt() ??
          (json['price_irr'] as num?)?.toInt() ??
          0,
      currency: (json['currency'] ?? 'IRR').toString(),
      maxDevices: (json['max_devices'] as num?)?.toInt() ?? 3,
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
