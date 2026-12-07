import 'package:flutter/material.dart';

/// Persia Ping design tokens matching the light airy pastel sky-blue reference
/// and optional deep-navy wave dark theme derived from the Persia Ping logo.
class PersiaColors {
  const PersiaColors._();

  // Light palette (default)
  static const Color lightBgTop = Color(0xFFD6ECFF);
  static const Color lightBgMid = Color(0xFFF2F8FF);
  static const Color lightBgBottom = Color(0xFFFFFFFF);
  static const Color lightSurface = Color(0xD9FFFFFF);
  static const Color lightBorder = Color(0x80FFFFFF);
  static const Color lightInkPrimary = Color(0xFF0E1B33);
  static const Color lightInkMuted = Color(0xFF8C9BB0);
  static const Color lightAccent = Color(0xFF1E70FF);
  static const Color lightAccentSoft = Color(0xFFE7F2FF);

  // Pastel stat tiles (Speed tab)
  static const Color pastelBlue = Color(0xFFE8F3FF);
  static const Color pastelMint = Color(0xFFE7F8F1);
  static const Color pastelViolet = Color(0xFFF0ECFF);
  static const Color pastelAmber = Color(0xFFFFF5E5);

  // Dark palette (Obsidian Charcoal — neutral low-saturation OLED dark mode)
  static const Color darkBgTop = Color(0xFF0E1117);
  static const Color darkBgMid = Color(0xFF121620);
  static const Color darkBgBottom = Color(0xFF0E1117);
  static const Color darkSurface = Color(0xFF161B24);
  static const Color darkBorder = Color(0x14FFFFFF);
  static const Color darkInkPrimary = Color(0xFFF5F7FA);
  static const Color darkInkMuted = Color(0xFF8F99AB);
  static const Color darkAccent = Color(0xFF3CA5FF);
  static const Color darkAccentSoft = Color(0x2E3CA5FF);

  // Semantic states
  static const Color connected = Color(0xFF12B981);
  static const Color connecting = Color(0xFF2B80FF);
  static const Color danger = Color(0xFFE5484D);
}

class AppTheme {
  const AppTheme._();

  static const double cardRadius = 28.0;
  static const double pillRadius = 32.0;

  static String fontFamilyFor(Locale locale) {
    return locale.languageCode == 'fa' ? 'Vazirmatn' : 'Inter';
  }

  static ThemeData light(Locale locale) {
    final font = fontFamilyFor(locale);
    return ThemeData(
      useMaterial3: true,
      brightness: Brightness.light,
      fontFamily: font,
      scaffoldBackgroundColor: PersiaColors.lightBgMid,
      colorScheme: const ColorScheme.light(
        primary: PersiaColors.lightAccent,
        onPrimary: Colors.white,
        secondary: Color(0xFF47A5FF),
        surface: Colors.white,
        onSurface: PersiaColors.lightInkPrimary,
        error: PersiaColors.danger,
      ),
      textTheme: _buildTextTheme(font, PersiaColors.lightInkPrimary),
      cardTheme: CardThemeData(
        color: PersiaColors.lightSurface,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(cardRadius),
          side: const BorderSide(color: PersiaColors.lightBorder, width: 1.2),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: Colors.white.withValues(alpha: 0.85),
        contentPadding: const EdgeInsets.symmetric(horizontal: 18, vertical: 16),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(20),
          borderSide: BorderSide(color: PersiaColors.lightAccent.withValues(alpha: 0.14)),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(20),
          borderSide: BorderSide(color: PersiaColors.lightAccent.withValues(alpha: 0.14)),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(20),
          borderSide: const BorderSide(color: PersiaColors.lightAccent, width: 1.6),
        ),
      ),
    );
  }

  static ThemeData dark(Locale locale) {
    final font = fontFamilyFor(locale);
    return ThemeData(
      useMaterial3: true,
      brightness: Brightness.dark,
      fontFamily: font,
      scaffoldBackgroundColor: PersiaColors.darkBgBottom,
      colorScheme: const ColorScheme.dark(
        primary: PersiaColors.darkAccent,
        onPrimary: Color(0xFF0E1117),
        secondary: Color(0xFF6CC0FF),
        surface: Color(0xFF161B24),
        onSurface: PersiaColors.darkInkPrimary,
        error: Color(0xFFFF6B70),
      ),
      textTheme: _buildTextTheme(font, PersiaColors.darkInkPrimary),
      cardTheme: CardThemeData(
        color: PersiaColors.darkSurface,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(cardRadius),
          side: const BorderSide(color: PersiaColors.darkBorder, width: 1.0),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: const Color(0xFF161B24),
        contentPadding: const EdgeInsets.symmetric(horizontal: 18, vertical: 16),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(20),
          borderSide: const BorderSide(color: PersiaColors.darkBorder),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(20),
          borderSide: const BorderSide(color: PersiaColors.darkBorder),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(20),
          borderSide: const BorderSide(color: PersiaColors.darkAccent, width: 1.6),
        ),
      ),
    );
  }

  static TextTheme _buildTextTheme(String font, Color ink) {
    return TextTheme(
      displaySmall: TextStyle(
        fontFamily: font,
        fontSize: 30,
        fontWeight: FontWeight.w700,
        height: 1.2,
        letterSpacing: -0.6,
        color: ink,
      ),
      headlineMedium: TextStyle(
        fontFamily: font,
        fontSize: 24,
        fontWeight: FontWeight.w700,
        height: 1.25,
        letterSpacing: -0.4,
        color: ink,
      ),
      titleLarge: TextStyle(
        fontFamily: font,
        fontSize: 18,
        fontWeight: FontWeight.w600,
        color: ink,
      ),
      titleMedium: TextStyle(
        fontFamily: font,
        fontSize: 15,
        fontWeight: FontWeight.w600,
        color: ink,
      ),
      bodyMedium: TextStyle(
        fontFamily: font,
        fontSize: 14,
        fontWeight: FontWeight.w400,
        color: ink,
      ),
      bodySmall: TextStyle(
        fontFamily: font,
        fontSize: 12,
        fontWeight: FontWeight.w500,
        color: ink.withValues(alpha: 0.72),
      ),
    );
  }
}
