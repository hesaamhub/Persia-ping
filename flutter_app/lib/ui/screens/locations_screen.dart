import 'package:flutter/material.dart';
import '../../core/i18n/app_strings.dart';
import '../../core/theme/app_theme.dart';
import '../../state/app_controller.dart';
import 'devices_screen.dart';

class LocationsScreen extends StatefulWidget {
  final AppController controller;
  final VoidCallback onServerSelected;

  const LocationsScreen({
    super.key,
    required this.controller,
    required this.onServerSelected,
  });

  @override
  State<LocationsScreen> createState() => _LocationsScreenState();
}

class _LocationsScreenState extends State<LocationsScreen> {
  String _query = '';
  bool _paywallSheetOpen = false;

  @override
  void initState() {
    super.initState();
    widget.controller.addListener(_onControllerChanged);
    _maybeShowPaywallSheet();
  }

  @override
  void didUpdateWidget(covariant LocationsScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.controller != widget.controller) {
      oldWidget.controller.removeListener(_onControllerChanged);
      widget.controller.addListener(_onControllerChanged);
    }
    _maybeShowPaywallSheet();
  }

  @override
  void dispose() {
    widget.controller.removeListener(_onControllerChanged);
    super.dispose();
  }

  void _onControllerChanged() {
    _maybeShowPaywallSheet();
  }

  void _maybeShowPaywallSheet() {
    if (!widget.controller.paywallPromptPending || _paywallSheetOpen) return;
    _paywallSheetOpen = true;
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      if (!mounted) {
        _paywallSheetOpen = false;
        return;
      }
      widget.controller.clearPaywallPrompt();
      await _openPaywallSheet(context);
      _paywallSheetOpen = false;
    });
  }

  Future<void> _openPaywallSheet(BuildContext context) async {
    final c = widget.controller;
    final s = AppStrings(c.isPersian);
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (sheetContext) {
        return Directionality(
          textDirection: c.isPersian ? TextDirection.rtl : TextDirection.ltr,
          child: SafeArea(
            child: Padding(
              key: const Key('device_limit_paywall_sheet'),
              padding: const EdgeInsets.fromLTRB(20, 20, 20, 24),
              child: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      s.upgradeOrManageTitle,
                      style: Theme.of(sheetContext)
                          .textTheme
                          .titleLarge
                          ?.copyWith(fontWeight: FontWeight.w700),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      c.bindBlockMessage ?? s.deviceLimitReachedMessage,
                      key: const Key('paywall_block_message'),
                      style: Theme.of(sheetContext).textTheme.bodyMedium,
                    ),
                    const SizedBox(height: 16),
                    if (c.plans.isNotEmpty) ...[
                      ...c.plans.map(
                        (plan) => Container(
                          margin: const EdgeInsets.only(bottom: 10),
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(16),
                            border: Border.all(
                              color: PersiaColors.primaryBlue
                                  .withValues(alpha: 0.35),
                            ),
                          ),
                          child: Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      plan.localizedName(c.isPersian),
                                      style: const TextStyle(
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                    Text(
                                      '${plan.priceAmount} ${plan.currency == 'Toman' ? s.tomanCurrency : plan.currency}',
                                      style: const TextStyle(
                                        color: PersiaColors.primaryBlue,
                                        fontWeight: FontWeight.w600,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              FilledButton(
                                onPressed: c.busy
                                    ? null
                                    : () {
                                        Navigator.of(sheetContext).pop();
                                        c.startCheckout(plan);
                                      },
                                child: Text(s.buyPlan),
                              ),
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(height: 8),
                    ],
                    OutlinedButton.icon(
                      key: const Key('paywall_manage_devices_btn'),
                      onPressed: () {
                        Navigator.of(sheetContext).pop();
                        Navigator.of(context).push(
                          MaterialPageRoute<void>(
                            builder: (_) => DevicesScreen(controller: c),
                          ),
                        );
                      },
                      icon: const Icon(Icons.devices_rounded),
                      label: Text(s.manageDevicesBtn),
                    ),
                    const SizedBox(height: 8),
                    TextButton(
                      onPressed: () => Navigator.of(sheetContext).pop(),
                      child: Text(s.closeBtn),
                    ),
                  ],
                ),
              ),
            ),
          ),
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final c = widget.controller;
    final s = AppStrings(c.isPersian);
    final isDark = Theme.of(context).brightness == Brightness.dark;

    final filtered = c.servers.where((node) {
      if (_query.trim().isEmpty) return true;
      final q = _query.toLowerCase();
      return node.countryName.toLowerCase().contains(q) ||
          node.countryNameFa.contains(q) ||
          node.city.toLowerCase().contains(q) ||
          node.cityFa.contains(q);
    }).toList();

    return SafeArea(
      bottom: false,
      child: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 14, 20, 12),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  s.locationsTitle,
                  style: Theme.of(context)
                      .textTheme
                      .headlineSmall
                      ?.copyWith(fontWeight: FontWeight.w700),
                ),
                IconButton.filledTonal(
                  onPressed: c.refreshUserData,
                  tooltip: s.refreshServers,
                  icon: const Icon(Icons.refresh_rounded),
                ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 20),
            child: TextField(
              onChanged: (value) => setState(() => _query = value),
              decoration: InputDecoration(
                hintText: s.searchLocations,
                prefixIcon: const Icon(Icons.search_rounded),
              ),
            ),
          ),
          const SizedBox(height: 12),
          Expanded(
            child: filtered.isEmpty
                ? Center(
                    child: Padding(
                      padding: const EdgeInsets.all(24),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(
                            c.bindBlockMessage ?? s.noServersAvailable,
                            key: const Key('locations_empty_message'),
                            textAlign: TextAlign.center,
                            style: Theme.of(context).textTheme.bodyMedium,
                          ),
                          const SizedBox(height: 12),
                          if (c.bindBlockCode != null) ...[
                            Wrap(
                              spacing: 10,
                              runSpacing: 8,
                              alignment: WrapAlignment.center,
                              children: [
                                FilledButton.icon(
                                  key: const Key('locations_open_paywall_btn'),
                                  onPressed: () => _openPaywallSheet(context),
                                  icon: const Icon(Icons.workspace_premium_rounded),
                                  label: Text(s.viewPlansBtn),
                                ),
                                OutlinedButton.icon(
                                  key: const Key('locations_manage_devices_btn'),
                                  onPressed: () {
                                    Navigator.of(context).push(
                                      MaterialPageRoute<void>(
                                        builder: (_) =>
                                            DevicesScreen(controller: c),
                                      ),
                                    );
                                  },
                                  icon: const Icon(Icons.devices_rounded),
                                  label: Text(s.manageDevicesBtn),
                                ),
                              ],
                            ),
                            const SizedBox(height: 8),
                          ],
                          FilledButton.tonalIcon(
                            onPressed: c.refreshUserData,
                            icon: const Icon(Icons.refresh_rounded),
                            label: Text(s.refreshServers),
                          ),
                        ],
                      ),
                    ),
                  )
                : ListView.separated(
                    padding: const EdgeInsets.fromLTRB(20, 4, 20, 110),
                    itemCount: filtered.length,
                    separatorBuilder: (_, __) => const SizedBox(height: 10),
                    itemBuilder: (context, index) {
                      final node = filtered[index];
                      final isSelected = node.id == c.selectedServer?.id;
                      return InkWell(
                        borderRadius: BorderRadius.circular(18),
                        onTap: () {
                          c.selectServer(node);
                          widget.onServerSelected();
                        },
                        child: Container(
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(
                            color: isSelected
                                ? PersiaColors.primaryBlue
                                    .withValues(alpha: 0.14)
                                : isDark
                                    ? Colors.white.withValues(alpha: 0.06)
                                    : Colors.white,
                            borderRadius: BorderRadius.circular(18),
                            border: Border.all(
                              color: isSelected
                                  ? PersiaColors.primaryBlue
                                  : isDark
                                      ? Colors.white.withValues(alpha: 0.10)
                                      : const Color(0xFFE2E8F0),
                            ),
                          ),
                          child: Row(
                            children: [
                              Text(
                                node.flagEmoji,
                                style: const TextStyle(fontSize: 28),
                              ),
                              const SizedBox(width: 14),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      c.isPersian
                                          ? node.countryNameFa
                                          : node.countryName,
                                      style: Theme.of(context)
                                          .textTheme
                                          .titleMedium
                                          ?.copyWith(
                                              fontWeight: FontWeight.w700),
                                    ),
                                    Text(
                                      c.isPersian ? node.cityFa : node.city,
                                      style:
                                          Theme.of(context).textTheme.bodySmall,
                                    ),
                                  ],
                                ),
                              ),
                              if (node.latencyMs > 0)
                                Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 10,
                                    vertical: 5,
                                  ),
                                  decoration: BoxDecoration(
                                    color: PersiaColors.mintSuccess
                                        .withValues(alpha: 0.14),
                                    borderRadius: BorderRadius.circular(999),
                                  ),
                                  child: Text(
                                    '${node.latencyMs} ms',
                                    style: const TextStyle(
                                      color: PersiaColors.mintSuccess,
                                      fontWeight: FontWeight.w700,
                                      fontSize: 12,
                                    ),
                                  ),
                                ),
                              if (isSelected) ...[
                                const SizedBox(width: 8),
                                const Icon(
                                  Icons.check_circle_rounded,
                                  color: PersiaColors.primaryBlue,
                                ),
                              ],
                            ],
                          ),
                        ),
                      );
                    },
                  ),
          ),
        ],
      ),
    );
  }
}
