import 'dart:math' as math;
import 'package:flutter/material.dart';

/// Full-world vector cartographic canvas that smoothly pans and zooms
/// to center the user's real IP location (Iran by default when unprotected)
/// and glides to center the active VPN destination when connecting/connected.
class WorldMapCanvas extends StatefulWidget {
  const WorldMapCanvas({
    super.key,
    required this.countryCode,
    required this.isConnected,
    required this.isConnecting,
    this.originLat = 35.6892,
    this.originLon = 51.3890,
  });

  final String countryCode;
  final bool isConnected;
  final bool isConnecting;
  final double originLat;
  final double originLon;

  @override
  State<WorldMapCanvas> createState() => _WorldMapCanvasState();
}

class _WorldMapCanvasState extends State<WorldMapCanvas>
    with SingleTickerProviderStateMixin {
  static const Map<String, (double lat, double lon, double zoom)> _coords = {
    'IR': (32.4279, 53.6880, 4.2),
    'DE': (50.1109, 8.6821, 4.6),
    'NL': (52.3676, 4.9041, 4.8),
    'SE': (59.3293, 18.0686, 4.3),
    'FI': (60.1699, 24.9384, 4.3),
    'GB': (51.5072, -0.1276, 4.6),
    'FR': (48.8566, 2.3522, 4.5),
    'CH': (47.3769, 8.5417, 4.8),
    'AT': (48.2082, 16.3738, 4.8),
    'TR': (41.0082, 28.9784, 4.4),
    'AE': (25.2048, 55.2708, 4.6),
    'US': (40.7128, -74.0060, 3.0),
    'CA': (43.6532, -79.3832, 3.0),
    'SG': (1.3521, 103.8198, 4.5),
  };

  late double _prevLat;
  late double _prevLon;
  late double _prevZoom;

  late double _targetLat;
  late double _targetLon;
  late double _targetZoom;

  late final AnimationController _cameraCtrl;
  late Animation<double> _cameraCurve;

  (double, double, double) _resolveTarget() {
    if (!widget.isConnected && !widget.isConnecting) {
      return (widget.originLat, widget.originLon, 4.1);
    }
    return _coords[widget.countryCode.toUpperCase()] ?? (50.1109, 8.6821, 4.5);
  }

  @override
  void initState() {
    super.initState();
    final (lat, lon, zoom) = _resolveTarget();
    _prevLat = _targetLat = lat;
    _prevLon = _targetLon = lon;
    _prevZoom = _targetZoom = zoom;

    _cameraCtrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 950),
    );
    _cameraCurve = CurvedAnimation(
      parent: _cameraCtrl,
      curve: Curves.easeInOutCubicEmphasized,
    );
  }

  @override
  void didUpdateWidget(covariant WorldMapCanvas oldWidget) {
    super.didUpdateWidget(oldWidget);
    final (nextLat, nextLon, nextZoom) = _resolveTarget();
    if (nextLat != _targetLat ||
        nextLon != _targetLon ||
        nextZoom != _targetZoom) {
      final t = _cameraCurve.value;
      _prevLat = _lerp(_prevLat, _targetLat, t);
      _prevLon = _lerp(_prevLon, _targetLon, t);
      _prevZoom = _lerp(_prevZoom, _targetZoom, t);
      _targetLat = nextLat;
      _targetLon = nextLon;
      _targetZoom = nextZoom;
      _cameraCtrl.forward(from: 0.0);
    }
  }

  double _lerp(double a, double b, double t) => a + (b - a) * t;

  @override
  void dispose() {
    _cameraCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _cameraCurve,
      builder: (context, _) {
        final t = _cameraCtrl.isAnimating ? _cameraCurve.value : 1.0;
        final lat = _lerp(_prevLat, _targetLat, t);
        final lon = _lerp(_prevLon, _targetLon, t);
        final zoom = _lerp(_prevZoom, _targetZoom, t);

        return CustomPaint(
          painter: _WorldMapPainter(
            centerLat: lat,
            centerLon: lon,
            zoom: zoom,
            originLat: widget.originLat,
            originLon: widget.originLon,
            targetLat: _targetLat,
            targetLon: _targetLon,
            isConnected: widget.isConnected,
            isConnecting: widget.isConnecting,
          ),
          size: Size.infinite,
        );
      },
    );
  }
}

