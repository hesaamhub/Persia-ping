'use client';

import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CalendarClock,
  Infinity as InfinityIcon,
  ShieldCheck,
  X,
  Zap,
} from 'lucide-react';
import { PersiaLogoMark } from './PersiaCanvasVisuals';
import {
  formatDataVolume,
  type DailyAllowancePolicy,
} from '@/lib/allowance-policy';
import { localizeNumber } from '@/lib/ux-craft';

interface TrialSplashModalProps {
  open: boolean;
  isFa: boolean;
  darkTheme: boolean;
  policy: DailyAllowancePolicy;
  onClose: () => void;
  onUpgradePlans: () => void;
}

/**
 * Animated Persia Ping Free Trial Activation Splash Screen (Mobbin Risk-Reduction Timeline):
 * - Clearly lays out the 3-stage transparent journey so users have zero anxiety:
 *   1. Today (Instant Start): 1 GB/day at full speed across 12+ countries at zero cost.
 *   2. Days 1–3 (Full-Speed Trial): Fresh 1 GB resets every 24h to test on MCI, Irancell & Wi-Fi.
 *   3. Day 4+ (Free Forever): Seamless switch to 100 MB/day free forever — zero fees, zero ads.
 */
export function TrialSplashModal({
  open,
  isFa,
  darkTheme,
  policy,
  onClose,
  onUpgradePlans,
}: TrialSplashModalProps) {
  const t = (fa: string, en: string) => (isFa ? fa : en);

  const trialVolLabel = formatDataVolume(policy.trialDailyMb, isFa);
  const foreverVolLabel = formatDataVolume(policy.postTrialDailyMb, isFa);

  const timelineSteps = [
    {
      icon: Zap,
      tone: 'from-[#1465F0] to-[#3CA5FF]',
      stepLabel: t('امروز · شروع فوری', 'Today · Instant Access'),
      title: t(
        `فعال‌سازی خودکار روزی ${trialVolLabel}`,
        `${trialVolLabel}/day activated automatically`
      ),
      desc: t(
        'دسترسی باز به همه ۱۲+ لوکیشن پرسرعت و اتصال پایدار، بدون پرداخت هیچ هزینه‌ای.',
        'Full speed across all 12+ global locations completely free of charge.'
      ),
    },
    {
      icon: CalendarClock,
      tone: 'from-[#2563EB] to-[#60A5FA]',
      stepLabel: t(
        `روز ۱ تا ${localizeNumber(policy.trialDays, true)} · دوره تست ویژه`,
        `Days 1–${policy.trialDays} · Full-Speed Trial`
      ),
      title: t(
        `شارژ خودکار هر ۲۴ ساعت (${trialVolLabel})`,
        `Fresh ${trialVolLabel} every 24 hours`
      ),
      desc: t(
        'فرصت کامل برای تست واقعی سرعت و پایداری روی همراه اول، ایرانسل و وای‌فای.',
        'Plenty of time to test speed and anti-disruption stability on your network.'
      ),
    },
    {
      icon: InfinityIcon,
      tone: 'from-[#0FA974] to-[#2BE2A5]',
      stepLabel: t(
        `از روز ${localizeNumber(policy.trialDays + 1, true)} به بعد · رایگان همیشگی`,
        `Day ${policy.trialDays + 1}+ · Free Forever`
      ),
      title: t(
        `ادامه رایگان با روزی ${foreverVolLabel} همیشگی`,
        `Keep ${foreverVolLabel}/day free forever`
      ),
      desc: t(
        'بدون قطع ناگهانی، بدون تبلیغات و بدون پرداخت هیچ هزینه‌ای؛ هر زمان خواستید می‌توانید نامحدود شوید.',
        'Zero surprise blocks, zero ads, zero charges—upgrade to unlimited only if you want.'
      ),
    },
  ];

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="trial-splash"
          data-testid="trial-splash-modal"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22 }}
          className={`absolute inset-0 z-50 flex flex-col overflow-hidden ${
            darkTheme
              ? 'bg-gradient-to-b from-[#07142B] via-[#0B162C] to-[#0E1117] text-white'
              : 'bg-gradient-to-b from-[#0A2563] via-[#103686] to-[#FFFFFF] text-[#0E1626]'
          }`}
        >
          {/* Ambient Luminous Top Aura */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 inset-x-0 h-[300px] blur-3xl opacity-65"
            style={{
              background:
                'radial-gradient(circle at 50% 35%, rgba(56, 178, 255, 0.55), rgba(20, 101, 240, 0.22) 55%, transparent 78%)',
            }}
          />

          {/* Top Close Button */}
          <div className="relative z-10 flex items-center justify-end px-5 pt-5">
            <button
              type="button"
              aria-label={t('بستن', 'Close')}
              onClick={onClose}
              className="w-9 h-9 rounded-full bg-white/14 hover:bg-white/24 backdrop-blur-md border border-white/20 text-white flex items-center justify-center transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Animated Brand Hero */}
          <div className="relative z-10 flex flex-col items-center text-center px-6 pt-0 pb-4 text-white">
            <motion.div
              initial={{ y: -28, scale: 0.72, opacity: 0 }}
              animate={{ y: 0, scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 230, damping: 20, delay: 0.05 }}
              className="relative mb-3"
            >
              <motion.span
                aria-hidden="true"
                animate={{ scale: [1, 1.12, 1], opacity: [0.35, 0.6, 0.35] }}
                transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
                className="absolute -inset-4 rounded-[32px] bg-[#3CA5FF]/35 blur-xl"
              />
              <div className="relative rounded-[24px] p-1 bg-white/15 backdrop-blur-md border border-white/30 shadow-[0_18px_40px_rgba(4,16,48,0.45)]">
                <PersiaLogoMark size={66} variant="icon" />
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.12 }}
              className="space-y-1"
            >
              <div className="text-[11px] font-bold tracking-wide text-sky-200">
                {t('مسیر شفاف هدیه خوش‌آمدگویی', 'Transparent Welcome Trial Timeline')}
              </div>
              <h2 className="text-[21px] leading-snug font-extrabold tracking-tight text-white">
                {t(
                  `${localizeNumber(policy.trialDays, true)} روز تست رایگان · روزی ${trialVolLabel}`,
                  `${policy.trialDays} Days Free · ${trialVolLabel}/Day`
                )}
              </h2>
              <p className="text-[11.5px] text-sky-100/85 max-w-[295px] mx-auto leading-relaxed">
                {t(
                  'دقیقاً بدانید در هر روز چه سهمیه‌ای دارید؛ بدون پرداخت هیچ هزینه‌ای.',
                  'See exactly how your free daily allowance works—completely free of charge.'
                )}
              </p>
            </motion.div>
          </div>

          {/* Visual 3-Step Risk-Reduction Timeline Sheet */}
          <motion.div
            initial={{ y: 28, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 280, damping: 28, delay: 0.16 }}
            className={`relative z-10 flex-1 rounded-t-[32px] px-5 pt-5 pb-5 flex flex-col justify-between overflow-hidden ${
              darkTheme
                ? 'bg-[#121722] border-t border-white/[0.10] text-white'
                : 'bg-white text-[#0E1626] shadow-[0_-14px_34px_rgba(8,24,62,0.22)]'
            }`}
          >
            {/* Vertical Timeline Container */}
            <div className="relative overflow-y-auto space-y-3.5 pe-0.5">
              {/* Vertical Luminous Spine */}
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute top-5 bottom-[86px] w-[2px] rounded-full ${
                  isFa ? 'right-[17px]' : 'left-[17px]'
                } bg-gradient-to-b from-[#1465F0] via-[#3CA5FF] to-[#17C48B] opacity-40`}
              />

              {timelineSteps.map((step, idx) => {
                const Icon = step.icon;
                return (
                  <motion.div
                    key={step.stepLabel}
                    initial={{ opacity: 0, x: isFa ? 14 : -14 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.2 + idx * 0.07 }}
                    className="relative flex items-start gap-3 text-start"
                  >
                    <span
                      className={`relative z-10 w-9 h-9 rounded-[12px] inline-flex items-center justify-center shrink-0 border ring-4 ${
                        darkTheme ? 'ring-[#121722]' : 'ring-white'
                      } ${
                        idx === 2
                          ? darkTheme
                            ? 'bg-[#17C48B]/16 text-[#34DCA3] border-[#17C48B]/25'
                            : 'bg-[#EAFAF4] text-[#0E9368] border-[#CBEFE2]'
                          : darkTheme
                            ? 'bg-[#2292FF]/16 text-[#66BCFF] border-[#3CA5FF]/25'
                            : 'bg-[#EDF4FF] text-[#1465F0] border-[#D6E7FF]'
                      }`}
                    >
                      <Icon className="w-4 h-4" strokeWidth={1.75} />
                    </span>

                    <div
                      className={`flex-1 min-w-0 rounded-[20px] p-3 border ${
                        darkTheme
                          ? 'bg-[#171E2D] border-white/[0.07]'
                          : 'bg-[#F7FAFF] border-[#E7EFFA]'
                      }`}
                    >
                      <div
                        className={`text-[10.5px] font-extrabold ${
                          idx === 2
                            ? 'text-[#12A374]'
                            : darkTheme
                              ? 'text-[#66BCFF]'
                              : 'text-[#1465F0]'
                        }`}
                      >
                        {step.stepLabel}
                      </div>
                      <div className="text-[13px] font-extrabold leading-snug mt-0.5">
                        {step.title}
                      </div>
                      <div
                        className={`text-[11px] leading-relaxed mt-0.5 ${
                          darkTheme ? 'text-[#909BB0]' : 'text-[#64748B]'
                        }`}
                      >
                        {step.desc}
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>

            {/* Bottom Risk-Reversal Action Stack */}
            <div className="pt-3.5 space-y-2 shrink-0">
              <button
                type="button"
                data-testid="trial-splash-start-btn"
                onClick={onClose}
                className="w-full h-[50px] rounded-full bg-gradient-to-r from-[#1465F0] via-[#2182FF] to-[#3CA5FF] text-white text-[14px] font-bold shadow-[0_12px_28px_rgba(20,101,240,0.36)] active:scale-[0.98] transition-transform"
              >
                {t('شروع اتصال رایگان', 'Start Free Connection')}
              </button>

              <div
                className={`flex items-center justify-center gap-1.5 text-[10.5px] font-semibold ${
                  darkTheme ? 'text-[#8F9BB0]' : 'text-[#64748B]'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#17C48B] shrink-0" />
                <span>
                  {t(
                    'بدون پرداخت هیچ هزینه‌ای · کاملاً بدون تبلیغات',
                    'Completely free of charge · Zero ads'
                  )}
                </span>
              </div>

              <button
                type="button"
                data-testid="trial-splash-compare-btn"
                onClick={() => {
                  onClose();
                  onUpgradePlans();
                }}
                className={`w-full h-[38px] rounded-full text-[12px] font-bold inline-flex items-center justify-center transition-colors ${
                  darkTheme
                    ? 'text-[#60BAFF] hover:bg-white/[0.05]'
                    : 'text-[#1465F0] hover:bg-[#EFF6FF]'
                }`}
              >
                {t('مقایسه با اشتراک نامحدود', 'Compare Unlimited Plans')}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
