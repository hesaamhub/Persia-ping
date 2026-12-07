import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../core/theme/app_theme.dart';

/// 44-bar radial speed gauge matching the Dribbble Speed Test screenshot
/// (pure rounded bars without a solid track, sky-blue filled, cool silver unfilled).
class SpeedArcGauge extends StatelessWidget {
  const SpeedArcGauge({
    super.key,
    required this.valueMbps,
    this.maxMbps = 100.0,
    required this.unitLabel,
    required this.subtitle,
    this.isActive = false,
  });

  final double valueMbps;
  final double maxMbps;
  final String unitLabel;
  final String subtitle;
  final bool isActive;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final clampedFraction = (valueMbps / maxMbps).clamp(0.0, 1.0);

    return TweenAnimationBuilder<double>(
      tween: Tween<double>(begin: 0, end: clampedFraction),
      duration: MediaQuery.disableAnimationsOf(context)
          ? Duration.zero
          : const Duration(milliseconds: 680),
      curve: Curves.easeOutCubic,
      builder: (context, animatedRatio, _) {
        return SizedBox(
          width: 300,
          height: 192,
          child: Stack(
            alignment: Alignment.bottomCenter,
            children: [
              CustomPaint(
                size: const Size(300, 192),
                painter: _RadialBarGaugePainter(
                  ratio: animatedRatio,
                  isDark: isDark,
                ),
              ),
              Padding(
                padding: const EdgeInsets.only(bottom: 14),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      subtitle,
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(
                            color: isDark
                                ? PersiaColors.darkInkMuted
                                : const Color(0xFF8C96A6),
                          ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      valueMbps.round().toString(),
                      style: Theme.of(context).textTheme.displaySmall?.copyWith(
                            fontSize: 52,
                            height: 1.05,
                            fontWeight: FontWeight.w700,
                            fontFeatures: const [FontFeature.tabularFigures()],
                          ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      unitLabel,
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(
                            color: isDark
                                ? PersiaColors.darkInkMuted
                                : const Color(0xFF8C96A6),
                          ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}

class _RadialBarGaugePainter extends CustomPainter {
  _RadialBarGaugePainter({
    required this.ratio,
    required this.isDark,
  });

  final double ratio;
  final bool isDark;

  @override
  void paint(Canvas canvas, Size size) {
    const startAngle = math.pi * 0.94;
    const sweepAngle = math.pi * 1.12;
    final center = Offset(size.width / 2, size.height * 0.80);
    final outerR = size.width * 0.43;
    final innerR = outerR - 20;

    const totalBars = 44;
    final litCount = (ratio * totalBars).round();

    for (int i = 0; i <= totalBars; i++) {
      final t = i / totalBars;
      final angle = startAngle + sweepAngle * t;
      final p1 = Offset(
        center.dx + math.cos(angle) * innerR,
        center.dy + math.sin(angle) * innerR,
      );
      final p2 = Offset(
        center.dx + math.cos(angle) * outerR,
        center.dy + math.sin(angle) * outerR,
      );

      final isLit = i <= litCount && ratio > 0.005;
      final paint = Paint()
        ..color = isLit
            ? const Color(0xFF58B5FF)
            : (isDark
                ? Colors.white.withValues(alpha: 0.14)
                : const Color(0xFFE5E9F0))
        ..strokeWidth = 3.4
        ..strokeCap = StrokeCap.round;

      canvas.drawLine(p1, p2, paint);
    }
  }

  @override
  bool shouldRepaint(covariant _RadialBarGaugePainter old) =>
      old.ratio != ratio || old.isDark != isDark;
}
