import 'package:flutter/material.dart';
import '../../core/i18n/app_strings.dart';
import '../../core/theme/app_theme.dart';
import '../../state/app_controller.dart';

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
                            s.noServersAvailable,
                            textAlign: TextAlign.center,
                            style: Theme.of(context).textTheme.bodyMedium,
                          ),
                          const SizedBox(height: 12),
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
