import 'package:flutter/material.dart';
import '../../core/i18n/app_strings.dart';
import '../../core/theme/app_theme.dart';
import '../../state/app_controller.dart';

class SpeedTestScreen extends StatelessWidget {
  final AppController controller;
  const SpeedTestScreen({super.key, required this.controller});

  @override
  Widget build(BuildContext context) {
    final s = AppStrings(controller.isPersian);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final result = controller.lastSpeedTest;

    return SafeArea(
      bottom: false,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(20, 14, 20, 110),
        children: [
          Text(
            s.speedTestTitle,
            style: Theme.of(context)
                .textTheme
                .headlineSmall
                ?.copyWith(fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 24),
          Container(
            padding: const EdgeInsets.all(24),
            decoration: BoxDecoration(
              color: isDark
                  ? Colors.white.withValues(alpha: 0.06)
                  : Colors.white,
              borderRadius: BorderRadius.circular(26),
              border: Border.all(
                color: isDark
                    ? Colors.white.withValues(alpha: 0.10)
                    : const Color(0xFFE2E8F0),
              ),
            ),
            child: Column(
              children: [
                Text(
                  result != null
                      ? '${result.downloadMbps} Mbps'
                      : '-- Mbps',
                  style: Theme.of(context).textTheme.displaySmall?.copyWith(
                        fontWeight: FontWeight.w800,
                        color: PersiaColors.primaryBlue,
                      ),
                ),
                const SizedBox(height: 6),
                Text(
                  s.downloadLabel,
                  style: Theme.of(context).textTheme.bodyMedium,
                ),
                if (result != null && result.isMeasured) ...[
                  const SizedBox(height: 4),
                  Text(
                    '${s.measuredThroughput} (${(result.bytesDownloaded / (1024 * 1024)).toStringAsFixed(1)} MB)',
                    style: Theme.of(context).textTheme.bodySmall,
                    textAlign: TextAlign.center,
                  ),
                ],
                if (controller.errorMessage != null &&
                    controller.errorMessage!.isNotEmpty) ...[
                  const SizedBox(height: 10),
                  Text(
                    controller.errorMessage!,
                    style: const TextStyle(color: PersiaColors.dangerRed),
                    textAlign: TextAlign.center,
                  ),
                ],
                const SizedBox(height: 24),
                Row(
                  children: [
                    Expanded(
                      child: _MetricTile(
                        label: s.latencyLabel,
                        value: result != null ? '${result.latencyMs} ms' : '--',
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: _MetricTile(
                        label: s.jitterLabel,
                        value: result != null ? '${result.jitterMs} ms' : '--',
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 24),
                ElevatedButton.icon(
                  onPressed:
                      controller.runningSpeedTest ? null : controller.runSpeedTest,
                  icon: controller.runningSpeedTest
                      ? const SizedBox(
                          width: 18,
                          height: 18,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            color: Colors.white,
                          ),
                        )
                      : const Icon(Icons.speed_rounded),
                  label: Text(
                    controller.runningSpeedTest ? s.testingSpeed : s.runSpeedTest,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _MetricTile extends StatelessWidget {
  final String label;
  final String value;
  const _MetricTile({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: isDark
            ? Colors.white.withValues(alpha: 0.05)
            : const Color(0xFFF1F5F9),
        borderRadius: BorderRadius.circular(16),
      ),
      child: Column(
        children: [
          Text(label, style: Theme.of(context).textTheme.bodySmall),
          const SizedBox(height: 6),
          Text(
            value,
            style: Theme.of(context)
                .textTheme
                .titleMedium
                ?.copyWith(fontWeight: FontWeight.w700),
          ),
        ],
      ),
    );
  }
}
