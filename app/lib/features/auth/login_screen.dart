import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/config/app_config.dart';
import '../../core/l10n/app_localizations.dart';
import '../../core/providers/app_providers.dart';
import '../../core/theme/app_theme.dart';
import '../../shared/widgets/flowing_waves_background.dart';
import '../../shared/widgets/persia_ping_logo.dart';

/// Passwordless Login screen:
/// - Step 1 (Welcome): Reference-1 Proton-inspired 3D Earth horizon hero with
///   perched Persia Ping ribbon-P icon, verified privacy pill, welcome title,
///   stacked Google + Email actions, and polite auto-account note.
/// - Step 2 (Email): Clean email input sheet for passwordless OTP.
/// - Step 3 (OTP): Radiant blue flowing waves top + curved "Check your email" OTP sheet.
/// Enables Android FLAG_SECURE while mounted so OTP codes cannot be captured.
class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final TextEditingController _emailCtrl = TextEditingController();
  final TextEditingController _codeCtrl = TextEditingController();
  Timer? _resendTimer;
  int _resendSeconds = 0;
  bool _showEmailStep = false;

  @override
  void initState() {
    super.initState();
    unawaited(ref.read(securityChannelProvider).setFlagSecure(true));
  }

  @override
  void dispose() {
    unawaited(ref.read(securityChannelProvider).setFlagSecure(false));
    _resendTimer?.cancel();
    _emailCtrl.dispose();
    _codeCtrl.dispose();
    super.dispose();
  }

  void _startResendCooldown() {
    _resendTimer?.cancel();
    setState(() => _resendSeconds = 60);
    _resendTimer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (!mounted) {
        timer.cancel();
        return;
      }
      if (_resendSeconds <= 1) {
        timer.cancel();
        setState(() => _resendSeconds = 0);
      } else {
        setState(() => _resendSeconds -= 1);
      }
    });
  }

  Future<void> _handleGoogle() async {
    final ok = await ref.read(authProvider.notifier).signInWithGoogle();
    if (ok && mounted) {
      context.go('/home');
    }
  }

  Future<void> _handleRequestCode() async {
    final email = _emailCtrl.text.trim();
    if (!email.contains('@') || !email.contains('.')) return;
    final ok = await ref.read(authProvider.notifier).requestEmailOtp(email);
    if (ok) {
      _startResendCooldown();
    }
  }

  Future<void> _handleVerifyCode() async {
    final code = _codeCtrl.text.trim();
    if (code.length < 6) return;
    final ok = await ref.read(authProvider.notifier).verifyEmailOtp(code);
    if (ok && mounted) {
      context.go('/home');
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final auth = ref.watch(authProvider);
    final isOtpStep = auth.pendingEmail != null;

    return Scaffold(
      backgroundColor: isDark ? const Color(0xFF071636) : Colors.white,
      body: isOtpStep
          ? _buildOtpView(context, l10n, isDark, auth)
          : _showEmailStep
              ? _buildEmailSheetView(context, l10n, isDark, auth)
              : _buildWelcomeView(context, l10n, isDark, auth),
    );
  }

  Widget _buildWelcomeView(
    BuildContext context,
    AppLocalizations l10n,
    bool isDark,
    AuthState auth,
  ) {
    return Container(
      decoration: const BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [Color(0xFF071C3A), Color(0xFF0A1426), Color(0xFF0B111E)],
        ),
      ),
      child: Column(
        children: [
          // Top 3D Earth horizon hero with glowing arc + perched Persia Ping icon
          SizedBox(
            height: 310,
            width: double.infinity,
            child: Stack(
              fit: StackFit.expand,
              children: [
                Image.asset(
                  'assets/images/login_earth_horizon.jpg',
                  fit: BoxFit.cover,
                  alignment: Alignment.topCenter,
                ),
                const DecoratedBox(
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.topCenter,
                      end: Alignment.bottomCenter,
                      stops: [0.0, 0.55, 1.0],
                      colors: [
                        Color(0x40071C3A),
                        Color(0x100A1426),
                        Color(0xFF0A1426),
                      ],
                    ),
                  ),
                ),
                SafeArea(
                  bottom: false,
                  child: Align(
                    alignment: Alignment.topRight,
                    child: Padding(
                      padding: const EdgeInsets.only(top: 6, right: 12),
                      child: TextButton(
                        onPressed: () => ref
                            .read(settingsProvider.notifier)
                            .setLocale(l10n.isFa ? 'en' : 'fa'),
                        style: TextButton.styleFrom(
                          foregroundColor: Colors.white,
                          backgroundColor: Colors.white.withValues(alpha: 0.14),
                          padding: const EdgeInsets.symmetric(
                            horizontal: 12,
                            vertical: 4,
                          ),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(14),
                          ),
                        ),
                        child: Text(
                          l10n.isFa ? 'EN' : 'فا',
                          style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
                // Perched Persia Ping ribbon-P app tile at the Earth apex
                Positioned(
                  top: 62,
                  left: 0,
                  right: 0,
                  child: Center(
                    child: Container(
                      width: 68,
                      height: 68,
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(20),
                        boxShadow: [
                          BoxShadow(
                            color: const Color(0xFF288CFF).withValues(alpha: 0.45),
                            blurRadius: 28,
                            offset: const Offset(0, 10),
                          ),
                        ],
                      ),
                      child: const PersiaPingLogo(size: 68, showWaveTile: true),
                    ),
                  ),
                ),
              ],
            ),
          ),

          // Lower welcome content (Proton Ref-1 structure in Persia Ping blue)
          Expanded(
            child: SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(24, 6, 24, 24),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Center(
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 14,
                        vertical: 8,
                      ),
                      decoration: BoxDecoration(
                        color: Colors.white.withValues(alpha: 0.08),
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(
                          color: Colors.white.withValues(alpha: 0.12),
                        ),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const Icon(
                            Icons.verified_user_rounded,
                            size: 16,
                            color: Color(0xFF4ADE80),
                          ),
                          const SizedBox(width: 8),
                          Text(
                            AppConfig.showNoLogsClaim
                                ? l10n.t(
                                    'اتصال رمزنگاری‌شده بدون ثبت فعالیت',
                                    'Verified zero-logs encrypted VPN',
                                  )
                                : l10n.t(
                                    'اتصال رمزنگاری‌شده و خصوصی',
                                    'Private encrypted VPN connection',
                                  ),
                            style: const TextStyle(
                              color: Color(0xFFE2E8F0),
                              fontSize: 12.5,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 22),
                  Text(
                    l10n.t(
                      'به Persia Ping خوش آمدید',
                      'Welcome to Persia Ping',
                    ),
                    textAlign: TextAlign.center,
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 24,
                      fontWeight: FontWeight.w800,
                      letterSpacing: -0.3,
                    ),
                  ),
                  const SizedBox(height: 10),
                  Text(
                    l10n.t(
                      'با سرعت بالا، حریم خصوصی کامل و پایداری واقعی در شبکه‌های ایران به اینترنت آزاد متصل شوید.',
                      'Browse privately, bypass restrictions, and stay connected with high-speed global servers.',
                    ),
                    textAlign: TextAlign.center,
                    style: const TextStyle(
                      color: Color(0xFF94A3B8),
                      fontSize: 13.5,
                      height: 1.65,
                    ),
                  ),
                  const SizedBox(height: 28),
                  SizedBox(
                    height: 52,
                    child: FilledButton.icon(
                      onPressed: auth.isBusy ? null : _handleGoogle,
                      icon: const Icon(Icons.g_mobiledata_rounded, size: 28),
                      label: Text(
                        l10n.continueWithGoogle,
                        style: const TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      style: FilledButton.styleFrom(
                        backgroundColor: const Color(0xFF1772FF),
                        foregroundColor: Colors.white,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(16),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  SizedBox(
                    height: 52,
                    child: OutlinedButton.icon(
                      onPressed: auth.isBusy
                          ? null
                          : () => setState(() => _showEmailStep = true),
                      icon: const Icon(Icons.mail_outline_rounded, size: 19),
                      label: Text(
                        l10n.t('ورود با ایمیل', 'Sign in with Email'),
                        style: const TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      style: OutlinedButton.styleFrom(
                        foregroundColor: Colors.white,
                        backgroundColor: Colors.white.withValues(alpha: 0.08),
                        side: BorderSide(
                          color: Colors.white.withValues(alpha: 0.14),
                        ),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(16),
                        ),
                      ),
                    ),
                  ),
                  if (auth.errorMessage != null) ...[
                    const SizedBox(height: 12),
                    Text(
                      l10n.t(
                        'ورود ناموفق بود. لطفاً دوباره تلاش کنید.',
                        'Sign in failed. Please try again.',
                      ),
                      textAlign: TextAlign.center,
                      style: const TextStyle(
                        color: Color(0xFFF87171),
                        fontSize: 13,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ],
                  const SizedBox(height: 22),
                  Text(
                    l10n.t(
                      'در صورتی که هنوز حساب کاربری ندارید، با اولین ورود به‌صورت خودکار برای شما ایجاد می‌شود.',
                      'Don’t have an account yet? One will be created automatically on your first sign-in.',
                    ),
                    textAlign: TextAlign.center,
                    style: const TextStyle(
                      color: Color(0xFF64748B),
                      fontSize: 11.5,
                      height: 1.65,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildEmailSheetView(
    BuildContext context,
    AppLocalizations l10n,
    bool isDark,
    AuthState auth,
  ) {
    return Column(
      children: [
        SizedBox(
          height: 210,
          width: double.infinity,
          child: Stack(
            fit: StackFit.expand,
            children: [
              Image.asset(
                'assets/images/login_earth_horizon.jpg',
                fit: BoxFit.cover,
                alignment: Alignment.topCenter,
              ),
              const DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [Color(0x50071C3A), Color(0xE00A1426)],
                  ),
                ),
              ),
              SafeArea(
                bottom: false,
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      IconButton.filledTonal(
                        onPressed: () => setState(() => _showEmailStep = false),
                        style: IconButton.styleFrom(
                          backgroundColor: Colors.white.withValues(alpha: 0.16),
                          foregroundColor: Colors.white,
                        ),
                        icon: const Icon(Icons.arrow_back_ios_new_rounded, size: 17),
                      ),
                      const Spacer(),
                      const Center(
                        child: Directionality(
                          textDirection: TextDirection.ltr,
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              PersiaPingLogo(size: 38, showWaveTile: true),
                              SizedBox(width: 10),
                              Text(
                                'Persia Ping',
                                style: TextStyle(
                                  color: Colors.white,
                                  fontSize: 20,
                                  fontWeight: FontWeight.w700,
                                  letterSpacing: -0.3,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(height: 18),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
        Expanded(
          child: Container(
            width: double.infinity,
            decoration: BoxDecoration(
              color: isDark ? const Color(0xFF091B42) : Colors.white,
              borderRadius: const BorderRadius.vertical(top: Radius.circular(32)),
            ),
            child: SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(24, 28, 24, 24),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    l10n.t('ورود با ایمیل', 'Sign in with Email'),
                    textAlign: TextAlign.center,
                    style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                          fontWeight: FontWeight.w700,
                        ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    l10n.t(
                      'نشانی ایمیل خود را وارد کنید تا کد تأیید ۶ رقمی ارسال شود.',
                      'Enter your email address to receive a 6-digit verification code.',
                    ),
                    textAlign: TextAlign.center,
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                  const SizedBox(height: 22),
                  TextField(
                    controller: _emailCtrl,
                    keyboardType: TextInputType.emailAddress,
                    autofillHints: const [AutofillHints.email],
                    textDirection: TextDirection.ltr,
                    decoration: InputDecoration(
                      hintText: l10n.emailHint,
                      prefixIcon: const Icon(Icons.mail_outline_rounded),
                    ),
                  ),
                  const SizedBox(height: 16),
                  SizedBox(
                    height: 52,
                    child: FilledButton(
                      onPressed: auth.isBusy ? null : _handleRequestCode,
                      style: FilledButton.styleFrom(
                        backgroundColor: const Color(0xFF1772FF),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(18),
                        ),
                      ),
                      child: auth.isBusy
                          ? const SizedBox(
                              width: 20,
                              height: 20,
                              child: CircularProgressIndicator(
                                strokeWidth: 2,
                                color: Colors.white,
                              ),
                            )
                          : Text(
                              l10n.t('دریافت کد تأیید', 'Send verification code'),
                              style: const TextStyle(
                                fontSize: 15,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                    ),
                  ),
                  if (auth.errorMessage != null) ...[
                    const SizedBox(height: 12),
                    Text(
                      l10n.t(
                        'ورود ناموفق بود. لطفاً دوباره تلاش کنید.',
                        'Sign in failed. Please try again.',
                      ),
                      textAlign: TextAlign.center,
                      style: const TextStyle(
                        color: PersiaColors.danger,
                        fontSize: 13,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ],
                  const SizedBox(height: 24),
                  Text(
                    l10n.t(
                      'در صورتی که هنوز حساب کاربری ندارید، با اولین ورود به‌صورت خودکار برای شما ایجاد می‌شود.',
                      'Don’t have an account yet? One will be created automatically on your first sign-in.',
                    ),
                    textAlign: TextAlign.center,
                    style: Theme.of(context).textTheme.bodySmall?.copyWith(
                          height: 1.6,
                        ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildOtpView(
    BuildContext context,
    AppLocalizations l10n,
    bool isDark,
    AuthState auth,
  ) {
    return Column(
      children: [
        // Radiant blue flowing wave mesh top half
        SizedBox(
          height: 260,
          width: double.infinity,
          child: FlowingWavesBackground(
            child: SafeArea(
              bottom: false,
              child: Align(
                alignment: Alignment.topLeft,
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: IconButton.filledTonal(
                    onPressed: () {
                      _codeCtrl.clear();
                      ref.read(authProvider.notifier).clearPendingEmail();
                    },
                    icon: const Icon(Icons.arrow_back_ios_new_rounded, size: 18),
                  ),
                ),
              ),
            ),
          ),
        ),

        // Curved bottom sheet ("Check your email")
        Expanded(
          child: Transform.translate(
            offset: const Offset(0, -34),
            child: Container(
              width: double.infinity,
              decoration: BoxDecoration(
                color: isDark ? const Color(0xFF091838) : Colors.white,
                borderRadius: const BorderRadius.vertical(top: Radius.circular(36)),
              ),
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(24, 14, 24, 24),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Center(
                      child: Container(
                        width: 40,
                        height: 4,
                        decoration: BoxDecoration(
                          color: isDark ? Colors.white24 : Colors.black12,
                          borderRadius: BorderRadius.circular(4),
                        ),
                      ),
                    ),
                    const SizedBox(height: 20),
                    const Center(
                      child: GlassBlueIcon(
                        icon: Icons.mark_email_read_rounded,
                        size: 54,
                      ),
                    ),
                    const SizedBox(height: 16),
                    Text(
                      l10n.t('ایمیل خود را بررسی کنید', 'Check your email'),
                      textAlign: TextAlign.center,
                      style: Theme.of(context).textTheme.titleLarge?.copyWith(
                            fontSize: 22,
                            fontWeight: FontWeight.w700,
                          ),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      l10n.t(
                        'کد ۶ رقمی به نشانی زیر ارسال شد:',
                        'We sent a 6-digit verification code to:',
                      ),
                      textAlign: TextAlign.center,
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                    const SizedBox(height: 6),
                    Center(
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
                        decoration: BoxDecoration(
                          color: const Color(0xFFEDF6FF),
                          borderRadius: BorderRadius.circular(16),
                        ),
                        child: Text(
                          auth.pendingEmail ?? '',
                          textDirection: TextDirection.ltr,
                          style: const TextStyle(
                            fontSize: 12.5,
                            fontWeight: FontWeight.w700,
                            color: Color(0xFF1465F0),
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(height: 22),
                    TextField(
                      controller: _codeCtrl,
                      keyboardType: TextInputType.number,
                      maxLength: 6,
                      textAlign: TextAlign.center,
                      textDirection: TextDirection.ltr,
                      style: const TextStyle(
                        fontSize: 24,
                        fontWeight: FontWeight.w700,
                        letterSpacing: 10,
                      ),
                      decoration: const InputDecoration(
                        counterText: '',
                        hintText: '••••••',
                      ),
                    ),
                    const SizedBox(height: 18),
                    SizedBox(
                      height: 52,
                      child: FilledButton(
                        onPressed: auth.isBusy ? null : _handleVerifyCode,
                        style: FilledButton.styleFrom(
                          backgroundColor: const Color(0xFF1772FF),
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(26),
                          ),
                        ),
                        child: auth.isBusy
                            ? const SizedBox(
                                width: 20,
                                height: 20,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                  color: Colors.white,
                                ),
                              )
                            : Text(
                                l10n.t('تأیید و ورود', 'Verify & Sign In'),
                                style: const TextStyle(
                                  fontSize: 15,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                      ),
                    ),
                    const SizedBox(height: 12),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        TextButton(
                          onPressed: _resendSeconds == 0 && !auth.isBusy
                              ? _handleRequestCode
                              : null,
                          child: Text(
                            _resendSeconds > 0
                                ? '${l10n.resendCode} ($_resendSeconds)'
                                : l10n.resendCode,
                          ),
                        ),
                        const Text('·'),
                        TextButton(
                          onPressed: () {
                            _codeCtrl.clear();
                            ref.read(authProvider.notifier).clearPendingEmail();
                          },
                          child: Text(l10n.changeEmail),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }
}
