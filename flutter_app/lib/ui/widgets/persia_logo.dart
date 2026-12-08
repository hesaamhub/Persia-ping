import 'package:flutter/material.dart';
import '../../core/theme/app_theme.dart';

class PersiaLogo extends StatelessWidget {
  final double size;
  const PersiaLogo({super.key, this.size = 56});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(size * 0.28),
        gradient: const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [
            PersiaColors.primaryBlue,
            PersiaColors.deepBlue,
            Color(0xFF021D42),
          ],
        ),
        boxShadow: [
          BoxShadow(
            color: PersiaColors.primaryBlue.withValues(alpha: 0.35),
            blurRadius: size * 0.35,
            offset: Offset(0, size * 0.14),
          ),
        ],
      ),
      child: CustomPaint(
        painter: _RibbonPPainter(),
      ),
    );
  }
}

class _RibbonPPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    final h = size.height;

    final mainPaint = Paint()
      ..color = Colors.white
      ..style = PaintingStyle.fill;

    final stem = RRect.fromLTRBR(
      w * 0.28,
      h * 0.22,
      w * 0.44,
      h * 0.78,
      Radius.circular(w * 0.08),
    );
    canvas.drawRRect(stem, mainPaint);

    final loopPath = Path()
      ..moveTo(w * 0.36, h * 0.22)
      ..lineTo(w * 0.57, h * 0.22)
      ..cubicTo(w * 0.74, h * 0.22, w * 0.78, h * 0.56, w * 0.56, h * 0.56)
      ..lineTo(w * 0.38, h * 0.56)
      ..lineTo(w * 0.38, h * 0.44)
      ..lineTo(w * 0.54, h * 0.44)
      ..cubicTo(w * 0.62, h * 0.44, w * 0.62, h * 0.34, w * 0.54, h * 0.34)
      ..lineTo(w * 0.36, h * 0.34)
      ..close();
    canvas.drawPath(loopPath, mainPaint);

    final accentPaint = Paint()
      ..color = const Color(0xFF7DD3FC)
      ..style = PaintingStyle.fill;
    final accentPath = Path()
      ..moveTo(w * 0.56, h * 0.22)
      ..cubicTo(w * 0.72, h * 0.22, w * 0.76, h * 0.42, w * 0.67, h * 0.50)
      ..cubicTo(w * 0.69, h * 0.38, w * 0.63, h * 0.31, w * 0.52, h * 0.31)
      ..lineTo(w * 0.44, h * 0.31)
      ..lineTo(w * 0.44, h * 0.22)
      ..close();
    canvas.drawPath(accentPath, accentPaint);
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
