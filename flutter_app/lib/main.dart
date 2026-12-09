import 'dart:async';
import 'package:app_links/app_links.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:url_launcher/url_launcher.dart';
import 'core/i18n/app_strings.dart';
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
          _controller.handlePaymentReturn(uri);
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

    if (_controller.isMaintenanceBlocked) {
      final s = AppStrings(_controller.isPersian);
      final body = _controller.remoteConfig.maintenanceMessage.trim().isNotEmpty
          ? _controller.remoteConfig.maintenanceMessage.trim()
          : s.maintenanceDefaultBody;
      return _GateScreen(
        key: const Key('maintenance_gate_screen'),
        icon: Icons.build_circle_outlined,
        title: s.maintenanceTitle,
        body: body,
        actionLabel: s.retryBtn,
        busy: _controller.busy,
        onAction: _controller.retryBootstrap,
      );
    }

    if (_controller.isUpdateRequired) {
      final s = AppStrings(_controller.isPersian);
      return _GateScreen(
        key: const Key('force_update_gate_screen'),
        icon: Icons.system_update_rounded,
        title: s.updateRequiredTitle,
        body: s.updateRequiredBody,
        actionLabel: s.updateNowBtn,
        busy: _controller.busy,
        onAction: () async {
          final url = _controller.remoteConfig.supportTelegramUrl;
          if (url.isNotEmpty) {
            await launchUrl(
              Uri.parse(url),
              mode: LaunchMode.externalApplication,
            );
          }
        },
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

class _GateScreen extends StatelessWidget {
  final IconData icon;
  final String title;
  final String body;
  final String actionLabel;
  final bool busy;
  final VoidCallback onAction;

  const _GateScreen({
    super.key,
    required this.icon,
    required this.title,
    required this.body,
    required this.actionLabel,
    required this.busy,
    required this.onAction,
  });

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: Padding(
            padding: const EdgeInsets.all(28),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 380),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const PersiaLogo(size: 64),
                  const SizedBox(height: 20),
                  Icon(icon, size: 48, color: PersiaColors.primaryBlue),
                  const SizedBox(height: 16),
                  Text(
                    title,
                    textAlign: TextAlign.center,
                    style: Theme.of(context)
                        .textTheme
                        .headlineSmall
                        ?.copyWith(fontWeight: FontWeight.w700),
                  ),
                  const SizedBox(height: 12),
                  Text(
                    body,
                    textAlign: TextAlign.center,
                    style: Theme.of(context).textTheme.bodyMedium,
                  ),
                  const SizedBox(height: 24),
                  ElevatedButton(
                    onPressed: busy ? null : onAction,
                    child: Text(actionLabel),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
