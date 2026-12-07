'use client';

import React, { useMemo } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  EyeOff,
  Gamepad2,
  Infinity as InfinityIcon,
  Minus,
  Send,
  ShieldCheck,
  Smartphone,
  X,
  Zap,
} from 'lucide-react';
import { PersiaLogoMark } from './PersiaCanvasVisuals';
import type { AllowanceSnapshot } from '@/lib/allowance-policy';
import {
  formatDailyPocketPrice,
  formatNumberWithCommas,
  formatToman,
  getPlanLabels,
  getSubscriptionPlans,
  type SubscriptionPlanId,
} from '@/lib/paywall-plans';

interface PaywallSheetProps {
  open: boolean;
  isFa: boolean;
  darkTheme: boolean;
  showNoLogsClaim: boolean;
  allowance: AllowanceSnapshot;
  planUsers: 1 | 2;
  setPlanUsers: (v: 1 | 2) => void;
  selectedPlanId: SubscriptionPlanId;
  setSelectedPlanId: (id: SubscriptionPlanId) => void;
  onClose: () => void;
  onSubscribe: () => void;
}

/**
 * Dedicated Mobbin-Backed Apple Liquid Glass Paywall Sheet:
 * - Dynamic context-aware hero (adapts immediately when daily free allowance is exhausted).
 * - Outcome-driven Free vs. Unlimited Liquid Glass comparison stack.
 * - Pre-selected Annual plan with anchor strikethrough pricing, exact discount %,
 *   and daily pocket-change framing ("فقط روزی ۳,۸۰۰ تومان").
 * - Sticky bottom Liquid Glass footer with Trust Micro-Bar + primary CTA.
 */
