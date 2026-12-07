'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Check,
  CheckCircle2,
  EyeOff,
  Gamepad2,
  Globe,
  KeyRound,
  Loader2,
  Lock,
  Monitor,
  MousePointer2,
  PlayCircle,
  Radio,
  Router,
  Shield,
  ShieldCheck,
  Signal,
  Wifi,
} from 'lucide-react';
import { CountryFlag } from './CountryFlag';
import { PersiaLogoMark } from './PersiaCanvasVisuals';
import {
  buildPersonalizedSetup,
  type OnboardingGoal,
  type OnboardingNetwork,
  type PersonalizedSetup,
} from '@/lib/onboarding-profile';
import {
  DEFAULT_DAILY_ALLOWANCE_POLICY,
  formatDataVolume,
  type DailyAllowancePolicy,
} from '@/lib/allowance-policy';
import { localizeNumber, triggerHaptic } from '@/lib/ux-craft';

interface OnboardingPreviewSlidesProps {
  slideIdx: number;
  setSlideIdx: React.Dispatch<React.SetStateAction<number>>;
  isFa: boolean;
  darkTheme: boolean;
  showNoLogsClaim: boolean;
  trialPolicy?: DailyAllowancePolicy;
  onToggleLang: () => void;
  onFinish: (setup?: PersonalizedSetup) => void;
}

const TOTAL_STEPS = 5;

/**
 * 5-Screen Flagship Onboarding Flow:
 * 1. Editorial Full-Bleed Prism Hero & Value Promise
 * 2. Restored Dribbble Privacy & Security Architecture ("امنیت شما اولویت ماست" + Browser/Device Node Tree)
 * 3. Goal Personalization (Unified frosted squircle iconography)
 * 4. Network Personalization (Operator & Wi-Fi anti-disruption tuning)
 * 5. Calibrated Personalized Route Ready + 3-Day Free Trial Gift (Zero canvas globe!)
 */
