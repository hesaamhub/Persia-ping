import 'package:flutter/material.dart';
import 'package:flutter_custom_tabs/flutter_custom_tabs.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/config/app_config.dart';
import '../../core/l10n/app_localizations.dart';
import '../../core/models/models.dart';
import '../../core/providers/app_providers.dart';
import '../../core/theme/app_theme.dart';
import '../../shared/widgets/glass_surface.dart';
import '../../shared/widgets/persia_ping_logo.dart';

/// Settings screen matching the sleek grouped-card Settings reference:
/// Profile header card, grouped rounded cards with switches/chevrons,
/// and a full-width floating Log Out pill button at the bottom.
class SettingsScreen extends ConsumerWidget {
  const SettingsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final settings = ref.watch(settingsProvider);
    final notifier = ref.read(settingsProvider.notifier);
    final profile = ref.watch(accountProvider).profile;

    return SafeArea(
      bottom: false,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(20, 14, 20, 112),
        children: [
          // Login-Grade Deep-Sapphire Earth Horizon Settings Header
          Container(
            height: 168,
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(28),
              color: const Color(0xFF081B45),
            ),
            clipBehavior: Clip.antiAlias,
            child: Stack(
              fit: StackFit.expand,
              children: [
                Image.asset(
                  'assets/images/login_earth_horizon.jpg',
                  fit: BoxFit.cover,
                ),
                const DecoratedBox(
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.topCenter,
                      end: Alignment.bottomCenter,
                      colors: [Color(0x52081B45), Color(0xDB09193E)],
                    ),
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.all(18),
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          const PersiaPingLogo(size: 40, showWaveTile: true),
                          const SizedBox(width: 12),
                          Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                l10n.settingsTitle,
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontSize: 19,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                              Text(
                                l10n.t(
                                  'شخصی‌سازی اتصال، زبان و ظاهر برنامه',
                                  'Customize connection, language & theme',
                                ),
                                style: const TextStyle(
                                  color: Color(0xCCBAE6FD),
                                  fontSize: 11.5,
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                      Row(
                        children: [
                          Expanded(
                            child: OutlinedButton.icon(
                              onPressed: () => notifier.setLocale(l10n.isFa ? 'en' : 'fa'),
                              style: OutlinedButton.styleFrom(
                                foregroundColor: Colors.white,
                                backgroundColor: Colors.white.withValues(alpha: 0.12),
                                side: BorderSide(
                                  color: Colors.white.withValues(alpha: 0.18),
                                ),
                                shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(14),
                                ),
                              ),
                              icon: const Icon(Icons.language_rounded, size: 16),
                              label: Text(l10n.isFa ? 'فارسی' : 'English'),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: OutlinedButton.icon(
                              onPressed: () => notifier.setThemeMode(
                                isDark ? ThemeMode.light : ThemeMode.dark,
                              ),
                              style: OutlinedButton.styleFrom(
                                foregroundColor: Colors.white,
                                backgroundColor: Colors.white.withValues(alpha: 0.12),
                                side: BorderSide(
                                  color: Colors.white.withValues(alpha: 0.18),
                                ),
                                shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(14),
                                ),
                              ),
                              icon: Icon(
                                isDark ? Icons.dark_mode_rounded : Icons.light_mode_rounded,
                                size: 16,
                              ),
                              label: Text(
                                isDark ? l10n.t('تیره', 'Dark') : l10n.t('روشن', 'Light'),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),
                    // Top Profile Summary Card
                    GlassCard(
                      radius: 24,
                      padding: const EdgeInsets.all(14),
                      onTap: () => context.go('/account'),
                      child: Row(
                        children: [
                          const GlassBlueIcon(
                            icon: Icons.person_rounded,
                            size: 44,
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  profile?.email.isNotEmpty == true
                                      ? profile!.email
                                      : l10n.t('حساب کاربری', 'My Account'),
                                  textDirection: TextDirection.ltr,
                                  style: const TextStyle(
                                    fontSize: 14,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  l10n.t(
                                    'اشتراک رایگان · مدیریت پلن',
                                    'Free Plan · Manage subscription',
                                  ),
                                  style: Theme.of(context).textTheme.bodySmall,
                                ),
                              ],
                            ),
                          ),
                          const Icon(Icons.chevron_right_rounded, size: 20),
                        ],
                      ),
                    ),

                    const SizedBox(height: 14),

                    // Group 1: Connection Controls
                    GlassCard(
                      radius: 24,
                      padding: const EdgeInsets.symmetric(
                        horizontal: 16,
                        vertical: 4,
                      ),
                      child: Column(
                        children: [
                          SwitchListTile(
                            contentPadding: EdgeInsets.zero,
                            secondary: const Icon(
                              Icons.bolt_rounded,
                              color: Color(0xFF1772FF),
                            ),
                            title: Text(l10n.autoConnect),
                            value: settings.autoConnectOnLaunch,
                            onChanged: notifier.setAutoConnect,
                          ),
                          const Divider(height: 1),
                          ListTile(
                            contentPadding: EdgeInsets.zero,
                            leading: const Icon(
                              Icons.gpp_good_outlined,
                              color: Color(0xFF1772FF),
                            ),
                            title: Text(l10n.killSwitch),
                            trailing: const Icon(Icons.open_in_new_rounded, size: 18),
                            onTap: () => ref
                                .read(securityChannelProvider)
                                .openAndroidVpnSettings(),
                          ),
                          const Divider(height: 1),
                          ListTile(
                            contentPadding: EdgeInsets.zero,
                            leading: const Icon(
                              Icons.call_split_rounded,
                              color: Color(0xFF1772FF),
                            ),
                            title: Text(l10n.splitTunneling),
                            trailing: Text(
                              switch (settings.splitTunnelMode) {
                                SplitTunnelMode.off => l10n.splitOff,
                                SplitTunnelMode.exclude =>
                                  '${l10n.splitExclude} (${settings.splitTunnelPackages.length})',
                                SplitTunnelMode.include =>
                                  '${l10n.splitInclude} (${settings.splitTunnelPackages.length})',
                              },
                              style: const TextStyle(
                                color: Color(0xFF1772FF),
                                fontWeight: FontWeight.w700,
                                fontSize: 12,
                              ),
                            ),
                            onTap: () => _openSplitTunnelSheet(context, ref, l10n),
                          ),
                          const Divider(height: 1),
                          ListTile(
                            contentPadding: EdgeInsets.zero,
                            leading: const Icon(
                              Icons.dns_outlined,
                              color: Color(0xFF1772FF),
                            ),
                            title: Text(l10n.dnsSetting),
                            trailing: Text(
                              l10n.isFa
                                  ? settings.dnsPreset.labelFa
                                  : settings.dnsPreset.labelEn,
                              style: const TextStyle(
                                color: Color(0xFF1772FF),
                                fontWeight: FontWeight.w700,
                                fontSize: 12,
                              ),
                            ),
                            onTap: () => _openDnsSheet(context, ref, l10n),
                          ),
                        ],
                      ),
                    ),

                    const SizedBox(height: 14),

                    // Group 2: Dark Mode & Language
                    GlassCard(
                      radius: 24,
                      padding: const EdgeInsets.symmetric(
                        horizontal: 16,
                        vertical: 4,
                      ),
                      child: Column(
                        children: [
                          SwitchListTile(
                            contentPadding: EdgeInsets.zero,
                            secondary: const Icon(
                              Icons.dark_mode_outlined,
                              color: Color(0xFF1772FF),
                            ),
                            title: Text(l10n.t('حالت تیره', 'Dark mode')),
                            value: settings.themeMode == ThemeMode.dark,
                            onChanged: (enabled) => notifier.setThemeMode(
                              enabled ? ThemeMode.dark : ThemeMode.light,
                            ),
                          ),
                          const Divider(height: 1),
                          ListTile(
                            contentPadding: EdgeInsets.zero,
                            leading: const Icon(
                              Icons.translate_rounded,
                              color: Color(0xFF1772FF),
                            ),
                            title: Text(l10n.language),
                            trailing: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Text(
                                  l10n.isFa ? 'فارسی' : 'English',
                                  style: const TextStyle(
                                    color: Color(0xFF1772FF),
                                    fontWeight: FontWeight.w700,
                                    fontSize: 12,
                                  ),
                                ),
                                const SizedBox(width: 4),
                                const Icon(Icons.chevron_right_rounded, size: 18),
                              ],
                            ),
                            onTap: () => notifier.setLocale(
                              settings.localeCode == 'fa' ? 'en' : 'fa',
                            ),
                          ),
                        ],
                      ),
                    ),

                    const SizedBox(height: 14),

                    // Group 3: Support, FAQ, Terms, Policy
                    GlassCard(
                      radius: 24,
                      padding: const EdgeInsets.symmetric(
                        horizontal: 16,
                        vertical: 4,
                      ),
                      child: Column(
                        children: [
                          ListTile(
                            contentPadding: EdgeInsets.zero,
                            leading: Container(
                              width: 34,
                              height: 34,
                              decoration: const BoxDecoration(
                                shape: BoxShape.circle,
                                gradient: LinearGradient(
                                  begin: Alignment.topLeft,
                                  end: Alignment.bottomRight,
                                  colors: [
                                    Color(0xFF2AABEE),
                                    Color(0xFF229ED9),
                                  ],
                                ),
                              ),
                              child: const Icon(
                                Icons.send_rounded,
                                color: Colors.white,
                                size: 17,
                              ),
                            ),
                            title: Text(
                              l10n.t('پشتیبانی', 'Support'),
                              style: const TextStyle(
                                color: Color(0xFF229ED9),
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                            trailing: const Icon(
                              Icons.chevron_right_rounded,
                              size: 18,
                              color: Color(0xFF229ED9),
                            ),
                            onTap: () async {
                              final candidate = profile?.supportTelegramUrl;
                              final safeUrl =
                                  AppConfig.isValidTelegramSupportUrl(candidate)
                                      ? candidate!.trim()
                                      : AppConfig.supportUrl;
                              final uri = Uri.tryParse(safeUrl);
                              if (uri != null) {
                                await launchUrl(
                                  uri,
                                  customTabsOptions: const CustomTabsOptions(
                                    showTitle: true,
                                    urlBarHidingEnabled: true,
                                  ),
                                );
                              }
                            },
                          ),
                          const Divider(height: 1),
                          ListTile(
                            contentPadding: EdgeInsets.zero,
                            leading: const Icon(
                              Icons.help_outline_rounded,
                              color: Color(0xFF1772FF),
                            ),
                            title: Text(l10n.t('سوالات متداول', 'FAQ')),
                            trailing: const Icon(Icons.chevron_right_rounded, size: 18),
                            onTap: () => _showInfoSheet(
                              context,
                              title: l10n.t('سوالات متداول', 'FAQ'),
                              body: l10n.t(
                                'در صورت بروز اختلال روی اپراتور، حالت اتصال خودکار (سریع‌ترین) را انتخاب کنید.',
                                'Use Auto-connect (Fastest) for automatic route switching on unstable networks.',
                              ),
                            ),
                          ),
                          const Divider(height: 1),
                          ListTile(
                            contentPadding: EdgeInsets.zero,
                            leading: const Icon(
                              Icons.description_outlined,
                              color: Color(0xFF1772FF),
                            ),
                            title: Text(l10n.terms),
                            trailing: const Icon(Icons.chevron_right_rounded, size: 18),
                            onTap: () => _showInfoSheet(
                              context,
                              title: l10n.terms,
                              body: l10n.t(
                                'استفاده از اشتراک پرشیا پینگ مطابق محدودیت دستگاه مجاز هر پلن است.',
                                'Subscriptions follow each plan\'s active device limit.',
                              ),
                            ),
                          ),
                          const Divider(height: 1),
                          ListTile(
                            contentPadding: EdgeInsets.zero,
                            leading: const Icon(
                              Icons.privacy_tip_outlined,
                              color: Color(0xFF1772FF),
                            ),
                            title: Text(l10n.privacy),
                            trailing: const Icon(Icons.chevron_right_rounded, size: 18),
                            onTap: () => _showInfoSheet(
                              context,
                              title: l10n.privacy,
                              body: l10n.t(
                                'پرشیا پینگ هیچ گزارشی از وب‌سایت‌های بازدیدشده یا ترافیک ارتباطی شما ذخیره نمی‌کند.',
                                'Persia Ping does not log browsing history, DNS queries, or traffic content.',
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),

                    const SizedBox(height: 18),

                    // Full-width floating Log Out pill
                    SizedBox(
                      height: 52,
                      child: FilledButton.icon(
                        onPressed: () async {
                          await ref.read(authProvider.notifier).logout();
                          if (context.mounted) context.go('/login');
                        },
                        style: FilledButton.styleFrom(
                          backgroundColor: isDark
                              ? Colors.white
                              : const Color(0xFFFFF3F5),
                          foregroundColor: PersiaColors.danger,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(26),
                          ),
                        ),
                        icon: const Icon(Icons.logout_rounded, size: 18),
                        label: Text(
                          l10n.logout,
                          style: const TextStyle(fontWeight: FontWeight.w700),
                        ),
                      ),
                    ),
          ],
        ),
      );
  }

  void _openDnsSheet(
    BuildContext context,
    WidgetRef ref,
    AppLocalizations l10n,
  ) {
    final current = ref.read(settingsProvider).dnsPreset;
    showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => SafeArea(
        child: ListView(
          shrinkWrap: true,
          children: DnsPreset.values.map((preset) {
            return RadioListTile<DnsPreset>(
              value: preset,
              groupValue: current,
              title: Text(l10n.isFa ? preset.labelFa : preset.labelEn),
              subtitle: Text(preset.dohUrl),
              onChanged: (val) {
                if (val != null) {
                  ref.read(settingsProvider.notifier).setDnsPreset(val);
                  Navigator.of(ctx).pop();
                }
              },
            );
          }).toList(),
        ),
      ),
    );
  }

  Future<void> _openSplitTunnelSheet(
    BuildContext context,
    WidgetRef ref,
    AppLocalizations l10n,
  ) async {
    final apps = await ref.read(securityChannelProvider).getInstalledApps();
    if (!context.mounted) return;
    final initial = ref.read(settingsProvider);
    var mode = initial.splitTunnelMode;
    final selected = Set<String>.from(initial.splitTunnelPackages);

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => SafeArea(
          child: SizedBox(
            height: MediaQuery.of(ctx).size.height * 0.72,
            child: Column(
              children: [
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                  child: SegmentedButton<SplitTunnelMode>(
                    segments: [
                      ButtonSegment(
                        value: SplitTunnelMode.off,
                        label: Text(l10n.t('خاموش', 'Off')),
                      ),
                      ButtonSegment(
                        value: SplitTunnelMode.exclude,
                        label: Text(l10n.t('استثنا', 'Exclude')),
                      ),
                      ButtonSegment(
                        value: SplitTunnelMode.include,
                        label: Text(l10n.t('فقط اینها', 'Include')),
                      ),
                    ],
                    selected: {mode},
                    onSelectionChanged: (v) {
                      setModalState(() => mode = v.first);
                      ref.read(settingsProvider.notifier).setSplitTunnel(
                            mode: mode,
                            packages: selected.toList(),
                          );
                    },
                  ),
                ),
                Expanded(
                  child: mode == SplitTunnelMode.off
                      ? Center(child: Text(l10n.splitOff))
                      : ListView.builder(
                          itemCount: apps.length,
                          itemBuilder: (_, idx) {
                            final app = apps[idx];
                            final checked = selected.contains(app.packageName);
                            return CheckboxListTile(
                              value: checked,
                              title: Text(app.label),
                              subtitle: Text(app.packageName),
                              onChanged: (val) {
                                setModalState(() {
                                  if (val == true) {
                                    selected.add(app.packageName);
                                  } else {
                                    selected.remove(app.packageName);
                                  }
                                });
                                ref.read(settingsProvider.notifier).setSplitTunnel(
                                      mode: mode,
                                      packages: selected.toList(),
                                    );
                              },
                            );
                          },
                        ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  void _showInfoSheet(
    BuildContext context, {
    required String title,
    required String body,
  }) {
    showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(24, 8, 24, 28),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(title, style: Theme.of(ctx).textTheme.titleLarge),
              const SizedBox(height: 12),
              Text(body, style: Theme.of(ctx).textTheme.bodyMedium),
            ],
          ),
        ),
      ),
    );
  }
}
