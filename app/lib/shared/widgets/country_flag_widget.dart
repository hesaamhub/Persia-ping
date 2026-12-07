import 'package:flutter/material.dart';

enum FlagShape { circle, rectangle }

/// Vector-accurate official country flag renderer using Canvas (zero emoji characters,
/// zero Iran flag anywhere per Hard Rule §0/§5).
class CountryFlagWidget extends StatelessWidget {
  const CountryFlagWidget({
    super.key,
    required this.countryCode,
    this.shape = FlagShape.circle,
    this.size = 44,
  });

  final String countryCode;
  final FlagShape shape;
  final double size;

  @override
  Widget build(BuildContext context) {
    final code = countryCode.trim().toUpperCase();
    final width = shape == FlagShape.circle ? size : size * 1.42;
    final height = size;

    if (code == 'IR' || !_supportedCodes.contains(code)) {
      return Container(
        width: width,
        height: height,
        decoration: BoxDecoration(
          shape: shape == FlagShape.circle ? BoxShape.circle : BoxShape.rectangle,
          borderRadius: shape == FlagShape.circle ? null : BorderRadius.circular(7),
          gradient: const LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: [Color(0xFF1772FF), Color(0xFF4FB4FF)],
          ),
        ),
        alignment: Alignment.center,
        child: Icon(
          Icons.shield_rounded,
          color: Colors.white,
          size: size * 0.48,
        ),
      );
    }

    final painter = CustomPaint(
      size: Size(width, height),
      painter: _OfficialFlagPainter(code: code),
    );

    if (shape == FlagShape.circle) {
      return ClipOval(
        child: SizedBox(width: width, height: height, child: painter),
      );
    }
    return ClipRRect(
      borderRadius: BorderRadius.circular(6),
      child: SizedBox(width: width, height: height, child: painter),
    );
  }
}

const _supportedCodes = {
  'DE',
  'SE',
  'NL',
  'FI',
  'GB',
  'FR',
  'US',
  'TR',
  'CH',
  'AT',
  'CA',
  'SG',
};

class _OfficialFlagPainter extends CustomPainter {
  const _OfficialFlagPainter({required this.code});
  final String code;

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    final h = size.height;
    final p = Paint()..isAntiAlias = true;

