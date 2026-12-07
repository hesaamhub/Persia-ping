import 'package:flutter/material.dart';

import '../../core/models/models.dart';

/// Real-world vector map canvas:
/// Renders continents & countries in neutral light-gray; when connected,
/// highlights the active country polygon in vibrant emerald green (#17C48B)
/// with an animated glowing pin marker.
class WorldMapView extends StatefulWidget {
  const WorldMapView({
    super.key,
    required this.countryCode,
    required this.state,
  });

  final String countryCode;
  final VpnConnectionState state;

  @override
  State<WorldMapView> createState() => _WorldMapViewState();
}

class _WorldMapViewState extends State<WorldMapView>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1800),
    );
    _syncAnim();
  }

  @override
  void didUpdateWidget(covariant WorldMapView oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.state != widget.state) _syncAnim();
  }

  void _syncAnim() {
    if (widget.state == VpnConnectionState.connected ||
        widget.state == VpnConnectionState.connecting) {
      _controller.repeat();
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
    return AnimatedBuilder(
      animation: _controller,
      builder: (_, __) => CustomPaint(
        painter: _WorldMapPainter(
          countryCode: widget.countryCode.toUpperCase(),
          state: widget.state,
          pulse: _controller.value,
          isDark: isDark,
        ),
        size: Size.infinite,
      ),
    );
  }
}

class _CountryGeo {
  const _CountryGeo(this.poly, this.pin);
  final List<Offset> poly;
  final Offset pin;
}

class _WorldMapPainter extends CustomPainter {
  const _WorldMapPainter({
    required this.countryCode,
    required this.state,
    required this.pulse,
    required this.isDark,
  });

  final String countryCode;
  final VpnConnectionState state;
  final double pulse;
  final bool isDark;

  static const List<List<Offset>> _backgroundLandmasses = [
    // North America
    [
      Offset(0.04, 0.20), Offset(0.13, 0.14), Offset(0.24, 0.16),
      Offset(0.30, 0.25), Offset(0.27, 0.37), Offset(0.21, 0.44),
      Offset(0.18, 0.51), Offset(0.13, 0.46), Offset(0.09, 0.36),
      Offset(0.05, 0.28),
    ],
    // Greenland
    [
      Offset(0.31, 0.08), Offset(0.40, 0.07), Offset(0.42, 0.17),
      Offset(0.36, 0.21), Offset(0.32, 0.15),
    ],
    // South America
    [
      Offset(0.21, 0.55), Offset(0.28, 0.56), Offset(0.33, 0.66),
      Offset(0.30, 0.78), Offset(0.25, 0.90), Offset(0.22, 0.85),
      Offset(0.21, 0.71), Offset(0.19, 0.62),
    ],
    // Western & Southern Europe
    [
      Offset(0.44, 0.34), Offset(0.49, 0.31), Offset(0.53, 0.34),
      Offset(0.57, 0.35), Offset(0.58, 0.42), Offset(0.54, 0.44),
      Offset(0.51, 0.41), Offset(0.48, 0.43), Offset(0.44, 0.42),
      Offset(0.43, 0.38),
    ],
    // Norway
    [
      Offset(0.49, 0.23), Offset(0.525, 0.13), Offset(0.545, 0.13),
      Offset(0.515, 0.23), Offset(0.495, 0.26),
    ],
    // Eastern Europe & Asia
    [
      Offset(0.57, 0.16), Offset(0.71, 0.14), Offset(0.86, 0.17),
      Offset(0.94, 0.24), Offset(0.91, 0.36), Offset(0.85, 0.46),
      Offset(0.78, 0.52), Offset(0.72, 0.54), Offset(0.67, 0.45),
      Offset(0.60, 0.41), Offset(0.57, 0.31),
    ],
    // Africa
    [
      Offset(0.44, 0.47), Offset(0.54, 0.46), Offset(0.60, 0.54),
      Offset(0.62, 0.65), Offset(0.57, 0.80), Offset(0.52, 0.83),
      Offset(0.48, 0.72), Offset(0.46, 0.61), Offset(0.42, 0.55),
    ],
    // Arabian Peninsula
    [
      Offset(0.58, 0.45), Offset(0.63, 0.47), Offset(0.65, 0.54),
      Offset(0.61, 0.57), Offset(0.58, 0.51),
    ],
    // India & SE Asia
    [
      Offset(0.69, 0.47), Offset(0.74, 0.52), Offset(0.72, 0.61),
      Offset(0.68, 0.55),
    ],
    // Australia
    [
      Offset(0.80, 0.74), Offset(0.90, 0.73), Offset(0.93, 0.83),
      Offset(0.87, 0.89), Offset(0.80, 0.84),
    ],
  ];

