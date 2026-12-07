'use client';

import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  EyeOff,
  LogOut,
  Send,
  ShieldCheck,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { PersiaLogoMark } from './PersiaCanvasVisuals';
import {
  formatDataVolumeCompact,
  type AllowanceSnapshot,
} from '@/lib/allowance-policy';
import {
  formatDailyPocketPrice,
  formatNumberWithCommas,
  formatToman,
  getPlanLabels,
  getSubscriptionPlans,
  type SubscriptionPlanId,
} from '@/lib/paywall-plans';
import { localizeNumber, triggerHaptic } from '@/lib/ux-craft';

interface DeviceItem {
  id: string;
  label: string;
  isCurrent: boolean;
}

interface AccountSubscriptionViewProps {
  isFa: boolean;
  darkTheme: boolean;
  showNoLogsClaim?: boolean;
  emailInput: string;
  telegramSupportUrl: string;
  allowance: AllowanceSnapshot;
  planUsers: 1 | 2;
  setPlanUsers: (v: 1 | 2) => void;
  selectedPlanId: SubscriptionPlanId;
  setSelectedPlanId: (id: SubscriptionPlanId) => void;
  devices: DeviceItem[];
  onRevokeDevice: (id: string) => void;
  onSubscribe: () => void;
  onOpenPaywall?: () => void;
  onSignOut: () => void;
  onRequestDelete: () => void;
}

/**
 * Unified Apple Liquid Glass Account & Subscription Screen:
 * - Same continuous atmospheric sapphire canvas, pinned glass header, and floating
 *   Liquid Glass Bottom Nav clearance as Home and Locations.
 * - Designed around User Intent & Content Structure: live membership/allowance status,
 *   effortless 3-second plan comparison with animated 1/2-user price morphs, clear
 *   selected-plan primary CTA, animated device revocation with empty state, and live
 *   Admin-synced Telegram support shortcut.
 */
