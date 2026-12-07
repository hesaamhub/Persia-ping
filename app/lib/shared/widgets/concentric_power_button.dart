import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../core/models/models.dart';

/// Dynamic connection-state atmospheric dome header:
/// - Disconnected -> Crimson/Coral Red dome
/// - Connecting   -> Architectural Slate Gray pulsing dome
/// - Connected    -> Signature Persia Ping Sky-Blue luminous dome
class HomeSkyDomeHeader extends StatefulWidget {
  const HomeSkyDomeHeader({
    super.key,
    required this.state,
    this.height = 248,
    this.child,
  });

  final VpnConnectionState state;
  final double height;
  final Widget? child;

  @override
  State<HomeSkyDomeHeader> createState() => _HomeSkyDomeHeaderState();
}

class _HomeSkyDomeHeaderState extends State<HomeSkyDomeHeader>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 2400),
    );
    _syncAnim();
  }

  @override
  void didUpdateWidget(covariant HomeSkyDomeHeader oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.state != widget.state) _syncAnim();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _syncAnim();
  }

  void _syncAnim() {
    final disabled =
        mounted && MediaQuery.maybeDisableAnimationsOf(context) == true;
    if (disabled) {
      _controller.stop();
      _controller.value = 0;
      return;
    }
    if (widget.state == VpnConnectionState.connecting) {
      _controller.duration = const Duration(milliseconds: 1600);
      _controller.repeat();
    } else if (widget.state == VpnConnectionState.connected) {
      _controller.duration = const Duration(milliseconds: 3400);
      _controller.repeat(reverse: true);
    } else {
      _controller.stop();
      _controller.value = 0;
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return SizedBox(
      height: widget.height,
      width: double.infinity,
      child: AnimatedBuilder(
        animation: _controller,
        builder: (context, child) {
          return CustomPaint(
            painter: _HomeSkyDomePainter(
              progress: _controller.value,
              state: widget.state,
              isDark: isDark,
            ),
            child: child,
          );
        },
        child: widget.child,
      ),
    );
  }
}

class _HomeSkyDomePainter extends CustomPainter {
  _HomeSkyDomePainter({
    required this.progress,
    required this.state,
    required this.isDark,
  });

  final double progress;
  final VpnConnectionState state;
  final bool isDark;

  @override
  void paint(Canvas canvas, Size size) {
    final rect = Offset.zero & size;
    final List<Color> bgColors;

    if (isDark) {
      bgColors = switch (state) {
        VpnConnectionState.connected => const [
            Color(0xFF072A63),
            Color(0xFF0F4EA0),
            Color(0xFF1A74CC),
          ],
        VpnConnectionState.connecting => const [
            Color(0xFF1B2433),
            Color(0xFF334155),
            Color(0xFF475569),
          ],
        _ => const [
            Color(0xFF4C0D1D),
            Color(0xFF881733),
            Color(0xFFB82545),
          ],
      };
    } else {
      bgColors = switch (state) {
        VpnConnectionState.connected => const [
            Color(0xFF62BAFF),
            Color(0xFF9CD7FF),
            Color(0xFFDCF3FF),
          ],
        VpnConnectionState.connecting => const [
            Color(0xFF9AA8BA),
            Color(0xFFC8D3E0),
            Color(0xFFEDF2F7),
          ],
        _ => const [
            Color(0xFFFF6879),
            Color(0xFFFFA5B1),
            Color(0xFFFFE6EA),
          ],
      };
    }

    canvas.drawRect(
      rect,
      Paint()
        ..shader = LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: bgColors,
        ).createShader(rect),
    );

    final origin = Offset(size.width / 2, size.height * 0.94);

    if (state == VpnConnectionState.connecting) {
      for (int i = 0; i < 3; i++) {
        final t = (progress + i / 3.0) % 1.0;
        final r = size.width * (0.22 + t * 0.58);
        final alpha = (1.0 - t) * (isDark ? 0.30 : 0.48);
        final domeRect = Rect.fromCircle(center: origin, radius: r);
        canvas.drawArc(
          domeRect,
          math.pi,
          math.pi,
          true,
          Paint()
            ..shader = RadialGradient(
              colors: [
                Colors.white.withValues(alpha: alpha),
                Colors.white.withValues(alpha: 0.0),
              ],
            ).createShader(domeRect),
        );
      }
      return;
    }

    final breath =
        state == VpnConnectionState.connected ? math.sin(progress * math.pi) * 7.0 : 0.0;

