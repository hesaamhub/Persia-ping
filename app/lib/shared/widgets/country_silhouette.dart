import 'package:flutter/material.dart';

import '../../core/theme/app_theme.dart';

/// Dreamy pastel vector country silhouette rendered inside Home location cards.
/// Uses a neutral geometric shield silhouette for Iran Gateway (never an Iran flag).
class CountrySilhouette extends StatelessWidget {
  const CountrySilhouette({
    super.key,
    required this.countryCode,
    this.isIranGateway = false,
    this.size = 96,
    this.color,
  });

  final String countryCode;
  final bool isIranGateway;
  final double size;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final resolvedColor = color ??
        (isDark
            ? Colors.white.withValues(alpha: 0.16)
            : _defaultPastelFor(countryCode));

    return CustomPaint(
      size: Size(size, size),
      painter: _SilhouettePainter(
        code: isIranGateway ? 'IR' : countryCode.toUpperCase(),
        color: resolvedColor,
      ),
    );
  }

  static Color _defaultPastelFor(String code) {
    return switch (code.toUpperCase()) {
      'SE' => Colors.white.withValues(alpha: 0.86),
      'DE' => const Color(0xFFE5D9FF),
      'NL' => const Color(0xFFCEF2C6),
      'FI' => const Color(0xFFCCE4FF),
      'IR' => const Color(0xFFCBE3FF),
      _ => const Color(0xFFDDEEFF),
    };
  }
}

/// Renders either the circular country flag (non-Iran locations) or a neutral
/// sky-blue shield badge (Iran Gateway) so an Iran flag is never displayed.
class ServerLocationBadge extends StatelessWidget {
  const ServerLocationBadge({
    super.key,
    required this.flag,
    required this.isIranGateway,
    this.size = 40,
  });

  final String flag;
  final bool isIranGateway;
  final double size;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: isDark ? Colors.white.withValues(alpha: 0.12) : Colors.white,
        boxShadow: [
          BoxShadow(
            color: const Color(0xFF0E1B33).withValues(alpha: isDark ? 0.25 : 0.06),
            blurRadius: 10,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      alignment: Alignment.center,
      child: isIranGateway || flag.isEmpty
          ? Icon(
              Icons.shield_rounded,
              size: size * 0.50,
              color: isDark ? PersiaColors.darkAccent : const Color(0xFF2B95FF),
            )
          : Text(
              flag,
              style: TextStyle(fontSize: size * 0.54),
            ),
    );
  }
}

class _SilhouettePainter extends CustomPainter {
  _SilhouettePainter({required this.code, required this.color});

  final String code;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    final h = size.height;
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.fill;

    Path poly(List<(double, double)> pts) {
      final p = Path();
      for (int i = 0; i < pts.length; i++) {
        final (x, y) = pts[i];
        if (i == 0) {
          p.moveTo(x * w, y * h);
        } else {
          p.lineTo(x * w, y * h);
        }
      }
      p.close();
      return p;
    }

    final Path path;
    switch (code) {
      case 'SE':
        path = poly(const [
          (0.56, 0.08), (0.68, 0.14), (0.64, 0.30), (0.57, 0.44),
          (0.62, 0.62), (0.54, 0.80), (0.44, 0.92), (0.35, 0.86),
          (0.39, 0.66), (0.34, 0.48), (0.43, 0.30), (0.48, 0.16),
        ]);
        break;
      case 'DE':
        path = poly(const [
          (0.42, 0.10), (0.62, 0.14), (0.74, 0.26), (0.72, 0.48),
          (0.78, 0.64), (0.64, 0.86), (0.42, 0.88), (0.28, 0.78),
          (0.24, 0.52), (0.30, 0.28),
        ]);
        break;
      case 'NL':
        path = poly(const [
          (0.48, 0.14), (0.72, 0.18), (0.78, 0.42), (0.68, 0.68),
          (0.54, 0.84), (0.34, 0.78), (0.26, 0.56), (0.34, 0.32),
        ]);
        break;
      case 'FI':
        path = poly(const [
          (0.46, 0.08), (0.64, 0.16), (0.68, 0.38), (0.74, 0.62),
          (0.62, 0.84), (0.40, 0.88), (0.30, 0.72), (0.38, 0.46), (0.36, 0.24),
        ]);
        break;
      case 'IR':
        path = Path()
          ..moveTo(w * 0.50, h * 0.14)
          ..lineTo(w * 0.80, h * 0.26)
          ..lineTo(w * 0.80, h * 0.54)
          ..quadraticBezierTo(w * 0.80, h * 0.78, w * 0.50, h * 0.88)
          ..quadraticBezierTo(w * 0.20, h * 0.78, w * 0.20, h * 0.54)
          ..lineTo(w * 0.20, h * 0.26)
          ..close();
        break;
      default:
        path = poly(const [
          (0.24, 0.28), (0.56, 0.14), (0.80, 0.32), (0.76, 0.66),
          (0.52, 0.86), (0.24, 0.70), (0.18, 0.46),
        ]);
        break;
    }

    canvas.drawPath(path, paint);
  }

  @override
  bool shouldRepaint(covariant _SilhouettePainter old) =>
      old.code != code || old.color != color;
}
