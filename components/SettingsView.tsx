'use client';

import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BellOff,
  ChevronLeft,
  ChevronRight,
  FileText,
  Globe,
  Info,
  Languages,
  Lock,
  Moon,
  Send,
  SlidersHorizontal,
  Sun,
  UserRound,
  Zap,
} from 'lucide-react';
import { PersiaLogoMark } from './PersiaCanvasVisuals';
import type { AllowanceSnapshot } from '@/lib/allowance-policy';
import { localizeNumber, triggerHaptic } from '@/lib/ux-craft';

interface SettingsViewProps {
  isFa: boolean;
  darkTheme: boolean;
  emailInput: string;
  telegramSupportUrl: string;
  allowance: AllowanceSnapshot;
  autoConnect: boolean;
  pauseNotifications: boolean;
  splitMode: 'off' | 'exclude' | 'include';
  dnsPreset: string;
  onToggleLang: () => void;
  onToggleTheme: () => void;
  onToggleAutoConnect: () => void;
  onToggleNotifications: () => void;
  onCycleSplitMode: () => void;
  onCycleDns: () => void;
  onOpenAccount: () => void;
  onOpenPrivacy: () => void;
  onOpenKillSwitch: () => void;
  onToast: (msg: string) => void;
}

function LiquidSwitch({
  checked,
  onChange,
  ariaLabel,
  darkTheme,
}: {
  checked: boolean;
  onChange: () => void;
  ariaLabel: string;
  darkTheme: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={() => {
        triggerHaptic('selection');
        onChange();
      }}
      className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
        checked
          ? 'bg-gradient-to-r from-[#1465F0] to-[#3CA5FF] shadow-[0_4px_12px_rgba(20,101,240,0.34)]'
          : darkTheme
            ? 'bg-white/15'
            : 'bg-slate-300/80'
      }`}
    >
      <motion.span
        layout
        transition={{ type: 'spring', stiffness: 520, damping: 32 }}
        className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow-sm ${
          checked ? 'left-[22px]' : 'left-0.5'
        }`}
      />
    </button>
  );
}

/**
 * Consistent Apple iOS Squircle Icon Well (fixes Wyatt Mistake #8: mismatched icon weights/containers).
 * Every settings row uses the exact same 32x32 rounded-[10px] container + 16px stroke icon.
 */
function RowIconWell({
  icon: Icon,
  tone = 'blue',
  darkTheme,
}: {
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  tone?: 'blue' | 'emerald' | 'sky' | 'slate';
  darkTheme: boolean;
}) {
  const toneClass =
    tone === 'emerald'
      ? darkTheme
        ? 'bg-[#17C48B]/14 text-[#34DCA3] border border-[#17C48B]/20'
        : 'bg-[#EAFAF4] text-[#0E9368] border border-white/95 shadow-[inset_0_1px_1px_rgba(255,255,255,0.9)]'
      : tone === 'sky'
        ? darkTheme
          ? 'bg-[#2AABEE]/16 text-[#5CC4F8] border border-[#2AABEE]/22'
          : 'bg-[#EAF6FE] text-[#178BC4] border border-white/95 shadow-[inset_0_1px_1px_rgba(255,255,255,0.9)]'
        : tone === 'slate'
          ? darkTheme
            ? 'bg-white/[0.06] text-[#9BA8BE] border border-white/[0.09]'
            : 'bg-[#F0F4FA] text-[#556580] border border-white/95 shadow-[inset_0_1px_1px_rgba(255,255,255,0.9)]'
          : darkTheme
            ? 'bg-[#2292FF]/15 text-[#66BCFF] border border-[#3CA5FF]/20'
            : 'bg-[#EDF4FF] text-[#1465F0] border border-white/95 shadow-[inset_0_1px_1px_rgba(255,255,255,0.9)]';

  return (
    <span
      className={`w-8 h-8 rounded-[10px] inline-flex items-center justify-center shrink-0 ${toneClass}`}
    >
      <Icon className="w-[15px] h-[15px]" strokeWidth={1.75} />
    </span>
  );
}

