import 'dart:async';

import 'package:app_links/app_links.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'core/config/app_config.dart';
import 'core/l10n/app_localizations.dart';
import 'core/providers/app_providers.dart';
import 'core/router/app_router.dart';
import 'core/services/background_sync.dart';
import 'core/theme/app_theme.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  try {
    await BackgroundSyncScheduler.initializeAndSchedule();
  } catch (_) {
    // Non-fatal on unsupported hosts
  }

  runApp(
    const ProviderScope(
      child: PersiaPingApp(),
    ),
  );
}

class PersiaPingApp extends ConsumerStatefulWidget {
  const PersiaPingApp({super.key});

  @override
  ConsumerState<PersiaPingApp> createState() => _PersiaPingAppState();
}

class _PersiaPingAppState extends ConsumerState<PersiaPingApp>
    with WidgetsBindingObserver {
  final AppLinks _appLinks = AppLinks();
  StreamSubscription<Uri>? _linkSub;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _initDeepLinks();
  }

  void _initDeepLinks() {
    _linkSub = _appLinks.uriLinkStream.listen(_handleIncomingUri);
    unawaited(
      _appLinks.getInitialLink().then((uri) {
        if (uri != null) _handleIncomingUri(uri);
      }),
    );
  }

  void _handleIncomingUri(Uri uri) {
    if (!AppConfig.isValidPaymentReturnUri(uri)) {
      return;
    }
    final orderId = uri.queryParameters['order_id'] ?? uri.queryParameters['order'];
    unawaited(
      ref.read(accountProvider.notifier).verifyOrderAfterReturn(orderId),
    );
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      final auth = ref.read(authProvider);
      if (auth.status == AuthStatus.authenticated) {
        // Real-time server catalog refresh (ETag conditional) on app resume
        unawaited(ref.read(serversProvider.notifier).refresh(force: false));
      }
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    unawaited(_linkSub?.cancel());
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final settings = ref.watch(settingsProvider);
    final router = ref.watch(appRouterProvider);
    final locale = settings.locale;

    return MaterialApp.router(
      title: AppConfig.appNameEn,
      debugShowCheckedModeBanner: false,
      locale: locale,
      supportedLocales: const [
        Locale('fa'),
        Locale('en'),
      ],
      localizationsDelegates: const [
        AppLocalizations.delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      themeMode: settings.themeMode,
      theme: AppTheme.light(locale),
      darkTheme: AppTheme.dark(locale),
      routerConfig: router,
    );
  }
}
