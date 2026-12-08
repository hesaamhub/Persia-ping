import 'dart:io';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

class NativeHttpResponse {
  final int statusCode;
  final String body;
  const NativeHttpResponse({required this.statusCode, required this.body});
}

class NativeIntegrityResult {
  final bool available;
  final String? token;
  final String reason;
  const NativeIntegrityResult({
    required this.available,
    required this.token,
    required this.reason,
  });
}

class VpnConnectResult {
  const VpnConnectResult({required this.connected, this.reason});

  final bool connected;

  /// Native failure code, or null when connected / not applicable.
  final String? reason;
}

class NativeAppVersion {
  final String versionName;
  final int versionCode;
  final bool isDebug;
  final bool pinningEnabled;

  const NativeAppVersion({
    this.versionName = '1.0.0',
    this.versionCode = 1,
    this.isDebug = kDebugMode,
    this.pinningEnabled = !kDebugMode,
  });
}

class NativeBridge {
  static const MethodChannel _channel = MethodChannel('com.persiaping.app/native');

  bool get _isAndroidNative => !kIsWeb && Platform.isAndroid;

  Future<NativeHttpResponse?> httpRequest({
    required String method,
    required String url,
    required Map<String, String> headers,
    String? body,
  }) async {
    if (!_isAndroidNative) return null;
    try {
      final raw = await _channel.invokeMapMethod<String, dynamic>('httpRequest', {
        'method': method,
        'url': url,
        'headers': headers,
        'body': body,
      });
      if (raw == null) return null;
      return NativeHttpResponse(
        statusCode: (raw['statusCode'] as num?)?.toInt() ?? 500,
        body: (raw['body'] ?? '').toString(),
      );
    } on MissingPluginException {
      return null;
    }
  }

  Future<NativeIntegrityResult> requestIntegrityToken(String nonce) async {
    if (!_isAndroidNative) {
      return const NativeIntegrityResult(
        available: false,
        token: null,
        reason: 'non_android',
      );
    }
    try {
      final raw = await _channel.invokeMapMethod<String, dynamic>(
        'requestIntegrityToken',
        {'nonce': nonce},
      );
      return NativeIntegrityResult(
        available: raw?['available'] == true,
        token: raw?['token']?.toString(),
        reason: (raw?['reason'] ?? 'unknown').toString(),
      );
    } catch (e) {
      return NativeIntegrityResult(
        available: false,
        token: null,
        reason: e.toString(),
      );
    }
  }

  Future<Map<String, dynamic>> getRiskSignals() async {
    if (!_isAndroidNative) {
      return {'platform': 'non_android', 'debug_build': kDebugMode};
    }
    try {
      final raw = await _channel.invokeMapMethod<String, dynamic>('getRiskSignals');
      return raw ?? {'debug_build': kDebugMode};
    } catch (_) {
      return {'debug_build': kDebugMode};
    }
  }

  Future<NativeAppVersion> getAppVersion() async {
    if (!_isAndroidNative) return const NativeAppVersion();
    try {
      final raw = await _channel.invokeMapMethod<String, dynamic>('getAppVersion');
      if (raw == null) return const NativeAppVersion();
      return NativeAppVersion(
        versionName: (raw['versionName'] ?? '1.0.0').toString(),
        versionCode: (raw['versionCode'] as num?)?.toInt() ?? 1,
        isDebug: raw['isDebug'] == true,
        pinningEnabled: raw['pinningEnabled'] == true,
      );
    } catch (_) {
      return const NativeAppVersion();
    }
  }

  /// Result of a tunnel start attempt.
  ///
  /// [reason] is a machine-readable code from the native service, e.g.
  /// `VPN_CORE_UNAVAILABLE`, `PERMISSION_DENIED`, `ESTABLISH_FAILED`.
  Future<VpnConnectResult> connectVpn({
    required String serverName,
    required String host,
    required int port,
  }) async {
    if (!_isAndroidNative) {
      return const VpnConnectResult(connected: true, reason: null);
    }
    try {
      final raw = await _channel.invokeMapMethod<String, dynamic>('connectVpn', {
        'serverName': serverName,
        'host': host,
        'port': port,
      });
      return VpnConnectResult(
        connected: raw?['connected'] == true,
        reason: raw?['reason']?.toString(),
      );
    } catch (e) {
      return VpnConnectResult(connected: false, reason: e.toString());
    }
  }

  Future<void> disconnectVpn() async {
    if (!_isAndroidNative) return;
    try {
      await _channel.invokeMethod('disconnectVpn');
    } catch (_) {}
  }
}
