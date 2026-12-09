import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../core/config/app_env.dart';
import '../../core/i18n/app_strings.dart';
import '../../core/theme/app_theme.dart';
import '../../state/app_controller.dart';

class _OpenSourceComponent {
  final String name;
  final String license;
  final String details;
  final String? url;

  const _OpenSourceComponent({
    required this.name,
    required this.license,
    required this.details,
    this.url,
  });
}

class AboutLicensesScreen extends StatelessWidget {
  final AppController controller;
  final Future<bool> Function(Uri uri)? urlOpener;

  const AboutLicensesScreen({
    super.key,
    required this.controller,
    this.urlOpener,
  });

  static const List<_OpenSourceComponent> _components = [
    _OpenSourceComponent(
      name: 'SagerNet / sing-box (libbox v1.11.15)',
      license: 'GNU GPL-3.0-or-later',
      details: 'Universal proxy & TUN core compiled via sagernet/gomobile.',
      url: AppEnv.singboxRepoUrl,
    ),
    _OpenSourceComponent(
      name: 'Vazirmatn Font',
      license: 'SIL OFL-1.1',
      details: 'Persian/Arabic UI typeface by Saber Rastikerdar.',
      url: 'https://github.com/rastikerdar/vazirmatn',
    ),
    _OpenSourceComponent(
      name: 'Plus Jakarta Sans Font',
      license: 'SIL OFL-1.1',
      details: 'Latin geometric sans-serif typeface by Tokotype.',
      url: 'https://github.com/tokotype/PlusJakartaSans',
    ),
    _OpenSourceComponent(
      name: 'Flutter SDK & Official Plugins',
      license: 'BSD-3-Clause',
      details:
          'flutter, http, shared_preferences, google_sign_in, url_launcher, app_links, flutter_secure_storage.',
      url: 'https://github.com/flutter/flutter',
    ),
    _OpenSourceComponent(
      name: 'Cupertino Icons',
      license: 'MIT',
      details: 'Icon assets bundled with Flutter.',
    ),
    _OpenSourceComponent(
      name: 'Square OkHttp (4.12.0)',
      license: 'Apache-2.0',
      details: 'Android TLS transport & certificate pinning client.',
      url: 'https://github.com/square/okhttp',
    ),
    _OpenSourceComponent(
      name: 'Kotlinx Coroutines Android (1.9.0)',
      license: 'Apache-2.0',
      details: 'Structured concurrency for Android VpnService.',
      url: 'https://github.com/Kotlin/kotlinx.coroutines',
    ),
  ];

  Future<void> _openExternalUrl(String rawUrl) async {
    final uri = Uri.tryParse(rawUrl);
    if (uri == null) return;
    if (urlOpener != null) {
      await urlOpener!(uri);
      return;
    }
    await launchUrl(uri, mode: LaunchMode.externalApplication);
  }