  static const Map<String, _CountryGeo> _countries = {
    'SE': _CountryGeo(
      [
        Offset(0.528, 0.14), Offset(0.552, 0.155), Offset(0.546, 0.235),
        Offset(0.534, 0.285), Offset(0.516, 0.285), Offset(0.512, 0.23),
        Offset(0.520, 0.175),
      ],
      Offset(0.533, 0.225),
    ),
    'FI': _CountryGeo(
      [
        Offset(0.554, 0.14), Offset(0.582, 0.165), Offset(0.584, 0.245),
        Offset(0.562, 0.268), Offset(0.548, 0.24), Offset(0.552, 0.18),
      ],
      Offset(0.566, 0.215),
    ),
    'DE': _CountryGeo(
      [
        Offset(0.502, 0.292), Offset(0.536, 0.296), Offset(0.542, 0.348),
        Offset(0.524, 0.368), Offset(0.498, 0.362), Offset(0.495, 0.322),
      ],
      Offset(0.518, 0.330),
    ),
    'NL': _CountryGeo(
      [
        Offset(0.480, 0.296), Offset(0.501, 0.298),
        Offset(0.500, 0.332), Offset(0.478, 0.332),
      ],
      Offset(0.490, 0.314),
    ),
    'GB': _CountryGeo(
      [
        Offset(0.445, 0.262), Offset(0.464, 0.275), Offset(0.472, 0.332),
        Offset(0.444, 0.338), Offset(0.439, 0.296),
      ],
      Offset(0.456, 0.305),
    ),
    'IR': _CountryGeo(
      [
        Offset(0.614, 0.412), Offset(0.662, 0.424), Offset(0.674, 0.474),
        Offset(0.646, 0.498), Offset(0.616, 0.474), Offset(0.606, 0.438),
      ],
      Offset(0.638, 0.448),
    ),
  };

  Path _polyPath(List<Offset> pts, Size size) {
    final p = Path();
    for (int i = 0; i < pts.length; i++) {
      final x = pts[i].dx * size.width;
      final y = pts[i].dy * size.height;
      if (i == 0) {
        p.moveTo(x, y);
      } else {
        p.lineTo(x, y);
      }
    }
    p.close();
    return p;
  }

  @override
  void paint(Canvas canvas, Size size) {
    final inactiveFill = Paint()
      ..color = isDark ? const Color(0xFF1A315B) : const Color(0xFFE2E8F0)
      ..style = PaintingStyle.fill;
    final inactiveStroke = Paint()
      ..color = isDark ? const Color(0xFF254278) : const Color(0xFFCBD5E1)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 0.8;

    for (final land in _backgroundLandmasses) {
      final p = _polyPath(land, size);
      canvas.drawPath(p, inactiveFill);
      canvas.drawPath(p, inactiveStroke);
    }

    _countries.forEach((code, geo) {
      final path = _polyPath(geo.poly, size);
      final isActive = code == countryCode;
      if (isActive && state == VpnConnectionState.connected) {
        canvas.drawPath(
          path,
          Paint()
            ..color = const Color(0xFF17C48B)
            ..style = PaintingStyle.fill,
        );
        canvas.drawPath(
          path,
          Paint()
            ..color = const Color(0xFF0D9468)
            ..style = PaintingStyle.stroke
            ..strokeWidth = 1.2,
        );
      } else if (isActive && state == VpnConnectionState.connecting) {
        canvas.drawPath(
          path,
          Paint()
            ..color = const Color(0xFF94A3B8)
            ..style = PaintingStyle.fill,
        );
      } else {
        canvas.drawPath(path, inactiveFill);
        canvas.drawPath(path, inactiveStroke);
      }
    });

    final target = _countries[countryCode] ?? _countries['DE']!;
    final pinOffset = Offset(
      target.pin.dx * size.width,
      target.pin.dy * size.height,
    );

    if (state == VpnConnectionState.connected) {
      final ringR = 5 + pulse * 18;
      canvas.drawCircle(
        pinOffset,
        ringR,
        Paint()..color = const Color(0xFF17C48B).withValues(alpha: (1 - pulse) * 0.35),
      );
      canvas.drawCircle(pinOffset, 5.2, Paint()..color = Colors.white);
      canvas.drawCircle(
        pinOffset,
        5.2,
        Paint()
          ..color = const Color(0xFF10B981)
          ..style = PaintingStyle.stroke
          ..strokeWidth = 2.0,
      );
      canvas.drawCircle(pinOffset, 2.2, Paint()..color = const Color(0xFF10B981));
    } else if (state == VpnConnectionState.connecting) {
      canvas.drawCircle(
        pinOffset,
        5 + pulse * 16,
        Paint()
          ..color = const Color(0xFF64748B).withValues(alpha: (1 - pulse) * 0.65)
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1.5,
      );
      canvas.drawCircle(pinOffset, 3.6, Paint()..color = const Color(0xFF64748B));
    } else {
      canvas.drawCircle(
        pinOffset,
        3.2,
        Paint()..color = const Color(0xFFF43F5E),
      );
    }
  }

  @override
  bool shouldRepaint(covariant _WorldMapPainter old) =>
      old.countryCode != countryCode ||
      old.state != state ||
      old.pulse != pulse ||
      old.isDark != isDark;
}
