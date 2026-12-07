import 'package:flutter/services.dart';

import '../config/app_config.dart';
import '../models/models.dart';

/// Platform channel for Android security features: FLAG_SECURE, Play Integrity,
/// soft risk signals, Always-on VPN settings launcher, and split-tunnel app list.
class SecurityPlatformChannel {
  const SecurityPlatformChannel();

  static const MethodChannel _channel = MethodChannel('com.persiaping.app/security');

  Future<void> setFlagSecure(bool enabled) async {
    try {
      await _channel.invokeMethod<bool>('setFlagSecure', {'enabled': enabled});
    } catch (_) {
      // Safe no-op on non-Android hosts
    }
  }

  Future<Map<String, bool>> getRiskSignals() async {
    try {
      final raw = await _channel.invokeMapMethod<String, dynamic>('getRiskSignals');
      if (raw == null) return const {};
      return raw.map((k, v) => MapEntry(k, v == true));
    } catch (_) {
      return const {};
    }
  }

  Future<String?> requestPlayIntegrityToken(String nonce) async {
    try {
      return await _channel.invokeMethod<String>(
        'requestPlayIntegrityToken',
        {
          'nonce': nonce,
          if (AppConfig.playIntegrityCloudProjectNumber > 0)
            'cloudProjectNumber': AppConfig.playIntegrityCloudProjectNumber,
        },
      );
    } catch (_) {
      return null;
    }
  }

  Future<void> openAndroidVpnSettings() async {
    try {
      await _channel.invokeMethod<bool>('openVpnSettings');
    } catch (_) {
      // Ignored if unavailable
    }
  }

  Future<List<InstalledAppInfo>> getInstalledApps() async {
    try {
      final raw = await _channel.invokeListMethod<Map<dynamic, dynamic>>(
        'getInstalledApps',
      );
      if (raw == null) return const [];
      return raw
          .map(
            (e) => InstalledAppInfo(
              packageName: (e['packageName'] ?? '').toString(),
              label: (e['label'] ?? '').toString(),
            ),
          )
          .where((app) => app.packageName.isNotEmpty)
          .toList();
    } catch (_) {
      return const [];
    }
  }
}