  @override
  Widget build(BuildContext context) {
    final s = AppStrings(controller.isPersian);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final ver = controller.appVersion;

    return Directionality(
      textDirection:
          controller.isPersian ? TextDirection.rtl : TextDirection.ltr,
      child: Scaffold(
        appBar: AppBar(
          title: Text(s.aboutLicensesTitle),
        ),
        body: ListView(
          padding: const EdgeInsets.fromLTRB(20, 14, 20, 40),
          children: [
            _AboutCard(
              isDark: isDark,
              child: Padding(
                padding: const EdgeInsets.all(18),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Container(
                          width: 44,
                          height: 44,
                          decoration: BoxDecoration(
                            color: PersiaColors.primaryBlue
                                .withValues(alpha: 0.14),
                            borderRadius: BorderRadius.circular(14),
                          ),
                          child: const Icon(
                            Icons.shield_outlined,
                            color: PersiaColors.primaryBlue,
                          ),
                        ),
                        const SizedBox(width: 14),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                s.appName,
                                style: Theme.of(context)
                                    .textTheme
                                    .titleLarge
                                    ?.copyWith(fontWeight: FontWeight.w700),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                '${s.appVersionLabel}: ${ver.versionName} (${ver.versionCode})',
                                style: Theme.of(context).textTheme.bodySmall,
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 14),
                    const Divider(height: 1),
                    const SizedBox(height: 12),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          s.appLicenseLabel,
                          style: Theme.of(context).textTheme.bodyMedium,
                        ),
                        Text(
                          s.appLicenseValue,
                          style: Theme.of(context)
                              .textTheme
                              .bodyMedium
                              ?.copyWith(fontWeight: FontWeight.w600),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          s.vpnCoreLabel,
                          style: Theme.of(context).textTheme.bodyMedium,
                        ),
                        Text(
                          '${ver.coreEngine} ${ver.coreVersion}',
                          style: Theme.of(context).textTheme.bodyMedium,
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    Text(
                      s.trademarkNotice,
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(
                            color: isDark
                                ? Colors.white70
                                : const Color(0xFF475569),
                          ),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 14),
            _AboutCard(
              isDark: isDark,
              child: Column(
                children: [
                  ListTile(
                    key: const Key('about_singbox_link'),
                    leading: const Icon(Icons.hub_outlined),
                    title: Text(s.singboxCreditTitle),
                    subtitle: Text(
                      '${s.singboxCreditSubtitle}\n${AppEnv.singboxRepoUrl}',
                    ),
                    isThreeLine: true,
                    trailing: const Icon(Icons.open_in_new_rounded, size: 18),
                    onTap: () => _openExternalUrl(AppEnv.singboxRepoUrl),
                  ),
                  const Divider(height: 1),
                  ListTile(
                    key: const Key('about_source_link'),
                    leading: const Icon(Icons.code_rounded),
                    title: Text(s.sourceCodeTitle),
                    subtitle: Text(
                      '${s.sourceCodeSubtitle}\n${AppEnv.sourceRepoUrl}',
                    ),
                    isThreeLine: true,
                    trailing: const Icon(Icons.open_in_new_rounded, size: 18),
                    onTap: () => _openExternalUrl(AppEnv.sourceRepoUrl),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 18),
            Text(
              s.openSourceComponentsTitle,
              style: Theme.of(context)
                  .textTheme
                  .titleMedium
                  ?.copyWith(fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 10),
            _AboutCard(
              isDark: isDark,
              child: Column(
                children: [
                  for (int i = 0; i < _components.length; i++) ...[
                    if (i > 0) const Divider(height: 1),
                    ListTile(
                      title: Text(_components[i].name),
                      subtitle: Text(
                        '${_components[i].license} — ${_components[i].details}',
                      ),
                      trailing: _components[i].url != null
                          ? const Icon(Icons.open_in_new_rounded, size: 18)
                          : null,
                      onTap: _components[i].url != null
                          ? () => _openExternalUrl(_components[i].url!)
                          : null,
                    ),
                  ],
                ],
              ),
            ),
            const SizedBox(height: 16),
            SizedBox(
              width: double.infinity,
              child: OutlinedButton.icon(
                key: const Key('about_flutter_licenses_btn'),
                onPressed: () {
                  showLicensePage(
                    context: context,
                    applicationName: s.appName,
                    applicationVersion:
                        '${ver.versionName} (${ver.versionCode})',
                    applicationLegalese:
                        'GNU GPL v3.0 (flutter_app/ client). ${s.trademarkNotice}',
                  );
                },
                icon: const Icon(Icons.description_outlined),
                label: Text(s.viewAllPackageLicensesBtn),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _AboutCard extends StatelessWidget {
  final bool isDark;
  final Widget child;

  const _AboutCard({required this.isDark, required this.child});

  @override
  Widget build(BuildContext context) {
    return Material(
      color: isDark ? Colors.white.withValues(alpha: 0.06) : Colors.white,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(20),
        side: BorderSide(
          color: isDark
              ? Colors.white.withValues(alpha: 0.10)
              : const Color(0xFFE2E8F0),
        ),
      ),
      clipBehavior: Clip.antiAlias,
      child: child,
    );
  }
}
