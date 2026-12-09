import 'package:flutter/material.dart';
import '../../core/i18n/app_strings.dart';
import '../../core/theme/app_theme.dart';
import '../../state/app_controller.dart';
import 'devices_screen.dart';

class AccountScreen extends StatelessWidget {
  final AppController controller;
  const AccountScreen({super.key, required this.controller});

  Future<void> _confirmDeleteAccount(BuildContext context) async {
    final s = AppStrings(controller.isPersian);
    final step1Confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        key: const Key('delete_account_step1_dialog'),
        title: Text(s.deleteAccountStep1Title),
        content: Text(s.deleteAccountStep1Body),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: Text(s.cancelBtn),
          ),
          FilledButton(
            key: const Key('delete_account_step1_confirm'),
            style: FilledButton.styleFrom(
              backgroundColor: PersiaColors.dangerRed,
            ),
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: Text(s.deleteAccountStep1Confirm),
          ),
        ],
      ),
    );
    if (step1Confirmed != true || !context.mounted) return;

    final step2Confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        key: const Key('delete_account_step2_dialog'),
        title: Text(s.deleteAccountStep2Title),
        content: Text(s.deleteAccountStep2Body),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: Text(s.cancelBtn),
          ),
          FilledButton(
            key: const Key('delete_account_step2_confirm'),
            style: FilledButton.styleFrom(
              backgroundColor: PersiaColors.dangerRed,
            ),
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: Text(s.deleteAccountStep2Confirm),
          ),
        ],
      ),
    );
    if (step2Confirmed == true) {
      await controller.deleteAccount();
    }
  }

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
          if (controller.errorMessage != null) ...[
            const SizedBox(height: 12),
            Container(
              key: const Key('account_error_banner'),
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: PersiaColors.dangerRed.withValues(alpha: 0.12),
                borderRadius: BorderRadius.circular(14),
                border: Border.all(
                  color: PersiaColors.dangerRed.withValues(alpha: 0.4),
                ),
              ),
              child: Text(
                controller.errorMessage!,
                style: const TextStyle(color: PersiaColors.dangerRed),
              ),
            ),
          ],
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
                      ent.localizedPlanName(controller.isPersian),
                      style: const TextStyle(
                        color: PersiaColors.primaryBlue,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                OutlinedButton.icon(
                  key: const Key('manage_devices_btn'),
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size.fromHeight(44),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(14),
                    ),
                  ),
                  onPressed: () {
                    Navigator.of(context).push(
                      MaterialPageRoute<void>(
                        builder: (_) => DevicesScreen(controller: controller),
                      ),
                    );
                  },
                  icon: const Icon(Icons.devices_rounded),
                  label: Text(
                    '${s.manageDevicesBtn} (${ent.devicesUsed}/${ent.maxDevices})',
                  ),
                ),
                if (ent.trialEligible && !ent.isPaid && !ent.isTrial) ...[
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
                        Text(
                          plan.localizedName(controller.isPersian),
                          style: Theme.of(context)
                              .textTheme
                              .titleMedium
                              ?.copyWith(fontWeight: FontWeight.w700),
                        ),
                        Text(
                          '${plan.priceAmount} ${plan.currency == 'Toman' ? s.tomanCurrency : plan.currency}',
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
          const SizedBox(height: 12),
          TextButton.icon(
            key: const Key('delete_account_btn'),
            style: TextButton.styleFrom(
              minimumSize: const Size.fromHeight(48),
              foregroundColor: PersiaColors.dangerRed,
            ),
            onPressed:
                controller.busy ? null : () => _confirmDeleteAccount(context),
            icon: const Icon(Icons.delete_forever_rounded),
            label: Text(s.deleteAccount),
          ),
        ],
      ),
    );
  }
}
