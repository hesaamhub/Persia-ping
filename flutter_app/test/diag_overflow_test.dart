// TEMPORARY diagnostic test — not part of the suite's contract.
// It renders the screens that overflow in CI and prints the full
// FlutterErrorDetails (creator chain + file:line) instead of asserting.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:persia_ping/ui/screens/home_screen.dart';
import 'package:persia_ping/ui/screens/locations_screen.dart';
import 'package:persia_ping/ui/screens/login_screen.dart';
import 'package:persia_ping/ui/screens/main_shell.dart';

import 'visual_snapshot_test.dart' as visual;

void main() {
  testWidgets('diag', (tester) async {
    final cases = <String, Widget>{
      'login_dark_en': LoginScreen(
        controller: visual.buildControllerForDiagnostics(
          isPersian: false,
          isDark: true,
        )..session = null,
      ),
      'home_disconnected_light_fa': MainShell(
        controller: visual.buildControllerForDiagnostics(
          isPersian: true,
          isDark: false,
        ),
      ),
      'locations_all_light_fa': Scaffold(
        body: LocationsScreen(
          controller: visual.buildControllerForDiagnostics(
            isPersian: true,
            isDark: false,
          ),
          onServerSelected: () {},
        ),
      ),
    };

    FlutterError.onError = (details) {
      // ignore: avoid_print
      print('--- DETAILS ---');
      // ignore: avoid_print
      print(details.toString());
    };
    addTearDown(() => FlutterError.onError = FlutterError.presentError);

    for (final entry in cases.entries) {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);

      await tester.pumpWidget(
        MaterialApp(
          debugShowCheckedModeBanner: false,
          home: entry.value,
          theme: ThemeData(brightness: Brightness.dark),
        ),
      );
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 50));
      final ex = tester.takeException();
      // ignore: avoid_print
      print('=== DIAG ${entry.key} ===');
      // ignore: avoid_print
      print(ex == null ? 'no exception' : '$ex');
      if (ex is FlutterError) {
        // ignore: avoid_print
        print('(FlutterError)');
      }
    }
  });
}