    final isConnected = state == VpnConnectionState.connected;

    // Outer translucent halo dome
    final outerR = size.width * 0.66 + breath;
    final outerRect = Rect.fromCircle(center: origin, radius: outerR);
    canvas.drawArc(
      outerRect,
      math.pi,
      math.pi,
      true,
      Paint()
        ..shader = LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: isDark
              ? [
                  (isConnected ? const Color(0xFF82D2FF) : const Color(0xFFFFA5B4))
                      .withValues(alpha: 0.24),
                  Colors.white.withValues(alpha: 0.02),
                ]
              : [
                  Colors.white.withValues(alpha: 0.62),
                  (isConnected ? const Color(0xFFB6E5FF) : const Color(0xFFFFC6CE))
                      .withValues(alpha: 0.34),
                  Colors.white.withValues(alpha: 0.06),
                ],
        ).createShader(outerRect),
    );

    // Inner bright halo dome
    final innerR = size.width * 0.42 + breath * 0.6;
    final innerRect = Rect.fromCircle(center: origin, radius: innerR);
    canvas.drawArc(
      innerRect,
      math.pi,
      math.pi,
      true,
      Paint()
        ..shader = LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: isDark
              ? [
                  (isConnected ? const Color(0xFFAAE6FF) : const Color(0xFFFFC0CA))
                      .withValues(alpha: 0.32),
                  Colors.white.withValues(alpha: 0.05),
                ]
              : [
                  Colors.white.withValues(alpha: 0.84),
                  (isConnected ? const Color(0xFFC6EEFF) : const Color(0xFFFFD4DA))
                      .withValues(alpha: 0.44),
                  Colors.white.withValues(alpha: 0.12),
                ],
        ).createShader(innerRect),
    );
  }

  @override
  bool shouldRepaint(covariant _HomeSkyDomePainter old) =>
      old.progress != progress || old.state != state || old.isDark != isDark;
}

/// Sculpted pure-white porcelain power sphere whose icon & glow reflect
/// disconnected (red), connecting (gray), and connected (sky blue).
class ConcentricPowerButton extends StatelessWidget {
  const ConcentricPowerButton({
    super.key,
    required this.state,
    required this.onPressed,
    this.size = 128,
  });

  final VpnConnectionState state;
  final VoidCallback onPressed;
  final double size;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final glyphColor = switch (state) {
      VpnConnectionState.connected =>
        isDark ? const Color(0xFF52B5FF) : const Color(0xFF1D8FFF),
      VpnConnectionState.connecting =>
        isDark ? const Color(0xFFCBD5E1) : const Color(0xFF64748B),
      _ => isDark ? const Color(0xFFFB7185) : const Color(0xFFF43F5E),
    };

    final glowColor = switch (state) {
      VpnConnectionState.connected => const Color(0xFF208CFF),
      VpnConnectionState.connecting => const Color(0xFF64748B),
      _ => const Color(0xFFF43F5E),
    };

    return Semantics(
      button: true,
      label: state == VpnConnectionState.connected ? 'Disconnect VPN' : 'Connect VPN',
      child: GestureDetector(
        onTap: onPressed,
        child: Container(
          width: size,
          height: size,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            color: isDark
                ? glowColor.withValues(alpha: 0.18)
                : Colors.white.withValues(alpha: 0.65),
            boxShadow: [
              BoxShadow(
                color: glowColor.withValues(alpha: isDark ? 0.28 : 0.20),
                blurRadius: 34,
                offset: const Offset(0, 14),
              ),
            ],
          ),
          alignment: Alignment.center,
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 280),
            curve: Curves.easeOutCubic,
            width: size * 0.82,
            height: size * 0.82,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: isDark ? const Color(0xFF102657) : Colors.white,
              border: Border.all(
                color: isDark
                    ? Colors.white.withValues(alpha: 0.16)
                    : Colors.white,
                width: 1.4,
              ),
              boxShadow: [
                BoxShadow(
                  color: const Color(0xFF0E1B33).withValues(alpha: isDark ? 0.55 : 0.08),
                  blurRadius: 24,
                  offset: const Offset(0, 10),
                ),
              ],
            ),
            child: Icon(
              state == VpnConnectionState.error
                  ? Icons.refresh_rounded
                  : Icons.power_settings_new_rounded,
              size: size * 0.30,
              color: glyphColor,
            ),
          ),
        ),
      ),
    );
  }
}
