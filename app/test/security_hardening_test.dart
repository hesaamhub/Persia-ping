import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:persia_ping/core/config/app_config.dart';
import 'package:persia_ping/core/models/models.dart';
import 'package:persia_ping/core/network/spki_pinning.dart';

void main() {
  group('Phase 3 Security Hardening', () {
    test('SpkiPinValidator normalizes sha256/ prefix and enforces host + pin match', () async {
      final sampleDer = utf8.encode('persia-ping-production-spki-sample-bytes');
      final expectedDigest = await SpkiPinValidator.computeSha256Base64(sampleDer);

      final validator = SpkiPinValidator(
        allowedHost: 'api.persiaping.example',
        pinnedSha256Digests: {
          SpkiPinValidator.normalizePin('sha256/$expectedDigest'),
        },
      );

      expect(validator.isEnforced, isTrue);
      expect(
        validator.matchesHostAndDigest(
          host: 'API.PERSIAPING.EXAMPLE',
          base64Sha256Digest: expectedDigest,
        ),
        isTrue,
      );
      expect(
        validator.matchesHostAndDigest(
          host: 'evil.persiaping.example',
          base64Sha256Digest: expectedDigest,
        ),
        isFalse,
      );
      expect(
        validator.matchesHostAndDigest(
          host: 'api.persiaping.example',
          base64Sha256Digest: 'invalidDigest0000000000000000000000000000000=',
        ),
        isFalse,
      );
    });

    test('AppConfig.isValidTelegramSupportUrl accepts only official HTTPS Telegram links', () {
      expect(AppConfig.isValidTelegramSupportUrl('https://t.me/Echclub_Admin'), isTrue);
      expect(AppConfig.isValidTelegramSupportUrl('https://telegram.me/persiaping_vip'), isTrue);
      expect(AppConfig.isValidTelegramSupportUrl('http://t.me/Echclub_Admin'), isFalse);
      expect(AppConfig.isValidTelegramSupportUrl('javascript:alert(1)'), isFalse);
      expect(AppConfig.isValidTelegramSupportUrl('https://evil.com/t.me/support'), isFalse);
      expect(AppConfig.isValidTelegramSupportUrl(''), isFalse);
      expect(AppConfig.isValidTelegramSupportUrl(null), isFalse);
    });

    test('UserProfile parses support_telegram_url safely', () {
      final profile = UserProfile.fromJson(const {
        'id': 'usr_01',
        'email': 'member@example.com',
        'trial_eligible': false,
        'support_telegram_url': 'https://t.me/persiaping_help',
        'subscription': {
          'status': 'active',
          'plan_name_fa': 'ماهانه نامحدود',
          'plan_name_en': 'Monthly Unlimited',
          'is_trial': false,
          'days_left': 28,
          'device_limit': 2,
          'used_bytes': 1024,
        },
      });

      expect(profile.supportTelegramUrl, 'https://t.me/persiaping_help');
      expect(profile.subscription.isActive, isTrue);
    });
  });
}
