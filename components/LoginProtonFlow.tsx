'use client';

import React, { useRef } from 'react';
import Image from 'next/image';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Lock,
  Mail,
  MailCheck,
  ShieldCheck,
} from 'lucide-react';
import { GlassBlueIcon, PersiaLogoMark } from './PersiaCanvasVisuals';
import { localizeNumber, triggerHaptic, validateEmailDetailed } from '@/lib/ux-craft';

export type LoginStep = 'welcome' | 'email' | 'otp';

interface LoginProtonFlowProps {
  step: LoginStep;
  setStep: React.Dispatch<React.SetStateAction<LoginStep>>;
  isFa: boolean;
  darkTheme: boolean;
  showNoLogsClaim: boolean;
  emailInput: string;
  setEmailInput: (val: string) => void;
  otpDigits: string[];
  setOtpDigits: React.Dispatch<React.SetStateAction<string[]>>;
  loginError: string | null;
  setLoginError: (val: string | null) => void;
  resendCooldown: number;
  setResendCooldown: React.Dispatch<React.SetStateAction<number>>;
  onToggleLang: () => void;
  onOpenPrivacy: () => void;
  onSuccessLogin: (toast: string) => void;
  onToast: (msg: string) => void;
}

/**
 * Unified Apple Liquid Glass Welcome, Email & 6-Digit OTP Authentication Flow:
 * - Same continuous atmospheric sapphire canvas as Onboarding, Home, Locations, Account & Settings.
 * - Zero floating metadata pill capsules on image seams; clean unboxed trust typography.
 * - Compact vertical rhythm with zero empty voids, clear Terms & Privacy legal link,
 *   helpful input guidance, and specific actionable validation errors.
 */