export function OnboardingPreviewSlides({
  slideIdx,
  setSlideIdx,
  isFa,
  darkTheme,
  showNoLogsClaim,
  trialPolicy = DEFAULT_DAILY_ALLOWANCE_POLICY,
  onToggleLang,
  onFinish,
}: OnboardingPreviewSlidesProps) {
  const [goal, setGoal] = useState<OnboardingGoal>('social');
  const [network, setNetwork] = useState<OnboardingNetwork>('mci');
  const [scanStage, setScanStage] = useState<number>(0);

  const safeStep = Math.max(0, Math.min(TOTAL_STEPS - 1, slideIdx));
  const t = (fa: string, en: string) => (isFa ? fa : en);

  const setup = useMemo(() => buildPersonalizedSetup(goal, network), [goal, network]);
  const trialVolLabel = formatDataVolume(trialPolicy.trialDailyMb, isFa);
  const foreverVolLabel = formatDataVolume(trialPolicy.postTrialDailyMb, isFa);

  // Live route calibration sequence on Step 5 (index 4)
  useEffect(() => {
    if (safeStep !== 4) return;
    const t0 = setTimeout(() => setScanStage(1), 0);
    const t1 = setTimeout(() => setScanStage(2), 380);
    const t2 = setTimeout(() => setScanStage(3), 760);
    return () => {
      clearTimeout(t0);
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [safeStep, goal, network]);

  const mutedText = darkTheme ? 'text-[#8F9BB0]' : 'text-[#5A6B84]';
  const primaryText = darkTheme ? 'text-[#F5F8FC]' : 'text-[#0B1730]';

  const glassCardClass = darkTheme
    ? 'bg-[#151D2C]/78 backdrop-blur-2xl border border-white/[0.10] shadow-[0_12px_30px_rgba(0,0,0,0.34),inset_0_1px_1px_rgba(255,255,255,0.10)]'
    : 'bg-white/86 backdrop-blur-2xl border border-white/95 shadow-[0_8px_24px_rgba(16,42,96,0.06),inset_0_1px_1px_rgba(255,255,255,0.96)]';

  const selectedCardClass = darkTheme
    ? 'bg-[#162540]/92 backdrop-blur-2xl border border-[#3CA5FF]/70 shadow-[0_12px_28px_rgba(20,101,240,0.24),inset_0_1px_1px_rgba(120,200,255,0.22)]'
    : 'bg-white/98 backdrop-blur-2xl border border-[#258BFF]/75 shadow-[0_12px_28px_rgba(20,101,240,0.12),inset_0_1px_1px_rgba(255,255,255,1)]';

  const glassOrbClass = darkTheme
    ? 'bg-[#151E30]/78 hover:bg-[#1E2A42]/92 backdrop-blur-2xl border border-white/[0.14] text-white'
    : 'bg-white/85 hover:bg-white backdrop-blur-2xl border border-white/95 text-[#0B1730] shadow-[0_6px_16px_rgba(16,42,96,0.08)]';

  const iconWellClass = (active: boolean) =>
    active
      ? 'bg-[#1465F0] text-white border border-[#5AB4FF]/45 shadow-[0_8px_18px_rgba(20,101,240,0.28)]'
      : darkTheme
        ? 'bg-white/[0.06] text-[#9EB7DA] border border-white/[0.09]'
        : 'bg-[#EEF4FE] text-[#284775] border border-white/95 shadow-[inset_0_1px_1px_rgba(255,255,255,0.9)]';

  const securityChipClass = darkTheme
    ? 'bg-[#151E2E]/90 border border-white/[0.10] text-[#E8EEF8] shadow-[0_8px_20px_rgba(0,0,0,0.32)]'
    : 'bg-white border border-[#EDF2FA] text-[#18253D] shadow-[0_8px_22px_rgba(15,40,90,0.065)]';

  const goalOptions: {
    id: OnboardingGoal;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
    title: string;
    desc: string;
  }[] = [
    {
      id: 'social',
      icon: Globe,
      title: t('وب‌گردی و شبکه‌های اجتماعی', 'Social & Everyday Browsing'),
      desc: t('تلگرام، اینستاگرام و دسترسی روزانه بدون قطعی', 'Telegram, Instagram & uninterrupted browsing'),
    },
    {
      id: 'gaming',
      icon: Gamepad2,
      title: t('گیمینگ و پینگ پایین', 'Gaming & Low Ping'),
      desc: t('پینگ پایدار و بدون نوسان در بازی‌های آنلاین', 'Ultra-low jitter routes for online gaming'),
    },
    {
      id: 'streaming',
      icon: PlayCircle,
      title: t('استریم و یوتیوب بدون بافر', 'Streaming & 4K YouTube'),
      desc: t('پهنای باند آزاد برای تماشای ویدیو با کیفیت بالا', 'Full-bandwidth streaming with zero buffering'),
    },
    {
      id: 'work',
      icon: Briefcase,
      title: t('کار، ترید و اتصال ثابت', 'Remote Work & Trading'),
      desc: t('IP تمیز و پایدار اروپا برای کارهای حساس', 'Clean, stable European IP for work sessions'),
    },
    {
      id: 'iran_abroad',
      icon: Shield,
      title: t('دسترسی از خارج به سایت‌های ایرانی', 'Iran Access from Abroad'),
      desc: t('درگاه امن ایران ویژه ایرانیان خارج از کشور', 'Secure Iran gateway for banking & services'),
    },
  ];

  const networkOptions: {
    id: OnboardingNetwork;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
    title: string;
    desc: string;
  }[] = [
    {
      id: 'mci',
      icon: Signal,
      title: t('همراه اول', 'MCI (Hamrah-e Aval)'),
      desc: t('بهینه‌سازی مسیر ضد اختلال روی دیتای همراه اول', 'Anti-disruption routing tuned for MCI mobile'),
    },
    {
      id: 'irancell',
      icon: Radio,
      title: t('ایرانسل و رایتل', 'Irancell / Rightel'),
      desc: t('پایدارسازی پکت و کاهش افت سرعت روی ایرانسل', 'Packet stabilization for Irancell & Rightel'),
    },
    {
      id: 'wifi',
      icon: Wifi,
      title: t('وای‌فای و فیبر خانگی', 'Home Wi-Fi & Fiber'),
      desc: t('حداکثر سرعت دانلود و استریم روی اینترنت ثابت', 'Peak throughput on ADSL, VDSL & Fiber'),
    },
    {
      id: 'mixed',
      icon: Router,
      title: t('ترکیبی (موبایل و وای‌فای)', 'Mixed (Mobile + Wi-Fi)'),
      desc: t('تغییر مسیر خودکار هنگام جابه‌جایی بین شبکه‌ها', 'Seamless route switching across networks'),
    },
  ];

  const ctaLabel =
    safeStep === 0
      ? t('شروع تنظیم اختصاصی', 'Personalize My VPN')
      : safeStep === 1
        ? t('ادامه', 'Continue')
        : safeStep === 2
          ? t('ادامه', 'Continue')
          : safeStep === 3
            ? t('ساخت مسیر اختصاصی من', 'Build My Custom Route')
            : t('ورود و اتصال با تنظیمات من', 'Sign In & Apply My Setup');

  const progressPct = ((safeStep + 1) / TOTAL_STEPS) * 100;

  return (
    <div
      data-testid="onboarding-flow"
      className={`relative flex-1 flex flex-col overflow-hidden ${
        safeStep === 1
          ? darkTheme
            ? 'bg-gradient-to-b from-[#0B1220] via-[#0D1526] to-[#0A101C] text-white'
            : 'bg-gradient-to-b from-[#FFFFFF] via-[#FBFDFF] to-[#F3F8FF] text-[#0B1730]'
          : darkTheme
            ? 'bg-gradient-to-b from-[#0A1326] via-[#0B111D] to-[#0A0D15] text-white'
            : 'bg-gradient-to-b from-[#DCEBFF] via-[#EEF5FF] to-[#E6F1FF] text-[#0B1730]'
      }`}
    >
      {/* Ambient Atmospheric Sapphire Glow (suppressed on Step 2 to keep its crisp Dribbble white purity) */}
      {safeStep !== 1 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 inset-x-0 h-[280px] blur-3xl"
          style={{
            background: darkTheme
              ? 'radial-gradient(ellipse at 50% 20%, rgba(34,146,255,0.28), rgba(14,42,102,0.10) 58%, transparent 80%)'
              : 'radial-gradient(ellipse at 50% 18%, rgba(56,168,255,0.26), rgba(20,101,240,0.06) 58%, transparent 82%)',
          }}
        />
      )}

      {/* ── PINNED TOP PROGRESS BAR & CONTROLS ── */}
      <div
        className={`z-30 px-4 pt-5 pb-2 ${
          safeStep === 0 ? 'absolute top-0 inset-x-0' : 'relative shrink-0'
        }`}
      >
        <div className="flex items-center justify-between gap-2.5">
          {/* Back Orb (Hidden on Step 1) */}
          <button
            type="button"
            aria-label={t('مرحله قبل', 'Previous step')}
            disabled={safeStep === 0}
            onClick={() => {
              triggerHaptic('selection');
              setSlideIdx((s) => Math.max(0, s - 1));
            }}
            className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-all ${
              safeStep === 0
                ? 'opacity-0 pointer-events-none'
                : `${glassOrbClass} active:scale-95`
            }`}
          >
            {isFa ? (
              <ArrowRight className="w-4 h-4" strokeWidth={1.85} />
            ) : (
              <ArrowLeft className="w-4 h-4" strokeWidth={1.85} />
            )}
          </button>

          {/* Continuous Liquid Progress Track */}
          <div className="flex-1 flex flex-col items-center gap-1">
            <div
              className={`w-full h-[5px] rounded-full overflow-hidden ${
                darkTheme
                  ? 'bg-white/[0.14]'
                  : safeStep === 1
                    ? 'bg-[#EAF1FB]'
                    : 'bg-white/85 border border-white shadow-2xs'
              }`}
            >
              <motion.div
                initial={false}
                animate={{ width: `${progressPct}%` }}
                transition={{ type: 'spring', stiffness: 260, damping: 28 }}
                className="h-full rounded-full bg-gradient-to-r from-[#1465F0] via-[#268EFF] to-[#3CA5FF]"
              />
            </div>
            <span
              className={`text-[10px] font-bold tabular-nums ${
                safeStep === 0 && !darkTheme ? 'text-[#28426B]' : mutedText
              }`}
            >
              {t(
                `گام ${localizeNumber(safeStep + 1, true)} از ${localizeNumber(TOTAL_STEPS, true)}`,
                `Step ${safeStep + 1} of ${TOTAL_STEPS}`
              )}
            </span>
          </div>

          {/* Language Toggle + Skip */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                onToggleLang();
              }}
              className={`h-8 px-2.5 rounded-full text-[11px] font-bold transition-colors ${glassOrbClass}`}
            >
              {isFa ? 'EN' : 'فا'}
            </button>
            {safeStep < TOTAL_STEPS - 1 && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('tap');
                  onFinish(setup);
                }}
                className={`text-[11px] font-bold px-2 py-1 transition-colors ${
                  safeStep === 0 && !darkTheme
                    ? 'text-[#28426B] hover:text-[#0B1730]'
                    : `${mutedText} hover:opacity-80`
                }`}
              >
                {t('رد کردن', 'Skip')}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ── MAIN INTERACTIVE STEP VIEWPORT ── */}
      <div
        className={`relative z-10 flex-1 overflow-y-auto flex flex-col ${
          safeStep === 0 ? 'px-0 py-0' : 'px-4 py-2'
        }`}
      >
        <AnimatePresence mode="wait" initial={false}>
          {/* ── STEP 1: FULL-BLEED EDITORIAL PRISM HERO ── */}
          {safeStep === 0 && (
            <motion.div
              key="step-0"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, x: isFa ? 18 : -18 }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
              className="flex-1 flex flex-col"
            >
              <div className="relative w-full h-[388px] shrink-0 overflow-hidden">
                <Image
                  src="/images/onboarding_global_prism.jpg"
                  alt="Persia Ping Global Routing"
                  fill
                  sizes="400px"
                  priority
                  referrerPolicy="no-referrer"
                  className="object-cover object-center scale-[1.03]"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-x-0 top-0 h-28"
                  style={{
                    background: darkTheme
                      ? 'linear-gradient(180deg, rgba(10,19,38,0.72) 0%, rgba(10,19,38,0.22) 60%, transparent 100%)'
                      : 'linear-gradient(180deg, rgba(226,240,255,0.82) 0%, rgba(226,240,255,0.32) 62%, transparent 100%)',
                  }}
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-44"
                  style={{
                    background: darkTheme
                      ? 'linear-gradient(180deg, rgba(11,17,29,0) 0%, rgba(11,17,29,0.68) 58%, #0B111D 100%)'
                      : 'linear-gradient(180deg, rgba(238,245,255,0) 0%, rgba(238,245,255,0.72) 60%, #EEF5FF 100%)',
                  }}
                />

                <div className="absolute bottom-5 inset-x-0 flex justify-center">
                  <motion.div
                    animate={{ y: [0, -4, 0] }}
                    transition={{ duration: 3.6, repeat: Infinity, ease: 'easeInOut' }}
                    className={`rounded-[24px] p-1.5 backdrop-blur-2xl border ${
                      darkTheme
                        ? 'bg-[#0F1B33]/75 border-white/20 shadow-[0_18px_40px_rgba(0,0,0,0.5)]'
                        : 'bg-white/85 border-white shadow-[0_18px_40px_rgba(16,64,160,0.22)]'
                    }`}
                  >
                    <PersiaLogoMark size={66} variant="icon" />
                  </motion.div>
                </div>
              </div>

              <div className="flex-1 flex flex-col items-center justify-center text-center px-6 pt-2 pb-4">
                <div
                  className={`text-[11px] font-bold tracking-[0.14em] uppercase mb-2 ${
                    darkTheme ? 'text-[#66BCFF]' : 'text-[#1465F0]'
                  }`}
                >
                  Persia Ping
                </div>

                <h1
                  className={`text-[25px] leading-[1.28] font-extrabold tracking-tight max-w-[300px] ${primaryText}`}
                >
                  {t(
                    'اینترنت آزاد و پایدار، ساخته شده برای ایران',
                    'Fast, Unstoppable Internet Built for You'
                  )}
                </h1>

                <p className={`text-[12.5px] leading-[1.7] max-w-[305px] mt-3 ${mutedText}`}>
                  {t(
                    `${localizeNumber(trialPolicy.trialDays, true)} روز تست رایگان روزی ${trialVolLabel}، و پس از آن روزی ${foreverVolLabel} رایگان همیشگی — بدون پرداخت هیچ هزینه‌ای.`,
                    `${trialPolicy.trialDays} days free with ${trialVolLabel}/day, then ${foreverVolLabel}/day free forever — completely free.`
                  )}
                </p>

                <div
                  className={`mt-6 pt-4 w-full max-w-[290px] border-t grid grid-cols-3 gap-2 ${
                    darkTheme ? 'border-white/[0.08]' : 'border-[#D7E4F8]'
                  }`}
                >
                  {[
                    { val: t('۱۲+ کشور', '12+ Countries'), sub: t('مسیر مستقیم', 'Direct routes') },
                    { val: t('ضد اختلال', 'Anti-Block'), sub: t('همراه و وای‌فای', 'Mobile & Wi-Fi') },
                    { val: t('بدون تبلیغ', 'Zero Ads'), sub: t('سریع و سبک', 'Fast & light') },
                  ].map((item) => (
                    <div key={item.val} className="text-center">
                      <div className={`text-[12px] font-extrabold ${primaryText}`}>{item.val}</div>
                      <div className={`text-[10px] mt-0.5 ${mutedText}`}>{item.sub}</div>
                    </div>
                  ))}
                </div>
              </div>
            </motion.div>
          )}

          {/* ── STEP 2: RESTORED DRIBBBLE PRIVACY & SECURITY ARCHITECTURE SCREEN ── */}
          {safeStep === 1 && (
            <motion.div
              key="step-1"
              data-testid="onboarding-security-architecture"
              initial={{ opacity: 0, x: isFa ? -18 : 18 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: isFa ? 18 : -18 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="flex-1 flex flex-col items-center justify-center py-2"
            >
              {/* Signature Headline with Inline Sky-Blue Toggle Pill */}
              <div className="text-center px-2 mb-5">
                <h2 className={`text-[24px] leading-[1.32] font-extrabold tracking-tight ${primaryText}`}>
                  {t('امنیت شما', 'Your Security')}
                </h2>
                <div
                  className={`mt-0.5 flex items-center justify-center gap-2 text-[24px] leading-[1.32] font-extrabold tracking-tight ${
                    darkTheme ? 'text-[#8FA0BA]' : 'text-[#9BA6B8]'
                  }`}
                >
                  <span>{t('اولویت', 'Is Our')}</span>
                  {/* Tactile Sky-Blue Toggle Switch Pill matching Reference */}
                  <span
                    aria-hidden="true"
                    className={`inline-flex items-center w-[46px] h-[25px] rounded-full p-[3px] shadow-[inset_0_1px_3px_rgba(20,101,240,0.22)] ${
                      darkTheme
                        ? 'bg-gradient-to-r from-[#1A4B94] to-[#2E9BFF] justify-end'
                        : 'bg-gradient-to-r from-[#DCEEFF] to-[#4AA8FF] justify-end'
                    }`}
                  >
                    <motion.span
                      animate={{ scale: [1, 1.06, 1] }}
                      transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
                      className="w-[19px] h-[19px] rounded-full bg-gradient-to-br from-[#2B8CFF] to-[#1465F0] shadow-[0_2px_8px_rgba(20,101,240,0.45)] border border-white/60"
                    />
                  </span>
                  <span>{t('ماست', 'Priority')}</span>
                </div>
                <p className={`text-[12px] mt-2 leading-relaxed ${mutedText}`}>
                  {t(
                    'حفاظت از ترافیک و حریم خصوصی در هر شبکه',
                    'Protecting your traffic and privacy on every network'
                  )}
                </p>
              </div>

              {/* Clean Architectural Browser/Device Card + Security Node Tree */}
              <div className="relative w-full max-w-[322px] flex flex-col items-center">
                {/* Floating Top Label Pill ("مرورگر و دستگاه شما") */}
                <div
                  className={`relative z-20 -mb-3.5 px-4 py-1.5 rounded-full text-[11px] font-bold border ${
                    darkTheme
                      ? 'bg-[#162033] border-white/[0.12] text-[#E6EEF9] shadow-md'
                      : 'bg-white border-[#EEF2F9] text-[#1D2B44] shadow-[0_6px_18px_rgba(16,42,96,0.08)]'
                  }`}
                >
                  {t('مرورگر و دستگاه شما', 'Your Browser & Device')}
                </div>

                {/* Frosted Browser Window Frame with Floating Emerald Shield */}
                <div
                  className={`relative z-10 w-[290px] rounded-[24px] p-4 pt-5 border ${
                    darkTheme
                      ? 'bg-[#131C2D]/92 border-white/[0.10] shadow-[0_20px_48px_rgba(0,0,0,0.45)]'
                      : 'bg-white border-[#EDF2FA] shadow-[0_18px_46px_rgba(22,52,110,0.08)]'
                  }`}
                >
                  {/* Floating Circular Emerald Shield Badge on Side Edge */}
                  <div
                    className={`absolute top-1/2 -translate-y-1/2 ${
                      isFa ? '-right-5' : '-left-5'
                    } w-11 h-11 rounded-full flex items-center justify-center border ${
                      darkTheme
                        ? 'bg-[#142534] border-[#17C48B]/30 shadow-[0_10px_24px_rgba(0,0,0,0.45)]'
                        : 'bg-white border-[#E5F7F0] shadow-[0_10px_24px_rgba(16,185,129,0.16)]'
                    }`}
                  >
                    <span className="w-8 h-8 rounded-full bg-[#17C48B]/14 text-[#12B37D] flex items-center justify-center">
                      <ShieldCheck className="w-4.5 h-4.5" strokeWidth={1.9} />
                    </span>
                  </div>

                  {/* Subtle Window Top Bar (3 dots + address bar) */}
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-1">
                      <span className={`w-1.5 h-1.5 rounded-full ${darkTheme ? 'bg-white/25' : 'bg-[#CBD5E1]'}`} />
                      <span className={`w-1.5 h-1.5 rounded-full ${darkTheme ? 'bg-white/25' : 'bg-[#CBD5E1]'}`} />
                      <span className={`w-1.5 h-1.5 rounded-full ${darkTheme ? 'bg-white/25' : 'bg-[#CBD5E1]'}`} />
                    </div>
                    <div
                      className={`h-2.5 w-28 rounded-full ${
                        darkTheme ? 'bg-white/[0.08]' : 'bg-[#EEF3FA]'
                      }`}
                    />
                    <div className="w-5" />
                  </div>

                  {/* Clean Soft Skeleton Tiles inside Browser */}
                  <div className="grid grid-cols-4 gap-2 mb-2.5">
                    {[0, 1, 2, 3].map((idx) => (
                      <div
                        key={idx}
                        className={`h-9 rounded-[11px] ${
                          darkTheme ? 'bg-white/[0.05]' : 'bg-[#F2F6FC]'
                        }`}
                      />
                    ))}
                  </div>
                  <div className="grid grid-cols-[1fr_1.65fr] gap-2">
                    <div
                      className={`h-14 rounded-[12px] ${
                        darkTheme ? 'bg-white/[0.05]' : 'bg-[#F2F6FC]'
                      }`}
                    />
                    <div
                      className={`relative h-14 rounded-[12px] p-2.5 flex flex-col justify-center gap-1.5 ${
                        darkTheme ? 'bg-white/[0.06]' : 'bg-[#F2F6FC]'
                      }`}
                    >
                      <div className={`h-1.5 w-3/4 rounded-full ${darkTheme ? 'bg-white/15' : 'bg-[#DCE5F2]'}`} />
                      <div className={`h-1.5 w-1/2 rounded-full ${darkTheme ? 'bg-white/12' : 'bg-[#E2EAF5]'}`} />
                      <MousePointer2
                        className="w-3.5 h-3.5 text-[#3CA5FF] fill-[#3CA5FF] absolute bottom-1.5 left-2.5 -rotate-12"
                        strokeWidth={1.5}
                      />
                    </div>
                  </div>
                </div>

                {/* Delicate Vertical Connector Lines & Blue Anchor Nodes */}
                <div className="relative w-[190px] h-7 flex items-start justify-between px-4">
                  <div className="relative flex flex-col items-center h-full">
                    <span className="w-2 h-2 rounded-[2px] bg-[#3CA5FF] -mt-1 z-20" />
                    <span className={`w-px flex-1 ${darkTheme ? 'bg-sky-400/35' : 'bg-[#CFE3FC]'}`} />
                  </div>
                  <div className="relative flex flex-col items-center h-full">
                    <span className="w-2 h-2 rounded-[2px] bg-[#3CA5FF] -mt-1 z-20" />
                    <span className={`w-px flex-1 ${darkTheme ? 'bg-sky-400/35' : 'bg-[#CFE3FC]'}`} />
                  </div>
                </div>

                {/* Floating Security Feature Tree Chips (Exact 2 + 2 + 1 Balanced Layout) */}
                <div className="w-full flex flex-col items-center gap-2.5">
                  {/* Row 1 */}
                  <div className="flex items-center justify-center gap-2.5 flex-wrap">
                    <div className={`px-3.5 py-2 rounded-full inline-flex items-center gap-2 text-[11.5px] font-bold ${securityChipClass}`}>
                      <KeyRound className="w-3.5 h-3.5 text-amber-500 shrink-0" strokeWidth={1.9} />
                      <span>{t('رمزگذاری شده', 'Encrypted')}</span>
                    </div>
                    <div className={`px-3.5 py-2 rounded-full inline-flex items-center gap-2 text-[11.5px] font-bold ${securityChipClass}`}>
                      <Lock className="w-3.5 h-3.5 text-violet-500 shrink-0" strokeWidth={1.9} />
                      <span>{t('محافظت DNS', 'DNS Protection')}</span>
                    </div>
                  </div>

                  {/* Row 2 */}
                  <div className="flex items-center justify-center gap-2.5 flex-wrap">
                    <div className={`px-3.5 py-2 rounded-full inline-flex items-center gap-2 text-[11.5px] font-bold ${securityChipClass}`}>
                      <Shield className="w-3.5 h-3.5 text-[#2292FF] shrink-0" strokeWidth={1.9} />
                      <span>{t('قطع اضطراری', 'Kill Switch')}</span>
                    </div>
                    {showNoLogsClaim && (
                      <div className={`px-3.5 py-2 rounded-full inline-flex items-center gap-2 text-[11.5px] font-bold ${securityChipClass}`}>
                        <EyeOff className="w-3.5 h-3.5 text-[#12B37D] shrink-0" strokeWidth={1.9} />
                        <span>{t('بدون ثبت فعالیت', 'No Activity Logs')}</span>
                      </div>
                    )}
                  </div>

                  {/* Center Spine into Row 3 */}
                  <div
                    aria-hidden="true"
                    className={`w-px h-3 -my-1.5 ${darkTheme ? 'bg-sky-400/30' : 'bg-[#D7E6FA]'}`}
                  />

                  {/* Row 3 (Centered Root Node) */}
                  <div className={`px-4 py-2 rounded-full inline-flex items-center gap-2 text-[11.5px] font-bold ${securityChipClass}`}>
                    <Monitor className="w-3.5 h-3.5 text-[#4A7AC7] shrink-0" strokeWidth={1.9} />
                    <span>{t('شبکه امن جهانی', 'Global Secure Network')}</span>
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {/* ── STEP 3: GOAL PERSONALIZATION ── */}
          {safeStep === 2 && (
            <motion.div
              key="step-2"
              initial={{ opacity: 0, x: isFa ? -18 : 18 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: isFa ? 18 : -18 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="flex-1 flex flex-col justify-center py-2 space-y-4"
            >
              <div className="px-0.5">
                <h2 className={`text-[21px] leading-snug font-extrabold tracking-tight ${primaryText}`}>
                  {t('بیشتر برای چه کاری متصل می‌شوید؟', 'What will you use Persia Ping for?')}
                </h2>
                <p className={`text-[12px] leading-relaxed mt-1.5 ${mutedText}`}>
                  {t(
                    'بر اساس نیاز شما، سریع‌ترین لوکیشن و تنظیمات اتصال را آماده می‌کنیم.',
                    'We tailor your default location and routing profile to your top goal.'
                  )}
                </p>
              </div>

              <div className="space-y-2.5">
                {goalOptions.map((item) => {
                  const Icon = item.icon;
                  const active = goal === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-testid={`onboarding-goal-${item.id}`}
                      onClick={() => {
                        triggerHaptic('selection');
                        setGoal(item.id);
                      }}
                      className={`w-full rounded-[22px] p-3 flex items-center justify-between gap-3 text-start transition-all active:scale-[0.99] ${
                        active ? selectedCardClass : glassCardClass
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-10 h-10 rounded-[13px] inline-flex items-center justify-center shrink-0 transition-all ${iconWellClass(
                            active
                          )}`}
                        >
                          <Icon className="w-[18px] h-[18px]" strokeWidth={1.75} />
                        </span>
                        <div className="min-w-0">
                          <div className={`text-[13px] font-extrabold leading-snug truncate ${primaryText}`}>
                            {item.title}
                          </div>
                          <div className={`text-[10.5px] leading-snug mt-0.5 truncate ${mutedText}`}>
                            {item.desc}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`w-5 h-5 rounded-full border-[1.75px] flex items-center justify-center shrink-0 transition-colors ${
                          active
                            ? 'bg-[#1465F0] border-[#1465F0] text-white'
                            : darkTheme
                              ? 'border-white/25'
                              : 'border-slate-300'
                        }`}
                      >
                        {active && <Check className="w-3 h-3" strokeWidth={2.75} />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          )}

          {/* ── STEP 4: NETWORK / OPERATOR PERSONALIZATION ── */}
          {safeStep === 3 && (
            <motion.div
              key="step-3"
              initial={{ opacity: 0, x: isFa ? -18 : 18 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: isFa ? 18 : -18 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="flex-1 flex flex-col justify-center py-2 space-y-5"
            >
              <div className="px-0.5">
                <h2 className={`text-[21px] leading-snug font-extrabold tracking-tight ${primaryText}`}>
                  {t('بیشتر روی کدام اینترنت وصل می‌شوید؟', 'Which network do you use most?')}
                </h2>
                <p className={`text-[12px] leading-relaxed mt-1.5 ${mutedText}`}>
                  {t(
                    'مسیر ضد اختلال پرشیا پینگ دقیقاً برای اپراتور شما بهینه می‌شود.',
                    'We tune our anti-disruption engine specifically for your carrier or Wi-Fi.'
                  )}
                </p>
              </div>

              <div className="space-y-2.5">
                {networkOptions.map((item) => {
                  const Icon = item.icon;
                  const active = network === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-testid={`onboarding-network-${item.id}`}
                      onClick={() => {
                        triggerHaptic('selection');
                        setNetwork(item.id);
                      }}
                      className={`w-full rounded-[24px] p-3.5 flex items-center justify-between gap-3 text-start transition-all active:scale-[0.99] ${
                        active ? selectedCardClass : glassCardClass
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-11 h-11 rounded-[14px] flex items-center justify-center shrink-0 transition-all ${iconWellClass(
                            active
                          )}`}
                        >
                          <Icon className="w-[19px] h-[19px]" strokeWidth={1.75} />
                        </span>
                        <div className="min-w-0">
                          <div className={`text-[13.5px] font-extrabold leading-snug ${primaryText}`}>
                            {item.title}
                          </div>
                          <div className={`text-[11px] leading-snug mt-0.5 ${mutedText}`}>
                            {item.desc}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`w-5 h-5 rounded-full border-[1.75px] flex items-center justify-center shrink-0 transition-colors ${
                          active
                            ? 'bg-[#1465F0] border-[#1465F0] text-white'
                            : darkTheme
                              ? 'border-white/25'
                              : 'border-slate-300'
                        }`}
                      >
                        {active && <Check className="w-3 h-3" strokeWidth={2.75} />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          )}

          {/* ── STEP 5: CALIBRATED ROUTE READY + FREE TRIAL GIFT (Zero Canvas Globe!) ── */}
          {safeStep === 4 && (
            <motion.div
              key="step-4"
              initial={{ opacity: 0, x: isFa ? -18 : 18 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: isFa ? 18 : -18 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="flex-1 flex flex-col justify-center gap-4 py-2"
            >
              <div className="px-0.5">
                <div className={`text-[11px] font-bold mb-1 ${darkTheme ? 'text-[#66BCFF]' : 'text-[#1465F0]'}`}>
                  {scanStage < 3
                    ? t('در حال تست مسیرهای پرسرعت...', 'Calibrating fastest route...')
                    : t('مسیر اختصاصی شما آماده شد', 'Personalized route ready')}
                </div>
                <h2 className={`text-[21px] leading-snug font-extrabold tracking-tight ${primaryText}`}>
                  {isFa ? setup.mirrorHeadlineFa : setup.mirrorHeadlineEn}
                </h2>
                <p className={`text-[11.5px] leading-relaxed mt-1 ${mutedText}`}>
                  {t(
                    'همه‌چیز بر اساس اپراتور و نیاز شما تنظیم شد؛ با ورود به حساب بلافاصله فعال می‌شود.',
                    'Everything is tuned to your network and activates automatically when you sign in.'
                  )}
                </p>
              </div>

              {/* Clean Live Calibration Steps */}
              <div className={`rounded-[22px] px-3.5 py-3 space-y-2 ${glassCardClass}`}>
                {[
                  {
                    step: 1,
                    label: t(
                      `تنظیم ضد اختلال برای ${setup.networkLabelFa}`,
                      `Anti-disruption tuning for ${setup.networkLabelEn}`
                    ),
                  },
                  {
                    step: 2,
                    label: t(
                      `انتخاب پروتکل ${setup.protocolFa}`,
                      `Selecting ${setup.protocolEn}`
                    ),
                  },
                  {
                    step: 3,
                    label: isFa ? (
                      <>
                        قفل روی کم‌ترین پینگ (
                        <bdi dir="ltr" className="font-mono">
                          {setup.recommendedServer.pingMs} ms
                        </bdi>
                        )
                      </>
                    ) : (
                      `Locking lowest latency (${setup.recommendedServer.pingMs} ms)`
                    ),
                  },
                ].map((row) => {
                  const done = scanStage >= row.step;
                  const active = scanStage === row.step - 1;
                  return (
                    <div key={row.step} className="flex items-center gap-2.5 text-[11.5px]">
                      {done ? (
                        <CheckCircle2 className="w-4 h-4 text-[#17C48B] shrink-0" strokeWidth={2} />
                      ) : active ? (
                        <Loader2 className="w-4 h-4 text-[#2292FF] animate-spin shrink-0" strokeWidth={2} />
                      ) : (
                        <span
                          className={`w-4 h-4 rounded-full border shrink-0 ${
                            darkTheme ? 'border-white/20' : 'border-slate-300'
                          }`}
                        />
                      )}
                      <span className={done ? `font-bold ${primaryText}` : mutedText}>
                        {row.label}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Recommended Server Card + Failover Backup Nodes */}
              <div className="space-y-2">
                <div
                  data-testid="onboarding-recommended-server"
                  className={`rounded-[22px] p-3.5 flex items-center justify-between gap-3 ${selectedCardClass}`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {setup.recommendedServer.isIranGateway ? (
                      <span className="w-[46px] h-[36px] rounded-[12px] bg-gradient-to-br from-[#0B2358] via-[#1552C0] to-[#3CA5FF] text-white inline-flex items-center justify-center shrink-0 shadow-sm">
                        <Shield className="w-4 h-4" strokeWidth={1.85} />
                      </span>
                    ) : (
                      <span className="inline-flex items-center justify-center rounded-[11px] overflow-hidden ring-1 ring-black/10 shrink-0">
                        <CountryFlag
                          code={setup.recommendedServer.countryCode}
                          alt={setup.recommendedServer.countryEn}
                          shape="rect"
                          size={36}
                        />
                      </span>
                    )}
                    <div className="min-w-0">
                      <div className={`text-[13.5px] font-extrabold truncate ${primaryText}`}>
                        {isFa
                          ? `${setup.recommendedServer.countryFa} · ${setup.recommendedServer.cityFa}`
                          : `${setup.recommendedServer.countryEn} · ${setup.recommendedServer.cityEn}`}
                      </div>
                      <div className={`text-[10.5px] truncate mt-0.5 ${mutedText}`}>
                        {isFa ? setup.routeBadgeFa : setup.routeBadgeEn}
                      </div>
                    </div>
                  </div>
                  <div className="text-end shrink-0">
                    <div dir="ltr" className="text-[13px] font-mono font-extrabold text-[#17C48B] tabular-nums">
                      {setup.recommendedServer.pingMs} ms
                    </div>
                    <div className={`text-[10px] font-semibold ${mutedText}`}>
                      {t('پیشنهاد اول', 'Top pick')}
                    </div>
                  </div>
                </div>

                {setup.backupServers.length > 0 && (
                  <div className="grid grid-cols-2 gap-2">
                    {setup.backupServers.slice(0, 2).map((node) => (
                      <div
                        key={node.id}
                        className={`rounded-[18px] px-3 py-2 flex items-center justify-between gap-2 ${glassCardClass}`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="inline-flex items-center justify-center rounded-full overflow-hidden ring-1 ring-black/10 shrink-0">
                            <CountryFlag
                              code={node.countryCode}
                              alt={node.countryEn}
                              shape="circle"
                              size={20}
                            />
                          </span>
                          <span className={`text-[11px] font-bold truncate ${primaryText}`}>
                            {isFa ? node.cityFa : node.cityEn}
                          </span>
                        </div>
                        <span
                          dir="ltr"
                          className={`text-[10.5px] font-mono font-bold tabular-nums shrink-0 ${
                            darkTheme ? 'text-[#66BCFF]' : 'text-[#1465F0]'
                          }`}
                        >
                          {node.pingMs} ms
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Architectural Deep-Sapphire Welcome Gift Card */}
              <div className="rounded-[24px] p-4 bg-gradient-to-br from-[#0B2D6E] via-[#135DE0] to-[#1D8CFF] text-white shadow-[0_16px_34px_rgba(20,101,240,0.28)]">
                <div className="text-[11px] font-bold text-sky-200 mb-1">
                  {t('هدیه شروع · بدون پرداخت هیچ هزینه‌ای', 'Welcome Gift · Completely Free')}
                </div>
                <div className="text-[15.5px] font-extrabold leading-snug">
                  {t(
                    `${localizeNumber(trialPolicy.trialDays, true)} روز تست رایگان · روزی ${trialVolLabel}`,
                    `${trialPolicy.trialDays} Days Free · ${trialVolLabel}/Day`
                  )}
                </div>
                <p className="text-[11px] text-sky-100/90 leading-relaxed mt-1">
                  {t(
                    `و بعد از ${localizeNumber(trialPolicy.trialDays, true)} روز هم روزی ${foreverVolLabel} رایگان برای همیشه خواهید داشت.`,
                    `Plus ${foreverVolLabel}/day free forever after your trial ends.`
                  )}
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* ── SINGLE PRIMARY THUMB-ZONE CTA BAR (Pure Crisp Typography, Zero Unnecessary Icons) ── */}
      <div className="relative z-20 shrink-0 px-4 pt-2 pb-6">
        <motion.button
          type="button"
          data-testid="onboarding-primary-cta"
          whileTap={{ scale: 0.98 }}
          onClick={() => {
            triggerHaptic(safeStep === TOTAL_STEPS - 1 ? 'success' : 'tap');
            if (safeStep < TOTAL_STEPS - 1) {
              setSlideIdx(safeStep + 1);
            } else {
              onFinish(setup);
            }
          }}
          className="w-full h-[50px] rounded-full bg-gradient-to-r from-[#1465F0] via-[#2182FF] to-[#3CA5FF] text-white text-[14px] font-bold tracking-tight shadow-[0_14px_30px_rgba(20,101,240,0.32)] flex items-center justify-center"
        >
          {ctaLabel}
        </motion.button>
      </div>
    </div>
  );
}
