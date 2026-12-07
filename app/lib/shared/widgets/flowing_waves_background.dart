import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../core/theme/app_theme.dart';

/// Code-generated flowing deep-blue -> sky-blue silk waves with subtle procedural
/// grain, matching the Persia Ping logo backdrop. Respects reduced-motion settings.
class FlowingWavesBackground extends StatefulWidget {
  const FlowingWavesBackground({
    super.key,
    this.child,
    this.animate = true,
    this.darkIntensity = 1.0,
  });

  final Widget? child;
  final bool animate;
  final double darkIntensity;

  @override
  State<FlowingWavesBackground> createState() => _FlowingWavesBackgroundState();
}

class _FlowingWavesBackgroundState extends State<FlowingWavesBackground>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      vsync: this,
      duration: const Duration(seconds: 12),
    );
    if (widget.animate) {
      _controller.repeat();
    }
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final disableAnimations = MediaQuery.disableAnimationsOf(context);
    if (disableAnimations || !widget.animate) {
      _controller.stop();
    } else if (!_controller.isAnimating) {
      _controller.repeat();
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _controller,
      builder: (context, child) {
        return CustomPaint(
          painter: _WavesPainter(
            phase: _controller.value * 2 * math.pi,
            darkIntensity: widget.darkIntensity,
          ),
          child: child,
        );
      },
      child: widget.child,
    );
  }
}

class _WavesPainter extends CustomPainter {
  _WavesPainter({required this.phase, required this.darkIntensity});

  final double phase;
  final double darkIntensity;

  @override
  void paint(Canvas canvas, Size size) {
    final rect = Offset.zero & size;
    final bgPaint = Paint()
      ..shader = const LinearGradient(
        begin: Alignment.topLeft,
        end: Alignment.bottomRight,
        colors: [
          Color(0xFF04103B),
          Color(0xFF0D3598),
          Color(0xFF2F8BFF),
          Color(0xFF8CD5FF),
        ],
        stops: [0.0, 0.36, 0.72, 1.0],
      ).createShader(rect);
    canvas.drawRect(rect, bgPaint);

    _drawRibbon(
      canvas,
      size,
      baseY: size.height * 0.42,
      amp: size.height * 0.09,
      phaseShift: 0.0,
      colors: const [Color(0x6692DBFF), Color(0x2E1A5EE0)],
    );
    _drawRibbon(
      canvas,
      size,
      baseY: size.height * 0.62,
      amp: size.height * 0.11,
      phaseShift: 1.8,
      colors: const [Color(0x55CBEFFF), Color(0x280B2B80)],
    );
    _drawRibbon(
      canvas,
      size,
      baseY: size.height * 0.80,
      amp: size.height * 0.07,
      phaseShift: 3.4,
      colors: const [Color(0x47E8F8FF), Color(0x1A1E70FF)],
    );

    // Subtle deterministic grain speckles (zero image assets)
    final grainPaint = Paint()..color = Colors.white.withValues(alpha: 0.045);
    final rng = math.Random(42);
    final dotCount = (size.width * size.height / 2400).clamp(40, 260).toInt();
    for (int i = 0; i < dotCount; i++) {
      final dx = rng.nextDouble() * size.width;
      final dy = rng.nextDouble() * size.height;
      canvas.drawCircle(Offset(dx, dy), 0.9, grainPaint);
    }
  }

  void _drawRibbon(
    Canvas canvas,
    Size size, {
    required double baseY,
    required double amp,
    required double phaseShift,
    required List<Color> colors,
  }) {
    final path = Path()..moveTo(0, size.height);
    const steps = 24;
    for (int i = 0; i <= steps; i++) {
      final t = i / steps;
      final x = size.width * t;
      final wave = math.sin((t * 2.4 * math.pi) + phase + phaseShift) * amp;
      final slope = (0.5 - t) * size.height * 0.14;
      final y = baseY + wave + slope;
      if (i == 0) {
        path.lineTo(x, y);
      } else {
        path.lineTo(x, y);
      }
    }
    path
      ..lineTo(size.width, size.height)
      ..close();

    final paint = Paint()
      ..shader = LinearGradient(
        begin: Alignment.topRight,
        end: Alignment.bottomLeft,
        colors: colors,
      ).createShader(Offset.zero & size);
    canvas.drawPath(path, paint);
  }

  @override
  bool shouldRepaint(covariant _WavesPainter oldDelegate) {
    return oldDelegate.phase != phase || oldDelegate.darkIntensity != darkIntensity;
  }
}

/// Adaptive page backdrop: airy pastel sky-blue -> white gradient in light mode,
/// and deep logo-derived flowing navy waves in dark mode.
class PersiaBackdrop extends StatelessWidget {
  const PersiaBackdrop({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    if (isDark) {
      return Stack(
        fit: StackFit.expand,
        children: [
          const FlowingWavesBackground(darkIntensity: 1.0),
          Container(
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: [
                  PersiaColors.darkBgTop.withValues(alpha: 0.72),
                  PersiaColors.darkBgBottom.withValues(alpha: 0.88),
                ],
              ),
            ),
          ),
          child,
        ],
      );
    }

    return Container(
      decoration: const BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [
            PersiaColors.lightBgTop,
            PersiaColors.lightBgMid,
            PersiaColors.lightBgBottom,
          ],
          stops: [0.0, 0.45, 1.0],
        ),
      ),
      child: child,
    );
  }
}
