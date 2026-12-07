import 'package:flutter/material.dart';

/// New Persia Ping geometric ribbon-"P" logo mark in signature vibrant blue.
/// - [showWaveTile] = true: Blue-and-white luminous squircle app icon tile.
/// - [showWaveTile] = false: Standalone blue ribbon-"P" mark (for Login/Splash).
class PersiaPingLogo extends StatelessWidget {
  const PersiaPingLogo({
    super.key,
    this.size = 96,
    this.showWaveTile = true,
    this.animate = true,
    this.lightMark = false,
  });

  final double size;
  final bool showWaveTile;
  final bool animate;
  final bool lightMark;

  @override
  Widget build(BuildContext context) {
    final mark = CustomPaint(
      size: Size.square(showWaveTile ? size * 0.74 : size),
      painter: _RibbonPPainter(lightMark: lightMark),
    );

    if (!showWaveTile) {
      return SizedBox(
        width: size,
        height: size,
        child: Center(child: mark),
      );
    }

    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(size * 0.28),
        gradient: const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [
            Color(0xFFFFFFFF),
            Color(0xFFEEF7FF),
            Color(0xFFC9E7FF),
          ],
        ),
        border: Border.all(color: Colors.white, width: 1.4),
        boxShadow: [
          BoxShadow(
            color: const Color(0xFF1874FF).withValues(alpha: 0.22),
            blurRadius: 24,
            offset: const Offset(0, 10),
          ),
        ],
      ),
      alignment: Alignment.center,
      child: mark,
    );
  }
}

class _RibbonPPainter extends CustomPainter {
  const _RibbonPPainter({this.lightMark = false});

  final bool lightMark;

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    final h = size.height;

    final path = Path()
      ..moveTo(w * 0.13, h * 0.77)
      ..quadraticBezierTo(w * 0.11, h * 0.77, w * 0.125, h * 0.71)
      ..lineTo(w * 0.215, h * 0.36)
      ..quadraticBezierTo(w * 0.23, h * 0.30, w * 0.295, h * 0.30)
      ..lineTo(w * 0.365, h * 0.30)
      ..quadraticBezierTo(w * 0.435, h * 0.30, w * 0.455, h * 0.375)
      ..lineTo(w * 0.478, h * 0.465)
      ..quadraticBezierTo(w * 0.492, h * 0.515, w * 0.545, h * 0.515)
      ..lineTo(w * 0.675, h * 0.515)
      ..cubicTo(w * 0.735, h * 0.515, w * 0.765, h * 0.475, w * 0.765, h * 0.425)
      ..cubicTo(w * 0.765, h * 0.375, w * 0.735, h * 0.34, w * 0.675, h * 0.34)
      ..lineTo(w * 0.545, h * 0.34)
      ..quadraticBezierTo(w * 0.505, h * 0.34, w * 0.49, h * 0.30)
      ..lineTo(w * 0.46, h * 0.22)
      ..quadraticBezierTo(w * 0.45, h * 0.195, w * 0.485, h * 0.195)
      ..lineTo(w * 0.69, h * 0.195)
      ..cubicTo(w * 0.84, h * 0.195, w * 0.905, h * 0.29, w * 0.905, h * 0.425)
      ..cubicTo(w * 0.905, h * 0.565, w * 0.825, h * 0.66, w * 0.675, h * 0.66)
      ..lineTo(w * 0.515, h * 0.66)
      ..quadraticBezierTo(w * 0.42, h * 0.66, w * 0.395, h * 0.565)
      ..lineTo(w * 0.375, h * 0.485)
      ..quadraticBezierTo(w * 0.365, h * 0.445, w * 0.342, h * 0.445)
      ..quadraticBezierTo(w * 0.322, h * 0.445, w * 0.312, h * 0.485)
      ..lineTo(w * 0.255, h * 0.72)
      ..quadraticBezierTo(w * 0.242, h * 0.77, w * 0.19, h * 0.77)
      ..close();

    final rect = Offset.zero & size;
    final paint = Paint()
      ..style = PaintingStyle.fill
      ..isAntiAlias = true
      ..shader = LinearGradient(
        begin: Alignment.bottomLeft,
        end: Alignment.topRight,
        colors: lightMark
            ? const [Color(0xFFFFFFFF), Color(0xFFDDF1FF)]
            : const [Color(0xFF0D52DF), Color(0xFF1F83FF), Color(0xFF55B9FF)],
      ).createShader(rect);

    canvas.drawPath(path, paint);
  }

  @override
  bool shouldRepaint(covariant _RibbonPPainter oldDelegate) =>
      oldDelegate.lightMark != lightMark;
}

/// Dual-layer frosted-blue glassmorphic icon tile matching Persia Ping's design system.
class GlassBlueIcon extends StatelessWidget {
  const GlassBlueIcon({
    super.key,
    required this.icon,
    this.size = 42,
    this.accentStart = const Color(0xFF166BFF),
    this.accentEnd = const Color(0xFF4FB4FF),
  });

  final IconData icon;
  final double size;
  final Color accentStart;
  final Color accentEnd;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return SizedBox(
      width: size,
      height: size,
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          Positioned(
            top: -1,
            right: -1,
            child: Container(
              width: size * 0.62,
              height: size * 0.62,
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(size * 0.28),
                gradient: LinearGradient(
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                  colors: [accentStart, accentEnd],
                ),
              ),
            ),
          ),
          Container(
            width: size,
            height: size,
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(size * 0.32),
              color: isDark
                  ? const Color(0xCC10285C)
                  : Colors.white.withValues(alpha: 0.84),
              border: Border.all(
                color: isDark
                    ? Colors.lightBlueAccent.withValues(alpha: 0.28)
                    : Colors.white,
              ),
              boxShadow: [
                BoxShadow(
                  color: accentStart.withValues(alpha: isDark ? 0.26 : 0.14),
                  blurRadius: 16,
                  offset: const Offset(0, 6),
                ),
              ],
            ),
            alignment: Alignment.center,
            child: Icon(
              icon,
              size: size * 0.46,
              color: isDark ? const Color(0xFFBAE6FD) : accentStart,
            ),
          ),
        ],
      ),
    );
  }
}
