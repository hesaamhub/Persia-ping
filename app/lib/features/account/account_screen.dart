import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_custom_tabs/flutter_custom_tabs.dart' as custom_tabs;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';

import '../../core/config/app_config.dart';
import '../../core/l10n/app_localizations.dart';
import '../../core/models/models.dart';
import '../../core/providers/app_providers.dart';
import '../../core/theme/app_theme.dart';
import '../../shared/widgets/glass_surface.dart';
import '../../shared/widgets/persia_ping_logo.dart';

/// Account & Pricing Plans screen featuring Monthly, 3-Month, and 1-Year
/// unlimited-traffic Toman plans, 1/2-device switcher, devices, and support.
class AccountScreen extends ConsumerStatefulWidget {
  const AccountScreen({super.key});

  @override
  ConsumerState<AccountScreen> createState() => _AccountScreenState();
}

class _AccountScreenState extends ConsumerState<AccountScreen> {
  int _selectedUsers = 1;

  static const List<SubscriptionPlan> _fallbackCatalog = [
    SubscriptionPlan(
      code: 'monthly_1u',
      titleFa: 'یک‌ماهه نامحدود',
      titleEn: '1-Month Unlimited',
      durationDays: 30,
      deviceLimit: 1,
      priceToman: 180000,
    ),
    SubscriptionPlan(
      code: 'quarterly_1u',
      titleFa: '۳ ماهه نامحدود',
      titleEn: '3-Month Unlimited',
      durationDays: 90,
      deviceLimit: 1,
      priceToman: 450000,
    ),
    SubscriptionPlan(
      code: 'yearly_1u',
      titleFa: 'یک‌ساله نامحدود',
      titleEn: '1-Year Unlimited',
      durationDays: 365,
      deviceLimit: 1,
      priceToman: 1390000,
    ),
    SubscriptionPlan(
      code: 'monthly_2u',
      titleFa: 'یک‌ماهه نامحدود (۲ کاربره)',
      titleEn: '1-Month Unlimited (2 Devices)',
      durationDays: 30,
      deviceLimit: 2,
      priceToman: 290000,
    ),
    SubscriptionPlan(
      code: 'quarterly_2u',
      titleFa: '۳ ماهه نامحدود (۲ کاربره)',
      titleEn: '3-Month Unlimited (2 Devices)',
      durationDays: 90,
      deviceLimit: 2,
      priceToman: 740000,
    ),
    SubscriptionPlan(
      code: 'yearly_2u',
      titleFa: 'یک‌ساله نامحدود (۲ کاربره)',
      titleEn: '1-Year Unlimited (2 Devices)',
      durationDays: 365,
      deviceLimit: 2,
      priceToman: 2290000,
    ),
  ];

  @override
  void initState() {
    super.initState();
    unawaited(ref.read(securityChannelProvider).setFlagSecure(true));
    WidgetsBinding.instance.addPostFrameCallback((_) {
      unawaited(ref.read(accountProvider.notifier).refreshAll());
    });
  }

  @override
  void dispose() {
    unawaited(ref.read(securityChannelProvider).setFlagSecure(false));
    super.dispose();
  }

  Future<void> _openSupport() async {
    try {
      await custom_tabs.launchUrl(Uri.parse(AppConfig.supportUrl));
    } catch (_) {}
  }

