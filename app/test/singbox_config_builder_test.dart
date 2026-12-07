import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:persia_ping/core/config/app_config.dart';
import 'package:persia_ping/core/models/models.dart';
import 'package:persia_ping/core/vpn/singbox_config_builder.dart';

void main() {
  group('SingboxConfigBuilder', () {
    test('generates VLESS outbound with TUN IPv6 protection and DoH DNS detour', () {
      final server = VpnServer.fromJson(const {
        'id': 'srv_de_fra_01',
        'country_code': 'DE',
        'country_fa': 'آلمان',
        'country_en': 'Germany',
        'city_fa': 'فرانکفورت',
        'city_en': 'Frankfurt',
        'display_label_fa': 'آلمان · فرانکفورت',
        'display_label_en': 'Germany · Frankfurt',
        'flag': '🇩🇪',
        'is_iran_gateway': false,
        'categories': ['all'],
        'config_section': 'outbounds',
        'outbound': {
          'type': 'vless',
          'server': '198.51.100.10',
          'server_port': 443,
          'uuid': '00000000-0000-4000-8000-000000000001',
        },
      });

      final cfg = SingboxConfigBuilder.buildConfigMap(
        server: server,
        dnsPreset: DnsPreset.cloudflare,
        splitTunnelMode: SplitTunnelMode.exclude,
        splitTunnelPackages: const ['com.example.bank'],
      );

      final inbounds = cfg['inbounds'] as List<dynamic>;
      final tun = inbounds.first as Map<String, dynamic>;
      expect(tun['type'], 'tun');
      expect(tun['strict_route'], isTrue);
      expect(tun['address'], contains('fdfe:dcba:9876::1/126'));
      expect(tun['exclude_package'], contains('com.example.bank'));

      final dns = cfg['dns'] as Map<String, dynamic>;
      final dnsServers = dns['servers'] as List<dynamic>;
      final remoteDoh = dnsServers.first as Map<String, dynamic>;
      expect(remoteDoh['address'], DnsPreset.cloudflare.dohUrl);
      expect(remoteDoh['detour'], SingboxConfigBuilder.proxyTag);

      final outbounds = cfg['outbounds'] as List<dynamic>;
      final proxy = outbounds.first as Map<String, dynamic>;
      expect(proxy['type'], 'vless');
      expect(proxy['tag'], SingboxConfigBuilder.proxyTag);
      expect(cfg.containsKey('endpoints'), isFalse);
    });

    test('places sing-box 1.11+ WireGuard configuration under endpoints', () {
      final server = VpnServer.fromJson(const {
        'id': 'srv_nl_ams_wg',
        'country_code': 'NL',
        'country_fa': 'هلند',
        'country_en': 'Netherlands',
        'city_fa': 'آمستردام',
        'city_en': 'Amsterdam',
        'display_label_fa': 'هلند · آمستردام',
        'display_label_en': 'Netherlands · Amsterdam',
        'flag': '🇳🇱',
        'is_iran_gateway': false,
        'categories': ['all', 'gaming'],
        'config_section': 'endpoints',
        'outbound': {
          'type': 'wireguard',
          'address': ['10.7.0.2/32'],
          'private_key': 'TEST_PRIVATE_KEY',
          'peers': [
            {
              'address': '198.51.100.20',
              'port': 51820,
              'public_key': 'TEST_PUBLIC_KEY',
            },
          ],
        },
      });

      final jsonStr = SingboxConfigBuilder.buildConfigJson(
        server: server,
        dnsPreset: DnsPreset.defaultDoH,
        splitTunnelMode: SplitTunnelMode.include,
        splitTunnelPackages: const ['com.example.game'],
      );
      final cfg = jsonDecode(jsonStr) as Map<String, dynamic>;

      expect(cfg.containsKey('endpoints'), isTrue);
      final endpoints = cfg['endpoints'] as List<dynamic>;
      expect((endpoints.first as Map<String, dynamic>)['type'], 'wireguard');
      expect(
        (endpoints.first as Map<String, dynamic>)['tag'],
        SingboxConfigBuilder.proxyTag,
      );
      final tun = (cfg['inbounds'] as List<dynamic>).first as Map<String, dynamic>;
      expect(tun['include_package'], contains('com.example.game'));
    });

    test('never displays forbidden flag on Iran Gateway servers', () {
      final iranServer = VpnServer.fromJson(const {
        'id': 'srv_ir_thr_01',
        'country_code': 'IR',
        'country_fa': 'ایران',
        'country_en': 'Iran',
        'city_fa': 'تهران',
        'city_en': 'Tehran',
        'display_label_fa': 'تهران',
        'display_label_en': 'Tehran',
        'flag': '\u{1F1EE}\u{1F1F7}',
        'is_iran_gateway': true,
        'categories': ['all', 'iran'],
        'config_section': 'outbounds',
        'outbound': {'type': 'shadowsocks', 'server': '198.51.100.30', 'server_port': 443},
      });

      expect(iranServer.isIranGateway, isTrue);
      expect(iranServer.flag, isEmpty);
      expect(iranServer.subtitleFa, 'ویژه ایرانیان خارج از کشور');
      expect(iranServer.subtitleEn, 'For Iranians abroad');
    });

    test('validates payment return deep links strictly', () {
      expect(
        AppConfig.isValidPaymentReturnUri(
          Uri.parse('persiaping://payment/return?order_id=ord_123'),
        ),
        isTrue,
      );
      expect(
        AppConfig.isValidPaymentReturnUri(
          Uri.parse('https://${AppConfig.apiDomain}/payment/return?order_id=ord_123'),
        ),
        isTrue,
      );
      expect(
        AppConfig.isValidPaymentReturnUri(
          Uri.parse('https://evil.example.net/payment/return?order_id=ord_123'),
        ),
        isFalse,
      );
    });
  });
}
