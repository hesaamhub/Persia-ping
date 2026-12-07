import 'dart:convert';

import '../models/models.dart';

/// Builds a hardened sing-box 1.11+ JSON configuration in-app from a normalized
/// backend server entry.
///
/// Key guarantees:
/// - Supports VLESS, Shadowsocks, and WireGuard across both `outbounds` and
///   sing-box 1.11+ `endpoints` sections.
/// - Enables `tun` inbound with `auto_route` + `strict_route` and both IPv4 &
///   IPv6 addresses to prevent IPv6 traffic leaks.
/// - Routes DoH DNS queries strictly through the tunnel (`detour`).
/// - Applies per-app split tunneling rules (`include_package` / `exclude_package`).
/// - Disables core runtime logging (`disabled: true`) to keep zero activity logs.
class SingboxConfigBuilder {
  const SingboxConfigBuilder._();

  static const String proxyTag = 'proxy-out';
  static const String directTag = 'direct';
  static const String dnsTag = 'dns-out';
  static const String blockTag = 'block';

  static Map<String, dynamic> buildConfigMap({
    required VpnServer server,
    required DnsPreset dnsPreset,
    required SplitTunnelMode splitTunnelMode,
    List<String> splitTunnelPackages = const [],
  }) {
    final normalizedOutbound = Map<String, dynamic>.from(server.outbound)
      ..['tag'] = proxyTag;

    final isEndpoint = server.configSection == 'endpoints' ||
        (normalizedOutbound['type']?.toString() == 'wireguard' &&
            normalizedOutbound.containsKey('peers'));

    final List<Map<String, dynamic>> endpoints = [];
    final List<Map<String, dynamic>> outbounds = [];

    if (isEndpoint) {
      endpoints.add(normalizedOutbound);
    } else {
      outbounds.add(normalizedOutbound);
    }

    outbounds.addAll([
      const {'type': 'direct', 'tag': directTag},
      const {'type': 'dns', 'tag': dnsTag},
      const {'type': 'block', 'tag': blockTag},
    ]);

    final tunInbound = <String, dynamic>{
      'type': 'tun',
      'tag': 'tun-in',
      'interface_name': 'tun0',
      'mtu': 1400,
      'address': [
        '172.19.0.1/30',
        'fdfe:dcba:9876::1/126',
      ],
      'auto_route': true,
      'strict_route': true,
      'stack': 'system',
      'sniff': true,
      'sniff_override_destination': false,
    };

    if (splitTunnelMode == SplitTunnelMode.include &&
        splitTunnelPackages.isNotEmpty) {
      tunInbound['include_package'] = List<String>.from(splitTunnelPackages);
    } else if (splitTunnelMode == SplitTunnelMode.exclude &&
        splitTunnelPackages.isNotEmpty) {
      tunInbound['exclude_package'] = List<String>.from(splitTunnelPackages);
    }

    final config = <String, dynamic>{
      'log': const {
        'disabled': true,
        'level': 'panic',
      },
      'dns': {
        'servers': [
          {
            'tag': 'remote-doh',
            'address': dnsPreset.dohUrl,
            'detour': proxyTag,
          },
          const {
            'tag': 'bootstrap-dns',
            'address': '1.1.1.1',
            'detour': directTag,
          },
          const {
            'tag': 'block-dns',
            'address': 'rcode://success',
          },
        ],
        'rules': const [
          {'outbound': 'any', 'server': 'bootstrap-dns'},
        ],
        'final': 'remote-doh',
        'strategy': 'prefer_ipv4',
        'independent_cache': true,
      },
      'inbounds': [tunInbound],
      if (endpoints.isNotEmpty) 'endpoints': endpoints,
      'outbounds': outbounds,
      'route': const {
        'auto_detect_interface': true,
        'final': proxyTag,
        'rules': [
          {'protocol': 'dns', 'outbound': dnsTag},
          {'ip_is_private': true, 'outbound': directTag},
        ],
      },
    };

    return config;
  }

  static String buildConfigJson({
    required VpnServer server,
    required DnsPreset dnsPreset,
    required SplitTunnelMode splitTunnelMode,
    List<String> splitTunnelPackages = const [],
  }) {
    final map = buildConfigMap(
      server: server,
      dnsPreset: dnsPreset,
      splitTunnelMode: splitTunnelMode,
      splitTunnelPackages: splitTunnelPackages,
    );
    return jsonEncode(map);
  }
}