/**
 * Unified Apple Liquid Glass Settings Screen:
 * - Cohesive machined squircle icon wells across every single row.
 * - Clear 1-line helper subtitles explaining technical VPN features.
 * - Real interactive sheets for Privacy Policy and Kill Switch.
 */
export function SettingsView({
  isFa,
  darkTheme,
  emailInput,
  telegramSupportUrl,
  allowance,
  autoConnect,
  pauseNotifications,
  splitMode,
  dnsPreset,
  onToggleLang,
  onToggleTheme,
  onToggleAutoConnect,
  onToggleNotifications,
  onCycleSplitMode,
  onCycleDns,
  onOpenAccount,
  onOpenPrivacy,
  onOpenKillSwitch,
  onToast,
}: SettingsViewProps) {
  const t = (fa: string, en: string) => (isFa ? fa : en);
  const mutedText = darkTheme ? 'text-[#8F9BB0]' : 'text-[#5B6B85]';
  const titleText = darkTheme ? 'text-[#F5F8FC]' : 'text-[#0B1730]';

  const glassCardClass = darkTheme
    ? 'bg-[#161D2C]/76 backdrop-blur-2xl border border-white/[0.11] shadow-[0_14px_34px_rgba(0,0,0,0.38),inset_0_1px_1px_rgba(255,255,255,0.12)]'
    : 'bg-white/80 backdrop-blur-2xl border border-white/92 shadow-[0_10px_28px_rgba(16,42,96,0.065),inset_0_1px_1px_rgba(255,255,255,0.96)]';

  const groupDivider = darkTheme ? 'divide-white/[0.06]' : 'divide-[#E7EFFA]';

  const accountSubtitle = allowance.isUnlimited
    ? t('اشتراک نامحدود فعال · مدیریت دستگاه‌ها', 'Unlimited Plan · Manage devices')
    : allowance.isExhausted
      ? t('سهمیه رایگان تمام شد · ارتقا به نامحدود', 'Daily limit reached · Upgrade now')
      : allowance.isTrialPhase
        ? t(
            `تست رایگان (روز ${localizeNumber(allowance.trialDayNumber, true)} از ${localizeNumber(allowance.trialTotalDays, true)}) · مدیریت پلن`,
            `Free Trial (Day ${allowance.trialDayNumber}/${allowance.trialTotalDays}) · Manage plan`
          )
        : t('سهمیه رایگان همیشگی · ارتقا به نامحدود', 'Free Forever · Upgrade plan');

  const splitModeLabel =
    splitMode === 'off'
      ? t('خاموش', 'Off')
      : splitMode === 'exclude'
        ? t('استثنا کردن', 'Exclude')
        : t('فقط انتخابی', 'Include');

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
          background: darkTheme
            ? 'radial-gradient(ellipse at 50% 20%, rgba(34,146,255,0.28), rgba(14,42,102,0.10) 58%, transparent 80%)'
            : 'radial-gradient(ellipse at 50% 18%, rgba(56,168,255,0.28), rgba(20,101,240,0.08) 58%, transparent 82%)',
        }}
      />

      {/* ── PINNED FLOATING LIQUID GLASS HEADER ── */}
      <div className="relative z-30 shrink-0 px-4 pt-5 pb-3 space-y-3">
        <div className="flex items-center gap-2.5">
          <div className="rounded-[13px] shadow-[0_8px_18px_rgba(20,101,240,0.22)] shrink-0">
            <PersiaLogoMark size={36} variant="icon" />
          </div>
          <h2 className={`text-[21px] leading-none font-extrabold tracking-tight ${titleText}`}>
            {t('تنظیمات', 'Settings')}
          </h2>
        </div>

        {/* Inline Floating Glass Quick Controls (Language + Theme) */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              onToggleLang();
            }}
            className={`rounded-[20px] px-3.5 py-2.5 flex items-center justify-between text-xs font-bold transition-all active:scale-[0.98] ${glassCardClass}`}
          >
            <span className="inline-flex items-center gap-2">
              <Languages className="w-4 h-4 text-[#2292FF]" strokeWidth={1.75} />
              <span>{t('زبان', 'Language')}</span>
            </span>
            <span className={`text-[11px] font-extrabold ${darkTheme ? 'text-[#66BCFF]' : 'text-[#1465F0]'}`}>
              {isFa ? 'فارسی' : 'English'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              onToggleTheme();
            }}
            className={`rounded-[20px] px-3.5 py-2.5 flex items-center justify-between text-xs font-bold transition-all active:scale-[0.98] ${glassCardClass}`}
          >
            <span className="inline-flex items-center gap-2">
              {darkTheme ? (
                <Moon className="w-4 h-4 text-[#66BCFF]" strokeWidth={1.75} />
              ) : (
                <Sun className="w-4 h-4 text-[#1465F0]" strokeWidth={1.75} />
              )}
              <span>{t('پوسته', 'Theme')}</span>
            </span>
            <span className={`text-[11px] font-extrabold ${darkTheme ? 'text-[#66BCFF]' : 'text-[#1465F0]'}`}>
              {darkTheme ? t('تیره', 'Dark') : t('روشن', 'Light')}
            </span>
          </button>
        </div>
      </div>

      {/* ── SCROLLABLE LIQUID GLASS SETTINGS GROUPS (Clears Floating Bottom Nav) ── */}
      <div className="relative z-10 flex-1 overflow-y-auto px-4 pt-1 pb-28 space-y-4">
        {/* Account & Plan Shortcut Glass Card */}
        <button
          type="button"
          onClick={() => {
            triggerHaptic('tap');
            onOpenAccount();
          }}
          className={`w-full rounded-[24px] p-3.5 flex items-center justify-between gap-3 text-start transition-all active:scale-[0.99] ${glassCardClass}`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <span
              className={`w-10 h-10 rounded-[13px] flex items-center justify-center shrink-0 border ${
                allowance.isExhausted
                  ? 'bg-rose-500/14 text-rose-500 border-rose-500/20'
                  : darkTheme
                    ? 'bg-[#1A2945] text-[#66BCFF] border-white/[0.10]'
                    : 'bg-[#EDF4FF] text-[#1465F0] border-white/95 shadow-[inset_0_1px_1px_rgba(255,255,255,0.95)]'
              }`}
            >
              <UserRound className="w-[18px] h-[18px]" strokeWidth={1.75} />
            </span>
            <div className="min-w-0">
              <div className={`text-[13px] font-extrabold truncate text-start ${titleText}`} dir="ltr">
                {emailInput}
              </div>
              <div
                className={`text-[11px] mt-0.5 truncate ${
                  allowance.isExhausted ? 'text-rose-500 font-semibold' : mutedText
                }`}
              >
                {accountSubtitle}
              </div>
            </div>
          </div>
          {isFa ? (
            <ChevronLeft className={`w-4 h-4 shrink-0 ${mutedText}`} strokeWidth={1.75} />
          ) : (
            <ChevronRight className={`w-4 h-4 shrink-0 ${mutedText}`} strokeWidth={1.75} />
          )}
        </button>

        {/* Connection & Security Section (Uniform Squircle Icon Wells + Helpful Subtitles) */}
        <div className="space-y-1.5">
          <div className={`text-[11.5px] font-bold px-1.5 ${mutedText}`}>
            {t('اتصال و امنیت', 'Connection & Security')}
          </div>
          <div className={`rounded-[24px] divide-y px-3.5 ${glassCardClass} ${groupDivider}`}>
            <div className="py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <RowIconWell icon={Zap} tone="blue" darkTheme={darkTheme} />
                <div className="min-w-0">
                  <div className={`text-[12.5px] font-bold ${titleText}`}>
                    {t('اتصال خودکار هنگام ورود', 'Auto-connect on launch')}
                  </div>
                  <div className={`text-[10.5px] leading-snug mt-0.5 ${mutedText}`}>
                    {t('اتصال سریع به آخرین مسیر امن بلافاصله پس از ورود', 'Reconnects automatically on app open')}
                  </div>
                </div>
              </div>
              <LiquidSwitch
                checked={autoConnect}
                onChange={onToggleAutoConnect}
                ariaLabel={t('اتصال خودکار', 'Auto-connect')}
                darkTheme={darkTheme}
              />
            </div>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                onCycleSplitMode();
              }}
              className="w-full py-3 flex items-center justify-between gap-3 text-start"
            >
              <div className="flex items-center gap-3 min-w-0">
                <RowIconWell icon={SlidersHorizontal} tone="blue" darkTheme={darkTheme} />
                <div className="min-w-0">
                  <div className={`text-[12.5px] font-bold ${titleText}`}>
                    {t('تقسیم ترافیک برنامه‌ها', 'Split Tunneling')}
                  </div>
                  <div className={`text-[10.5px] leading-snug mt-0.5 ${mutedText}`}>
                    {t('عبور مستقیم اپ‌های بانکی و داخلی بدون VPN', 'Bypass VPN for banking or local apps')}
                  </div>
                </div>
              </div>
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={splitMode}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.14 }}
                  className={`text-[11.5px] font-bold shrink-0 ${darkTheme ? 'text-[#66BCFF]' : 'text-[#1465F0]'}`}
                >
                  {splitModeLabel}
                </motion.span>
              </AnimatePresence>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('selection');
                onCycleDns();
              }}
              className="w-full py-3 flex items-center justify-between gap-3 text-start"
            >
              <div className="flex items-center gap-3 min-w-0">
                <RowIconWell icon={Globe} tone="blue" darkTheme={darkTheme} />
                <div className="min-w-0">
                  <div className={`text-[12.5px] font-bold ${titleText}`}>
                    {t('تنظیمات DNS امن', 'Secure DNS')}
                  </div>
                  <div className={`text-[10.5px] leading-snug mt-0.5 ${mutedText}`}>
                    {t('رمزنگاری درخواست‌های DNS برابر اختلال و شنود', 'Encrypts DNS queries against tampering')}
                  </div>
                </div>
              </div>
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={dnsPreset}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.14 }}
                  dir="ltr"
                  className={`text-[11px] font-bold shrink-0 ${darkTheme ? 'text-[#66BCFF]' : 'text-[#1465F0]'}`}
                >
                  {dnsPreset}
                </motion.span>
              </AnimatePresence>
            </button>

            <button
              type="button"
              data-testid="settings-killswitch-btn"
              onClick={() => {
                triggerHaptic('tap');
                onOpenKillSwitch();
              }}
              className="w-full py-3 flex items-center justify-between gap-3 text-start"
            >
              <div className="flex items-center gap-3 min-w-0">
                <RowIconWell icon={Lock} tone="emerald" darkTheme={darkTheme} />
                <div className="min-w-0">
                  <div className={`text-[12.5px] font-bold ${titleText}`}>
                    {t('قطع اضطراری (Kill Switch)', 'Kill Switch')}
                  </div>
                  <div className={`text-[10.5px] leading-snug mt-0.5 ${mutedText}`}>
                    {t('جلوگیری از نشت IP هنگام قطع ناگهانی اینترنت', 'Blocks unencrypted traffic if VPN drops')}
                  </div>
                </div>
              </div>
              {isFa ? (
                <ChevronLeft className={`w-4 h-4 shrink-0 ${mutedText}`} />
              ) : (
                <ChevronRight className={`w-4 h-4 shrink-0 ${mutedText}`} />
              )}
            </button>
          </div>
        </div>

        {/* Notifications, Privacy & Telegram Support Section (100% Unified Icon Wells) */}
        <div className="space-y-1.5">
          <div className={`text-[11.5px] font-bold px-1.5 ${mutedText}`}>
            {t('اعلان‌ها و پشتیبانی', 'Notifications & Support')}
          </div>
          <div className={`rounded-[24px] divide-y px-3.5 ${glassCardClass} ${groupDivider}`}>
            <div className="py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <RowIconWell icon={BellOff} tone="slate" darkTheme={darkTheme} />
                <div className="min-w-0">
                  <div className={`text-[12.5px] font-bold ${titleText}`}>
                    {t('توقف اعلان‌ها', 'Pause notifications')}
                  </div>
                  <div className={`text-[10.5px] leading-snug mt-0.5 ${mutedText}`}>
                    {t('مخفی‌سازی هشدارهای مصرف و تغییر وضعیت', 'Mute status & daily allowance alerts')}
                  </div>
                </div>
              </div>
              <LiquidSwitch
                checked={pauseNotifications}
                onChange={onToggleNotifications}
                ariaLabel={t('توقف اعلان‌ها', 'Pause notifications')}
                darkTheme={darkTheme}
              />
            </div>

            <button
              type="button"
              data-testid="settings-privacy-btn"
              onClick={() => {
                triggerHaptic('tap');
                onOpenPrivacy();
              }}
              className="w-full py-3 flex items-center justify-between gap-3 text-start"
            >
              <div className="flex items-center gap-3 min-w-0">
                <RowIconWell icon={FileText} tone="blue" darkTheme={darkTheme} />
                <div className="min-w-0">
                  <div className={`text-[12.5px] font-bold ${titleText}`}>
                    {t('سیاست حریم خصوصی', 'Privacy Policy')}
                  </div>
                  <div className={`text-[10.5px] leading-snug mt-0.5 ${mutedText}`}>
                    {t('شفافیت درباره رمزنگاری و عدم ثبت گزارش فعالیت', 'How we protect your data & zero-log policy')}
                  </div>
                </div>
              </div>
              {isFa ? (
                <ChevronLeft className={`w-4 h-4 shrink-0 ${mutedText}`} />
              ) : (
                <ChevronRight className={`w-4 h-4 shrink-0 ${mutedText}`} />
              )}
            </button>

            <a
              href={telegramSupportUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                triggerHaptic('tap');
                onToast(t('در حال باز کردن پشتیبانی در تلگرام...', 'Opening support in Telegram...'));
              }}
              className="w-full py-3 flex items-center justify-between gap-3 text-start group"
            >
              <div className="flex items-center gap-3 min-w-0">
                <RowIconWell icon={Send} tone="sky" darkTheme={darkTheme} />
                <div className="min-w-0">
                  <div className="text-[12.5px] font-bold text-[#1B92CE] group-hover:text-[#2AABEE] transition-colors">
                    {t('پشتیبانی تلگرام', 'Telegram Support')}
                  </div>
                  <div className={`text-[10.5px] leading-snug mt-0.5 ${mutedText}`}>
                    {t('پاسخ‌گویی مستقیم برای مشکل اتصال یا اشتراک', 'Direct help for connection or plan issues')}
                  </div>
                </div>
              </div>
              {isFa ? (
                <ChevronLeft className="w-4 h-4 text-[#229ED9] shrink-0" />
              ) : (
                <ChevronRight className="w-4 h-4 text-[#229ED9] shrink-0" />
              )}
            </a>

            <div className="py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <RowIconWell icon={Info} tone="slate" darkTheme={darkTheme} />
                <div className={`text-[12.5px] font-bold ${titleText}`}>
                  {t('نسخه برنامه', 'App Version')}
                </div>
              </div>
              <span dir="ltr" className={`font-mono text-[11.5px] tabular-nums ${mutedText}`}>
                v1.0.0
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
