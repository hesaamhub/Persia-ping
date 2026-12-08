import 'package:flutter/material.dart';

class PersiaColors {
  PersiaColors._();

  static const Color primaryBlue = Color(0xFF0A84FF);
  static const Color deepBlue = Color(0xFF0066E6);
  static const Color navySurface = Color(0xFF07142A);
  static const Color darkCanvas = Color(0xFF050C1A);
  static const Color lightCanvas = Color(0xFFF3F8FF);
  static const Color dangerRed = Color(0xFFFF3B5C);
  static const Color protectedBlue = Color(0xFF0A84FF);
  static const Color syncSlate = Color(0xFF64748B);
  static const Color mintSuccess = Color(0xFF10B981);
}

class PersiaTheme {
  PersiaTheme._();

  static const String persianFontFamily = 'Vazirmatn';
  static const String latinFontFamily = 'PlusJakartaSans';

  static ThemeData buildTheme({
    required Brightness brightness,
    required bool isPersian,
  }) {
    final isDark = brightness == Brightness.dark;
    final primaryFont = isPersian ? persianFontFamily : latinFontFamily;
    final fallbackFonts = isPersian
        ? const [latinFontFamily]
        : const [persianFontFamily];

    final rawBase =
        isDark ? ThemeData.dark().textTheme : ThemeData.light().textTheme;
    final baseTextTheme = rawBase.apply(
      fontFamily: primaryFont,
      fontFamilyFallback: fallbackFonts,
    );

    final colorScheme = ColorScheme.fromSeed(
      seedColor: PersiaColors.primaryBlue,
      brightness: brightness,
      primary: PersiaColors.primaryBlue,
      error: PersiaColors.dangerRed,
      surface: isDark ? PersiaColors.navySurface : Colors.white,
    );

    return ThemeData(
      useMaterial3: true,
      brightness: brightness,
      fontFamily: primaryFont,
      fontFamilyFallback: fallbackFonts,
      colorScheme: colorScheme,
      scaffoldBackgroundColor:
          isDark ? PersiaColors.darkCanvas : PersiaColors.lightCanvas,
      textTheme: baseTextTheme,
      appBarTheme: AppBarTheme(
        backgroundColor: Colors.transparent,
        elevation: 0,
        scrolledUnderElevation: 0,
        centerTitle: false,
        titleTextStyle: baseTextTheme.titleLarge?.copyWith(
          fontWeight: FontWeight.w700,
          color: isDark ? Colors.white : const Color(0xFF0F172A),
        ),
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: PersiaColors.primaryBlue,
          foregroundColor: Colors.white,
          elevation: 0,
          minimumSize: const Size.fromHeight(54),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(18),
          ),
          textStyle: baseTextTheme.titleMedium?.copyWith(
            fontWeight: FontWeight.w700,
          ),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: isDark
            ? Colors.white.withValues(alpha: 0.06)
            : Colors.white.withValues(alpha: 0.9),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(16),
          borderSide: BorderSide(
            color: isDark
                ? Colors.white.withValues(alpha: 0.14)
                : const Color(0xFFCBD5E1),
          ),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(16),
          borderSide: BorderSide(
            color: isDark
                ? Colors.white.withValues(alpha: 0.14)
                : const Color(0xFFCBD5E1),
          ),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(16),
          borderSide: const BorderSide(
            color: PersiaColors.primaryBlue,
            width: 1.6,
          ),
        ),
      ),
    );
  }
}
