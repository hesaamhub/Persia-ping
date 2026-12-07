import 'dart:async';
import 'dart:ui';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/l10n/app_localizations.dart';
import '../../core/models/models.dart';
import '../../core/providers/app_providers.dart';
import '../../shared/widgets/country_flag_widget.dart';
import '../../shared/widgets/world_map_canvas.dart';

/// Apple Liquid Glass Floating Home Screen over Full-Screen World Map:
/// - Expandable Liquid Glass Connection Status Pill at top (IP, Protocol, Duration, Speed, Session Data).
/// - Floating Free Daily Allowance Card (1 GB/day for 3 days, then 100 MB/day forever; turns red when exhausted).
/// - Floating Main Connection Card strictly above Bottom Nav (zero stacked glass clash) with Quick Connect
///   or Choose Plan CTA and tactile HapticFeedback.
/// - Horizontal Recent Connections glass strip below Main Card.
class HomeScreen extends ConsumerStatefulWidget {
  const HomeScreen({super.key});

  @override
  ConsumerState<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends ConsumerState<HomeScreen> {
  Timer? _clockTimer;
  Duration _uptime = Duration.zero;
  bool _pillExpanded = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      unawaited(ref.read(serversProvider.notifier).loadInitial());
      unawaited(ref.read(accountProvider.notifier).refreshAll());
      final settings = ref.read(settingsProvider);
      final vpn = ref.read(vpnControllerProvider);
      if (settings.autoConnectOnLaunch &&
          vpn.state == VpnConnectionState.disconnected) {
        unawaited(ref.read(vpnControllerProvider.notifier).connect());
      }
    });

    _clockTimer = Timer.periodic(const Duration(seconds: 1), (_) {
      final stats = ref.read(vpnControllerProvider);
      if (stats.state == VpnConnectionState.connected &&
          stats.connectedSinceMs > 0) {
        final elapsedMs =
            DateTime.now().millisecondsSinceEpoch - stats.connectedSinceMs;
        if (mounted) {
          setState(() {
            _uptime = Duration(milliseconds: elapsedMs.clamp(0, 864000000));
          });
        }
      } else if (_uptime != Duration.zero && mounted) {
        setState(() => _uptime = Duration.zero);
      }
    });
  }

  @override
  void dispose() {
    _clockTimer?.cancel();
    super.dispose();
  }

  String _formatDuration(Duration d) {
    final h = d.inHours.toString().padLeft(2, '0');
    final m = (d.inMinutes % 60).toString().padLeft(2, '0');
    final s = (d.inSeconds % 60).toString().padLeft(2, '0');
    return '$h:$m:$s';
  }

  String _formatDailyResetCountdown() {
    final now = DateTime.now();
    final tomorrow = DateTime(now.year, now.month, now.day + 1);
    return _formatDuration(tomorrow.difference(now));
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final vpn = ref.watch(vpnControllerProvider);
    final serversState = ref.watch(serversProvider);
    final account = ref.watch(accountProvider);
    final settings = ref.watch(settingsProvider);

    final isAutoMode = settings.connectionMode == ConnectionMode.auto;
    final activeServer = isAutoMode
        ? serversState.bestAutoServer
        : serversState.selectedServer;

    final isConnected = vpn.state == VpnConnectionState.connected;
    final isConnecting = vpn.state == VpnConnectionState.connecting;

    final sub = account.profile?.subscription;
    final isPaidUnlimited = sub != null && !sub.isTrial && sub.isActive;
    final isTrialActive = sub != null && sub.isTrial && sub.isActive;
    final dailyLimitMb = isTrialActive ? 1024 : 100;
    final usedMbToday =
        ((vpn.rxBytes + vpn.txBytes) / (1024 * 1024)).clamp(0.0, dailyLimitMb.toDouble());
    final isExhausted = !isPaidUnlimited && usedMbToday >= dailyLimitMb;

    final seenCodes = <String>{};
    final recentCountries = <VpnServer>[];
    for (final s in serversState.servers) {
      if (s.isIranGateway) continue;
      if (seenCodes.add(s.countryCode.toUpperCase())) {
        recentCountries.add(s);
        if (recentCountries.length >= 6) break;
      }
    }

    final countryCode = (activeServer?.countryCode ?? 'DE').toUpperCase();
    final glassBg = isDark
        ? const Color(0xC2121825)
        : const Color(0xDBFFFFFF);
    final glassBorder = isDark
        ? Colors.white.withValues(alpha: 0.14)
        : Colors.white.withValues(alpha: 0.94);
    final glassInk = isDark ? Colors.white : const Color(0xFF0E1626);
    final glassMuted = isDark ? const Color(0xFF9BA6BC) : const Color(0xFF5C6B82);

    return ColoredBox(
      color: const Color(0xFF111620),
      child: Stack(
        fit: StackFit.expand,
        children: [
          // 1. Full-screen animated world map canvas
          WorldMapCanvas(
            countryCode: countryCode,
            isConnected: isConnected,
            isConnecting: isConnecting,
          ),

          // Atmospheric state glow
          IgnorePointer(
            child: DecoratedBox(
              decoration: BoxDecoration(
                gradient: RadialGradient(
                  center: const Alignment(0, -1.0),
                  radius: 1.2,
                  colors: isConnected
                      ? const [
                          Color(0x581C86FF),
                          Color(0x2817C48B),
                          Color(0x0A0E1117),
                        ]
                      : isConnecting
                          ? const [
                              Color(0x4A94A3B8),
                              Color(0x22334155),
                              Color(0x140E1117),
                            ]
                          : const [
                              Color(0x60E84162),
                              Color(0x2C9E2042),
                              Color(0x140E1117),
                            ],
                ),
              ),
            ),
          ),

          // Upper focal beacon pin
          Align(
            alignment: const Alignment(0.0, -0.42),
            child: _MapBeaconPin(
              isConnected: isConnected,
              isConnecting: isConnecting,
            ),
          ),

          // 2. Top Expandable Liquid Glass Connection Pill + Search Trigger
          SafeArea(
            bottom: false,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
              child: Column(
                children: [
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      _LiquidOrbButton(
                        icon: Icons.workspace_premium_rounded,
                        color: const Color(0xFFFBBF24),
                        onTap: () {
                          HapticFeedback.lightImpact();
                          context.go('/account');
                        },
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Center(
                          child: _ExpandableConnectionPill(
                            expanded: _pillExpanded,
                            isConnected: isConnected,
                            isConnecting: isConnecting,
                            isExhausted: isExhausted,
                            statusLabel: isConnected
                                ? l10n.t(
                                    'متصل · ${activeServer?.countryFa ?? "آلمان"}',
                                    'Connected · ${activeServer?.countryEn ?? "Germany"}',
                                  )
                                : isConnecting
                                    ? l10n.t('در حال اتصال...', 'Connecting...')
                                    : isExhausted
                                        ? l10n.t('سهمیه روزانه تمام شد', 'Daily limit reached')
                                        : l10n.t('محافظت غیرفعال', 'Not protected'),
                            durationText: _formatDuration(_uptime),
                            protocolText: activeServer?.protocol.toUpperCase() ?? 'VLESS · REALITY',
                            sessionDataText:
                                '${((vpn.rxBytes + vpn.txBytes) / (1024 * 1024)).toStringAsFixed(1)} MB',
                            onToggle: () {
                              HapticFeedback.selectionClick();
                              setState(() => _pillExpanded = !_pillExpanded);
                            },
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      _LiquidOrbButton(
                        icon: Icons.search_rounded,
                        color: Colors.white,
                        onTap: () {
                          HapticFeedback.lightImpact();
                          context.go('/locations');
                        },
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),

          // 3. Lower Floating Liquid Glass Stack (sits strictly ABOVE Bottom Nav)
          Positioned(
            left: 16,
            right: 16,
            bottom: 92,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (!isPaidUnlimited) ...[
                  _LiquidGlassContainer(
                    color: isExhausted
                        ? (isDark ? const Color(0xD82B121B) : const Color(0xEEFFF3F5))
                        : glassBg,
                    borderColor: isExhausted
                        ? const Color(0x78FF5B79)
                        : glassBorder,
                    radius: 24,
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                    child: InkWell(
                      onTap: () => context.go('/account'),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Expanded(
                                child: Text(
                                  l10n.t('سهمیه روزانه رایگان', 'Free daily allowance'),
                                  style: TextStyle(
                                    fontSize: 12.5,
                                    fontWeight: FontWeight.w800,
                                    color: isExhausted && !isDark
                                        ? const Color(0xFF4C0D1B)
                                        : glassInk,
                                  ),
                                ),
                              ),
                              Text(
                                isTrialActive
                                    ? l10n.t('تست ۳ روزه · ۱ گیگ', '3-day trial · 1 GB')
                                    : l10n.t('رایگان همیشگی · ۱۰۰ مگ', 'Free · 100 MB'),
                                style: TextStyle(
                                  fontSize: 10.5,
                                  fontWeight: FontWeight.w700,
                                  color: isExhausted
                                      ? const Color(0xFFF43F5E)
                                      : const Color(0xFF2292FF),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 8),
                          ClipRRect(
                            borderRadius: BorderRadius.circular(6),
                            child: LinearProgressIndicator(
                              value: (usedMbToday / dailyLimitMb).clamp(0.04, 1.0),
                              minHeight: 6,
                              backgroundColor: isDark
                                  ? Colors.white.withValues(alpha: 0.12)
                                  : const Color(0xFFDCE6F5),
                              valueColor: AlwaysStoppedAnimation<Color>(
                                isExhausted
                                    ? const Color(0xFFF43F5E)
                                    : const Color(0xFF2292FF),
                              ),
                            ),
                          ),
                          const SizedBox(height: 7),
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Text(
                                '${usedMbToday.round()} MB / ${dailyLimitMb >= 1024 ? "1 GB" : "$dailyLimitMb MB"}',
                                style: TextStyle(fontSize: 10.5, color: glassMuted),
                              ),
                              Text(
                                l10n.t(
                                  'ریست ${_formatDailyResetCountdown()}',
                                  'Resets in ${_formatDailyResetCountdown()}',
                                ),
                                style: TextStyle(fontSize: 10.5, color: glassMuted),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 10),
                ],

                // Main Floating Connection Card
                _LiquidGlassContainer(
                  color: glassBg,
                  borderColor: glassBorder,
                  radius: 28,
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Row(
                        children: [
                          Container(
                            width: 44,
                            height: 44,
                            decoration: BoxDecoration(
                              borderRadius: BorderRadius.circular(16),
                              color: isConnected
                                  ? const Color(0x2E17C48B)
                                  : isConnecting
                                      ? const Color(0x2E38BDF8)
                                      : const Color(0x29FF4D6D),
                            ),
                            child: Icon(
                              isConnected
                                  ? Icons.verified_user_rounded
                                  : isConnecting
                                      ? Icons.sync_rounded
                                      : Icons.gpp_bad_rounded,
                              color: isConnected
                                  ? const Color(0xFF17C48B)
                                  : isConnecting
                                      ? const Color(0xFF38BDF8)
                                      : const Color(0xFFFF4D6D),
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  isConnected
                                      ? (activeServer != null
                                          ? '${activeServer.cityName(l10n.isFa)}، ${activeServer.countryName(l10n.isFa)}'
                                          : l10n.t('محافظت فعال است', 'Protected'))
                                      : isExhausted
                                          ? l10n.t('سهمیه رایگان امروز تمام شد', 'Daily allowance used')
                                          : l10n.t('شما محافظت نشده‌اید', 'You’re unprotected'),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(
                                    fontSize: 15.5,
                                    fontWeight: FontWeight.w800,
                                    color: glassInk,
                                  ),
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  isConnected
                                      ? l10n.t('ایمن و رمزگذاری‌شده', 'Encrypted & secured')
                                      : isExhausted
                                          ? l10n.t(
                                              'برای حجم نامحدود اشتراک انتخاب کنید',
                                              'Choose a plan for unlimited VPN',
                                            )
                                          : l10n.t(
                                              'آماده اتصال سریع به بهترین سرور خودکار',
                                              'Connect to VPN for instant online security',
                                            ),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(fontSize: 11.5, color: glassMuted),
                                ),
                              ],
                            ),
                          ),
                          IconButton(
                            onPressed: () {
                              HapticFeedback.lightImpact();
                              context.go('/locations');
                            },
                            icon: Icon(Icons.open_in_full_rounded, size: 18, color: glassMuted),
                          ),
                        ],
                      ),
                      const SizedBox(height: 14),
                      SizedBox(
                        width: double.infinity,
                        height: 48,
                        child: DecoratedBox(
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(24),
                            gradient: isConnected
                                ? null
                                : isExhausted
                                    ? const LinearGradient(
                                        colors: [Color(0xFFE11D48), Color(0xFFFB7185)],
                                      )
                                    : const LinearGradient(
                                        colors: [
                                          Color(0xFF1465F0),
                                          Color(0xFF1E88FF),
                                          Color(0xFF32AFFF),
                                        ],
                                      ),
                            color: isConnected
                                ? (isDark
                                    ? Colors.white.withValues(alpha: 0.12)
                                    : const Color(0xFFEFF4FC))
                                : null,
                          ),
                          child: ElevatedButton(
                            onPressed: () {
                              HapticFeedback.mediumImpact();
                              if (isExhausted && !isConnected) {
                                context.go('/account');
                              } else {
                                ref.read(vpnControllerProvider.notifier).toggleConnection();
                              }
                            },
                            style: ElevatedButton.styleFrom(
                              backgroundColor: Colors.transparent,
                              shadowColor: Colors.transparent,
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(24),
                              ),
                            ),
                            child: Text(
                              isExhausted && !isConnected
                                  ? l10n.t('انتخاب اشتراک نامحدود', 'Choose plan')
                                  : isConnected
                                      ? l10n.t('قطع اتصال', 'Disconnect')
                                      : isConnecting
                                          ? l10n.t('در حال اتصال...', 'Connecting...')
                                          : l10n.t('اتصال سریع', 'Quick connect'),
                              style: TextStyle(
                                fontSize: 14.5,
                                fontWeight: FontWeight.w700,
                                color: isConnected && !isDark
                                    ? const Color(0xFF0E1626)
                                    : Colors.white,
                              ),
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),

                if (recentCountries.isNotEmpty) ...[
                  const SizedBox(height: 10),
                  SizedBox(
                    height: 50,
                    child: ListView.separated(
                      scrollDirection: Axis.horizontal,
                      itemCount: recentCountries.length,
                      separatorBuilder: (_, __) => const SizedBox(width: 8),
                      itemBuilder: (context, idx) {
                        final srv = recentCountries[idx];
                        return _LiquidGlassContainer(
                          color: glassBg,
                          borderColor: glassBorder,
                          radius: 20,
                          padding: const EdgeInsets.symmetric(horizontal: 12),
                          child: InkWell(
                            onTap: () {
                              HapticFeedback.selectionClick();
                              ref
                                  .read(settingsProvider.notifier)
                                  .setConnectionMode(ConnectionMode.manual);
                              ref.read(serversProvider.notifier).selectServer(srv);
                              ref.read(vpnControllerProvider.notifier).connect();
                            },
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                CountryFlagWidget(
                                  countryCode: srv.countryCode,
                                  shape: FlagShape.circle,
                                  size: 26,
                                ),
                                const SizedBox(width: 8),
                                Column(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      srv.countryName(l10n.isFa),
                                      style: TextStyle(
                                        fontSize: 11.5,
                                        fontWeight: FontWeight.w700,
                                        color: glassInk,
                                      ),
                                    ),
                                    Text(
                                      srv.cityName(l10n.isFa),
                                      style: TextStyle(fontSize: 10, color: glassMuted),
                                    ),
                                  ],
                                ),
                              ],
                            ),
                          ),
                        );
                      },
                    ),
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _LiquidGlassContainer extends StatelessWidget {
  const _LiquidGlassContainer({
    required this.color,
    required this.borderColor,
    required this.radius,
    required this.padding,
    required this.child,
  });

  final Color color;
  final Color borderColor;
  final double radius;
  final EdgeInsetsGeometry padding;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(radius),
      child: BackdropFilter(
        filter: ImageFilter.blur(sigmaX: 22, sigmaY: 22),
        child: Container(
          padding: padding,
          decoration: BoxDecoration(
            color: color,
            borderRadius: BorderRadius.circular(radius),
            border: Border.all(color: borderColor),
          ),
          child: child,
        ),
      ),
    );
  }
}

class _LiquidOrbButton extends StatelessWidget {
  const _LiquidOrbButton({
    required this.icon,
    required this.color,
    required this.onTap,
  });

  final IconData icon;
  final Color color;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(20),
      child: ClipOval(
        child: BackdropFilter(
          filter: ImageFilter.blur(sigmaX: 18, sigmaY: 18),
          child: Container(
            width: 38,
            height: 38,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: const Color(0xBA101622),
              border: Border.all(color: Colors.white.withValues(alpha: 0.16)),
            ),
            child: Icon(icon, size: 18, color: color),
          ),
        ),
      ),
    );
  }
}

class _ExpandableConnectionPill extends StatelessWidget {
  const _ExpandableConnectionPill({
    required this.expanded,
    required this.isConnected,
    required this.isConnecting,
    required this.isExhausted,
    required this.statusLabel,
    required this.durationText,
    required this.protocolText,
    required this.sessionDataText,
    required this.onToggle,
  });

  final bool expanded;
  final bool isConnected;
  final bool isConnecting;
  final bool isExhausted;
  final String statusLabel;
  final String durationText;
  final String protocolText;
  final String sessionDataText;
  final VoidCallback onToggle;

  @override
  Widget build(BuildContext context) {
    final dotColor = isConnected
        ? const Color(0xFF2BE2A5)
        : isConnecting
            ? const Color(0xFF38BDF8)
            : const Color(0xFFFF5470);

    return AnimatedSize(
      duration: const Duration(milliseconds: 220),
      curve: Curves.easeOutCubic,
      child: ClipRRect(
        borderRadius: BorderRadius.circular(expanded ? 24 : 999),
        child: BackdropFilter(
          filter: ImageFilter.blur(sigmaX: 22, sigmaY: 22),
          child: Container(
            constraints: BoxConstraints(maxWidth: expanded ? 280 : 240),
            decoration: BoxDecoration(
              color: const Color(0xC8101622),
              borderRadius: BorderRadius.circular(expanded ? 24 : 999),
              border: Border.all(color: dotColor.withValues(alpha: 0.38)),
            ),
            child: InkWell(
              onTap: onToggle,
              child: Padding(
                padding: EdgeInsets.symmetric(
                  horizontal: 14,
                  vertical: expanded ? 12 : 8,
                ),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Container(
                          width: 8,
                          height: 8,
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            color: dotColor,
                          ),
                        ),
                        const SizedBox(width: 8),
                        Flexible(
                          child: Text(
                            statusLabel,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w700,
                              color: Colors.white,
                            ),
                          ),
                        ),
                        const SizedBox(width: 6),
                        Icon(
                          expanded
                              ? Icons.keyboard_arrow_up_rounded
                              : Icons.keyboard_arrow_down_rounded,
                          size: 16,
                          color: Colors.white70,
                        ),
                      ],
                    ),
                    if (expanded) ...[
                      const SizedBox(height: 10),
                      Divider(color: Colors.white.withValues(alpha: 0.1), height: 1),
                      const SizedBox(height: 10),
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text(protocolText,
                              style: const TextStyle(
                                  fontSize: 11, color: Color(0xFF66BCFF), fontWeight: FontWeight.w700)),
                          Text(durationText,
                              style: const TextStyle(
                                  fontSize: 11, color: Color(0xFF2BE2A5), fontWeight: FontWeight.w700)),
                          Text(sessionDataText,
                              style: const TextStyle(
                                  fontSize: 11, color: Colors.white70, fontWeight: FontWeight.w600)),
                        ],
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _MapBeaconPin extends StatelessWidget {
  const _MapBeaconPin({
    required this.isConnected,
    required this.isConnecting,
  });

  final bool isConnected;
  final bool isConnecting;

  @override
  Widget build(BuildContext context) {
    final coreColor = isConnected
        ? const Color(0xFF16C984)
        : (isConnecting ? const Color(0xFF64748B) : const Color(0xFFF44366));
    final haloColor = isConnected
        ? const Color(0x401ED78A)
        : (isConnecting ? const Color(0x3894A3B8) : const Color(0x4DFF5A78));

    return Container(
      width: 56,
      height: 56,
      decoration: BoxDecoration(shape: BoxShape.circle, color: haloColor),
      child: Center(
        child: Container(
          width: 22,
          height: 22,
          decoration: const BoxDecoration(
            shape: BoxShape.circle,
            color: Colors.white,
          ),
          child: Center(
            child: Container(
              width: 11,
              height: 11,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: coreColor,
              ),
            ),
          ),
        ),
      ),
    );
  }
}
