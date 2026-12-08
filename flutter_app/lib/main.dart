import 'dart:async';
import 'package:app_links/app_links.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'core/theme/app_theme.dart';
import 'state/app_controller.dart';
import 'ui/screens/login_screen.dart';
import 'ui/screens/main_shell.dart';
import 'ui/screens/onboarding_screen.dart';
import 'ui/widgets/persia_logo.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const PersiaPingApp());
}

class PersiaPingApp extends StatefulWidget {
  final AppController? controller;
  const PersiaPingApp({super.key, this.controller});

  @override
  State<PersiaPingApp> createState() => _PersiaPingAppState();
}

class _PersiaPingAppState extends State<PersiaPingApp> {
  late final AppController _controller;
  StreamSubscription<Uri>? _linkSub;

  @override
  void initState() {
    super.initState();
    _controller = widget.controller ?? AppController();
    _controller.bootstrap();
    _initDeepLinks();
  }

  void _initDeepLinks() {
    try {
      final appLinks = AppLinks();
      _linkSub = appLinks.uriLinkStream.listen((uri) {
        if (uri.scheme == 'persiaping' && uri.host == 'payment') {
          _controller.verifyReturnedOrder(uri.queryParameters['order_id']);
        }
      });
    } catch (_) {}
  }

  @override
  void dispose() {
    _linkSub?.cancel();
    if (widget.controller == null) {
      _controller.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _controller,
      builder: (context, _) {
        final locale = _controller.isPersian
            ? const Locale('fa', 'IR')
            : const Locale('en', 'US');

        return MaterialApp(
          title: 'Persia Ping',
          debugShowCheckedModeBanner: false,
          locale: locale,
          supportedLocales: const [
            Locale('fa', 'IR'),
            Locale('en', 'US'),
          ],
          localizationsDelegates: const [
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
            GlobalCupertinoLocalizations.delegate,
          ],
          themeMode: _controller.isDark ? ThemeMode.dark : ThemeMode.light,
          theme: PersiaTheme.buildTheme(
            brightness: Brightness.light,
            isPersian: _controller.isPersian,
          ),
          darkTheme: PersiaTheme.buildTheme(
            brightness: Brightness.dark,
            isPersian: _controller.isPersian,
          ),
          home: _buildRoot(),
        );
      },
    );
  }

  Widget _buildRoot() {
    if (!_controller.initialized) {
      return const Scaffold(
        body: Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              PersiaLogo(size: 72),
              SizedBox(height: 18),
              CircularProgressIndicator(),
            ],
          ),
        ),
      );
    }

    if (!_controller.onboardingSeen) {
      return OnboardingScreen(controller: _controller);
    }

    if (!_controller.isAuthenticated) {
      return LoginScreen(controller: _controller);
    }

    return MainShell(controller: _controller);
  }
}
