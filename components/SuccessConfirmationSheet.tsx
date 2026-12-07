'use client';

import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Gamepad2, Infinity as InfinityIcon, ShieldCheck } from 'lucide-react';
import {
  formatToman,
  getPlanLabels,
  getSubscriptionPlans,
  toPersianDigits,
  type SubscriptionPlanId,
} from '@/lib/paywall-plans';
import { triggerHaptic } from '@/lib/ux-craft';

interface SuccessConfirmationSheetProps {
  open: boolean;
  isFa: boolean;
  darkTheme: boolean;
  planUsers: 1 | 2;
  selectedPlanId: SubscriptionPlanId;
  onContinueToHome: () => void;
}

/**
 * Celebratory Apple Liquid Glass Subscription Success Sheet (Wyatt Mistake #4 + Chris Raroque):
 * Replaces a generic tiny toast after upgrading with a tactile, unmistakable confirmation state
 * showing the activated plan, unlocked perks, and a single crisp action to connect immediately.
 */
export function SuccessConfirmationSheet({
  open,
  isFa,
  darkTheme,
  planUsers,
  selectedPlanId,
  onContinueToHome,
}: SuccessConfirmationSheetProps) {
  const t = (fa: string, en: string) => (isFa ? fa : en);
  const mutedText = darkTheme ? 'text-[#9BA8BE]' : 'text-[#556580]';
  const headingText = darkTheme ? 'text-white' : 'text-[#0B1730]';

  const plans = getSubscriptionPlans(planUsers);
  const activePlan = plans.find((p) => p.id === selectedPlanId) ?? plans[0];
  const labels = getPlanLabels(activePlan, isFa);

  const unlockedPerks = [
    {
      icon: InfinityIcon,
      label: t('حجم نامحدود روزانه بدون سقف مصرف', 'Unlimited daily traffic with zero caps'),
    },
    {
      icon: Gamepad2,
      label: t('دسترسی کامل به سرورهای گیمینگ و ۱۲+ کشور', 'Full access to Gaming & 12+ countries'),
    },
    {
      icon: ShieldCheck,
      label: isFa
        ? `فعال‌سازی هم‌زمان روی ${toPersianDigits(planUsers)} دستگاه`
        : `Active simultaneously on ${planUsers} ${planUsers === 1 ? 'device' : 'devices'}`,
    },
  ];

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="subscription-success-sheet"
          data-testid="subscription-success-sheet"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="absolute inset-0 z-50 flex items-center justify-center p-4 bg-[#060B16]/74 backdrop-blur-md"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 16 }}
            transition={{ type: 'spring', stiffness: 360, damping: 26 }}
            className={`relative w-full rounded-[32px] border p-5 text-center backdrop-blur-2xl overflow-hidden ${
              darkTheme
                ? 'bg-[#111929]/96 border-white/[0.15] text-white shadow-[0_30px_80px_rgba(0,0,0,0.75),inset_0_1px_1px_rgba(255,255,255,0.18)]'
                : 'bg-white/96 border-white text-[#0B1730] shadow-[0_28px_72px_rgba(12,35,84,0.26),inset_0_1px_1px_rgba(255,255,255,1)]'
            }`}
          >
            {/* Luminous Emerald-Sapphire Top Ambient Aura */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-16 inset-x-0 h-40 blur-3xl"
              style={{
                background:
                  'radial-gradient(ellipse at 50% 30%, rgba(23,196,139,0.34), rgba(34,146,255,0.18) 55%, transparent 80%)',
              }}
            />

            {/* Spring-Animated Emerald Checkmark Halo */}
            <div className="relative flex justify-center pt-1">
              <motion.div
                initial={{ scale: 0.4, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 420, damping: 20, delay: 0.06 }}
                className="relative w-16 h-16 rounded-full bg-gradient-to-br from-[#17C48B] to-[#1488FF] text-white flex items-center justify-center shadow-[0_14px_34px_rgba(23,196,139,0.42)]"
              >
                <motion.span
                  aria-hidden="true"
                  initial={{ scale: 0.85, opacity: 0.65 }}
                  animate={{ scale: 1.45, opacity: 0 }}
                  transition={{ duration: 0.9, ease: 'easeOut' }}
                  className="absolute inset-0 rounded-full border-2 border-[#17C48B]"
                />
                <Check className="w-8 h-8" strokeWidth={3} />
              </motion.div>
            </div>

            <h3 className={`relative mt-4 text-[19px] font-extrabold tracking-tight ${headingText}`}>
              {t('اشتراک نامحدود شما فعال شد', 'Your Unlimited Plan is Active')}
            </h3>
            <p className={`relative text-[11.5px] leading-relaxed mt-1 ${mutedText}`}>
              {t(
                'تمامی سرورهای پرسرعت، گیمینگ و مسیرهای اختصاصی بدون محدودیت حجم در دسترس شماست.',
                'All high-speed locations, gaming nodes, and unlimited traffic are now unlocked.'
              )}
            </p>

            {/* Plan Summary Glass Card */}
            <div
              className={`relative mt-4 rounded-[22px] p-3.5 border text-start ${
                darkTheme
                  ? 'bg-white/[0.05] border-white/[0.10]'
                  : 'bg-[#F3F8FF] border-[#DCEAFD]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-current/10">
                <div className="min-w-0">
                  <span className={`text-[13px] font-extrabold truncate ${headingText}`}>
                    {labels.title}
                  </span>
                </div>
                <span className="text-[12px] font-extrabold text-[#17C48B] shrink-0">
                  {formatToman(activePlan.priceToman, isFa)}
                </span>
              </div>

              <div className="mt-2.5 space-y-2">
                {unlockedPerks.map((perk) => {
                  const Icon = perk.icon;
                  return (
                    <div key={perk.label} className="flex items-center gap-2.5 text-[11.5px]">
                      <span
                        className={`w-6 h-6 rounded-[8px] flex items-center justify-center shrink-0 ${
                          darkTheme
                            ? 'bg-[#17C48B]/16 text-[#2BE2A5]'
                            : 'bg-white text-[#109E6F] shadow-2xs'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                      </span>
                      <span className={`font-semibold ${headingText}`}>{perk.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Primary CTA back to Home */}
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => {
                triggerHaptic('success');
                onContinueToHome();
              }}
              className="relative mt-4 w-full h-12 rounded-full bg-gradient-to-r from-[#1465F0] via-[#1E88FF] to-[#17C48B] text-white text-[13.5px] font-extrabold flex items-center justify-center shadow-[0_14px_30px_rgba(20,101,240,0.38)]"
            >
              {t('بازگشت و اتصال نامحدود', 'Back to Home & Connect')}
            </motion.button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
