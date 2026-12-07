import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/l10n/app_localizations.dart';
import '../../core/models/models.dart';
import '../../core/providers/app_providers.dart';
import '../../core/theme/app_theme.dart';
import '../../shared/widgets/country_flag_widget.dart';
import '../../shared/widgets/glass_surface.dart';
import '../../shared/widgets/persia_ping_logo.dart';

/// Proton VPN-inspired Countries accordion directory:
/// - Larger rectangular real vector flags (never circles, never emojis, never Iran flag)
/// - ZERO ping on country rows; ping + signal bars live strictly on the expanded city/server rows
class LocationsScreen extends ConsumerStatefulWidget {
  const LocationsScreen({super.key});

  @override
  ConsumerState<LocationsScreen> createState() => _LocationsScreenState();
}

class _LocationsScreenState extends ConsumerState<LocationsScreen> {
  final TextEditingController _searchCtrl = TextEditingController();
  final Set<String> _expandedCodes = {'DE'};
  String _activeCategory = 'all';
  bool _favoritesOnly = false;
  bool _searchOpen = false;
  String _query = '';

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final serversState = ref.watch(serversProvider);
    final settings = ref.watch(settingsProvider);

    final visibleCategories =
        serversState.categories.where((c) => c.count > 0).toList();
    if (visibleCategories.isNotEmpty &&
        !visibleCategories.any((c) => c.slug == _activeCategory)) {
      _activeCategory = visibleCategories.first.slug;
    }

    final filtered = serversState.servers.where((server) {
      if (_activeCategory != 'all' &&
          !server.categories.contains(_activeCategory)) {
        return false;
      }
      if (_favoritesOnly && !serversState.favorites.contains(server.id)) {
        return false;
      }
      if (_query.isNotEmpty) {
        final q = _query.toLowerCase();
        final match = server.countryFa.toLowerCase().contains(q) ||
            server.countryEn.toLowerCase().contains(q) ||
            server.cityFa.toLowerCase().contains(q) ||
            server.cityEn.toLowerCase().contains(q);
        if (!match) return false;
      }
      return true;
    }).toList();

    // Group servers by countryCode so each country row expands to reveal its cities/nodes
    final Map<String, List<VpnServer>> grouped = {};
    for (final srv in filtered) {
      final key = srv.isIranGateway ? 'IR_GW' : srv.countryCode.toUpperCase();
      grouped.putIfAbsent(key, () => []).add(srv);
    }
    for (final list in grouped.values) {
      list.sort((a, b) => (a.pingMs ?? 9999).compareTo(b.pingMs ?? 9999));
    }

    final isAutoMode = settings.connectionMode == ConnectionMode.auto;