  Future<void> _confirmDeleteAccount(
    BuildContext context,
    AppLocalizations l10n,
  ) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(l10n.deleteConfirmTitle),
        content: Text(l10n.deleteConfirmBody),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: Text(l10n.cancel),
          ),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: PersiaColors.danger),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: Text(l10n.confirmDelete),
          ),
        ],
      ),
    );
    if (confirmed == true) {
      final ok = await ref.read(authProvider.notifier).deleteAccount();
      if (ok && context.mounted) {
        context.go('/login');
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final account = ref.watch(accountProvider);
    final profile = account.profile;
    final sub = profile?.subscription;
    final numFmt = NumberFormat('#,###');

    final sourcePlans =
        account.plans.length >= 3 ? account.plans : _fallbackCatalog;
    final visiblePlans = sourcePlans
        .where((p) => p.deviceLimit == _selectedUsers)
        .toList();
    final plansToShow = visiblePlans.isNotEmpty ? visiblePlans : sourcePlans;

    return SafeArea(
      bottom: false,
      child: RefreshIndicator(
        onRefresh: () => ref.read(accountProvider.notifier).refreshAll(),
        child: ListView(
          padding: const EdgeInsets.fromLTRB(20, 14, 20, 112),
          children: [
            // Login-Grade Deep-Sapphire Earth Horizon Account Hero
            Container(
              height: 176,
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
                        colors: [Color(0x52081B45), Color(0xD809193E)],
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
                            const PersiaPingLogo(size: 42, showWaveTile: true),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    l10n.t('حساب کاربری', 'Account & Plan'),
                                    style: const TextStyle(
                                      color: Colors.white,
                                      fontSize: 16,
                                      fontWeight: FontWeight.w800,
                                    ),
                                  ),
                                  Text(
                                    profile?.email.isNotEmpty == true
                                        ? profile!.email
                                        : 'user@persiaping.app',
                                    textDirection: TextDirection.ltr,
                                    style: const TextStyle(
                                      color: Color(0xCCBAE6FD),
                                      fontSize: 11.5,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            IconButton(
                              onPressed: () => context.go('/settings'),
                              style: IconButton.styleFrom(
                                backgroundColor: Colors.white.withValues(alpha: 0.14),
                                foregroundColor: Colors.white,
                              ),
                              icon: const Icon(Icons.settings_outlined, size: 19),
                            ),
                          ],
                        ),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  l10n.t('وضعیت فعلی اشتراک', 'Current Membership'),
                                  style: const TextStyle(
                                    color: Color(0xB8BAE6FD),
                                    fontSize: 11,
                                  ),
                                ),
                                const SizedBox(height: 2),
                                Row(
                                  children: [
                                    const Icon(
                                      Icons.workspace_premium_rounded,
                                      color: Color(0xFFFCD34D),
                                      size: 20,
                                    ),
                                    const SizedBox(width: 6),
                                    Text(
                                      sub != null
                                          ? (l10n.isFa ? sub.planNameFa : sub.planNameEn)
                                          : l10n.t('اشتراک آزمایشی رایگان', 'Free Trial Plan'),
                                      style: const TextStyle(
                                        color: Colors.white,
                                        fontSize: 18,
                                        fontWeight: FontWeight.w800,
                                      ),
                                    ),
                                  ],
                                ),
                              ],
                            ),
                            Text(
                              l10n.t('حجم نامحدود', 'Unlimited'),
                              style: const TextStyle(
                                color: Color(0xFF4ADE80),
                                fontSize: 12,
                                fontWeight: FontWeight.w700,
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

            const SizedBox(height: 18),

            // Device count toggle (1 Device / 2 Devices)
            Row(
              children: [
                Text(
                  l10n.t('انتخاب پلن اشتراک', 'Choose Subscription'),
                  style: Theme.of(context).textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                ),
                const Spacer(),
                SegmentedButton<int>(
                  segments: [
                    ButtonSegment(
                      value: 1,
                      label: Text(l10n.t('۱ کاربره', '1 Device')),
                    ),
                    ButtonSegment(
                      value: 2,
                      label: Text(l10n.t('۲ کاربره', '2 Devices')),
                    ),
                  ],
                  selected: {_selectedUsers},
                  onSelectionChanged: (v) =>
                      setState(() => _selectedUsers = v.first),
                ),
              ],
            ),

            const SizedBox(height: 12),

            // Monthly, 3-Month, and 1-Year plans
            ...plansToShow.map((plan) {
              final badge = plan.durationDays >= 360
                  ? l10n.t('به‌صرفه‌ترین · ۳۵٪ تخفیف', 'Best Value · Save 35%')
                  : plan.durationDays >= 90
                      ? l10n.t('محبوب‌ترین · ۱۵٪ تخفیف', 'Popular · Save 15%')
                      : null;

              return Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: GlassCard(
                  radius: 24,
                  padding: const EdgeInsets.all(16),
                  onTap: account.isLoading
                      ? null
                      : () => ref
                          .read(accountProvider.notifier)
                          .startPlanCheckout(plan.code),
                  child: Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Wrap(
                              spacing: 8,
                              crossAxisAlignment: WrapCrossAlignment.center,
                              children: [
                                Text(
                                  plan.title(l10n.isFa),
                                  style: Theme.of(context)
                                      .textTheme
                                      .titleMedium
                                      ?.copyWith(fontWeight: FontWeight.w700),
                                ),
                                if (badge != null)
                                  Container(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 8,
                                      vertical: 3,
                                    ),
                                    decoration: BoxDecoration(
                                      color: plan.durationDays >= 360
                                          ? const Color(0xFF17C48B)
                                              .withValues(alpha: 0.14)
                                          : const Color(0xFF1772FF)
                                              .withValues(alpha: 0.14),
                                      borderRadius: BorderRadius.circular(12),
                                    ),
                                    child: Text(
                                      badge,
                                      style: TextStyle(
                                        fontSize: 10,
                                        fontWeight: FontWeight.w700,
                                        color: plan.durationDays >= 360
                                            ? const Color(0xFF0E9F6E)
                                            : const Color(0xFF1465F0),
                                      ),
                                    ),
                                  ),
                              ],
                            ),
                            const SizedBox(height: 4),
                            Text(
                              '${plan.durationDays} ${l10n.t('روز', 'days')} · ${plan.deviceLimit} ${l10n.t('دستگاه', 'devices')} · ${l10n.unlimitedLabel}',
                              style: Theme.of(context).textTheme.bodySmall,
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 8),
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 13,
                          vertical: 9,
                        ),
                        decoration: BoxDecoration(
                          color: const Color(0xFF1772FF),
                          borderRadius: BorderRadius.circular(18),
                        ),
                        child: Text(
                          '${numFmt.format(plan.priceToman)} ${l10n.tomanCurrency}',
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              );
            }),

            const SizedBox(height: 14),

            // Device Slots
            Text(
              l10n.deviceSlots,
              style: Theme.of(context).textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
            ),
            const SizedBox(height: 10),
            GlassCard(
              radius: 24,
              padding: const EdgeInsets.symmetric(vertical: 6, horizontal: 14),
              child: account.devices.isEmpty
                  ? Padding(
                      padding: const EdgeInsets.symmetric(vertical: 12),
                      child: Text(
                        l10n.t('دستگاهی ثبت نشده است', 'No active devices'),
                        style: Theme.of(context).textTheme.bodySmall,
                      ),
                    )
                  : Column(
                      children: account.devices.map((dev) {
                        return ListTile(
                          contentPadding: EdgeInsets.zero,
                          leading: const GlassBlueIcon(
                            icon: Icons.smartphone_rounded,
                            size: 36,
                          ),
                          title: Text(dev.label),
                          subtitle: dev.isCurrent
                              ? Text(l10n.currentDevice)
                              : null,
                          trailing: TextButton(
                            onPressed: () => ref
                                .read(accountProvider.notifier)
                                .removeDevice(dev.id),
                            child: Text(
                              l10n.removeDevice,
                              style: const TextStyle(color: PersiaColors.danger),
                            ),
                          ),
                        );
                      }).toList(),
                    ),
            ),

            const SizedBox(height: 16),

            // Support & Delete
            GlassCard(
              radius: 24,
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
              child: Column(
                children: [
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    leading: const Icon(
                      Icons.support_agent_rounded,
                      color: Color(0xFF1772FF),
                    ),
                    title: Text(l10n.support),
                    trailing: const Text(
                      AppConfig.supportHandle,
                      textDirection: TextDirection.ltr,
                      style: TextStyle(
                        color: Color(0xFF1772FF),
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    onTap: _openSupport,
                  ),
                  const Divider(height: 1),
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    leading: const Icon(
                      Icons.delete_outline_rounded,
                      color: PersiaColors.danger,
                    ),
                    title: Text(
                      l10n.deleteAccount,
                      style: const TextStyle(color: PersiaColors.danger),
                    ),
                    onTap: () => _confirmDeleteAccount(context, l10n),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
