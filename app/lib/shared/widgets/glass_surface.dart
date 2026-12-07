import 'dart:ui';

import 'package:flutter/material.dart';

import '../../core/theme/app_theme.dart';

/// Frosted-glass rounded card (28px corners, soft shadow) matching the design system.
class GlassCard extends StatelessWidget {
  const GlassCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(18),
    this.radius = AppTheme.cardRadius,
    this.tintColor,
    this.onTap,
  });

  final Widget child;
  final EdgeInsetsGeometry padding;
  final double radius;
  final Color? tintColor;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final fill = tintColor ??
        (isDark
            ? PersiaColors.darkSurface
            : Colors.white.withValues(alpha: 0.78));

    final card = ClipRRect(
      borderRadius: BorderRadius.circular(radius),
      child: BackdropFilter(
        filter: ImageFilter.blur(sigmaX: 12, sigmaY: 12),
        child: Container(
          padding: padding,
          decoration: BoxDecoration(
            color: fill,
            borderRadius: BorderRadius.circular(radius),
            border: Border.all(
              color: isDark
                  ? PersiaColors.darkBorder
                  : Colors.white.withValues(alpha: 0.88),
              width: 1.2,
            ),
            boxShadow: [
              BoxShadow(
                color: (isDark ? Colors.black : const Color(0xFF1E70FF))
                    .withValues(alpha: isDark ? 0.22 : 0.06),
                blurRadius: 20,
                offset: const Offset(0, 8),
              ),
            ],
          ),
          child: child,
        ),
      ),
    );

    if (onTap == null) return card;
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(radius),
        child: card,
      ),
    );
  }
}

/// Large clean display headline where one word is rendered in lighter gray for depth
/// (e.g. "Secure Your Connection" / "اتصال امن شما").
class SplitToneTitle extends StatelessWidget {
  const SplitToneTitle({
    super.key,
    required this.lead,
    required this.muted,
    this.fontSize = 28,
    this.textAlign = TextAlign.start,
  });

  final String lead;
  final String muted;
  final double fontSize;
  final TextAlign textAlign;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final primaryColor =
        isDark ? PersiaColors.darkInkPrimary : PersiaColors.lightInkPrimary;
    final mutedColor =
        isDark ? PersiaColors.darkInkMuted : PersiaColors.lightInkMuted;

    return Text.rich(
      TextSpan(
        children: [
          TextSpan(
            text: '$lead ',
            style: TextStyle(
              fontSize: fontSize,
              fontWeight: FontWeight.w700,
              color: primaryColor,
              height: 1.2,
            ),
          ),
          TextSpan(
            text: muted,
            style: TextStyle(
              fontSize: fontSize,
              fontWeight: FontWeight.w500,
              color: mutedColor,
              height: 1.2,
            ),
          ),
        ],
      ),
      textAlign: textAlign,
    );
  }
}