    return ColoredBox(
      color: isDark ? const Color(0xFF0E1117) : Colors.white,
      child: Column(
        children: [
          // ── PINNED DEEP-SAPPHIRE EARTH-HORIZON TOP HEADER (NON-SCROLLING) ──
          Container(
            decoration: const BoxDecoration(color: Color(0xFF0A1631)),
            child: Stack(
              children: [
                Positioned.fill(
                  child: Image.asset(
                    'assets/images/login_earth_horizon.jpg',
                    fit: BoxFit.cover,
                    opacity: const AlwaysStoppedAnimation(0.8),
                  ),
                ),
                Positioned.fill(
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      gradient: LinearGradient(
                        begin: Alignment.topCenter,
                        end: Alignment.bottomCenter,
                        colors: isDark
                            ? const [
                                Color(0x6B0A1020),
                                Color(0xC70C1426),
                                Color(0xFF0E1117),
                              ]
                            : const [
                                Color(0x61081B45),
                                Color(0xC70B2254),
                                Color(0xF009193E),
                              ],
                      ),
                    ),
                  ),
                ),
                SafeArea(
                  bottom: false,
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(20, 14, 20, 26),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            const PersiaPingLogo(size: 38, showWaveTile: true),
                            const SizedBox(width: 12),
                            Text(
                              l10n.t('لوکیشن‌ها', 'Locations'),
                              style: const TextStyle(
                                fontSize: 22,
                                fontWeight: FontWeight.w800,
                                letterSpacing: -0.3,
                                color: Colors.white,
                              ),
                            ),
                            const Spacer(),
                            IconButton(
                              tooltip: l10n.t('جستجو', 'Search'),
                              color: Colors.white,
                              style: IconButton.styleFrom(
                                backgroundColor: Colors.white.withValues(alpha: 0.14),
                                shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(14),
                                ),
                              ),
                              onPressed: () {
                                setState(() {
                                  _searchOpen = !_searchOpen;
                                  if (!_searchOpen) {
                                    _searchCtrl.clear();
                                    _query = '';
                                  }
                                });
                              },
                              icon: Icon(
                                _searchOpen
                                    ? Icons.close_rounded
                                    : Icons.search_rounded,
                                size: 20,
                              ),
                            ),
                            const SizedBox(width: 6),
                            IconButton(
                              tooltip: l10n.refreshPing,
                              color: Colors.white,
                              style: IconButton.styleFrom(
                                backgroundColor: Colors.white.withValues(alpha: 0.14),
                                shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(14),
                                ),
                              ),
                              onPressed: () => ref
                                  .read(serversProvider.notifier)
                                  .measurePingsIfStale(force: true),
                              icon: const Icon(
                                Icons.network_check_rounded,
                                size: 20,
                              ),
                            ),
                          ],
                        ),
                        if (_searchOpen) ...[
                          const SizedBox(height: 10),
                          TextField(
                            controller: _searchCtrl,
                            autofocus: true,
                            style: const TextStyle(color: Colors.white),
                            onChanged: (v) => setState(() => _query = v.trim()),
                            decoration: InputDecoration(
                              hintText: l10n.searchHint,
                              hintStyle: TextStyle(
                                color: Colors.white.withValues(alpha: 0.68),
                              ),
                              filled: true,
                              fillColor: Colors.white.withValues(alpha: 0.14),
                              prefixIcon: const Icon(
                                Icons.search_rounded,
                                color: Color(0xFF7DD3FC),
                              ),
                              border: OutlineInputBorder(
                                borderRadius: BorderRadius.circular(16),
                                borderSide: BorderSide(
                                  color: Colors.white.withValues(alpha: 0.22),
                                ),
                              ),
                            ),
                          ),
                        ],
                        const SizedBox(height: 12),
                        // Glassmorphic Category Filter Strip inside Pinned Horizon Header
                        SizedBox(
                          height: 38,
                          child: ListView(
                            scrollDirection: Axis.horizontal,
                            children: [
                              ...visibleCategories.map((cat) {
                                final selected = !_favoritesOnly &&
                                    cat.slug == _activeCategory;
                                return Padding(
                                  padding: const EdgeInsetsDirectional.only(
                                    end: 8,
                                  ),
                                  child: ChoiceChip(
                                    label: Text(
                                      cat.label(l10n.isFa),
                                      style: TextStyle(
                                        color: Colors.white,
                                        fontWeight: FontWeight.w700,
                                        fontSize: 12,
                                      ),
                                    ),
                                    selected: selected,
                                    selectedColor: const Color(0xFF1E78FF),
                                    backgroundColor:
                                        Colors.white.withValues(alpha: 0.12),
                                    side: BorderSide(
                                      color: Colors.white.withValues(alpha: 0.16),
                                    ),
                                    onSelected: (_) => setState(() {
                                      _favoritesOnly = false;
                                      _activeCategory = cat.slug;
                                    }),
                                    shape: RoundedRectangleBorder(
                                      borderRadius: BorderRadius.circular(14),
                                    ),
                                  ),
                                );
                              }),
                              ChoiceChip(
                                label: Text(
                                  l10n.t('محبوب', 'Saved'),
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontWeight: FontWeight.w700,
                                    fontSize: 12,
                                  ),
                                ),
                                selected: _favoritesOnly,
                                selectedColor: const Color(0xFF1E78FF),
                                backgroundColor:
                                    Colors.white.withValues(alpha: 0.12),
                                side: BorderSide(
                                  color: Colors.white.withValues(alpha: 0.16),
                                ),
                                onSelected: (v) =>
                                    setState(() => _favoritesOnly = v),
                                shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(14),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),

          // ── OVERLAPPING PORCELAIN / OBSIDIAN SCROLLABLE SHEET ──
          Expanded(
            child: Transform.translate(
              offset: const Offset(0, -14),
              child: Container(
                decoration: BoxDecoration(
                  color: isDark ? const Color(0xFF0E1117) : Colors.white,
                  borderRadius: const BorderRadius.vertical(
                    top: Radius.circular(30),
                  ),
                ),
                clipBehavior: Clip.antiAlias,
                child: RefreshIndicator(
                  onRefresh: () =>
                      ref.read(serversProvider.notifier).refresh(force: true),
                  child: ListView(
                    padding: const EdgeInsets.fromLTRB(20, 18, 20, 108),
                children: [
                  // Fastest Auto-Connect Banner
                  GlassCard(
                    radius: 22,
                    padding: const EdgeInsets.all(14),
                    tintColor: isDark
                        ? const Color(0x33166BFF)
                        : const Color(0xFFEBF6FF),
                    onTap: () {
                      ref
                          .read(settingsProvider.notifier)
                          .setConnectionMode(ConnectionMode.auto);
                      unawaited(
                        ref.read(vpnControllerProvider.notifier).connect(),
                      );
                      context.go('/home');
                    },
                    child: Row(
                      children: [
                        Container(
                          width: 40,
                          height: 40,
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(12),
                            gradient: const LinearGradient(
                              colors: [Color(0xFF1772FF), Color(0xFF52B5FF)],
                            ),
                          ),
                          child: const Icon(
                            Icons.bolt_rounded,
                            color: Colors.white,
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                l10n.t(
                                  'سریع‌ترین لوکیشن خودکار',
                                  'Fastest Auto Location',
                                ),
                                style: Theme.of(context)
                                    .textTheme
                                    .titleMedium
                                    ?.copyWith(fontWeight: FontWeight.w700),
                              ),
                              Text(
                                l10n.t(
                                  'انتخاب هوشمند کم‌ترین تأخیر',
                                  'Automatically picks the best route',
                                ),
                                style: Theme.of(context).textTheme.bodySmall,
                              ),
                            ],
                          ),
                        ),
                        if (isAutoMode)
                          const Icon(
                            Icons.check_circle_rounded,
                            color: Color(0xFF17C48B),
                          ),
                      ],
                    ),
                  ),

                  const SizedBox(height: 14),

                  if (serversState.isLoading && serversState.servers.isEmpty)
                    const Padding(
                      padding: EdgeInsets.symmetric(vertical: 48),
                      child: Center(child: CircularProgressIndicator()),
                    )
                  else if (grouped.isEmpty)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 48),
                      child: Center(child: Text(l10n.noServersFound)),
                    )
                  else
                    Column(
                      children: grouped.entries.map((entry) {
                        final code = entry.key;
                        final nodes = entry.value;
                        final lead = nodes.first;
                        final isExpanded =
                            _expandedCodes.contains(code) || _query.isNotEmpty;

                        return Padding(
                          padding: const EdgeInsets.only(bottom: 11),
                          child: Container(
                            decoration: BoxDecoration(
                              color: isDark
                                  ? const Color(0xFF131720)
                                  : Colors.white,
                              borderRadius: BorderRadius.circular(20),
                              border: Border.all(
                                color: isExpanded
                                    ? const Color(0xFF1772FF)
                                        .withValues(alpha: 0.35)
                                    : (isDark
                                        ? Colors.white.withValues(alpha: 0.08)
                                        : const Color(0xFFE4ECF7)),
                              ),
                            ),
                            clipBehavior: Clip.antiAlias,
                            child: Column(
                              children: [
                                // Clean Un-Zoomed 4:3 Framed Flag Country Row (ZERO Iran flag, ZERO ping)
                                InkWell(
                                  onTap: () {
                                    setState(() {
                                      if (_expandedCodes.contains(code)) {
                                        _expandedCodes.remove(code);
                                      } else {
                                        _expandedCodes.add(code);
                                      }
                                    });
                                  },
                                  child: Padding(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 14,
                                      vertical: 13,
                                    ),
                                    child: Row(
                                      children: [
                                        if (lead.isIranGateway)
                                          Container(
                                            width: 53,
                                            height: 40,
                                            decoration: BoxDecoration(
                                              borderRadius:
                                                  BorderRadius.circular(11),
                                              gradient: const LinearGradient(
                                                begin: Alignment.topLeft,
                                                end: Alignment.bottomRight,
                                                colors: [
                                                  Color(0xFF0A2566),
                                                  Color(0xFF1347B8),
                                                  Color(0xFF2B8CFF),
                                                ],
                                              ),
                                            ),
                                            child: const Icon(
                                              Icons.shield_outlined,
                                              color: Colors.white,
                                              size: 20,
                                            ),
                                          )
                                        else
                                          Container(
                                            decoration: BoxDecoration(
                                              borderRadius:
                                                  BorderRadius.circular(11),
                                              border: Border.all(
                                                color: isDark
                                                    ? Colors.white
                                                        .withValues(alpha: 0.14)
                                                    : const Color(0xFFDCE5F2),
                                              ),
                                            ),
                                            clipBehavior: Clip.antiAlias,
                                            child: CountryFlagWidget(
                                              countryCode: lead.countryCode,
                                              shape: FlagShape.rectangle,
                                              size: 40,
                                            ),
                                          ),
                                        const SizedBox(width: 13),
                                        Expanded(
                                          child: Column(
                                            crossAxisAlignment:
                                                CrossAxisAlignment.start,
                                            children: [
                                              Text(
                                                lead.isIranGateway
                                                    ? l10n.t(
                                                        'دروازه ایران',
                                                        'Iran Gateway',
                                                      )
                                                    : lead
                                                        .countryName(l10n.isFa),
                                                style: TextStyle(
                                                  fontSize: 15.5,
                                                  fontWeight: FontWeight.w700,
                                                  color: isDark
                                                      ? Colors.white
                                                      : const Color(0xFF0F172A),
                                                ),
                                              ),
                                              const SizedBox(height: 2),
                                              Text(
                                                lead.isIranGateway
                                                    ? l10n.t(
                                                        'ویژه ایرانیان خارج از کشور',
                                                        'For Iranians abroad',
                                                      )
                                                    : l10n.t(
                                                        '${nodes.length} سرور در دسترس',
                                                        '${nodes.length} servers available',
                                                      ),
                                                style: TextStyle(
                                                  fontSize: 11.5,
                                                  fontWeight: FontWeight.w500,
                                                  color: isDark
                                                      ? const Color(0xFF8F99AB)
                                                      : const Color(0xFF64748B),
                                                ),
                                              ),
                                            ],
                                          ),
                                        ),
                                        Container(
                                          width: 30,
                                          height: 30,
                                          decoration: BoxDecoration(
                                            shape: BoxShape.circle,
                                            color: isDark
                                                ? Colors.white
                                                    .withValues(alpha: 0.06)
                                                : const Color(0xFFF1F5FA),
                                          ),
                                          child: AnimatedRotation(
                                            turns: isExpanded ? 0.5 : 0.0,
                                            duration: const Duration(
                                              milliseconds: 200,
                                            ),
                                            child: Icon(
                                              Icons.keyboard_arrow_down_rounded,
                                              color: isDark
                                                  ? const Color(0xFF94A3B8)
                                                  : const Color(0xFF475569),
                                              size: 20,
                                            ),
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                          // Expanded Cities / Servers inside this Country (with Ping & 4-bar Signal!)
                          if (isExpanded)
                            Container(
                              color: isDark
                                  ? const Color(0xFF131720)
                                  : const Color(0xFFF8FAFD),
                            child: Column(
                              children: nodes.map((srv) {
                                final isFav = serversState.favorites.contains(srv.id);
                                final isSelected = !isAutoMode &&
                                    serversState.selectedServer?.id == srv.id;
                                return InkWell(
                                  onTap: () {
                                    ref
                                        .read(settingsProvider.notifier)
                                        .setConnectionMode(ConnectionMode.manual);
                                    unawaited(
                                      ref
                                          .read(vpnControllerProvider.notifier)
                                          .connect(explicitServer: srv),
                                    );
                                    context.go('/home');
                                  },
                                  child: Padding(
                                    padding: const EdgeInsetsDirectional.fromSTEB(
                                      28,
                                      10,
                                      12,
                                      10,
                                    ),
                                    child: Row(
                                      children: [
                                        Container(
                                          width: 8,
                                          height: 8,
                                          decoration: BoxDecoration(
                                            shape: BoxShape.circle,
                                            color: isSelected
                                                ? const Color(0xFF17C48B)
                                                : const Color(0xFFCBD5E1),
                                          ),
                                        ),
                                        const SizedBox(width: 10),
                                        Expanded(
                                          child: Text(
                                            srv.cityName(l10n.isFa),
                                            style: const TextStyle(
                                              fontSize: 13.5,
                                              fontWeight: FontWeight.w600,
                                            ),
                                          ),
                                        ),
                                        if (srv.pingMs != null) ...[
                                          _SignalBars(pingMs: srv.pingMs!),
                                          const SizedBox(width: 8),
                                          Text(
                                            '${srv.pingMs} ms',
                                            textDirection: TextDirection.ltr,
                                            style: TextStyle(
                                              fontSize: 12,
                                              fontWeight: FontWeight.w700,
                                              color: _pingColor(srv.pingMs!),
                                              fontFeatures: const [
                                                FontFeature.tabularFigures(),
                                              ],
                                            ),
                                          ),
                                        ],
                                        IconButton(
                                          onPressed: () => ref
                                              .read(serversProvider.notifier)
                                              .toggleFavorite(srv.id),
                                          icon: Icon(
                                            isFav
                                                ? Icons.star_rounded
                                                : Icons.star_border_rounded,
                                            color: isFav
                                                ? const Color(0xFFF5A623)
                                                : null,
                                            size: 20,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                );
                              }).toList(),
                            ),
                          ),
                        ],
                      ),
                    ),
                  );
                }).toList(),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
        ],
      ),
    );
  }

  Color _pingColor(int ms) {
    if (ms <= 60) return const Color(0xFF12A374);
    if (ms <= 140) return const Color(0xFF1772FF);
    return const Color(0xFFE59A1A);
  }
}

class _SignalBars extends StatelessWidget {
  const _SignalBars({required this.pingMs});
  final int pingMs;

  @override
  Widget build(BuildContext context) {
    final active = pingMs <= 45 ? 4 : (pingMs <= 90 ? 3 : (pingMs <= 160 ? 2 : 1));
    final color = pingMs <= 60
        ? const Color(0xFF17C48B)
        : (pingMs <= 140 ? const Color(0xFF2E9BFF) : const Color(0xFFE59A1A));
    const heights = [5.0, 8.0, 11.0, 14.0];

    return Row(
      crossAxisAlignment: CrossAxisAlignment.end,
      mainAxisSize: MainAxisSize.min,
      children: List.generate(4, (i) {
        return Container(
          width: 3,
          height: heights[i],
          margin: const EdgeInsets.symmetric(horizontal: 1),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(2),
            color: i < active ? color : Colors.grey.withValues(alpha: 0.25),
          ),
        );
      }),
    );
  }
}
