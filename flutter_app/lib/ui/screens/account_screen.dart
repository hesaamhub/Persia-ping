import 'package:flutter/material.dart';
import '../../core/i18n/app_strings.dart';
import '../../core/theme/app_theme.dart';
import '../../state/app_controller.dart';

class AccountScreen extends StatelessWidget {
  final AppController controller;
  const AccountScreen({super.key, required this.controller});

  @override
  Widget build(BuildContext context) {
    final s = AppStrings(controller.isPersian);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final session = controller.session;
    final ent = controller.entitlement;

    return SafeArea(
      bottom: false,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(20, 14, 20, 110),
        children: [
          Text(
            s.accountTitle,
            style: Theme.of(context)
                .textTheme
                .headlineSmall
                ?.copyWith(fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 16),
          Container(
            padding: const EdgeInsets.all(18),
            decoration: BoxDecoration(
              color: isDark
                  ? Colors.white.withValues(alpha: 0.06)
                  : Colors.white,
              borderRadius: BorderRadius.circular(22),
              border: Border.all(
                color: isDark
                    ? Colors.white.withValues(alpha: 0.10)
                    : const Color(0xFFE2E8F0),
              ),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  session?.displayName ?? session?.email ?? 'Persia Ping User',
                  style: Theme.of(context)
                      .textTheme
                      .titleMedium
                      ?.copyWith(fontWeight: FontWeight.w700),
                ),
                if (session != null && session.email.isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Text(
                    session.email,
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                ],
                const Divider(height: 24),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(s.activeSubscription),
                    Text(
                      controller.isPersian ? ent.planNameFa : ent.planName,
                      style: const TextStyle(
                        color: PersiaColors.primaryBlue,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ],
                ),
                if (!ent.isPaid && !ent.isTrial && ent.trialEligible) ...[
                  const SizedBox(height: 14),
                  ElevatedButton(
                    onPressed: controller.busy ? null : controller.claimTrial,
                    child: Text(s.claimTrial),
                  ),
                ],
              ],
            ),
          ),
          const SizedBox(height: 20),
          Text(
            s.availablePlans,
            style: Theme.of(context)
                .textTheme
                .titleMedium
                ?.copyWith(fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 10),
          if (controller.plans.isEmpty)
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: isDark
                    ? Colors.white.withValues(alpha: 0.05)
                    : Colors.white,
                borderRadius: BorderRadius.circular(18),
              ),
              child: Text(
                controller.isPersian
                    ? 'پلن‌های اشتراک پس از اتصال به سرور نمایش داده می‌شوند.'
                    : 'Subscription plans will appear once loaded from the server.',
              ),
            )
          else
            ...controller.plans.map(
              (plan) => Container(
                margin: const EdgeInsets.only(bottom: 12),
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: isDark
                      ? Colors.white.withValues(alpha: 0.06)
                      : Colors.white,
                  borderRadius: BorderRadius.circular(20),
                  border: Border.all(
                    color: isDark
                        ? Colors.white.withValues(alpha: 0.10)
                        : const Color(0xFFE2E8F0),
                  ),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Expanded(
                          child: Text(
                            plan.localizedName(controller.isPersian),
                            style: Theme.of(context)
                                .textTheme
                                .titleMedium
                                ?.copyWith(fontWeight: FontWeight.w700),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Text(
                          plan.localizedPrice(controller.isPersian),
                          style: const TextStyle(
                            color: PersiaColors.primaryBlue,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ],
                    ),
                    if (plan.description.isNotEmpty) ...[
                      const SizedBox(height: 6),
                      Text(
                        plan.description,
                        style: Theme.of(context).textTheme.bodySmall,
                      ),
                    ],
                    const SizedBox(height: 12),
                    ElevatedButton(
                      onPressed: controller.busy
                          ? null
                          : () => controller.startCheckout(plan),
                      child: Text(s.buyPlan),
                    ),
                  ],
                ),
              ),
            ),
          if (controller.devices.isNotEmpty) ...[
            const SizedBox(height: 20),
            Text(
              controller.isPersian ? 'دستگاه‌های متصل' : 'Registered Devices',
              style: Theme.of(context)
                  .textTheme
                  .titleMedium
                  ?.copyWith(fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 10),
            ...controller.devices.map(
              (dev) => Container(
                margin: const EdgeInsets.only(bottom: 10),
                padding: const EdgeInsets.symmetric(
                  horizontal: 14,
                  vertical: 10,
                ),
                decoration: BoxDecoration(
                  color: isDark
                      ? Colors.white.withValues(alpha: 0.06)
                      : Colors.white,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(
                    color: isDark
                        ? Colors.white.withValues(alpha: 0.10)
                        : const Color(0xFFE2E8F0),
                  ),
                ),
                child: Row(
                  children: [
                    Icon(
                      Icons.smartphone_rounded,
                      color: dev.isCurrent
                          ? PersiaColors.primaryBlue
                          : PersiaColors.syncSlate,
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            dev.deviceLabel,
                            style: Theme.of(context)
                                .textTheme
                                .bodyMedium
                                ?.copyWith(fontWeight: FontWeight.w700),
                          ),
                          if (dev.isCurrent)
                            Text(
                              controller.isPersian
                                  ? 'این دستگاه'
                                  : 'Current device',
                              style: const TextStyle(
                                color: PersiaColors.primaryBlue,
                                fontSize: 12,
                              ),
                            ),
                        ],
                      ),
                    ),
                    if (!dev.isCurrent)
                      IconButton(
                        tooltip:
                            controller.isPersian ? 'حذف دستگاه' : 'Remove',
                        onPressed: controller.busy
                            ? null
                            : () => controller.removeDevice(dev.id),
                        icon: const Icon(
                          Icons.delete_outline_rounded,
                          color: PersiaColors.dangerRed,
                        ),
                      ),
                  ],
                ),
              ),
            ),
          ],
          const SizedBox(height: 16),
          OutlinedButton.icon(
            style: OutlinedButton.styleFrom(
              minimumSize: const Size.fromHeight(50),
              foregroundColor: PersiaColors.dangerRed,
              side: const BorderSide(color: PersiaColors.dangerRed),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(16),
              ),
            ),
            onPressed: controller.signOut,
            icon: const Icon(Icons.logout_rounded),
            label: Text(s.signOut),
          ),
        ],
      ),
    );
  }
}