class _WorldMapPainter extends CustomPainter {
  const _WorldMapPainter({
    required this.centerLat,
    required this.centerLon,
    required this.zoom,
    required this.originLat,
    required this.originLon,
    required this.targetLat,
    required this.targetLon,
    required this.isConnected,
    required this.isConnecting,
  });

  final double centerLat;
  final double centerLon;
  final double zoom;
  final double originLat;
  final double originLon;
  final double targetLat;
  final double targetLon;
  final bool isConnected;
  final bool isConnecting;

  /// Equirectangular projection mapped to a canonical 1000x520 world canvas.
  Offset _project(double lat, double lon) {
    final x = ((lon + 180.0) / 360.0) * 1000.0;
    final y = ((82.0 - lat) / 142.0) * 520.0;
    return Offset(x, y);
  }

  Path _buildPoly(List<(double lat, double lon)> pts) {
    final path = Path();
    for (var i = 0; i < pts.length; i++) {
      final p = _project(pts[i].$1, pts[i].$2);
      if (i == 0) {
        path.moveTo(p.dx, p.dy);
      } else {
        path.lineTo(p.dx, p.dy);
      }
    }
    path.close();
    return path;
  }

  @override
  void paint(Canvas canvas, Size size) {
    // Deep ocean backdrop
    canvas.drawRect(
      Offset.zero & size,
      Paint()..color = const Color(0xFF10151E),
    );

    final focus = _project(centerLat, centerLon);
    final anchorX = size.width * 0.50;
    final anchorY = size.height * 0.62;

    canvas.save();
    canvas.translate(anchorX - focus.dx * zoom, anchorY - focus.dy * zoom);
    canvas.scale(zoom, zoom);

    // Subtle latitude/longitude graticule
    final gridPaint = Paint()
      ..color = Colors.white.withValues(alpha: 0.04)
      ..strokeWidth = 0.6 / zoom
      ..style = PaintingStyle.stroke;

    for (var lon = -150.0; lon <= 150.0; lon += 30.0) {
      final a = _project(75, lon);
      final b = _project(-55, lon);
      canvas.drawLine(a, b, gridPaint);
    }
    for (var lat = -30.0; lat <= 60.0; lat += 30.0) {
      final a = _project(lat, -180);
      final b = _project(lat, 180);
      canvas.drawLine(a, b, gridPaint);
    }

    final landFill = Paint()
      ..color = const Color(0xFF1E2634)
      ..style = PaintingStyle.fill;
    final landStroke = Paint()
      ..color = const Color(0xFF334056)
      ..strokeWidth = 0.7 / zoom
      ..style = PaintingStyle.stroke;

    // Stylized full-world continental landmasses
    final continents = <List<(double, double)>>[
      // North America
      [
        (70, -162), (69, -135), (62, -95), (54, -60), (44, -64),
        (30, -81), (25, -80), (29, -95), (18, -96), (14, -84),
        (19, -104), (32, -117), (49, -125), (60, -148),
      ],
      // Greenland
      [(81, -35), (76, -18), (60, -44), (66, -54), (77, -68)],
      // South America
      [
        (11, -74), (6, -54), (-5, -35), (-22, -41), (-38, -58),
        (-54, -69), (-42, -74), (-18, -71), (-4, -81),
      ],
      // Europe
      [
        (70, 28), (63, 22), (56, 10), (54, 14), (52, 5), (48, -4),
        (43, -9), (36, -6), (40, 0), (44, 8), (40, 18), (37, 24),
        (41, 29), (46, 36), (56, 40), (67, 42),
      ],
      // UK & Ireland
      [(58, -5), (55, -1), (50, 1), (50, -5), (54, -5)],
      // Africa
      [
        (36, -6), (37, 10), (31, 32), (12, 44), (11, 51), (-3, 41),
        (-26, 33), (-34, 20), (-18, 12), (4, 9), (5, -8), (15, -17),
        (28, -13),
      ],
      // Asia & Middle East
      [
        (68, 42), (73, 100), (66, 170), (54, 140), (40, 129),
        (31, 122), (22, 114), (10, 105), (1, 104), (16, 97),
        (22, 88), (8, 77), (24, 67), (25, 56), (13, 45),
        (28, 35), (36, 36), (41, 29), (46, 40),
      ],
      // Japan
      [(44, 144), (36, 140), (31, 130), (35, 135), (41, 140)],
      // Australia
      [
        (-12, 130), (-11, 142), (-25, 153), (-38, 149),
        (-35, 136), (-34, 115), (-21, 114),
      ],
    ];

    for (final poly in continents) {
      final p = _buildPoly(poly);
      canvas.drawPath(p, landFill);
      canvas.drawPath(p, landStroke);
    }

    // Highlight Iran silhouette when disconnected (origin IP location)
    final iranPath = _buildPoly(const [
      (39.7, 44.5), (38.4, 48.8), (37.2, 54.0), (37.6, 58.6),
      (35.0, 61.2), (29.8, 61.0), (25.2, 61.4), (25.4, 57.0),
      (27.2, 56.2), (26.7, 52.8), (30.0, 48.6), (34.0, 45.6),
    ]);
    canvas.drawPath(
      iranPath,
      Paint()
        ..color = (!isConnected && !isConnecting)
            ? const Color(0x52F44366)
            : const Color(0xFF232C3C)
        ..style = PaintingStyle.fill,
    );
    canvas.drawPath(
      iranPath,
      Paint()
        ..color = (!isConnected && !isConnecting)
            ? const Color(0xCCFF6B85)
            : const Color(0xFF3A4861)
        ..strokeWidth = 1.0 / zoom
        ..style = PaintingStyle.stroke,
    );

    // Smooth continuous luminous tunnel arc from origin IP to VPN destination
    if (isConnected || isConnecting) {
      final start = _project(originLat, originLon);
      final end = _project(targetLat, targetLon);
      final mid = Offset(
        (start.dx + end.dx) / 2,
        math.min(start.dy, end.dy) - 22,
      );
      final arcPath = Path()
        ..moveTo(start.dx, start.dy)
        ..quadraticBezierTo(mid.dx, mid.dy, end.dx, end.dy);

      // Soft ambient outer glow ribbon
      canvas.drawPath(
        arcPath,
        Paint()
          ..color = isConnected
              ? const Color(0x3D2BE2A5)
              : const Color(0x2E94A3B8)
          ..strokeWidth = 5.5 / zoom
          ..strokeCap = StrokeCap.round
          ..strokeJoin = StrokeJoin.round
          ..style = PaintingStyle.stroke,
      );

      // Crisp continuous luminous gradient core
      final gradRect = Rect.fromPoints(start, end).inflate(8);
      canvas.drawPath(
        arcPath,
        Paint()
          ..shader = LinearGradient(
            begin: Alignment.centerLeft,
            end: Alignment.centerRight,
            colors: isConnected
                ? const [
                    Color(0x2638BDF8),
                    Color(0xB322B8FF),
                    Color(0xF52BE2A5),
                  ]
                : const [
                    Color(0x2294A3B8),
                    Color(0x8894A3B8),
                    Color(0xDDCDD5E1),
                  ],
          ).createShader(gradRect)
          ..strokeWidth = 2.0 / zoom
          ..strokeCap = StrokeCap.round
          ..strokeJoin = StrokeJoin.round
          ..style = PaintingStyle.stroke,
      );

      // Origin anchor dot
      canvas.drawCircle(
        start,
        2.2 / zoom,
        Paint()..color = const Color(0xBF38BDF8),
      );
    }

    canvas.restore();
  }

  @override
  bool shouldRepaint(covariant _WorldMapPainter oldDelegate) {
    return oldDelegate.centerLat != centerLat ||
        oldDelegate.centerLon != centerLon ||
        oldDelegate.zoom != zoom ||
        oldDelegate.isConnected != isConnected ||
        oldDelegate.isConnecting != isConnecting;
  }
}
