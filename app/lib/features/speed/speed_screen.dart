import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/l10n/app_localizations.dart';
import '../../core/models/models.dart';
import '../../core/providers/app_providers.dart';
import '../../core/theme/app_theme.dart';
import '../../shared/widgets/speed_arc_gauge.dart';

class SpeedScreen extends ConsumerWidget {
  const SpeedScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final speed = ref.watch(speedTestProvider);
    final vpn = ref.watch(vpnControllerProvider);

    final liveDownMbps = (vpn.downloadBps * 8) / 1000000.0;
    final liveUpMbps = (vpn.uploadBps * 8) / 1000000.0;

    final shownDownload =
        speed.downloadMbps > 0 ? speed.downloadMbps : liveDownMbps;
    final shownUpload = speed.uploadMbps > 0 ? speed.uploadMbps : liveUpMbps;
    final overallMbps = shownDownload > 0 ? shownDownload : 0.0;

    final qualityText = speed.isRunning
        ? l10n.t('در حال تست...', 'Testing...')
        : overallMbps >= 55
            ? l10n.t('عالی', 'Fast')
            : l10n.t('عادی', 'Normal');

    return Container(
      color: isDark ? Colors.transparent : const Color(0xFFFCFDFF),
      child: SafeArea(
        bottom: false,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(22, 16, 22, 114),
          children: [
            // Two-line editorial display heading matching Dribbble Speed Test screenshot
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      l10n.t('تست سرعت', 'Speed Test'),
                      style: Theme.of(context).textTheme.displaySmall?.copyWith(
                            fontSize: 30,
                            height: 1.12,
                            fontWeight: FontWeight.w700,
                          ),
                    ),
                    Text(
                      qualityText,
                      style: Theme.of(context).textTheme.displaySmall?.copyWith(
                            fontSize: 28,
                            height: 1.15,
                            fontWeight: FontWeight.w700,
                            color: isDark
                                ? PersiaColors.darkInkMuted
                                : const Color(0xFFB5BCC8),
                          ),
                    ),
                  ],
                ),
                const Spacer(),
                IconButton(
                  onPressed: () => context.push('/settings'),
                  icon: Icon(
                    Icons.more_horiz_rounded,
                    color: isDark
                        ? PersiaColors.darkInkMuted
                        : const Color(0xFF5D697D),
                  ),
                ),
              ],
            ),

            const SizedBox(height: 16),

            // 44-bar radial gauge + floating white "Try Again" pill
            Column(
              children: [
                SpeedArcGauge(
                  valueMbps: overallMbps,
                  maxMbps: 100.0,
                  unitLabel: 'mb/s',
                  subtitle: l10n.t('سرعت', 'Speed'),
                  isActive: speed.isRunning ||
                      vpn.state == VpnConnectionState.connected,
                ),
                const SizedBox(height: 12),
                Material(
                  color: isDark ? const Color(0xFF122B5E) : Colors.white,
                  elevation: 0,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(28),
                    side: BorderSide(
                      color: isDark
                          ? Colors.lightBlueAccent.withValues(alpha: 0.25)
                          : const Color(0xFFF1F5F9),
                    ),
                  ),
                  child: InkWell(
                    onTap: speed.isRunning
                        ? null
                        : () => ref.read(speedTestProvider.notifier).startTest(),
                    borderRadius: BorderRadius.circular(28),
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 22,
                        vertical: 12,
                      ),
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(28),
                        boxShadow: [
                          BoxShadow(
                            color: const Color(0xFF0E1B33)
                                .withValues(alpha: isDark ? 0.35 : 0.07),
                            blurRadius: 22,
                            offset: const Offset(0, 8),
                          ),
                        ],
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          if (speed.isRunning)
                            const SizedBox(
                              width: 14,
                              height: 14,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          else
                            const Icon(
                              Icons.refresh_rounded,
                              size: 16,
                              color: Color(0xFF349BFF),
                            ),
                          const SizedBox(width: 8),
                          Text(
                            speed.isRunning
                                ? l10n.testingSpeed
                                : l10n.t('تست مجدد', 'Try Again'),
                            style: const TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ],
            ),

            const SizedBox(height: 24),

            // 2x2 Radial-Mesh Pastel Tiles matching Dribbble Speed Test screenshot
            GridView.count(
              crossAxisCount: 2,
              mainAxisSpacing: 12,
              crossAxisSpacing: 12,
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              childAspectRatio: 1.42,
              children: [
                _RadialMeshTile(
                  icon: Icons.north_east_rounded,
                  label: l10n.downloadLabel,
                  value: '${shownDownload.toStringAsFixed(0)}mb/s',
                  gradient: RadialGradient(
                    center: const Alignment(-0.55, -0.45),
                    radius: 1.05,
                    colors: isDark
                        ? const [Color(0x5738A1FF), Color(0xD10F2450)]
                        : const [Color(0xFFBCE0FF), Color(0xFFE4F5FF), Color(0xFFF4FAFF)],
                  ),
                ),
                _RadialMeshTile(
                  icon: Icons.south_west_rounded,
                  label: l10n.uploadLabel,
                  value: '${shownUpload.toStringAsFixed(0)}mb/s',
                  gradient: RadialGradient(
                    center: const Alignment(0.45, -0.35),
                    radius: 1.05,
                    colors: isDark
                        ? const [Color(0x42FACC15), Color(0xD10F2450)]
                        : const [Color(0xFFFFF27A), Color(0xFFFFF9C4), Color(0xFFFFFDF0)],
                  ),
                ),
                _RadialMeshTile(
                  icon: Icons.sensors_rounded,
                  label: l10n.pingLabel,
                  value: speed.pingMs != null ? '${speed.pingMs} ms' : '—',
                  gradient: RadialGradient(
                    center: const Alignment(-0.40, 0.35),
                    radius: 1.05,
                    colors: isDark
                        ? const [Color(0x52A78BFA), Color(0xD10F2450)]
                        : const [Color(0xFFDFC1FF), Color(0xFFF3E7FF), Color(0xFFFAF6FF)],
                  ),
                ),
                _RadialMeshTile(
                  icon: Icons.schedule_rounded,
                  label: l10n.ipLabel,
                  value: speed.ipAddress,
                  gradient: RadialGradient(
                    center: const Alignment(0.35, 0.35),
                    radius: 1.05,
                    colors: isDark
                        ? const [Color(0x424ADE80), Color(0xD10F2450)]
                        : const [Color(0xFFC7F5A4), Color(0xFFE7FCD9), Color(0xFFF6FEF0)],
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _RadialMeshTile extends StatelessWidget {
  const _RadialMeshTile({
    required this.icon,
    required this.label,
    required this.value,
    required this.gradient,
  });

  final IconData icon;
  final String label;
  final String value;
  final RadialGradient gradient;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(26),
        gradient: gradient,
        border: Border.all(
          color: isDark
              ? Colors.white.withValues(alpha: 0.12)
              : Colors.white,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Icon(
            icon,
            size: 18,
            color: (isDark ? Colors.white : const Color(0xFF0E1626))
                .withValues(alpha: 0.72),
          ),
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                label,
                style: Theme.of(context).textTheme.bodySmall?.copyWith(
                      color: isDark
                          ? PersiaColors.darkInkMuted
                          : const Color(0xFF6B768A),
                    ),
              ),
              const SizedBox(height: 2),
              Text(
                value,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                textDirection: TextDirection.ltr,
                style: Theme.of(context).textTheme.titleLarge?.copyWith(
                      fontSize: 18,
                      fontWeight: FontWeight.w700,
                      fontFeatures: const [FontFeature.tabularFigures()],
                    ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
