import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/config/app_config.dart';
import '../../core/l10n/app_localizations.dart';
import '../../core/providers/app_providers.dart';
import '../../core/theme/app_theme.dart';
import '../../shared/widgets/country_flag_widget.dart';
import '../../shared/widgets/persia_ping_logo.dart';

/// 4-slide frosted-blue glassmorphic onboarding focused on Persia Ping's core value:
/// 1. Welcome — New blue ribbon-"P" icon + Unlimited / Fair Price / Zero Drops badges
/// 2. Built for Iran's Disrupted Networks — Converging carrier hub diagram
/// 3. Unlimited Data & Many Global Locations — Circular flags (zero Iran flag) + benefits
/// 4. Fair Pricing, Security & Free Trial — Architectural browser->shield diagram
class OnboardingScreen extends ConsumerStatefulWidget {
  const OnboardingScreen({super.key});

  @override
  ConsumerState<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends ConsumerState<OnboardingScreen>
    with SingleTickerProviderStateMixin {
  final PageController _pageController = PageController();
  late final AnimationController _anim;
  Timer? _toggleTimer;
  bool _toggleOn = true;
  int _page = 0;

  @override
  void initState() {
    super.initState();
    _anim = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 2600),
    )..repeat();
    _toggleTimer = Timer.periodic(const Duration(milliseconds: 2400), (_) {
      if (mounted) setState(() => _toggleOn = !_toggleOn);
    });
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (MediaQuery.disableAnimationsOf(context)) {
      _anim.stop();
    } else if (!_anim.isAnimating) {
      _anim.repeat();
    }
  }

  @override
  void dispose() {
    _toggleTimer?.cancel();
    _pageController.dispose();
    _anim.dispose();
    super.dispose();
  }

  Future<void> _finishOnboarding() async {
    await ref.read(settingsProvider.notifier).completeOnboarding();
    if (!mounted) return;
    final auth = ref.read(authProvider);
    context.go(auth.status == AuthStatus.authenticated ? '/home' : '/login');
  }

  void _nextSlide() {
    if (_page < 3) {
      _pageController.nextPage(
        duration: const Duration(milliseconds: 340),
        curve: Curves.easeOutCubic,
      );
    } else {
      unawaited(_finishOnboarding());
    }
  }

  void _prevSlide() {
    if (_page > 0) {
      _pageController.previousPage(
        duration: const Duration(milliseconds: 300),
        curve: Curves.easeOutCubic,
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Scaffold(
      backgroundColor: isDark ? PersiaColors.darkBgBottom : const Color(0xFFFCFDFF),
      body: SafeArea(
        child: Column(
          children: [
            // Top bar: language switch + Skip
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 10),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  TextButton(
                    onPressed: () => ref
                        .read(settingsProvider.notifier)
                        .setLocale(l10n.isFa ? 'en' : 'fa'),
                    child: Text(l10n.isFa ? 'English' : 'فارسی'),
                  ),
                  TextButton(
                    onPressed: _finishOnboarding,
                    child: Text(
                      l10n.skip,
                      style: TextStyle(
                        color: isDark
                            ? PersiaColors.darkInkMuted
                            : const Color(0xFF7B8596),
                      ),
                    ),
                  ),
                ],
              ),
            ),

            Expanded(
              child: PageView(
                controller: _pageController,
                onPageChanged: (idx) => setState(() => _page = idx),
                children: [
                  // Slide 1: Welcome — New Ribbon-P Icon + Core Value Badges
                  _BenefitSlide(
                    line1: l10n.t('اینترنت آزاد و پایدار', 'Fast & Stable'),
                    line2Leading: l10n.t('با', 'With'),
                    line2Trailing: l10n.t('پرشیا پینگ', 'Persia Ping'),
                    subtitle: l10n.t(
                      'حجم نامحدود، قیمت منصفانه و اتصال بی‌دردسر در هر لحظه.',
                      'Unlimited traffic, fair pricing, and effortless access anytime.',
                    ),
                    toggleOn: _toggleOn,
                    diagram: _WelcomeBenefitDiagram(l10n: l10n),
                  ),

                  // Slide 2: Built for Iran's Disrupted Networks
                  _BenefitSlide(
                    line1: l10n.t('مخصوص اینترنت', 'Built for'),
                    line2Leading: l10n.t('پُراختلال', 'Disrupted'),
                    line2Trailing: l10n.t('ایران', 'Networks'),
                    subtitle: l10n.t(
                      'مسیرهای هوشمند و بهینه‌شده برای همراه اول، ایرانسل، رایتل و اینترنت خانگی.',
                      'Smart resilient routing tuned for mobile and home networks.',
                    ),
                    toggleOn: _toggleOn,
                    diagram: _IranNetworkDiagram(l10n: l10n),
                  ),

                  // Slide 3: Unlimited Data & Global Locations
                  _BenefitSlide(
                    line1: l10n.t('حجم نامحدود،', 'Unlimited Data,'),
                    line2Leading: l10n.t('لوکیشن‌های متنوع', 'Global Locations'),
                    line2Trailing: '',
                    subtitle: l10n.t(
                      'ده‌ها سرور پرسرعت اروپایی و آسیایی بدون سقف حجم و افت سرعت.',
                      'High-speed servers across Europe and Asia with zero data caps.',
                    ),
                    toggleOn: _toggleOn,
                    showToggle: false,
                    diagram: _GlobalLocationsDiagram(l10n: l10n),
                  ),

                  // Slide 4: Security, Fair Pricing & Free Trial
                  _BenefitSlide(
                    line1: l10n.t('قیمت مناسب،', 'Fair Pricing,'),
                    line2Leading: l10n.t('امنیت', 'Trusted'),
                    line2Trailing: l10n.t('واقعی', 'Security'),
                    subtitle: l10n.t(
                      'تست رایگان ۷ روزه قبل از خرید، به همراه پلن‌های ماهانه، سه‌ماهه و سالانه.',
                      'Start with a free 7-day trial, then choose Monthly, 3-Month, or Yearly.',
                    ),
                    toggleOn: _toggleOn,
                    diagram: _SecurityPricingDiagram(
                      l10n: l10n,
                      animation: _anim,
                      showNoLogs: AppConfig.showNoLogsClaim,
                    ),
                  ),
                ],
              ),
            ),

            // Page dots + bottom capsule bar
            Padding(
              padding: const EdgeInsets.fromLTRB(22, 8, 22, 22),
              child: Column(
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: List.generate(4, (i) {
                      final active = i == _page;
                      return AnimatedContainer(
                        duration: const Duration(milliseconds: 240),
                        margin: const EdgeInsets.symmetric(horizontal: 4),
                        width: active ? 24 : 7,
                        height: 7,
                        decoration: BoxDecoration(
                          borderRadius: BorderRadius.circular(8),
                          color: active
                              ? const Color(0xFF1F83FF)
                              : (isDark
                                  ? Colors.white.withValues(alpha: 0.24)
                                  : const Color(0xFFD5DCE6)),
                        ),
                      );
                    }),
                  ),
                  const SizedBox(height: 18),
                  Row(
                    children: [
                      Opacity(
                        opacity: _page == 0 ? 0.42 : 1.0,
                        child: InkWell(
                          onTap: _page == 0 ? null : _prevSlide,
                          borderRadius: BorderRadius.circular(26),
                          child: Container(
                            width: 52,
                            height: 52,
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              color: isDark ? const Color(0xFF122B5E) : Colors.white,
                              border: Border.all(
                                color: isDark
                                    ? Colors.lightBlueAccent.withValues(alpha: 0.24)
                                    : const Color(0xFFF1F5F9),
                              ),
                              boxShadow: [
                                BoxShadow(
                                  color: const Color(0xFF0E1B33)
                                      .withValues(alpha: isDark ? 0.30 : 0.06),
                                  blurRadius: 18,
                                  offset: const Offset(0, 6),
                                ),
                              ],
                            ),
                            child: Icon(
                              l10n.isFa
                                  ? Icons.arrow_forward_rounded
                                  : Icons.arrow_back_rounded,
                              size: 20,
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: InkWell(
                          onTap: _nextSlide,
                          borderRadius: BorderRadius.circular(28),
                          child: Container(
                            height: 52,
                            padding: const EdgeInsets.symmetric(horizontal: 6),
                            decoration: BoxDecoration(
                              borderRadius: BorderRadius.circular(28),
                              gradient: LinearGradient(
                                colors: isDark
                                    ? const [Color(0xFF1652C7), Color(0xFF2778E8)]
                                    : const [Color(0xFFD5EBFF), Color(0xFFE8F5FF), Color(0xFFD1EAFF)],
                              ),
                              boxShadow: [
                                BoxShadow(
                                  color: const Color(0xFF1F83FF)
                                      .withValues(alpha: isDark ? 0.34 : 0.22),
                                  blurRadius: 24,
                                  offset: const Offset(0, 10),
                                ),
                              ],
                            ),
                            child: Row(
                              children: [
                                Container(
                                  width: 40,
                                  height: 40,
                                  decoration: const BoxDecoration(
                                    shape: BoxShape.circle,
                                    color: Colors.white,
                                  ),
                                  child: const Icon(
                                    Icons.bolt_rounded,
                                    size: 20,
                                    color: Color(0xFF1F83FF),
                                  ),
                                ),
                                Expanded(
                                  child: Text(
                                    _page == 3 ? l10n.getStarted : l10n.next,
                                    textAlign: TextAlign.center,
                                    style: TextStyle(
                                      fontSize: 15,
                                      fontWeight: FontWeight.w700,
                                      color: isDark
                                          ? Colors.white
                                          : const Color(0xFF0E1626),
                                    ),
                                  ),
                                ),
                                SizedBox(
                                  width: 40,
                                  child: Icon(
                                    l10n.isFa
                                        ? Icons.keyboard_double_arrow_left_rounded
                                        : Icons.keyboard_double_arrow_right_rounded,
                                    size: 20,
                                    color: isDark
                                        ? Colors.white70
                                        : const Color(0xFF5A6B84),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _BenefitSlide extends StatelessWidget {
  const _BenefitSlide({
    required this.line1,
    required this.line2Leading,
    required this.line2Trailing,
    required this.subtitle,
    required this.toggleOn,
    required this.diagram,
    this.showToggle = true,
  });

  final String line1;
  final String line2Leading;
  final String line2Trailing;
  final String subtitle;
  final bool toggleOn;
  final bool showToggle;
  final Widget diagram;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final mutedHeading =
        isDark ? PersiaColors.darkInkMuted : const Color(0xFF9EAAC0);

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 24),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Text(
            line1,
            textAlign: TextAlign.center,
            style: Theme.of(context).textTheme.displaySmall?.copyWith(
                  fontSize: 28,
                  fontWeight: FontWeight.w700,
                  height: 1.18,
                ),
          ),
          const SizedBox(height: 3),
          Wrap(
            alignment: WrapAlignment.center,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text(
                line2Leading,
                style: Theme.of(context).textTheme.displaySmall?.copyWith(
                      fontSize: 28,
                      fontWeight: FontWeight.w700,
                      color: mutedHeading,
                    ),
              ),
              if (showToggle)
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 6),
                  child: Container(
                    width: 44,
                    height: 24,
                    padding: const EdgeInsets.all(2),
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(14),
                      color: isDark
                          ? Colors.lightBlueAccent.withValues(alpha: 0.22)
                          : const Color(0xFFE6F1FC),
                      border: Border.all(
                        color: isDark
                            ? Colors.lightBlueAccent.withValues(alpha: 0.35)
                            : const Color(0xFFCFE6FF),
                      ),
                    ),
                    child: AnimatedAlign(
                      duration: const Duration(milliseconds: 350),
                      curve: Curves.easeOutBack,
                      alignment: toggleOn
                          ? Alignment.centerRight
                          : Alignment.centerLeft,
                      child: Container(
                        width: 18,
                        height: 18,
                        decoration: const BoxDecoration(
                          shape: BoxShape.circle,
                          gradient: LinearGradient(
                            colors: [Color(0xFF55B9FF), Color(0xFF1F83FF)],
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              if (line2Trailing.isNotEmpty)
                Text(
                  line2Trailing,
                  style: Theme.of(context).textTheme.displaySmall?.copyWith(
                        fontSize: 28,
                        fontWeight: FontWeight.w700,
                        color: mutedHeading,
                      ),
                ),
            ],
          ),
          const SizedBox(height: 8),
          Text(
            subtitle,
            textAlign: TextAlign.center,
            style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                  color: isDark
                      ? PersiaColors.darkInkMuted
                      : const Color(0xFF6B768A),
                ),
          ),
          const SizedBox(height: 22),
          diagram,
        ],
      ),
    );
  }
}

class _WelcomeBenefitDiagram extends StatelessWidget {
  const _WelcomeBenefitDiagram({required this.l10n});

  final AppLocalizations l10n;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Container(
      width: 300,
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(30),
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: isDark
              ? const [Color(0xFF10285C), Color(0xFF0A1B40)]
              : const [Color(0xFFF3F9FF), Color(0xFFFFFFFF)],
        ),
        border: Border.all(
          color: isDark
              ? Colors.lightBlueAccent.withValues(alpha: 0.22)
              : const Color(0xFFE5F1FF),
        ),
        boxShadow: [
          BoxShadow(
            color: const Color(0xFF1F83FF).withValues(alpha: isDark ? 0.20 : 0.10),
            blurRadius: 28,
            offset: const Offset(0, 12),
          ),
        ],
      ),
      child: Column(
        children: [
          const PersiaPingLogo(size: 86, showWaveTile: true),
          const SizedBox(height: 16),
          Row(
            children: [
              Expanded(
                child: _BenefitMiniCard(
                  icon: Icons.all_inclusive_rounded,
                  label: l10n.t('حجم نامحدود', 'Unlimited'),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _BenefitMiniCard(
                  icon: Icons.sell_rounded,
                  label: l10n.t('قیمت مناسب', 'Fair Price'),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _BenefitMiniCard(
                  icon: Icons.wifi_tethering_rounded,
                  label: l10n.t('بدون قطعی', 'Stable'),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _IranNetworkDiagram extends StatelessWidget {
  const _IranNetworkDiagram({required this.l10n});

  final AppLocalizations l10n;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final carriers = [
      l10n.t('همراه اول', 'MCI'),
      l10n.t('ایرانسل', 'Irancell'),
      l10n.t('رایتل', 'Rightel'),
      l10n.t('خانگی', 'Wi-Fi'),
    ];
    return Container(
      width: 300,
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(30),
        color: isDark ? const Color(0xFF0F2450) : Colors.white,
        border: Border.all(
          color: isDark
              ? Colors.lightBlueAccent.withValues(alpha: 0.22)
              : const Color(0xFFEAF2FC),
        ),
        boxShadow: [
          BoxShadow(
            color: const Color(0xFF0E1B33).withValues(alpha: isDark ? 0.28 : 0.06),
            blurRadius: 26,
            offset: const Offset(0, 12),
          ),
        ],
      ),
      child: Column(
        children: [
          Wrap(
            alignment: WrapAlignment.center,
            spacing: 8,
            runSpacing: 8,
            children: carriers
                .map(
                  (c) => Container(
                    padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 6),
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(14),
                      color: isDark
                          ? Colors.white.withValues(alpha: 0.08)
                          : const Color(0xFFF1F7FF),
                      border: Border.all(
                        color: isDark
                            ? Colors.lightBlueAccent.withValues(alpha: 0.20)
                            : const Color(0xFFDCEBFF),
                      ),
                    ),
                    child: Text(
                      c,
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(
                            fontWeight: FontWeight.w700,
                          ),
                    ),
                  ),
                )
                .toList(),
          ),
          const SizedBox(height: 16),
          const GlassBlueIcon(
            icon: Icons.radar_rounded,
            size: 60,
          ),
          const SizedBox(height: 14),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(18),
              color: const Color(0xFF17C48B).withValues(alpha: isDark ? 0.20 : 0.12),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(Icons.check_circle_rounded, size: 16, color: Color(0xFF17C48B)),
                const SizedBox(width: 6),
                Text(
                  l10n.t('مسیریابی هوشمند ضد اختلال', 'Smart Anti-Disruption Routing'),
                  style: Theme.of(context).textTheme.bodySmall?.copyWith(
                        fontWeight: FontWeight.w700,
                        color: isDark ? const Color(0xFF6EE7B7) : const Color(0xFF0E9F6E),
                      ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _GlobalLocationsDiagram extends StatelessWidget {
  const _GlobalLocationsDiagram({required this.l10n});

  final AppLocalizations l10n;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    // Never include Iran flag anywhere (Hard Rule §0 / §5), zero emojis.
    final countries = [
      (code: 'DE', fa: 'آلمان', en: 'Germany'),
      (code: 'SE', fa: 'سوئد', en: 'Sweden'),
      (code: 'NL', fa: 'هلند', en: 'Netherlands'),
      (code: 'GB', fa: 'انگلستان', en: 'UK'),
      (code: 'US', fa: 'آمریکا', en: 'USA'),
      (code: 'CH', fa: 'سوئیس', en: 'Switzerland'),
    ];
    return Column(
      children: [
        Container(
          width: 306,
          height: 132,
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(24),
            border: Border.all(
              color: isDark
                  ? Colors.lightBlueAccent.withValues(alpha: 0.22)
                  : const Color(0xFFE6EFFA),
            ),
          ),
          clipBehavior: Clip.antiAlias,
          child: Stack(
            fit: StackFit.expand,
            children: [
              Image.asset(
                'assets/images/onboarding_global_prism.jpg',
                fit: BoxFit.cover,
              ),
              const DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [Colors.transparent, Color(0xB8081530)],
                  ),
                ),
              ),
              Positioned(
                left: 16,
                right: 16,
                bottom: 12,
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      l10n.t('۱۲+ کشور · ۲۵+ لوکیشن فعال', '12+ Countries · 25+ Nodes'),
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    Text(
                      l10n.t('ترافیک نامحدود', 'Unlimited'),
                      style: const TextStyle(
                        color: Color(0xFFBAE6FD),
                        fontSize: 11,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        SizedBox(
          width: 306,
          child: GridView.count(
            crossAxisCount: 3,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            mainAxisSpacing: 8,
            crossAxisSpacing: 8,
            childAspectRatio: 2.45,
            children: countries.map((c) {
              return Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
                decoration: BoxDecoration(
                  color: isDark ? const Color(0xFF0E224C) : Colors.white,
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(
                    color: isDark
                        ? Colors.lightBlueAccent.withValues(alpha: 0.16)
                        : const Color(0xFFE8EFF9),
                  ),
                ),
                child: Row(
                  children: [
                    CountryFlagWidget(
                      countryCode: c.code,
                      shape: FlagShape.rectangle,
                      size: 16,
                    ),
                    const SizedBox(width: 6),
                    Expanded(
                      child: Text(
                        l10n.isFa ? c.fa : c.en,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                  ],
                ),
              );
            }).toList(),
          ),
        ),
      ],
    );
  }
}

class _SecurityPricingDiagram extends StatelessWidget {
  const _SecurityPricingDiagram({
    required this.l10n,
    required this.animation,
    required this.showNoLogs,
  });

  final AppLocalizations l10n;
  final Animation<double> animation;
  final bool showNoLogs;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Column(
      children: [
        Container(
          width: 300,
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(28),
            color: isDark ? const Color(0xFF0F2450) : Colors.white,
            border: Border.all(
              color: isDark
                  ? Colors.lightBlueAccent.withValues(alpha: 0.22)
                  : const Color(0xFFEAF2FC),
            ),
            boxShadow: [
              BoxShadow(
                color: const Color(0xFF0E1B33).withValues(alpha: 0.06),
                blurRadius: 24,
                offset: const Offset(0, 10),
              ),
            ],
          ),
          child: Row(
            children: [
              const GlassBlueIcon(
                icon: Icons.verified_user_rounded,
                size: 52,
                accentStart: Color(0xFF10B981),
                accentEnd: Color(0xFF34D399),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      l10n.t('۷ روز اشتراک رایگان', '7-Day Free Trial'),
                      style: Theme.of(context).textTheme.titleMedium?.copyWith(
                            fontWeight: FontWeight.w700,
                          ),
                    ),
                    const SizedBox(height: 3),
                    Text(
                      l10n.t(
                        'پلن‌های اقتصادی ماهانه، سه‌ماهه و سالانه',
                        'Affordable Monthly, 3-Month & Yearly plans',
                      ),
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),
        Wrap(
          alignment: WrapAlignment.center,
          spacing: 8,
          runSpacing: 8,
          children: [
            _DiagramPill(
              icon: Icons.vpn_key_rounded,
              label: l10n.chipEncrypted,
              iconColor: const Color(0xFF1F83FF),
            ),
            _DiagramPill(
              icon: Icons.gpp_good_rounded,
              label: l10n.chipKillSwitch,
              iconColor: const Color(0xFF6366F1),
            ),
            if (showNoLogs)
              _DiagramPill(
                icon: Icons.visibility_off_outlined,
                label: l10n.chipNoActivityLogs,
                iconColor: const Color(0xFF17C48B),
              ),
          ],
        ),
      ],
    );
  }
}

class _BenefitMiniCard extends StatelessWidget {
  const _BenefitMiniCard({
    required this.icon,
    required this.label,
  });

  final IconData icon;
  final String label;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 10),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(18),
        color: isDark ? Colors.white.withValues(alpha: 0.06) : Colors.white,
        border: Border.all(
          color: isDark
              ? Colors.lightBlueAccent.withValues(alpha: 0.18)
              : const Color(0xFFE6F0FC),
        ),
      ),
      child: Column(
        children: [
          GlassBlueIcon(icon: icon, size: 34),
          const SizedBox(height: 6),
          Text(
            label,
            textAlign: TextAlign.center,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: Theme.of(context).textTheme.bodySmall?.copyWith(
                  fontSize: 11,
                  fontWeight: FontWeight.w700,
                ),
          ),
        ],
      ),
    );
  }
}

class _DiagramPill extends StatelessWidget {
  const _DiagramPill({
    required this.icon,
    required this.label,
    required this.iconColor,
  });

  final IconData icon;
  final String label;
  final Color iconColor;

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
      decoration: BoxDecoration(
        color: isDark ? const Color(0xFF122B5E) : Colors.white,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(
          color: isDark
              ? Colors.lightBlueAccent.withValues(alpha: 0.24)
              : const Color(0xFFF1F5F9),
        ),
        boxShadow: [
          BoxShadow(
            color: const Color(0xFF0E1B33).withValues(alpha: 0.05),
            blurRadius: 14,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 15, color: iconColor),
          const SizedBox(width: 6),
          Text(
            label,
            style: Theme.of(context).textTheme.bodySmall?.copyWith(
                  fontWeight: FontWeight.w700,
                ),
          ),
        ],
      ),
    );
  }
}
