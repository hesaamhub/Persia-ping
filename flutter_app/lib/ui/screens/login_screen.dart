import 'package:flutter/material.dart';
import '../../core/i18n/app_strings.dart';
import '../../core/theme/app_theme.dart';
import '../../state/app_controller.dart';
import '../widgets/persia_logo.dart';

class LoginScreen extends StatefulWidget {
  final AppController controller;
  const LoginScreen({super.key, required this.controller});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _emailController = TextEditingController();
  final _otpController = TextEditingController();

  @override
  void dispose() {
    _emailController.dispose();
    _otpController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = widget.controller;
    final s = AppStrings(c.isPersian);
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final showEmailOtp = c.remoteConfig.emailOtpEnabled;

    return Scaffold(
      body: Container(
        decoration: BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: isDark
                ? const [Color(0xFF0A1D3D), Color(0xFF050C1A)]
                : const [Color(0xFFE6F3FF), Color(0xFFF7FBFF)],
          ),
        ),
        child: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(24),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 420),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.end,
                      children: [
                        TextButton.icon(
                          onPressed: c.toggleLanguage,
                          icon: const Icon(Icons.language_rounded, size: 18),
                          label: Text(c.isPersian ? 'English' : 'فارسی'),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    const Center(child: PersiaLogo(size: 76)),
                    const SizedBox(height: 24),
                    Text(
                      s.loginTitle,
                      textAlign: TextAlign.center,
                      style: Theme.of(context)
                          .textTheme
                          .headlineSmall
                          ?.copyWith(fontWeight: FontWeight.w700),
                    ),
                    const SizedBox(height: 10),
                    Text(
                      s.loginSubtitle,
                      textAlign: TextAlign.center,
                      style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                            color: Theme.of(context)
                                .textTheme
                                .bodyMedium
                                ?.color
                                ?.withValues(alpha: 0.72),
                            height: 1.5,
                          ),
                    ),
                    const SizedBox(height: 28),
                    if (!c.api.isConfigured)
                      Container(
                        padding: const EdgeInsets.all(14),
                        margin: const EdgeInsets.only(bottom: 16),
                        decoration: BoxDecoration(
                          color: PersiaColors.dangerRed.withValues(alpha: 0.12),
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(
                            color: PersiaColors.dangerRed.withValues(alpha: 0.35),
                          ),
                        ),
                        child: Text(
                          s.apiMissingError,
                          style: const TextStyle(color: PersiaColors.dangerRed),
                        ),
                      ),
                    if (c.errorMessage != null)
                      Container(
                        padding: const EdgeInsets.all(14),
                        margin: const EdgeInsets.only(bottom: 16),
                        decoration: BoxDecoration(
                          color: PersiaColors.dangerRed.withValues(alpha: 0.12),
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(
                            color: PersiaColors.dangerRed.withValues(alpha: 0.35),
                          ),
                        ),
                        child: Text(
                          c.errorMessage!,
                          style: const TextStyle(color: PersiaColors.dangerRed),
                        ),
                      ),
                    if (c.infoMessage != null)
                      Container(
                        padding: const EdgeInsets.all(14),
                        margin: const EdgeInsets.only(bottom: 16),
                        decoration: BoxDecoration(
                          color: PersiaColors.mintSuccess.withValues(alpha: 0.14),
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(
                            color: PersiaColors.mintSuccess.withValues(alpha: 0.35),
                          ),
                        ),
                        child: Text(
                          c.infoMessage!,
                          style: const TextStyle(color: PersiaColors.mintSuccess),
                        ),
                      ),
                    ElevatedButton.icon(
                      key: const Key('google_signin_btn'),
                      onPressed: c.busy ? null : c.signInWithGoogle,
                      icon: c.busy
                          ? const SizedBox(
                              width: 18,
                              height: 18,
                              child: CircularProgressIndicator(
                                strokeWidth: 2,
                                color: Colors.white,
                              ),
                            )
                          : const Icon(Icons.g_mobiledata_rounded, size: 28),
                      label: Text(s.continueWithGoogle),
                    ),
                    // Email OTP section is strictly gated behind backend /v1/config `email_otp_enabled`
                    if (showEmailOtp) ...[
                      const SizedBox(height: 24),
                      Row(
                        children: [
                          const Expanded(child: Divider()),
                          Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 12),
                            child: Text(
                              s.orEmailOtp,
                              style: Theme.of(context).textTheme.bodySmall,
                            ),
                          ),
                          const Expanded(child: Divider()),
                        ],
                      ),
                      const SizedBox(height: 18),
                      TextField(
                        key: const Key('email_otp_input'),
                        controller: _emailController,
                        keyboardType: TextInputType.emailAddress,
                        decoration: InputDecoration(
                          labelText: s.emailLabel,
                          prefixIcon: const Icon(Icons.email_outlined),
                        ),
                      ),
                      const SizedBox(height: 12),
                      if (c.otpRequested) ...[
                        TextField(
                          key: const Key('otp_code_input'),
                          controller: _otpController,
                          keyboardType: TextInputType.number,
                          maxLength: 6,
                          decoration: InputDecoration(
                            labelText: s.otpCodeLabel,
                            prefixIcon: const Icon(Icons.pin_outlined),
                          ),
                        ),
                        const SizedBox(height: 12),
                        OutlinedButton(
                          key: const Key('verify_otp_btn'),
                          style: OutlinedButton.styleFrom(
                            minimumSize: const Size.fromHeight(52),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(16),
                            ),
                          ),
                          onPressed: c.busy
                              ? null
                              : () => c.verifyEmailOtp(
                                    _emailController.text,
                                    _otpController.text,
                                  ),
                          child: Text(s.verifyCode),
                        ),
                      ] else
                        OutlinedButton(
                          key: const Key('request_otp_btn'),
                          style: OutlinedButton.styleFrom(
                            minimumSize: const Size.fromHeight(52),
                            shape: RoundedRectangleBorder(
                              borderRadius: BorderRadius.circular(16),
                            ),
                          ),
                          onPressed: c.busy
                              ? null
                              : () => c.requestEmailOtp(_emailController.text),
                          child: Text(s.sendCode),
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