export function PaywallSheet({
  open,
  isFa,
  darkTheme,
  showNoLogsClaim,
  allowance,
  planUsers,
  setPlanUsers,
  selectedPlanId,
  setSelectedPlanId,
  onClose,
  onSubscribe,
}: PaywallSheetProps) {
  const t = (fa: string, en: string) => (isFa ? fa : en);
  const mutedText = darkTheme ? 'text-[#8F9BB0]' : 'text-[#5B6B85]';
  const primaryText = darkTheme ? 'text-[#F5F8FC]' : 'text-[#0B1730]';

  const plans = useMemo(() => getSubscriptionPlans(planUsers), [planUsers]);
  const activePlan = plans.find((p) => p.id === selectedPlanId) ?? plans[0];
  const activeLabels = getPlanLabels(activePlan, isFa);

  const glassCardClass = darkTheme
    ? 'bg-[#161D2C]/80 backdrop-blur-2xl border border-white/[0.11] shadow-[0_14px_34px_rgba(0,0,0,0.40),inset_0_1px_1px_rgba(255,255,255,0.12)]'
    : 'bg-white/84 backdrop-blur-2xl border border-white/95 shadow-[0_10px_28px_rgba(16,42,96,0.07),inset_0_1px_1px_rgba(255,255,255,0.96)]';

  const selectedCardClass = darkTheme
    ? 'bg-[#16253F]/94 backdrop-blur-2xl border border-[#3CA5FF]/75 shadow-[0_14px_30px_rgba(20,101,240,0.26),inset_0_1px_1px_rgba(120,200,255,0.26)]'
    : 'bg-white/98 backdrop-blur-2xl border border-[#258BFF]/80 shadow-[0_14px_30px_rgba(20,101,240,0.16),inset_0_1px_1px_rgba(255,255,255,1)]';

  const comparisonRows = [
    {
      icon: InfinityIcon,
      label: t('حجم مصرفی', 'Data Allowance'),
      free: t('۱۰۰ مگ / ۱ گیگ', '100MB / 1GB'),
      pro: t('کاملاً نامحدود', 'Unlimited'),
    },
    {
      icon: Gamepad2,
      label: t('سرورهای گیمینگ', 'Gaming Servers'),
      free: null as string | null,
      pro: t('باز و اختصاصی', 'Unlocked'),
    },
    {
      icon: Smartphone,
      label: t('دستگاه هم‌زمان', 'Simultaneous Devices'),
      free: t('۱ دستگاه', '1 device'),
      pro: t('تا ۲ دستگاه', 'Up to 2'),
    },
    {
      icon: Zap,
      label: t('سرعت و اولویت شبکه', 'Network Priority'),
      free: t('استاندارد', 'Standard'),
      pro: t('حداکثر سرعت', 'Max Speed'),
    },
  ];

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="paywall-sheet"
          data-testid="paywall-sheet"
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          className={`absolute inset-0 z-50 flex flex-col overflow-hidden ${
            darkTheme
              ? 'bg-gradient-to-b from-[#0A1326] via-[#0C111C] to-[#090D14] text-white'
              : 'bg-gradient-to-b from-[#DCEBFF] via-[#EEF5FF] to-[#E4F0FF] text-[#0B1730]'
          }`}
        >
          {/* Ambient Luminous Atmospheric Halo */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 inset-x-0 h-[280px] blur-3xl"
            style={{
              background: allowance.isExhausted
                ? darkTheme
                  ? 'radial-gradient(ellipse at 50% 18%, rgba(244,63,94,0.34), rgba(20,101,240,0.14) 55%, transparent 80%)'
                  : 'radial-gradient(ellipse at 50% 16%, rgba(244,63,94,0.22), rgba(20,101,240,0.10) 55%, transparent 82%)'
                : darkTheme
                  ? 'radial-gradient(ellipse at 50% 18%, rgba(34,146,255,0.34), rgba(14,42,102,0.12) 55%, transparent 80%)'
                  : 'radial-gradient(ellipse at 50% 16%, rgba(56,168,255,0.32), rgba(20,101,240,0.10) 55%, transparent 82%)',
            }}
          />

          {/* ── PINNED TOP BAR ── */}
          <div className="relative z-20 shrink-0 px-4 pt-5 pb-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="rounded-[12px] shadow-[0_8px_18px_rgba(20,101,240,0.24)] shrink-0">
                <PersiaLogoMark size={32} variant="icon" />
              </div>
              <div className="min-w-0">
                <div
                  className={`text-[11px] font-extrabold tracking-wide ${
                    allowance.isExhausted
                      ? 'text-rose-500'
                      : darkTheme
                        ? 'text-[#66BCFF]'
                        : 'text-[#1465F0]'
                  }`}
                >
                  {allowance.isExhausted
                    ? t('سقف سهمیه روزانه پر شد', 'Daily Free Limit Reached')
                    : t('پرشیا پینگ نامحدود', 'Persia Ping Unlimited')}
                </div>
              </div>
            </div>

            <button
              type="button"
              aria-label={t('بستن صفحه ارتقا', 'Close upgrade sheet')}
              onClick={onClose}
              className={`w-9 h-9 rounded-full flex items-center justify-center backdrop-blur-2xl border transition-colors ${
                darkTheme
                  ? 'bg-[#171F30]/82 hover:bg-[#1F2A40] border-white/[0.14] text-white'
                  : 'bg-white/85 hover:bg-white border-white/95 text-[#0B1730] shadow-[0_6px_16px_rgba(16,42,96,0.08)]'
              }`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* ── SCROLLABLE VALUE STACK & PLAN CARDS ── */}
          <div className="relative z-10 flex-1 overflow-y-auto px-4 pt-1 pb-4 space-y-3.5">
            {/* Outcome-Focused Hero */}
            <div className="text-center px-1">
              <h2 className={`text-[21px] leading-[1.28] font-extrabold tracking-tight ${primaryText}`}>
                {allowance.isExhausted
                  ? t('بدون انتظار، نامحدود متصل بمانید', 'Keep Connecting Without Limits')
                  : t('اینترنت آزاد، نامحدود و همیشه پایدار', 'Truly Unlimited, Unstoppable Speed')}
              </h2>
              <p className={`text-[11.5px] leading-relaxed mt-1 max-w-[300px] mx-auto ${mutedText}`}>
                {allowance.isExhausted
                  ? t(
                      'سهمیه رایگان امروز شما تمام شده؛ با اشتراک نامحدود همین لحظه بدون محدودیت حجم ادامه دهید.',
                      'Today’s free allowance is used up. Upgrade now for instant unlimited data.'
                    )
                  : t(
                      'سرعت کامل روی ۱۲+ کشور، سرورهای اختصاصی گیمینگ و بدون محدودیت حجم روزانه.',
                      'Full speed across 12+ countries, low-ping gaming routes, and zero daily caps.'
                    )}
              </p>
            </div>

            {/* Compact Outcome Comparison Card (Free vs Unlimited) */}
            <div className={`rounded-[24px] p-3.5 ${glassCardClass}`}>
              <div className="grid grid-cols-[1fr_76px_88px] items-center gap-1.5 pb-2 border-b border-current/5 text-[10.5px] font-bold">
                <span className={mutedText}>{t('امکانات کلیدی', 'What You Get')}</span>
                <span className={`text-center ${mutedText}`}>{t('رایگان', 'Free')}</span>
                <span
                  className={`text-center font-extrabold ${
                    darkTheme ? 'text-[#66BCFF]' : 'text-[#1465F0]'
                  }`}
                >
                  {t('نامحدود', 'Unlimited')}
                </span>
              </div>

              <div className={`divide-y ${darkTheme ? 'divide-white/[0.06]' : 'divide-[#E7EFFA]'}`}>
                {comparisonRows.map((row) => {
                  const Icon = row.icon;
                  return (
                    <div
                      key={row.label}
                      className="grid grid-cols-[1fr_76px_88px] items-center gap-1.5 py-2 last:pb-0 text-[11px]"
                    >
                      <span className={`inline-flex items-center gap-1.5 font-bold min-w-0 ${primaryText}`}>
                        <Icon className="w-3.5 h-3.5 text-[#2292FF] shrink-0" strokeWidth={1.8} />
                        <span className="truncate">{row.label}</span>
                      </span>
                      <span className={`text-center text-[10px] font-medium ${mutedText}`}>
                        {row.free ? (
                          row.free
                        ) : (
                          <Minus className="w-3.5 h-3.5 mx-auto opacity-45" />
                        )}
                      </span>
                      <span className="text-center inline-flex items-center justify-center gap-1 text-[10.5px] font-extrabold text-[#12A374]">
                        <Check className="w-3 h-3 shrink-0" strokeWidth={3} />
                        <span className="truncate">{row.pro}</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Plan Selector Header + Spring 1/2 Users Toggle */}
            <div className="flex items-center justify-between gap-2 px-0.5 pt-0.5">
              <span className={`text-[13px] font-extrabold ${primaryText}`}>
                {t('انتخاب پلن مناسب شما', 'Choose Your Plan')}
              </span>

              <div
                className={`inline-flex p-1 rounded-full shrink-0 backdrop-blur-2xl ${
                  darkTheme
                    ? 'bg-[#141C2B]/85 border border-white/[0.11]'
                    : 'bg-white/80 border border-white/95 shadow-[0_6px_16px_rgba(16,42,96,0.05)]'
                }`}
              >
                {([1, 2] as const).map((cnt) => {
                  const active = planUsers === cnt;
                  return (
                    <button
                      key={cnt}
                      type="button"
                      data-testid={`paywall-users-${cnt}`}
                      onClick={() => setPlanUsers(cnt)}
                      className={`relative px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap transition-colors ${
                        active ? 'text-white' : mutedText
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="paywallUsersPill"
                          transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                          className="absolute inset-0 rounded-full bg-gradient-to-r from-[#1465F0] to-[#349DFF] shadow-[0_4px_12px_rgba(20,101,240,0.35)]"
                        />
                      )}
                      <span className="relative z-10">
                        {cnt === 1 ? t('۱ کاربره', '1 User') : t('۲ کاربره', '2 Users')}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3 Scannable Anchored Liquid Glass Plan Cards */}
            <div className="space-y-2">
              {plans.map((plan) => {
                const isSel = selectedPlanId === plan.id;
                const labels = getPlanLabels(plan, isFa);
                return (
                  <button
                    key={plan.id}
                    type="button"
                    data-testid={`paywall-plan-${plan.id}`}
                    onClick={() => setSelectedPlanId(plan.id)}
                    className={`w-full rounded-[24px] p-3.5 text-start transition-all active:scale-[0.99] ${
                      isSel ? selectedCardClass : glassCardClass
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                            isSel
                              ? 'bg-[#1772FF] border-[#1772FF] text-white shadow-[0_4px_10px_rgba(23,114,255,0.35)]'
                              : darkTheme
                                ? 'border-white/25'
                                : 'border-slate-300'
                          }`}
                        >
                          {isSel && <Check className="w-3 h-3" strokeWidth={3} />}
                        </span>

                        <div className="min-w-0">
                          <div className={`text-[14px] font-extrabold leading-snug ${primaryText}`}>
                            {labels.title}
                          </div>

                          {/* Pocket-Change Daily Framing (Single Clean Line — Zero Orphan Wrap) */}
                          <div className={`text-[11px] mt-0.5 font-semibold whitespace-nowrap ${mutedText}`}>
                            <span className={plan.isBestValue ? 'text-[#12A374] font-bold' : ''}>
                              {formatDailyPocketPrice(plan.dailyEquivalentToman, isFa)}
                            </span>
                          </div>

                          {labels.badge && (
                            <div
                              className={`text-[10.5px] font-extrabold mt-0.5 whitespace-nowrap ${
                                plan.isBestValue
                                  ? 'text-[#12A374]'
                                  : darkTheme
                                    ? 'text-[#66BCFF]'
                                    : 'text-[#1465F0]'
                              }`}
                            >
                              {labels.badge}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Anchored Price with Strikethrough */}
                      <div className="text-end shrink-0">
                        {plan.anchorPriceToman && (
                          <div
                            className={`text-[10.5px] line-through tabular-nums opacity-65 ${mutedText}`}
                          >
                            {formatNumberWithCommas(plan.anchorPriceToman, isFa)}
                          </div>
                        )}
                        <AnimatePresence mode="wait" initial={false}>
                          <motion.div
                            key={`${plan.id}-${planUsers}`}
                            initial={{ opacity: 0, y: 5 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -5 }}
                            transition={{ duration: 0.15 }}
                            className={`text-[13.5px] font-extrabold tabular-nums ${primaryText}`}
                          >
                            {formatToman(plan.priceToman, isFa)}
                          </motion.div>
                        </AnimatePresence>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* ── STICKY LIQUID GLASS FOOTER (TRUST MICRO-BAR + PRIMARY CTA) ── */}
          <div
            className={`relative z-20 shrink-0 px-4 pt-2.5 pb-5 backdrop-blur-2xl border-t ${
              darkTheme
                ? 'bg-[#0C121E]/88 border-white/[0.08]'
                : 'bg-[#EDF5FF]/90 border-white/95 shadow-[0_-10px_26px_rgba(16,42,96,0.06)]'
            }`}
          >
            {/* Trust Reassurance Strip */}
            <div className={`flex items-center justify-center gap-3 text-[10px] font-bold mb-2.5 flex-wrap ${mutedText}`}>
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-[#17C48B]" />
                <span>{t('فعال‌سازی آنی', 'Instant activation')}</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <Send className="w-3 h-3 text-[#229ED9]" />
                <span>{t('پشتیبانی مستقیم تلگرام', 'Telegram support')}</span>
              </span>
              {showNoLogsClaim && (
                <span className="inline-flex items-center gap-1">
                  <EyeOff className="w-3 h-3 text-[#2292FF]" />
                  <span>{t('بدون ثبت فعالیت', 'No-logs privacy')}</span>
                </span>
              )}
            </div>

            <motion.button
              type="button"
              data-testid="paywall-primary-cta"
              whileTap={{ scale: 0.98 }}
              onClick={onSubscribe}
              className="w-full h-[50px] rounded-full bg-gradient-to-r from-[#1465F0] via-[#2182FF] to-[#3CA5FF] text-white text-[13.5px] font-bold shadow-[0_14px_30px_rgba(20,101,240,0.36)] flex items-center justify-center"
            >
              {t(
                `فعال‌سازی پلن ${activeLabels.shortTitle} · ${formatToman(activePlan.priceToman, isFa)}`,
                `Activate ${activeLabels.shortTitle} · ${formatToman(activePlan.priceToman, isFa)}`
              )}
            </motion.button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
