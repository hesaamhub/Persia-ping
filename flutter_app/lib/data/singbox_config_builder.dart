import 'dart:convert';
import 'models.dart';

/// Builds a hardened sing-box 1.11+ JSON configuration for Android libbox TUN mode.
///
/// Fails closed (throws [StateError]) if the server node does not carry a real
/// proxy outbound/endpoint configuration.
class SingboxConfigBuilder {
  static const String proxyTag = 'proxy';
  static const String directTag = 'direct';

  static Map<String, dynamic> buildConfigMap(
    VpnServerNode node, {
    bool killSwitch = true,
  }) {
    if (!node.hasRealOutbound) {
      throw StateError(
        'NO_OUTBOUND_CONFIG: Server "${node.id}" does not include a valid sing-box proxy configuration.',
      );
    }

    final proxyNode = _deepCopyMap(node.singboxConfig);
    proxyNode['tag'] = proxyTag;

    final isEndpoint = node.singboxSection == 'endpoints';
    final List<Map<String, dynamic>> outbounds = isEndpoint
        ? [
            {'type': 'direct', 'tag': directTag},
          ]
        : [
            proxyNode,
            {'type': 'direct', 'tag': directTag},
          ];

    final Map<String, dynamic> config = {
      'log': {
        'disabled': true,
        'level': 'error',
      },
      'dns': {
        'servers': [
          {
            'tag': 'remote-dns',
            'address': 'https://1.1.1.1/dns-query',
            'address_resolver': 'bootstrap-dns',
            'detour': proxyTag,
          },
          {
            'tag': 'bootstrap-dns',
            'address': '1.1.1.1',
            'detour': directTag,
          },
        ],
        'final': 'remote-dns',
        'strategy': 'prefer_ipv4',
      },
      'inbounds': [
        {
          'type': 'tun',
          'tag': 'tun-in',
          'address': [
            '172.19.0.1/30',
            'fdfe:dcba:9876::1/126',
          ],
          'mtu': 1400,
          'auto_route': true,
          'strict_route': killSwitch,
          'stack': 'system',
        },
      ],
      if (isEndpoint) 'endpoints': [proxyNode],
      'outbounds': outbounds,
      'route': {
        'auto_detect_interface': true,
        'final': proxyTag,
        'rules': [
          {'action': 'sniff'},
          {'protocol': 'dns', 'action': 'hijack-dns'},
          {'ip_is_private': true, 'outbound': directTag},
        ],
      },
    };

    return config;
  }

  static String buildConfigJson(
    VpnServerNode node, {
    bool killSwitch = true,
  }) {
    return jsonEncode(buildConfigMap(node, killSwitch: killSwitch));
  }

  static Map<String, dynamic> _deepCopyMap(Map<String, dynamic> source) {
    final encoded = jsonEncode(source);
    return Map<String, dynamic>.from(jsonDecode(encoded) as Map);
  }
}