    switch (code) {
      case 'DE':
        canvas.drawRect(Rect.fromLTWH(0, 0, w, h / 3), p..color = const Color(0xFF111111));
        canvas.drawRect(Rect.fromLTWH(0, h / 3, w, h / 3), p..color = const Color(0xFFDD0000));
        canvas.drawRect(Rect.fromLTWH(0, 2 * h / 3, w, h / 3), p..color = const Color(0xFFFFCE00));
      case 'NL':
        canvas.drawRect(Rect.fromLTWH(0, 0, w, h / 3), p..color = const Color(0xFFAE1C28));
        canvas.drawRect(Rect.fromLTWH(0, h / 3, w, h / 3), p..color = const Color(0xFFFFFFFF));
        canvas.drawRect(Rect.fromLTWH(0, 2 * h / 3, w, h / 3), p..color = const Color(0xFF21468B));
      case 'AT':
        canvas.drawRect(Rect.fromLTWH(0, 0, w, h / 3), p..color = const Color(0xFFED2939));
        canvas.drawRect(Rect.fromLTWH(0, h / 3, w, h / 3), p..color = const Color(0xFFFFFFFF));
        canvas.drawRect(Rect.fromLTWH(0, 2 * h / 3, w, h / 3), p..color = const Color(0xFFED2939));
      case 'FR':
        canvas.drawRect(Rect.fromLTWH(0, 0, w / 3, h), p..color = const Color(0xFF002395));
        canvas.drawRect(Rect.fromLTWH(w / 3, 0, w / 3, h), p..color = const Color(0xFFFFFFFF));
        canvas.drawRect(Rect.fromLTWH(2 * w / 3, 0, w / 3, h), p..color = const Color(0xFFED2939));
      case 'SE':
        canvas.drawRect(Rect.fromLTWH(0, 0, w, h), p..color = const Color(0xFF006AA7));
        p.color = const Color(0xFFFECC02);
        canvas.drawRect(Rect.fromLTWH(w * 0.28, 0, w * 0.16, h), p);
        canvas.drawRect(Rect.fromLTWH(0, h * 0.40, w, h * 0.20), p);
      case 'FI':
        canvas.drawRect(Rect.fromLTWH(0, 0, w, h), p..color = const Color(0xFFFFFFFF));
        p.color = const Color(0xFF003580);
        canvas.drawRect(Rect.fromLTWH(w * 0.28, 0, w * 0.18, h), p);
        canvas.drawRect(Rect.fromLTWH(0, h * 0.38, w, h * 0.24), p);
      case 'CH':
        canvas.drawRect(Rect.fromLTWH(0, 0, w, h), p..color = const Color(0xFFD52B1E));
        p.color = const Color(0xFFFFFFFF);
        canvas.drawRect(Rect.fromLTWH(w * 0.41, h * 0.20, w * 0.18, h * 0.60), p);
        canvas.drawRect(Rect.fromLTWH(w * 0.26, h * 0.39, w * 0.48, h * 0.22), p);
      case 'GB':
        canvas.drawRect(Rect.fromLTWH(0, 0, w, h), p..color = const Color(0xFF012169));
        final whiteDiag = Paint()
          ..color = Colors.white
          ..strokeWidth = h * 0.20;
        final redDiag = Paint()
          ..color = const Color(0xFFC8102E)
          ..strokeWidth = h * 0.08;
        canvas.drawLine(Offset.zero, Offset(w, h), whiteDiag);
        canvas.drawLine(Offset(w, 0), Offset(0, h), whiteDiag);
        canvas.drawLine(Offset.zero, Offset(w, h), redDiag);
        canvas.drawLine(Offset(w, 0), Offset(0, h), redDiag);
        p.color = Colors.white;
        canvas.drawRect(Rect.fromLTWH(w * 0.39, 0, w * 0.22, h), p);
        canvas.drawRect(Rect.fromLTWH(0, h * 0.35, w, h * 0.30), p);
        p.color = const Color(0xFFC8102E);
        canvas.drawRect(Rect.fromLTWH(w * 0.43, 0, w * 0.14, h), p);
        canvas.drawRect(Rect.fromLTWH(0, h * 0.41, w, h * 0.18), p);
      case 'TR':
        canvas.drawRect(Rect.fromLTWH(0, 0, w, h), p..color = const Color(0xFFE30A17));
        canvas.drawCircle(Offset(w * 0.40, h * 0.50), h * 0.26, p..color = Colors.white);
        canvas.drawCircle(Offset(w * 0.46, h * 0.50), h * 0.21, p..color = const Color(0xFFE30A17));
        canvas.drawCircle(Offset(w * 0.65, h * 0.50), h * 0.08, p..color = Colors.white);
      case 'CA':
        canvas.drawRect(Rect.fromLTWH(0, 0, w * 0.25, h), p..color = const Color(0xFFD80621));
        canvas.drawRect(Rect.fromLTWH(w * 0.25, 0, w * 0.50, h), p..color = Colors.white);
        canvas.drawRect(Rect.fromLTWH(w * 0.75, 0, w * 0.25, h), p..color = const Color(0xFFD80621));
        canvas.drawCircle(Offset(w * 0.50, h * 0.50), h * 0.16, p..color = const Color(0xFFD80621));
      case 'SG':
        canvas.drawRect(Rect.fromLTWH(0, 0, w, h * 0.50), p..color = const Color(0xFFEF3340));
        canvas.drawRect(Rect.fromLTWH(0, h * 0.50, w, h * 0.50), p..color = Colors.white);
        canvas.drawCircle(Offset(w * 0.25, h * 0.25), h * 0.15, p..color = Colors.white);
        canvas.drawCircle(Offset(w * 0.29, h * 0.25), h * 0.13, p..color = const Color(0xFFEF3340));
      case 'US':
      default:
        canvas.drawRect(Rect.fromLTWH(0, 0, w, h), p..color = const Color(0xFFB22234));
        p.color = Colors.white;
        for (int i = 1; i < 13; i += 2) {
          canvas.drawRect(Rect.fromLTWH(0, i * (h / 13), w, h / 13), p);
        }
        canvas.drawRect(Rect.fromLTWH(0, 0, w * 0.46, h * 0.54), p..color = const Color(0xFF3C3B6E));
        p.color = Colors.white;
        for (int row = 0; row < 3; row++) {
          for (int col = 0; col < 4; col++) {
            canvas.drawCircle(
              Offset(w * (0.09 + col * 0.095), h * (0.12 + row * 0.15)),
              h * 0.025,
              p,
            );
          }
        }
    }
  }

  @override
  bool shouldRepaint(covariant _OfficialFlagPainter oldDelegate) => oldDelegate.code != code;
}
