import 'dart:ui';

import 'package:flutter/material.dart';

import '../../core/l10n/app_localizations.dart';
import 'persia_ping_logo.dart';

/// Liquid-Glass Floating Split Bottom Navigation matching the iOS-inspired reference:
/// - Main frosted glass pill on the left with 3 balanced items:
///   [ Settings (0) | Home (1, DEAD CENTER) | Locations (2) ]
/// - Detached circular frosted glass orb on the FAR RIGHT with the Persia Ping logo
///   for Account & Subscription (3).
class FloatingPillNav extends StatelessWidget {
  const FloatingPillNav({
    super.key,
    required this.currentIndex,
    required this.onTap,
  });

  final int currentIndex;
  final ValueChanged<int> onTap;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;

    final mainItems = [
      (idx: 0, icon: Icons.tune_rounded, label: l10n.t('تنظیمات', 'Settings')),
      (idx: 1, icon: Icons.shield_rounded, label: l10n.t('خانه', 'Home')),
      (idx: 2, icon: Icons.public_rounded, label: l10n.t('لوکیشن‌ها', 'Locations')),
    ];

    final isAccountActive = currentIndex == 3;

    return SafeArea(
      top: false,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 6, 16, 12),
        child: Directionality(
          textDirection: TextDirection.ltr,
          child: Row(
            children: [
              // Main Frosted Liquid-Glass Pill (Home dead center)
              Expanded(
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(32),
                  child: BackdropFilter(
                    filter: ImageFilter.blur(sigmaX: 24, sigmaY: 24),
                    child: Container(
                      height: 60,
                      padding: const EdgeInsets.all(5),
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(32),
                        color: isDark
                            ? const Color(0xEB171C26)
                            : Colors.white.withValues(alpha: 0.90),
                        border: Border.all(
                          color: isDark
                              ? Colors.white.withValues(alpha: 0.09)
                              : const Color(0xFFDCE7F7),
                        ),
                        boxShadow: [
                          BoxShadow(
                            color: isDark
                                ? Colors.black.withValues(alpha: 0.55)
                                : const Color(0xFF0E1B33).withValues(alpha: 0.08),
                            blurRadius: 24,
                            offset: const Offset(0, 10),
                          ),
                        ],
                      ),
                      child: Row(
                        children: mainItems.map((item) {
                          final active = item.idx == currentIndex;
                          return Expanded(
                            child: InkWell(
                              onTap: () => onTap(item.idx),
                              borderRadius: BorderRadius.circular(26),
                              child: AnimatedContainer(
                                duration: const Duration(milliseconds: 200),
                                decoration: BoxDecoration(
                                  borderRadius: BorderRadius.circular(26),
                                  color: active
                                      ? (isDark
                                          ? const Color(0x2E258BFF)
                                          : const Color(0xFFEBF4FF))
                                      : Colors.transparent,
                                ),
                                child: Column(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    Icon(
                                      item.icon,
                                      size: 20,
                                      color: active
                                          ? (isDark
                                              ? const Color(0xFF60BAFF)
                                              : const Color(0xFF1465F0))
                                          : (isDark
                                              ? const Color(0xFF7F8A9E)
                                              : const Color(0xFF8B97AB)),
                                    ),
                                    const SizedBox(height: 2),
                                    Text(
                                      item.label,
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: TextStyle(
                                        fontSize: 9.5,
                                        fontWeight: FontWeight.w700,
                                        color: active
                                            ? (isDark
                                                ? Colors.white
                                                : const Color(0xFF0E1626))
                                            : (isDark
                                                ? Colors.white.withValues(alpha: 0.55)
                                                : const Color(0xFF8F9BB0)),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          );
                        }).toList(),
                      ),
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 10),
              // Detached Far-Right Circular Frosted Glass Orb with Persia Ping Logo → Account
              ClipOval(
                child: BackdropFilter(
                  filter: ImageFilter.blur(sigmaX: 24, sigmaY: 24),
                  child: InkWell(
                    onTap: () => onTap(3),
                    customBorder: const CircleBorder(),
                    child: AnimatedContainer(
                      duration: const Duration(milliseconds: 200),
                      width: 60,
                      height: 60,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: isAccountActive
                            ? (isDark ? const Color(0xFF1D2535) : Colors.white)
                            : (isDark
                                ? const Color(0xEB171C26)
                                : Colors.white.withValues(alpha: 0.90)),
                        border: Border.all(
                          width: isAccountActive ? 2 : 1,
                          color: isAccountActive
                              ? (isDark
                                  ? const Color(0xFF3CA5FF)
                                  : const Color(0xFF1772FF))
                              : (isDark
                                  ? Colors.white.withValues(alpha: 0.09)
                                  : const Color(0xFFDCE7F7)),
                        ),
                        boxShadow: [
                          BoxShadow(
                            color: isAccountActive
                                ? const Color(0xFF1772FF).withValues(alpha: 0.25)
                                : const Color(0xFF0E1B33).withValues(alpha: 0.08),
                            blurRadius: 22,
                            offset: const Offset(0, 8),
                          ),
                        ],
                      ),
                      child: const Center(
                        child: PersiaPingLogo(size: 30, showWaveTile: false),
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
