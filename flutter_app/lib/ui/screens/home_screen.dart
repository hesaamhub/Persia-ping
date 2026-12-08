import 'package:flutter/material.dart';
import '../../core/i18n/app_strings.dart';
import '../../core/theme/app_theme.dart';
import '../../data/models.dart';
import '../../state/app_controller.dart';

class HomeScreen extends StatelessWidget {
  final AppController controller;
  final VoidCallback onOpenLocations;
  final VoidCallback onOpenAccount;

  const HomeScreen({
    super.key,
    required this.controller,
    required this.onOpenLocations,
    required this.onOpenAccount,
  });

  @override
  Widget build(BuildContext context) {
    final s = AppStrings(controller.isPersian);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final phase = controller.vpnPhase;
    final ent = controller.entitlement;

    final Color accentColor = switch (phase) {
      VpnConnectionPhase.disconnected => PersiaColors.dangerRed,
      VpnConnectionPhase.connecting => PersiaColors.syncSlate,
      VpnConnectionPhase.connected => PersiaColors.protectedBlue,
    };

    final String pillText = switch (phase) {
      VpnConnectionPhase.disconnected => s.pillOff,
      VpnConnectionPhase.connecting => s.pillConnecting,
      VpnConnectionPhase.connected => s.pillOn,
    };

    final String headingText = switch (phase) {
      VpnConnectionPhase.disconnected => s.statusUnprotected,
      VpnConnectionPhase.connecting => s.statusConnecting,
      VpnConnectionPhase.connected => s.statusProtected,
    };

    final String ctaText = switch (phase) {
      VpnConnectionPhase.disconnected => s.quickConnect,
      VpnConnectionPhase.connecting => s.cancelConnect,
      VpnConnectionPhase.connected => s.disconnect,
    };

    return Container(
      decoration: BoxDecoration(
        gradient: RadialGradient(
          center: const Alignment(0, -0.55),
          radius: 1.05,
          colors: [
            accentColor.withValues(alpha: isDark ? 0.34 : 0.20),
            isDark ? PersiaColors.darkCanvas : PersiaColors.lightCanvas,
          ],
        ),
      ),
      child: SafeArea(
        bottom: false,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(20, 14, 20, 110),
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                IconButton.filledTonal(
                  onPressed: onOpenAccount,
                  icon: const Icon(Icons.card_giftcard_rounded, size: 20),
                ),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                  decoration: BoxDecoration(
                    color: isDark
                        ? const Color(0xCC0D1B34)
                        : Colors.white.withValues(alpha: 0.88),
                    borderRadius: BorderRadius.circular(999),
                    border: Border.all(
                      color: accentColor.withValues(alpha: 0.38),
                    ),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Container(
                        width: 8,
                        height: 8,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          color: accentColor,
                        ),
                      ),
                      const SizedBox(width: 8),
                      Text(
                        pillText,
                        style: Theme.of(context)
                            .textTheme
                            .labelLarge
                            ?.copyWith(fontWeight: FontWeight.w700),
                      ),
                    ],
                  ),
                ),
                IconButton.filledTonal(
                  onPressed: onOpenLocations,
                  icon: const Icon(Icons.search_rounded, size: 20),
                ),
              ],
            ),
            const SizedBox(height: 28),
            // Visual radar shield beacon
            Center(
              child: GestureDetector(
                onTap: controller.toggleVpnConnection,
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 280),
                  width: 158,
                  height: 158,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: accentColor.withValues(alpha: 0.14),
                    border: Border.all(
                      color: accentColor.withValues(alpha: 0.45),
                      width: 2,
                    ),
                    boxShadow: [
                      BoxShadow(
                        color: accentColor.withValues(alpha: 0.28),
                        blurRadius: 34,
                        spreadRadius: 4,
                      ),
                    ],
                  ),
                  child: Center(
                    child: Container(
                      width: 102,
                      height: 102,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: accentColor,
                      ),
                      child: Icon(
                        phase == VpnConnectionPhase.connected
                            ? Icons.verified_user_rounded
                            : phase == VpnConnectionPhase.connecting
                                ? Icons.sync_rounded
                                : Icons.power_settings_new_rounded,
                        color: Colors.white,
                        size: 46,
                      ),
                    ),
                  ),
                ),
              ),
            ),
            const SizedBox(height: 26),
            // Daily allowance / trial card
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: isDark
                    ? Colors.white.withValues(alpha: 0.06)
                    : Colors.white.withValues(alpha: 0.92),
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
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        ent.isPaid ? s.unlimitedPlan : s.dailyAllowance,
                        style: Theme.of(context)
                            .textTheme
                            .titleSmall
                            ?.copyWith(fontWeight: FontWeight.w700),
                      ),
                      if (ent.isTrial)
                        Text(
                          controller.isPersian
                              ? 'روز ${ent.trialDay} از ${ent.trialTotalDays}'
                              : 'Day ${ent.trialDay}/${ent.trialTotalDays}',
                          style: const TextStyle(
                            color: PersiaColors.primaryBlue,
                            fontWeight: FontWeight.w700,
                            fontSize: 12,
                          ),
                        ),
                    ],
                  ),
                  if (!ent.isPaid) ...[
                    const SizedBox(height: 10),
                    ClipRRect(
                      borderRadius: BorderRadius.circular(999),
                      child: LinearProgressIndicator(
                        value: ent.usageRatio,
                        minHeight: 7,
                        backgroundColor:
                            PersiaColors.primaryBlue.withValues(alpha: 0.14),
                        valueColor: const AlwaysStoppedAnimation(
                          PersiaColors.primaryBlue,
                        ),
                      ),
                    ),
                    const SizedBox(height: 8),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          '${ent.dailyUsedMb} MB / ${ent.dailyLimitMb} MB',
                          style: Theme.of(context).textTheme.bodySmall,
                        ),
                        if (!ent.isTrial && ent.trialEligible)
                          TextButton(
                            onPressed: controller.busy ? null : controller.claimTrial,
                            style: TextButton.styleFrom(
                              padding: EdgeInsets.zero,
                              minimumSize: const Size(0, 28),
                            ),
                            child: Text(s.claimTrial),
                          ),
                      ],
                    ),
                  ],
                ],
              ),
            ),
            const SizedBox(height: 14),
            // Primary status & action card (clean heading without subtitle clutter)
            Container(
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(
                color: isDark
                    ? Colors.white.withValues(alpha: 0.07)
                    : Colors.white.withValues(alpha: 0.95),
                borderRadius: BorderRadius.circular(24),
                border: Border.all(
                  color: isDark
                      ? Colors.white.withValues(alpha: 0.12)
                      : const Color(0xFFE2E8F0),
                ),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      Container(
                        width: 44,
                        height: 44,
                        decoration: BoxDecoration(
                          borderRadius: BorderRadius.circular(14),
                          color: accentColor.withValues(alpha: 0.14),
                        ),
                        child: Icon(
                          phase == VpnConnectionPhase.connected
                              ? Icons.shield_rounded
                              : Icons.gpp_maybe_rounded,
                          color: accentColor,
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Text(
                          headingText,
                          style: Theme.of(context)
                              .textTheme
                              .titleMedium
                              ?.copyWith(fontWeight: FontWeight.w700),
                        ),
                      ),
                      IconButton(
                        onPressed: onOpenLocations,
                        icon: const Icon(Icons.open_in_full_rounded, size: 18),
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),
                  ElevatedButton(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: phase == VpnConnectionPhase.connected
                          ? PersiaColors.dangerRed
                          : PersiaColors.primaryBlue,
                    ),
                    onPressed: controller.toggleVpnConnection,
                    child: Text(ctaText),
                  ),
                ],
              ),
            ),
            if (controller.errorMessage != null &&
                controller.errorMessage!.trim().isNotEmpty) ...[
              const SizedBox(height: 12),
              Container(
                key: const Key('vpn_error_banner'),
                padding: const EdgeInsets.symmetric(
                  horizontal: 14,
                  vertical: 12,
                ),
                decoration: BoxDecoration(
                  color: PersiaColors.dangerRed.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(18),
                  border: Border.all(
                    color: PersiaColors.dangerRed.withValues(alpha: 0.45),
                  ),
                ),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Padding(
                      padding: EdgeInsets.only(top: 2),
                      child: Icon(
                        Icons.error_outline_rounded,
                        color: PersiaColors.dangerRed,
                        size: 20,
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        controller.errorMessage!,
                        style: Theme.of(context).textTheme.bodySmall?.copyWith(
                              color: isDark
                                  ? Colors.white
                                  : const Color(0xFF7F1D1D),
                              fontWeight: FontWeight.w600,
                            ),
                      ),
                    ),
                    IconButton(
                      visualDensity: VisualDensity.compact,
                      onPressed: controller.clearMessages,
                      icon: const Icon(Icons.close_rounded, size: 18),
                    ),
                  ],
                ),
              ),
            ],
            const SizedBox(height: 16),
            // Horizontal quick-pick server strip
            if (controller.servers.isEmpty)
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: isDark
                      ? Colors.white.withValues(alpha: 0.06)
                      : Colors.white.withValues(alpha: 0.92),
                  borderRadius: BorderRadius.circular(18),
                  border: Border.all(
                    color: isDark
                        ? Colors.white.withValues(alpha: 0.10)
                        : const Color(0xFFE2E8F0),
                  ),
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        s.noServersAvailable,
                        style: Theme.of(context).textTheme.bodySmall,
                      ),
                    ),
                    IconButton.filledTonal(
                      onPressed: controller.refreshUserData,
                      icon: const Icon(Icons.refresh_rounded, size: 18),
                    ),
                  ],
                ),
              )
            else
              SizedBox(
                height: 68,
                child: ListView.separated(
                  scrollDirection: Axis.horizontal,
                  itemCount: controller.servers.length,
                  separatorBuilder: (_, __) => const SizedBox(width: 10),
                  itemBuilder: (context, index) {
                    final node = controller.servers[index];
                    final selected = node.id == controller.selectedServer?.id;
                    return InkWell(
                      borderRadius: BorderRadius.circular(18),
                      onTap: () => controller.selectServer(node),
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 14,
                          vertical: 10,
                        ),
                        decoration: BoxDecoration(
                          color: selected
                              ? PersiaColors.primaryBlue.withValues(alpha: 0.15)
                              : isDark
                                  ? Colors.white.withValues(alpha: 0.06)
                                  : Colors.white.withValues(alpha: 0.92),
                          borderRadius: BorderRadius.circular(18),
                          border: Border.all(
                            color: selected
                                ? PersiaColors.primaryBlue
                                : isDark
                                    ? Colors.white.withValues(alpha: 0.10)
                                    : const Color(0xFFE2E8F0),
                          ),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(
                              node.flagEmoji,
                              style: const TextStyle(fontSize: 22),
                            ),
                            const SizedBox(width: 10),
                            Column(
                              mainAxisAlignment: MainAxisAlignment.center,
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  controller.isPersian
                                      ? node.countryNameFa
                                      : node.countryName,
                                  style: Theme.of(context)
                                      .textTheme
                                      .labelLarge
                                      ?.copyWith(fontWeight: FontWeight.w700),
                                ),
                                Text(
                                  controller.isPersian ? node.cityFa : node.city,
                                  style: Theme.of(context).textTheme.bodySmall,
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    );
                  },
                ),
              ),
          ],
        ),
      ),
    );
  }
}
