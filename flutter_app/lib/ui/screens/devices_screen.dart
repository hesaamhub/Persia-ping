import 'package:flutter/material.dart';
import '../../core/i18n/app_strings.dart';
import '../../core/theme/app_theme.dart';
import '../../data/models.dart';
import '../../state/app_controller.dart';

class DevicesScreen extends StatefulWidget {
  final AppController controller;
  const DevicesScreen({super.key, required this.controller});

  @override
  State<DevicesScreen> createState() => _DevicesScreenState();
}

class _DevicesScreenState extends State<DevicesScreen> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && widget.controller.isAuthenticated) {
        widget.controller.loadDevices();
      }
    });
  }

  Future<void> _confirmRemove(BuildContext context, DeviceInfo device) async {
    final s = AppStrings(widget.controller.isPersian);
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        key: const Key('remove_device_confirm_dialog'),
        title: Text(s.removeDeviceDialogTitle),
        content: Text('${device.deviceLabel}\n\n${s.removeDeviceDialogBody}'),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: Text(s.cancelBtn),
          ),
          FilledButton(
            key: const Key('confirm_remove_device_btn'),
            style: FilledButton.styleFrom(
              backgroundColor: PersiaColors.dangerRed,
            ),
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: Text(s.removeDeviceBtn),
          ),
        ],
      ),
    );
    if (confirmed == true) {
      await widget.controller.removeDevice(device.id);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = widget.controller;
    return AnimatedBuilder(
      animation: c,
      builder: (context, _) {
        final s = AppStrings(c.isPersian);
        final isDark = Theme.of(context).brightness == Brightness.dark;

        return Directionality(
          textDirection: c.isPersian ? TextDirection.rtl : TextDirection.ltr,
          child: Scaffold(
            appBar: AppBar(
              title: Text(s.devicesTitle),
              actions: [
                IconButton(
                  tooltip: s.refreshServers,
                  onPressed: c.loadingDevices ? null : c.loadDevices,
                  icon: const Icon(Icons.refresh_rounded),
                ),
              ],
            ),
            body: ListView(
              padding: const EdgeInsets.fromLTRB(20, 14, 20, 32),
              children: [
                Container(
                  key: const Key('devices_cooldown_notice'),
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(
                    color: PersiaColors.primaryBlue.withValues(alpha: 0.10),
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(
                      color: PersiaColors.primaryBlue.withValues(alpha: 0.25),
                    ),
                  ),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Icon(
                        Icons.schedule_rounded,
                        color: PersiaColors.primaryBlue,
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              s.cooldownNoticeTitle,
                              style: Theme.of(context)
                                  .textTheme
                                  .titleSmall
                                  ?.copyWith(fontWeight: FontWeight.w700),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              s.cooldownNoticeBody,
                              style: Theme.of(context).textTheme.bodySmall,
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                if (c.errorMessage != null) ...[
                  const SizedBox(height: 12),
                  Container(
                    key: const Key('devices_error_banner'),
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: PersiaColors.dangerRed.withValues(alpha: 0.12),
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(
                        color: PersiaColors.dangerRed.withValues(alpha: 0.4),
                      ),
                    ),
                    child: Text(
                      c.errorMessage!,
                      style: const TextStyle(color: PersiaColors.dangerRed),
                    ),
                  ),
                ],
                if (c.infoMessage != null) ...[
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: PersiaColors.mintSuccess.withValues(alpha: 0.12),
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(
                        color: PersiaColors.mintSuccess.withValues(alpha: 0.4),
                      ),
                    ),
                    child: Text(
                      c.infoMessage!,
                      style: const TextStyle(color: PersiaColors.mintSuccess),
                    ),
                  ),
                ],
                const SizedBox(height: 16),
                if (c.loadingDevices && c.devices.isEmpty)
                  const Center(
                    child: Padding(
                      padding: EdgeInsets.all(32),
                      child: CircularProgressIndicator(),
                    ),
                  )
                else if (c.devices.isEmpty)
                  Center(
                    child: Padding(
                      padding: const EdgeInsets.all(32),
                      child: Text(s.noDevicesFound),
                    ),
                  )
                else
                  ...c.devices.map(
                    (device) => Container(
                      key: Key('device_tile_${device.id}'),
                      margin: const EdgeInsets.only(bottom: 12),
                      padding: const EdgeInsets.all(16),
                      decoration: BoxDecoration(
                        color: isDark
                            ? Colors.white.withValues(alpha: 0.06)
                            : Colors.white,
                        borderRadius: BorderRadius.circular(18),
                        border: Border.all(
                          color: device.isCurrent
                              ? PersiaColors.primaryBlue
                              : isDark
                                  ? Colors.white.withValues(alpha: 0.10)
                                  : const Color(0xFFE2E8F0),
                        ),
                      ),
                      child: Row(
                        children: [
                          Icon(
                            Icons.smartphone_rounded,
                            color: device.isCurrent
                                ? PersiaColors.primaryBlue
                                : null,
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  children: [
                                    Flexible(
                                      child: Text(
                                        device.deviceLabel,
                                        style: Theme.of(context)
                                            .textTheme
                                            .titleMedium
                                            ?.copyWith(
                                              fontWeight: FontWeight.w700,
                                            ),
                                      ),
                                    ),
                                    if (device.isCurrent) ...[
                                      const SizedBox(width: 8),
                                      Container(
                                        padding: const EdgeInsets.symmetric(
                                          horizontal: 8,
                                          vertical: 2,
                                        ),
                                        decoration: BoxDecoration(
                                          color: PersiaColors.primaryBlue
                                              .withValues(alpha: 0.14),
                                          borderRadius:
                                              BorderRadius.circular(8),
                                        ),
                                        child: Text(
                                          s.currentDeviceBadge,
                                          style: const TextStyle(
                                            color: PersiaColors.primaryBlue,
                                            fontSize: 11,
                                            fontWeight: FontWeight.w700,
                                          ),
                                        ),
                                      ),
                                    ],
                                  ],
                                ),
                                const SizedBox(height: 4),
                                Text(
                                  device.slotIndex != null
                                      ? '${device.platform} · ${s.slotLabel(device.slotIndex!)}'
                                      : '${device.platform} · ${s.unassignedSlot}',
                                  style: Theme.of(context).textTheme.bodySmall,
                                ),
                                if (device.isCurrent) ...[
                                  const SizedBox(height: 4),
                                  Text(
                                    s.currentDeviceNonRemovable,
                                    key: const Key(
                                      'current_device_non_removable',
                                    ),
                                    style: Theme.of(context)
                                        .textTheme
                                        .bodySmall
                                        ?.copyWith(
                                          color: PersiaColors.primaryBlue,
                                        ),
                                  ),
                                ],
                              ],
                            ),
                          ),
                          if (!device.isCurrent)
                            TextButton.icon(
                              key: Key('remove_device_${device.id}'),
                              style: TextButton.styleFrom(
                                foregroundColor: PersiaColors.dangerRed,
                              ),
                              onPressed: c.busy
                                  ? null
                                  : () => _confirmRemove(context, device),
                              icon: const Icon(Icons.delete_outline_rounded),
                              label: Text(s.removeDeviceBtn),
                            ),
                        ],
                      ),
                    ),
                  ),
              ],
            ),
          ),
        );
      },
    );
  }
}
