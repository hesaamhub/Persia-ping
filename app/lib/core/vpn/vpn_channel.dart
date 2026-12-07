import 'package:flutter/services.dart';

import '../models/models.dart';

/// Platform channel bridge to Android PersiaPingVpnService (sing-box via libbox).
class VpnPlatformChannel {
  const VpnPlatformChannel();

  static const MethodChannel _method = MethodChannel('com.persiaping.app/vpn');
  static const EventChannel _stats = EventChannel('com.persiaping.app/vpn_stats');

  Future<void> connect({
    required String configJson,
    required String serverLabel,
    List<String> includePackages = const [],
    List<String> excludePackages = const [],
  }) async {
    await _method.invokeMethod<bool>('connect', {
      'configJson': configJson,
      'serverLabel': serverLabel,
      'includePackages': includePackages,
      'excludePackages': excludePackages,
    });
  }

  Future<void> disconnect() async {
    await _method.invokeMethod<bool>('disconnect');
  }

  Future<VpnStats> getState() async {
    try {
      final result = await _method.invokeMapMethod<String, dynamic>('getState');
      if (result == null) return const VpnStats();
      return VpnStats(
        state: VpnStats.parseState(result['state']?.toString()),
        connectedSinceMs: (result['connectedSinceMs'] as num?)?.toInt() ?? 0,
      );
    } catch (_) {
      return const VpnStats();
    }
  }

  Future<int?> runUrlTest({String url = 'https://www.gstatic.com/generate_204'}) async {
    try {
      final ms = await _method.invokeMethod<int>('urlTest', {'url': url});
      if (ms == null || ms <= 0) return null;
      return ms;
    } catch (_) {
      return null;
    }
  }

  Stream<VpnStats> watchStats() {
    return _stats.receiveBroadcastStream().map((dynamic event) {
      if (event is! Map) return const VpnStats();
      return VpnStats(
        state: VpnStats.parseState(event['state']?.toString()),
        connectedSinceMs: (event['connectedSinceMs'] as num?)?.toInt() ?? 0,
        downloadBps: (event['downloadBps'] as num?)?.toInt() ?? 0,
        uploadBps: (event['uploadBps'] as num?)?.toInt() ?? 0,
        totalDownloadBytes: (event['totalDownloadBytes'] as num?)?.toInt() ?? 0,
        totalUploadBytes: (event['totalUploadBytes'] as num?)?.toInt() ?? 0,
        errorCode: event['errorCode']?.toString(),
      );
    });
  }
}