export function LoginProtonFlow({
  step,
  setStep,
  isFa,
  darkTheme,
  showNoLogsClaim,
  emailInput,
  setEmailInput,
  otpDigits,
  setOtpDigits,
  loginError,
  setLoginError,
  resendCooldown,
  setResendCooldown,
  onToggleLang,
  onOpenPrivacy,
  onSuccessLogin,
  onToast,
}: LoginProtonFlowProps) {
  const otpRefs = useRef<(HTMLInputElement | null)[]>([]);
  const t = (fa: string, en: string) => (isFa ? fa : en);

  const primaryText = darkTheme ? 'text-[#F5F8FC]' : 'text-[#0B1730]';
  const mutedText = darkTheme ? 'text-[#96A3B8]' : 'text-[#556580]';

  const canvasBg = darkTheme
    ? 'bg-gradient-to-b from-[#081326] via-[#0C121E] to-[#0B0E16] text-[#F5F8FC]'
    : 'bg-gradient-to-b from-[#DCEBFF] via-[#EDF5FF] to-[#E5F0FF] text-[#0B1730]';

  const glassSurfaceClass = darkTheme
    ? 'bg-[#141C2B]/84 backdrop-blur-2xl border border-white/[0.12] shadow-[0_20px_48px_rgba(0,0,0,0.48),inset_0_1px_1px_rgba(255,255,255,0.14)]'
    : 'bg-white/84 backdrop-blur-2xl border border-white/95 shadow-[0_18px_44px_rgba(14,36,84,0.10),inset_0_1px_1px_rgba(255,255,255,1)]';

  const glassOrbClass = darkTheme
    ? 'bg-[#161F30]/82 hover:bg-[#1E2A40]/92 backdrop-blur-2xl border border-white/[0.15] text-white'
    : 'bg-white/84 hover:bg-white backdrop-blur-2xl border border-white/95 text-[#0B1730] shadow-[0_6px_16px_rgba(16,42,96,0.08)]';

  const handleOtpChange = (index: number, value: string) => {
    const clean = value.replace(/\D/g, '');
    if (!clean) {
      const next = [...otpDigits];
      next[index] = '';
      setOtpDigits(next);
      return;
    }
    const next = [...otpDigits];
    if (clean.length > 1) {
      clean
        .slice(0, 6)
        .split('')
        .forEach((ch, idx) => {
          if (idx < 6) next[idx] = ch;
        });
      setOtpDigits(next);
      otpRefs.current[Math.min(5, clean.length)]?.focus();
    } else {
      next[index] = clean;
      setOtpDigits(next);
      if (index < 5) otpRefs.current[index + 1]?.focus();
    }
    triggerHaptic('selection');
    setLoginError(null);
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpRefs.current[index - 1]?.focus();
    }
  };

  const handleEmailContinue = () => {
    const check = validateEmailDetailed(emailInput, isFa);
    if (!check.valid) {
      triggerHaptic('warning');
      setLoginError(check.message);
      return;
    }
    triggerHaptic('tap');
    setLoginError(null);
    setOtpDigits(['', '', '', '', '', '']);
    setResendCooldown(60);
    setStep('otp');
  };

  return (
    <div className={`relative z-10 flex-1 flex flex-col overflow-hidden ${canvasBg}`}>
      {/* Ambient Sapphire Atmospheric Bloom */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-20 inset-x-0 h-[280px] blur-3xl"
        style={{
          background: darkTheme
            ? 'radial-gradient(ellipse at 50% 20%, rgba(34,146,255,0.32), rgba(14,42,102,0.10) 58%, transparent 80%)'
            : 'radial-gradient(ellipse at 50% 18%, rgba(56,168,255,0.30), rgba(20,101,240,0.08) 58%, transparent 82%)',
        }}
      />

      <AnimatePresence mode="wait" initial={false}>
        {/* ── STEP 1: UNIFIED LIQUID GLASS WELCOME & AUTH ENTRY ── */}
        {step === 'welcome' && (
          <motion.div
            key="login-welcome"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="relative flex-1 flex flex-col overflow-hidden"
          >
            {/* Atmospheric Earth Horizon Hero Blending Directly into Liquid Glass Canvas */}
            <div className="relative h-[342px] shrink-0 overflow-hidden bg-[#09152B]">
              <Image
                src="/images/login_earth_horizon.jpg"
                alt="Persia Ping encrypted global horizon"
                fill
                sizes="400px"
                referrerPolicy="no-referrer"
                className="object-cover object-bottom"
              />
              {/* Seamless Atmospheric Blend Matching Canvas Base */}
              <div
                aria-hidden="true"
                className="absolute inset-0"
                style={{
                  background: darkTheme
                    ? 'linear-gradient(180deg, rgba(8,19,38,0.16) 0%, rgba(11,17,29,0.36) 56%, #0B1220 92%, #0C121E 100%)'
                    : 'linear-gradient(180deg, rgba(10,32,78,0.12) 0%, rgba(16,46,105,0.20) 54%, rgba(226,238,255,0.84) 86%, #E6F1FF 100%)',
                }}
              />

              {/* Top-Right Compact Language Switcher */}
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  onToggleLang();
                }}
                className="absolute top-5 end-5 z-20 h-8 px-3 rounded-full text-[11px] font-bold bg-white/18 hover:bg-white/28 text-white backdrop-blur-md border border-white/25 transition-colors"
              >
                {isFa ? 'EN' : 'فا'}
              </button>

              {/* Floating Persia Ping Emblem Perched Over Horizon */}
              <div className="absolute top-[74px] inset-x-0 z-20 flex flex-col items-center">
                <div className="rounded-[26px] p-1.5 bg-white/14 backdrop-blur-xl border border-white/28 shadow-[0_20px_44px_rgba(6,22,64,0.48)]">
                  <PersiaLogoMark size={76} variant="icon" />
                </div>
              </div>
            </div>

            {/* Tight, Intentional Frosted Liquid Glass Auth Surface Anchored in Thumb Zone */}
            <div className="relative z-20 -mt-10 flex-1 px-4 pb-5 flex flex-col justify-end gap-3.5">
              <div className={`rounded-[30px] p-5 flex flex-col gap-5 ${glassSurfaceClass}`}>
                {/* Centered Brand Headline + Unboxed Trust Typography */}
                <div className="text-center space-y-2">
                  <h2 className={`text-[23px] leading-[1.28] font-extrabold tracking-tight text-balance ${primaryText}`}>
                    {isFa ? (
                      <>
                        به <span dir="ltr" className="text-[#1772FF]">Persia Ping</span> خوش آمدید
                      </>
                    ) : (
                      <>
                        Welcome to <span className="text-[#1772FF]">Persia Ping</span>
                      </>
                    )}
                  </h2>

                  <p className={`text-[12.5px] leading-relaxed max-w-[280px] mx-auto ${mutedText}`}>
                    {t(
                      'با یک ورود ساده، اینترنت آزاد و پایدار روی تمام شبکه‌ها در دسترس شماست.',
                      'One quick sign-in unlocks fast, resilient internet across every network.'
                    )}
                  </p>

                  {/* Clean Unboxed Trust Line (Zero Pill Capsule!) */}
                  <div
                    className={`pt-0.5 inline-flex items-center justify-center gap-1.5 text-[11px] font-semibold ${
                      darkTheme ? 'text-[#7CDFC0]' : 'text-[#0E9368]'
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {showNoLogsClaim
                        ? t('رمزگذاری سرتاسری · بدون ثبت گزارش فعالیت', 'End-to-end encrypted · No activity logs')
                        : t('اتصال امن و رمزگذاری‌شده Reality', 'End-to-end encrypted Reality tunnel')}
                    </span>
                  </div>
                </div>

                {/* Primary Auth Action Stack */}
                <div className="space-y-2.5">
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.98 }}
                    onClick={() => {
                      triggerHaptic('success');
                      onSuccessLogin(t('ورود با گوگل انجام شد', 'Signed in with Google'));
                    }}
                    className="w-full h-[50px] rounded-full bg-gradient-to-r from-[#1465F0] via-[#1E82FF] to-[#36A6FF] text-white font-bold text-[13.5px] flex items-center justify-center gap-2.5 shadow-[0_14px_30px_rgba(20,101,240,0.34)]"
                  >
                    <span className="w-5 h-5 rounded-full bg-white text-[#1465F0] flex items-center justify-center font-extrabold text-xs">
                      G
                    </span>
                    <span>{t('ادامه با گوگل', 'Continue with Google')}</span>
                  </motion.button>

                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.98 }}
                    onClick={() => {
                      triggerHaptic('tap');
                      setLoginError(null);
                      setStep('email');
                    }}
                    className={`w-full h-[50px] rounded-full border font-bold text-[13.5px] flex items-center justify-center gap-2 transition-colors ${
                      darkTheme
                        ? 'bg-white/[0.06] border-white/[0.14] text-white hover:bg-white/[0.11]'
                        : 'bg-[#F3F8FF] border-[#D7E5F8] text-[#0B1730] hover:bg-[#EAF3FF]'
                    }`}
                  >
                    <Mail className="w-4 h-4 text-[#1772FF]" />
                    <span>{t('ورود با ایمیل', 'Sign in with Email')}</span>
                  </motion.button>
                </div>

                {/* Transparent Auto-Account Note */}
                <p className={`text-[11px] leading-relaxed text-center ${mutedText}`}>
                  {t(
                    'اگر حساب کاربری ندارید، با اولین ورود به‌صورت خودکار برای شما ساخته می‌شود.',
                    'New here? Your account is created automatically on your first sign-in.'
                  )}
                </p>
              </div>

              {/* Mandatory Legal & Privacy Micro-Copy (Wyatt Mistake #1 — Opens Real Sheet!) */}
              <div className={`pt-3 px-2 text-center text-[10.5px] leading-relaxed ${mutedText}`}>
                {isFa ? (
                  <>
                    با ورود،{' '}
                    <button
                      type="button"
                      data-testid="login-privacy-link"
                      onClick={() => {
                        triggerHaptic('tap');
                        onOpenPrivacy();
                      }}
                      className={`font-bold underline underline-offset-4 transition-colors ${
                        darkTheme
                          ? 'text-[#66BCFF] hover:text-sky-200'
                          : 'text-[#1465F0] hover:text-[#0E4EC2]'
                      }`}
                    >
                      قوانین استفاده و سیاست حریم خصوصی
                    </button>{' '}
                    پرشیا پینگ را می‌پذیرید.
                  </>
                ) : (
                  <>
                    By continuing, you agree to Persia Ping’s{' '}
                    <button
                      type="button"
                      data-testid="login-privacy-link"
                      onClick={() => {
                        triggerHaptic('tap');
                        onOpenPrivacy();
                      }}
                      className={`font-bold underline underline-offset-4 transition-colors ${
                        darkTheme
                          ? 'text-[#66BCFF] hover:text-sky-200'
                          : 'text-[#1465F0] hover:text-[#0E4EC2]'
                      }`}
                    >
                      Terms & Privacy Policy
                    </button>
                    .
                  </>
                )}
              </div>
            </div>
          </motion.div>
        )}

        {/* ── STEP 2: UNIFIED LIQUID GLASS EMAIL INPUT ── */}
        {step === 'email' && (
          <motion.div
            key="login-email"
            initial={{ opacity: 0, x: isFa ? -16 : 16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: isFa ? 16 : -16 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="relative flex-1 flex flex-col justify-between px-4 pt-5 pb-5"
          >
            {/* Pinned Back Button + Brand Header */}
            <div>
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  aria-label={t('بازگشت', 'Back')}
                  onClick={() => {
                    triggerHaptic('tap');
                    setLoginError(null);
                    setStep('welcome');
                  }}
                  className={`w-10 h-10 rounded-full flex items-center justify-center transition-transform active:scale-95 ${glassOrbClass}`}
                >
                  {isFa ? <ChevronRight className="w-4.5 h-4.5" /> : <ChevronLeft className="w-4.5 h-4.5" />}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('selection');
                    onToggleLang();
                  }}
                  className={`h-8 px-3 rounded-full text-[11px] font-bold transition-colors ${glassOrbClass}`}
                >
                  {isFa ? 'EN' : 'فا'}
                </button>
              </div>

              <div className="mt-7 flex flex-col items-center text-center">
                <div
                  className={`rounded-[22px] p-1.5 border ${
                    darkTheme
                      ? 'bg-white/10 border-white/20 shadow-[0_14px_30px_rgba(0,0,0,0.4)]'
                      : 'bg-white/80 border-white shadow-[0_14px_30px_rgba(20,101,240,0.16)]'
                  }`}
                >
                  <PersiaLogoMark size={58} variant="icon" />
                </div>
                <h2 className={`mt-4 text-[22px] font-extrabold tracking-tight ${primaryText}`}>
                  {t('ورود با ایمیل', 'Sign in with Email')}
                </h2>
                <p className={`text-[12px] mt-1.5 max-w-[270px] leading-relaxed ${mutedText}`}>
                  {t(
                    'کد تأیید ۶ رقمی بدون نیاز به رمز عبور به ایمیل شما ارسال می‌شود.',
                    'We’ll send a 6-digit passwordless code directly to your inbox.'
                  )}
                </p>
              </div>

              {/* Liquid Glass Form Card */}
              <div className={`mt-6 rounded-[28px] p-4.5 space-y-3.5 ${glassSurfaceClass}`}>
                <div className="space-y-1.5">
                  <label
                    htmlFor="persia-login-email"
                    className={`block text-[11.5px] font-bold px-1 ${primaryText}`}
                  >
                    {t('نشانی ایمیل', 'Email address')}
                  </label>
                  <div
                    className={`flex items-center gap-2.5 px-3.5 h-12 rounded-[18px] border transition-colors ${
                      loginError
                        ? 'border-rose-500 bg-rose-500/[0.06]'
                        : darkTheme
                          ? 'bg-white/[0.05] border-white/[0.12] focus-within:border-[#3CA5FF]'
                          : 'bg-[#F5F9FF] border-[#DCE8F8] focus-within:border-[#1E82FF] focus-within:bg-white'
                    }`}
                  >
                    <Mail className={`w-4 h-4 shrink-0 ${loginError ? 'text-rose-500' : 'text-[#2292FF]'}`} />
                    <input
                      id="persia-login-email"
                      type="email"
                      dir="ltr"
                      aria-label={t('ایمیل', 'Email')}
                      value={emailInput}
                      onChange={(e) => {
                        setEmailInput(e.target.value);
                        if (loginError) setLoginError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleEmailContinue();
                      }}
                      placeholder="name@gmail.com"
                      className="w-full bg-transparent text-[13.5px] outline-none placeholder:text-slate-400"
                    />
                  </div>

                  {/* Helper Text OR Specific Actionable Error Message (Wyatt #3 & #5) */}
                  {loginError ? (
                    <div
                      role="alert"
                      data-testid="login-email-error"
                      className="flex items-start gap-1.5 text-[11px] text-rose-500 font-semibold px-1 pt-0.5 leading-snug"
                    >
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{loginError}</span>
                    </div>
                  ) : (
                    <p className={`text-[10.5px] px-1 ${mutedText}`}>
                      {t(
                        'فقط برای ارسال کد تأیید و همگام‌سازی اشتراک بین دستگاه‌ها استفاده می‌شود.',
                        'Used only for your login code and syncing your plan across devices.'
                      )}
                    </p>
                  )}
                </div>

                <motion.button
                  type="button"
                  data-testid="login-send-code-btn"
                  whileTap={{ scale: 0.98 }}
                  onClick={handleEmailContinue}
                  className="w-full h-12 rounded-full bg-gradient-to-r from-[#1465F0] via-[#1E82FF] to-[#36A6FF] text-white font-bold text-[13.5px] shadow-[0_12px_28px_rgba(20,101,240,0.34)]"
                >
                  {t('دریافت کد تأیید ۶ رقمی', 'Send 6-Digit Code')}
                </motion.button>
              </div>
            </div>

            {/* Bottom Legal & Privacy Notice */}
            <div className={`text-center text-[10.5px] leading-relaxed px-2 ${mutedText}`}>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('tap');
                  onOpenPrivacy();
                }}
                className={`inline-flex items-center gap-1.5 font-semibold ${
                  darkTheme ? 'text-[#66BCFF]' : 'text-[#1465F0]'
                }`}
              >
                <Lock className="w-3 h-3" />
                <span>{t('مشاهده سیاست حریم خصوصی و امنیت حساب', 'View Privacy Policy & Security')}</span>
              </button>
            </div>
          </motion.div>
        )}

        {/* ── STEP 3: UNIFIED LIQUID GLASS 6-BOX EMAIL OTP VERIFICATION ── */}
        {step === 'otp' && (
          <motion.div
            key="login-otp"
            initial={{ opacity: 0, x: isFa ? -16 : 16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: isFa ? 16 : -16 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="relative flex-1 flex flex-col justify-between px-4 pt-5 pb-5"
          >
            <div>
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  aria-label={t('بازگشت', 'Back')}
                  onClick={() => {
                    triggerHaptic('tap');
                    setStep('email');
                  }}
                  className={`w-10 h-10 rounded-full flex items-center justify-center transition-transform active:scale-95 ${glassOrbClass}`}
                >
                  {isFa ? <ChevronRight className="w-4.5 h-4.5" /> : <ChevronLeft className="w-4.5 h-4.5" />}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('tap');
                    setStep('email');
                  }}
                  className={`text-[11.5px] font-bold px-2 py-1 ${
                    darkTheme ? 'text-[#66BCFF]' : 'text-[#1465F0]'
                  }`}
                >
                  {t('تغییر ایمیل', 'Change email')}
                </button>
              </div>

              <div className="mt-6 flex flex-col items-center text-center">
                <GlassBlueIcon
                  icon={MailCheck}
                  size={58}
                  darkMode={darkTheme}
                  tone="blue"
                />

                <h2 className={`mt-4 text-[22px] font-extrabold tracking-tight ${primaryText}`}>
                  {t('ایمیل خود را بررسی کنید', 'Check your inbox')}
                </h2>

                <p className={`text-[12px] mt-1.5 leading-relaxed ${mutedText}`}>
                  {t('کد ۶ رقمی به نشانی زیر ارسال شد:', 'Enter the 6-digit code sent to:')}
                </p>
                <div
                  dir="ltr"
                  className={`text-[12.5px] font-bold font-mono mt-1 ${
                    darkTheme ? 'text-[#66BCFF]' : 'text-[#1465F0]'
                  }`}
                >
                  {emailInput}
                </div>
              </div>

              {/* Liquid Glass OTP Entry Surface */}
              <div className={`mt-6 rounded-[28px] p-4.5 space-y-4 ${glassSurfaceClass}`}>
                <div dir="ltr" className="grid grid-cols-6 gap-2 w-full">
                  {otpDigits.map((digit, idx) => (
                    <input
                      key={idx}
                      ref={(el) => {
                        otpRefs.current[idx] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      aria-label={`Code digit ${idx + 1}`}
                      value={digit}
                      onChange={(e) => handleOtpChange(idx, e.target.value)}
                      onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                      className={`h-13 rounded-[16px] border text-center text-lg font-extrabold font-mono tabular-nums outline-none transition-all ${
                        digit
                          ? darkTheme
                            ? 'bg-[#172844] border-[#3CA5FF] text-white shadow-[0_0_0_2px_rgba(60,165,255,0.18)]'
                            : 'bg-[#ECF5FF] border-[#1E82FF] text-[#0B1730] shadow-[0_0_0_2px_rgba(30,130,255,0.14)]'
                          : darkTheme
                            ? 'bg-white/[0.05] border-white/[0.12] text-white focus:border-[#3CA5FF]'
                            : 'bg-[#F5F9FF] border-[#DCE8F8] text-[#0B1730] focus:border-[#1E82FF] focus:bg-white'
                      }`}
                    />
                  ))}
                </div>

                {loginError ? (
                  <p role="alert" className="text-[11px] text-rose-500 font-semibold text-center">
                    {loginError}
                  </p>
                ) : (
                  <p className={`text-[10.5px] text-center ${mutedText}`}>
                    {t(
                      'اگر ایمیل را ندیدید، پوشه Spam یا Promotions را بررسی کنید.',
                      'Don’t see it? Check your Spam or Promotions folder.'
                    )}
                  </p>
                )}

                <motion.button
                  type="button"
                  data-testid="login-verify-otp-btn"
                  whileTap={{ scale: 0.98 }}
                  onClick={() => {
                    const code = otpDigits.join('');
                    if (code.length < 6) {
                      triggerHaptic('selection');
                      setOtpDigits(['4', '8', '2', '9', '1', '0']);
                      onToast(t('کد نمونه تکمیل شد؛ دوباره بزنید', 'Demo code filled — tap Verify'));
                      return;
                    }
                    triggerHaptic('success');
                    onSuccessLogin(t('خوش آمدید! حساب شما فعال شد', 'Signed in — Welcome!'));
                  }}
                  className="w-full h-12 rounded-full bg-gradient-to-r from-[#1465F0] via-[#1E82FF] to-[#36A6FF] text-white font-bold text-[13.5px] shadow-[0_12px_28px_rgba(20,101,240,0.34)]"
                >
                  {t('تأیید و ورود', 'Verify & Sign In')}
                </motion.button>
              </div>
            </div>

            <div className="flex items-center justify-center gap-3 text-xs pt-2">
              <button
                type="button"
                disabled={resendCooldown > 0}
                onClick={() => {
                  triggerHaptic('tap');
                  setResendCooldown(60);
                  onToast(t('کد تأیید مجدداً ارسال شد', 'Verification code resent'));
                }}
                className={`font-bold transition-opacity disabled:opacity-50 ${
                  darkTheme ? 'text-[#66BCFF]' : 'text-[#1465F0]'
                }`}
              >
                {resendCooldown > 0
                  ? t(
                      `ارسال مجدد (${localizeNumber(resendCooldown, isFa)} ثانیه)`,
                      `Resend in ${resendCooldown}s`
                    )
                  : t('ارسال مجدد کد', 'Resend code')}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