export function AccountSubscriptionView({
  isFa,
  darkTheme,
  showNoLogsClaim = true,
  emailInput,
  telegramSupportUrl,
  allowance,
  planUsers,
  setPlanUsers,
  selectedPlanId,
  setSelectedPlanId,
  devices,
  onRevokeDevice,
  onSubscribe,
  onOpenPaywall,
  onSignOut,
  onRequestDelete,
}: AccountSubscriptionViewProps) {
  const t = (fa: string, en: string) => (isFa ? fa : en);
  const mutedText = darkTheme ? 'text-[#8F9BB0]' : 'text-[#5B6B85]';

  const glassCardClass = darkTheme
    ? 'bg-[#161D2C]/76 backdrop-blur-2xl border border-white/[0.11] shadow-[0_14px_34px_rgba(0,0,0,0.38),inset_0_1px_1px_rgba(255,255,255,0.12)]'
    : 'bg-white/80 backdrop-blur-2xl border border-white/92 shadow-[0_10px_28px_rgba(16,42,96,0.065),inset_0_1px_1px_rgba(255,255,255,0.96)]';

  const plans = getSubscriptionPlans(planUsers);
  const activePlan = plans.find((p) => p.id === selectedPlanId) ?? plans[0];
  const activeLabels = getPlanLabels(activePlan, isFa);

  const membershipTitle = allowance.isUnlimited
    ? t('اشتراک نامحدود فعال', 'Unlimited Plan Active')
    : allowance.isExhausted
      ? t('سهمیه رایگان امروز تمام شد', 'Daily Free Limit Reached')
      : allowance.isTrialPhase
        ? t(
            `تست رایگان · روز ${localizeNumber(allowance.trialDayNumber, true)} از ${localizeNumber(allowance.trialTotalDays, true)}`,
            `Free Trial · Day ${allowance.trialDayNumber} of ${allowance.trialTotalDays}`
          )
        : t('سهمیه رایگان همیشگی', 'Free Forever Allowance');

  const membershipBadge = allowance.isUnlimited
    ? t('نامحدود', 'Unlimited')
    : allowance.isExhausted
      ? t('نیاز به ارتقا', 'Upgrade')
      : t('فعال', 'Active');

  return (
    <div
      className={`relative flex-1 flex flex-col overflow-hidden ${
        darkTheme
          ? 'bg-gradient-to-b from-[#0A1326] via-[#0C111C] to-[#0B0E16]'
          : 'bg-gradient-to-b from-[#DCEBFF] via-[#EDF5FF] to-[#E5F0FF]'
      }`}
    >
      {/* Ambient Sapphire Atmospheric Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 inset-x-0 h-[280px] blur-3xl"
        style={{
          background: allowance.isExhausted
            ? darkTheme
              ? 'radial-gradient(ellipse at 50% 20%, rgba(244,63,94,0.28), rgba(14,42,102,0.08) 58%, transparent 80%)'
              : 'radial-gradient(ellipse at 50% 18%, rgba(244,63,94,0.20), rgba(20,101,240,0.06) 58%, transparent 82%)'
            : darkTheme
              ? 'radial-gradient(ellipse at 50% 20%, rgba(34,146,255,0.28), rgba(14,42,102,0.10) 58%, transparent 80%)'
              : 'radial-gradient(ellipse at 50% 18%, rgba(56,168,255,0.28), rgba(20,101,240,0.08) 58%, transparent 82%)',
        }}
      />

      {/* ── PINNED FLOATING LIQUID GLASS HEADER ── */}
      <div className="relative z-30 shrink-0 px-4 pt-5 pb-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="rounded-[13px] shadow-[0_8px_18px_rgba(20,101,240,0.22)] shrink-0">
              <PersiaLogoMark size={36} variant="icon" />
            </div>
            <div className="min-w-0">
              <h2
                className={`text-[20px] leading-tight font-extrabold tracking-tight truncate ${
                  darkTheme ? 'text-white' : 'text-[#0B1730]'
                }`}
              >
                {t('حساب و اشتراک', 'Account & Plans')}
              </h2>
              <div dir="ltr" className={`text-[11px] truncate text-start ${mutedText}`}>
                {emailInput}
              </div>
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1 text-[11px] font-bold shrink-0 ${
              allowance.isExhausted
                ? 'text-rose-500'
                : allowance.isUnlimited
                  ? 'text-[#17C48B]'
                  : darkTheme
                    ? 'text-[#66BCFF]'
                    : 'text-[#1465F0]'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{membershipBadge}</span>
          </span>
        </div>
      </div>

      {/* ── SCROLLABLE LIQUID GLASS BODY (Clears Floating Bottom Nav) ── */}
      <div className="relative z-10 flex-1 overflow-y-auto px-4 pt-1 pb-28 space-y-4">
        {/* Live Membership & Daily Allowance Hero Glass Card */}
        <div
          data-testid="account-membership-card"
          className={`rounded-[26px] p-4 transition-colors ${
            allowance.isExhausted
              ? darkTheme
                ? 'bg-[#2A131C]/86 backdrop-blur-2xl border border-[#FF5B79]/45 text-white shadow-[0_14px_34px_rgba(45,6,18,0.45)]'
                : 'bg-[#FFF3F5]/92 backdrop-blur-2xl border border-[#FCA5B5] text-[#4C0D1B] shadow-[0_12px_28px_rgba(180,24,62,0.12)]'
              : allowance.isUnlimited
                ? darkTheme
                  ? 'bg-gradient-to-br from-[#0F274B]/90 via-[#12203A]/88 to-[#0E2B2A]/84 backdrop-blur-2xl border border-[#3CA5FF]/45 text-white shadow-[0_16px_36px_rgba(0,0,0,0.42)]'
                  : 'bg-gradient-to-br from-[#0D337A] via-[#1465F0] to-[#1D8FFF] text-white shadow-[0_16px_34px_rgba(20,101,240,0.28)]'
                : glassCardClass
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div
                className={`text-[10.5px] font-bold ${
                  allowance.isUnlimited
                    ? 'text-sky-100/80'
                    : allowance.isExhausted
                      ? darkTheme
                        ? 'text-[#FF9AB0]'
                        : 'text-[#B91C3C]'
                      : mutedText
                }`}
              >
                {t('وضعیت فعلی اشتراک', 'Current Membership')}
              </div>
              <div className="text-[16px] font-extrabold tracking-tight flex items-center gap-2 mt-0.5">
                <span className="truncate">{membershipTitle}</span>
              </div>
            </div>
            <div className="text-end shrink-0">
              <div
                className={`text-[11px] font-bold tabular-nums ${
                  allowance.isUnlimited ? 'text-white' : mutedText
                }`}
              >
                {t(
                  `${localizeNumber(devices.length, true)} از ${localizeNumber(planUsers, true)} دستگاه`,
                  `${devices.length}/${planUsers} devices`
                )}
              </div>
            </div>
          </div>

          {!allowance.isUnlimited && (
            <div className="mt-3">
              <div
                className={`h-[6px] w-full rounded-full overflow-hidden ${
                  allowance.isExhausted
                    ? darkTheme
                      ? 'bg-[#FF5B79]/25'
                      : 'bg-[#FBC5D0]'
                    : darkTheme
                      ? 'bg-white/[0.10]'
                      : 'bg-[#DCE6F5]'
                }`}
              >
                <motion.div
                  initial={false}
                  animate={{ width: `${Math.max(4, Math.round(allowance.usageRatio * 100))}%` }}
                  transition={{ type: 'spring', stiffness: 180, damping: 24 }}
                  className={`h-full rounded-full ${
                    allowance.isExhausted
                      ? 'bg-gradient-to-r from-[#F43F5E] to-[#FF6B86]'
                      : 'bg-gradient-to-r from-[#1465F0] via-[#268EFF] to-[#2BE2A5]'
                  }`}
                />
              </div>
              <div
                className={`mt-2 flex items-center justify-between gap-2 text-[10.5px] font-semibold tabular-nums ${
                  allowance.isExhausted
                    ? darkTheme
                      ? 'text-[#FFA1B3]'
                      : 'text-[#B91C3C]'
                    : mutedText
                }`}
              >
                <span>
                  {isFa ? (
                    <>
                      <bdi dir="ltr" className="font-mono font-bold">
                        {formatDataVolumeCompact(allowance.usedMb)}
                      </bdi>{' '}
                      از{' '}
                      <bdi dir="ltr" className="font-mono font-bold">
                        {formatDataVolumeCompact(allowance.dailyLimitMb)}
                      </bdi>{' '}
                      امروز
                    </>
                  ) : (
                    `${formatDataVolumeCompact(allowance.usedMb)} / ${formatDataVolumeCompact(allowance.dailyLimitMb)} today`
                  )}
                </span>
                <span>
                  {isFa ? (
                    <>
                      ریست <bdi dir="ltr" className="font-mono">{allowance.resetCountdown}</bdi>
                    </>
                  ) : (
                    `Resets ${allowance.resetCountdown}`
                  )}
                </span>
              </div>

              {onOpenPaywall && (
                <button
                  type="button"
                  data-testid="account-open-paywall-btn"
                  onClick={onOpenPaywall}
                  className={`mt-3 w-full py-2 px-3 rounded-[16px] text-[11px] font-bold flex items-center justify-between transition-colors ${
                    allowance.isExhausted
                      ? 'bg-rose-500 text-white shadow-sm'
                      : darkTheme
                        ? 'bg-white/[0.07] hover:bg-white/[0.11] text-[#66BCFF]'
                        : 'bg-[#EAF3FF] hover:bg-[#DCEBFF] text-[#1465F0]'
                  }`}
                >
                  <span>
                    {allowance.isExhausted
                      ? t('رفع محدودیت و مقایسه پلن نامحدود', 'Remove Limit · View Unlimited')
                      : t('مقایسه کامل رایگان و نامحدود', 'Compare Free vs. Unlimited')}
                  </span>
                  {isFa ? (
                    <ChevronLeft className="w-3.5 h-3.5 shrink-0" strokeWidth={1.85} />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 shrink-0" strokeWidth={1.85} />
                  )}
                </button>
              )}
            </div>
          )}
        </div>

        {/* ── PLAN SELECTION SECTION (Built Around 3-Second Comparison Intent) ── */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="min-w-0">
              <h3
                className={`text-[15.5px] font-extrabold tracking-tight whitespace-nowrap ${
                  darkTheme ? 'text-white' : 'text-[#0B1730]'
                }`}
              >
                {t('اشتراک نامحدود', 'Unlimited Plans')}
              </h3>
              <p className={`text-[11px] mt-0.5 ${mutedText}`}>
                {t('تمام لوکیشن‌ها · سرعت کامل · بدون تبلیغ', 'All locations · Full speed · Zero ads')}
              </p>
            </div>

            {/* Spring-Animated 1 / 2 Users Liquid Glass Segmented Control */}
            <div
              className={`inline-flex p-1 rounded-full shrink-0 backdrop-blur-2xl ${
                darkTheme
                  ? 'bg-[#141C2B]/85 border border-white/[0.11]'
                  : 'bg-white/75 border border-white/95 shadow-[0_6px_16px_rgba(16,42,96,0.05)]'
              }`}
            >
              {([1, 2] as const).map((cnt) => {
                const active = planUsers === cnt;
                return (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => setPlanUsers(cnt)}
                    className={`relative px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap transition-colors ${
                      active
                        ? 'text-white'
                        : mutedText
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="planUsersLiquidPill"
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

          {/* 3 Clean Scannable Liquid Glass Plan Cards with Anchor Strikethrough & Daily Framing */}
          <div className="space-y-2">
            {plans.map((plan) => {
              const isSel = selectedPlanId === plan.id;
              const labels = getPlanLabels(plan, isFa);
              return (
                <button
                  key={plan.id}
                  type="button"
                  onClick={() => setSelectedPlanId(plan.id)}
                  className={`w-full rounded-[24px] p-3.5 text-start transition-all active:scale-[0.99] ${
                    isSel
                      ? darkTheme
                        ? 'bg-[#16243D]/90 backdrop-blur-2xl border border-[#3CA5FF]/70 shadow-[0_14px_30px_rgba(20,101,240,0.22),inset_0_1px_1px_rgba(120,200,255,0.24)]'
                        : 'bg-white/95 backdrop-blur-2xl border border-[#258BFF]/75 shadow-[0_12px_28px_rgba(20,101,240,0.14),inset_0_1px_1px_rgba(255,255,255,1)]'
                      : glassCardClass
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
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`text-[14px] font-extrabold ${
                              darkTheme ? 'text-white' : 'text-[#0B1730]'
                            }`}
                          >
                            {labels.title}
                          </span>
                        </div>
                        <div className={`text-[11px] mt-0.5 font-semibold whitespace-nowrap ${mutedText}`}>
                          <span className={plan.isBestValue ? 'text-[#12A374] font-bold' : ''}>
                            {formatDailyPocketPrice(plan.dailyEquivalentToman, isFa)}
                          </span>
                        </div>
                        {labels.badge && (
                          <div
                            className={`text-[10.5px] font-bold mt-1 ${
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

                    {/* Anchored Price with Strikethrough + Functional Morph on 1/2-User Toggle */}
                    <div className="text-end shrink-0 overflow-hidden">
                      {plan.anchorPriceToman && (
                        <div className={`text-[10.5px] line-through tabular-nums opacity-65 ${mutedText}`}>
                          {formatNumberWithCommas(plan.anchorPriceToman, isFa)}
                        </div>
                      )}
                      <AnimatePresence mode="wait" initial={false}>
                        <motion.div
                          key={`${plan.id}-${planUsers}`}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          transition={{ duration: 0.15 }}
                          className={`text-[13.5px] font-extrabold tabular-nums ${
                            darkTheme ? 'text-white' : 'text-[#0B1730]'
                          }`}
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

          {/* Primary Action CTA with Selected Plan Clarity + Trust Micro-Bar */}
          <motion.button
            type="button"
            whileTap={{ scale: 0.98 }}
            onClick={onSubscribe}
            className="w-full h-[50px] rounded-full bg-gradient-to-r from-[#1465F0] via-[#2182FF] to-[#3CA5FF] text-white text-[13.5px] font-bold shadow-[0_14px_30px_rgba(20,101,240,0.34)] flex items-center justify-center"
          >
            {t(
              `فعال‌سازی پلن ${activeLabels.shortTitle} · ${formatToman(activePlan.priceToman, isFa)}`,
              `Activate ${activeLabels.shortTitle} · ${formatToman(activePlan.priceToman, isFa)}`
            )}
          </motion.button>

          <div className={`flex items-center justify-center gap-3 pt-0.5 text-[10px] font-bold flex-wrap ${mutedText}`}>
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-[#17C48B]" />
              <span>{t('فعال‌سازی آنی', 'Instant activation')}</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <Send className="w-3 h-3 text-[#229ED9]" />
              <span>{t('پشتیبانی تلگرام', 'Telegram support')}</span>
            </span>
            {showNoLogsClaim && (
              <span className="inline-flex items-center gap-1">
                <EyeOff className="w-3 h-3 text-[#2292FF]" />
                <span>{t('بدون ثبت فعالیت', 'No-logs privacy')}</span>
              </span>
            )}
          </div>
        </div>

        {/* ── CONNECTED DEVICES CARD (Animated Removal + Real Empty State) ── */}
        <div className={`rounded-[24px] p-4 space-y-2.5 ${glassCardClass}`}>
          <div className="flex items-center justify-between">
            <span
              className={`text-[12.5px] font-extrabold ${
                darkTheme ? 'text-white' : 'text-[#0B1730]'
              }`}
            >
              {t('دستگاه‌های متصل', 'Connected Devices')}
            </span>
            <span className={`text-[11px] font-semibold tabular-nums ${mutedText}`}>
              {t(`${localizeNumber(devices.length, true)} فعال`, `${devices.length} active`)}
            </span>
          </div>

          {devices.length === 0 ? (
            <div className={`py-4 text-center text-[11.5px] ${mutedText}`}>
              {t('هیچ دستگاه فعالی متصل نیست.', 'No active devices linked.')}
            </div>
          ) : (
            <div className={`divide-y ${darkTheme ? 'divide-white/[0.06]' : 'divide-[#E7EFFA]'}`}>
              <AnimatePresence initial={false}>
                {devices.map((d) => (
                  <motion.div
                    key={d.id}
                    layout
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.18 }}
                    className="py-2.5 first:pt-1 last:pb-0 flex items-center justify-between gap-2 text-xs overflow-hidden"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                          darkTheme ? 'bg-[#1E2B42] text-[#66BCFF]' : 'bg-[#EAF3FF] text-[#1465F0]'
                        }`}
                      >
                        <Smartphone className="w-4 h-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="font-bold truncate">{d.label}</div>
                        {d.isCurrent && (
                          <div className={`text-[10.5px] ${mutedText}`}>
                            {t('دستگاه فعلی', 'This device')}
                          </div>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRevokeDevice(d.id)}
                      className="text-rose-500 hover:text-rose-400 font-bold text-[11.5px] px-2.5 py-1 rounded-full hover:bg-rose-500/10 transition-colors"
                    >
                      {t('حذف', 'Remove')}
                    </button>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          )}
        </div>

        {/* ── SUPPORT & ACCOUNT MANAGEMENT GLASS CARD (Uniform Squircle Icon Wells) ── */}
        <div
          className={`rounded-[24px] divide-y px-3.5 ${glassCardClass} ${
            darkTheme ? 'divide-white/[0.06]' : 'divide-[#E7EFFA]'
          }`}
        >
          <a
            href={telegramSupportUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => triggerHaptic('tap')}
            className="w-full py-3 flex items-center justify-between text-xs font-bold group"
          >
            <span className="inline-flex items-center gap-3">
              <span
                className={`w-8 h-8 rounded-[10px] inline-flex items-center justify-center shrink-0 border ${
                  darkTheme
                    ? 'bg-[#2AABEE]/16 text-[#5CC4F8] border-[#2AABEE]/22'
                    : 'bg-[#EAF6FE] text-[#178BC4] border-white/95'
                }`}
              >
                <Send className="w-[15px] h-[15px]" strokeWidth={1.75} />
              </span>
              <span className="text-[#1B92CE] group-hover:text-[#2AABEE] transition-colors">
                {t('پشتیبانی تلگرام', 'Telegram Support')}
              </span>
            </span>
            {isFa ? (
              <ChevronLeft className="w-4 h-4 text-[#229ED9] shrink-0" strokeWidth={1.75} />
            ) : (
              <ChevronRight className="w-4 h-4 text-[#229ED9] shrink-0" strokeWidth={1.75} />
            )}
          </a>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('tap');
              onSignOut();
            }}
            className="w-full py-3 flex items-center gap-3 text-xs font-semibold text-start hover:opacity-80 transition-opacity"
          >
            <span
              className={`w-8 h-8 rounded-[10px] inline-flex items-center justify-center shrink-0 border ${
                darkTheme
                  ? 'bg-white/[0.06] text-[#9BA8BE] border-white/[0.09]'
                  : 'bg-[#F0F4FA] text-[#556580] border-white/95'
              }`}
            >
              <LogOut className="w-[15px] h-[15px]" strokeWidth={1.75} />
            </span>
            <span>{t('خروج از حساب کاربری', 'Sign Out')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('warning');
              onRequestDelete();
            }}
            className="w-full py-3 flex items-center gap-3 text-xs font-semibold text-rose-500 text-start hover:opacity-80 transition-opacity"
          >
            <span className="w-8 h-8 rounded-[10px] bg-rose-500/12 border border-rose-500/20 text-rose-500 inline-flex items-center justify-center shrink-0">
              <Trash2 className="w-[15px] h-[15px]" strokeWidth={1.75} />
            </span>
            <span>{t('حذف دائمی حساب', 'Delete Account')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
