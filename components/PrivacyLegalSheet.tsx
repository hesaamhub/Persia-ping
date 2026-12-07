'use client';

import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { EyeOff, Lock, Mail, ShieldCheck, X } from 'lucide-react';
import { triggerHaptic } from '@/lib/ux-craft';

export type InfoSheetMode = 'privacy' | 'killswitch' | null;

interface PrivacyLegalSheetProps {
  mode: InfoSheetMode;
  isFa: boolean;
  darkTheme: boolean;
  showNoLogsClaim: boolean;
  onClose: () => void;
}

/**
 * Real interactive Apple Liquid Glass Information Sheet for:
 * - 'privacy': Privacy Policy & Terms (opened from Login legal micro-copy AND Settings Privacy row)
 * - 'killswitch': Android Always-on VPN / Kill Switch walkthrough (replaces fake Settings toast)
 */
export function PrivacyLegalSheet({
  mode,
  isFa,
  darkTheme,
  showNoLogsClaim,
  onClose,
}: PrivacyLegalSheetProps) {
  const t = (fa: string, en: string) => (isFa ? fa : en);
  const mutedText = darkTheme ? 'text-[#9BA8BE]' : 'text-[#556580]';
  const headingText = darkTheme ? 'text-white' : 'text-[#0B1730]';

  const privacyItems = [
    {
      icon: EyeOff,
      title: showNoLogsClaim
        ? t('بدون ثبت تاریخچه وب‌گردی', 'Zero browsing history logs')
        : t('حداقل داده لازم برای اتصال', 'Minimal operational telemetry'),
      body: showNoLogsClaim
        ? t(
            'پرشیا پینگ هیچ‌گاه سایت‌های بازدیدشده، درخواست‌های DNS یا ترافیک داخل تونل شما را ذخیره نمی‌کند.',
            'Persia Ping never stores visited websites, DNS lookups, or tunnel traffic payloads.'
          )
        : t(
            'تونل شما با رمزنگاری سرتاسری محافظت می‌شود و تنها وضعیت سهمیه و دستگاه‌های فعال مدیریت می‌گردد.',
            'Your tunnel is encrypted end-to-end; only quota and active device limits are managed.'
          ),
    },
    {
      icon: Mail,
      title: t('کاربرد ایمیل در حساب کاربری', 'Why we ask for your email'),
      body: t(
        'ایمیل فقط برای ارسال کد تأیید ۶ رقمی، همگام‌سازی اشتراک و بازیابی دسترسی دستگاه‌ها استفاده می‌شود.',
        'Your email is used strictly for 6-digit login codes, subscription sync, and device recovery.'
      ),
    },
    {
      icon: Lock,
      title: t('حق حذف کامل حساب در هر زمان', 'Instant account deletion'),
      body: t(
        'هر زمان بخواهید می‌توانید از بخش حساب کاربری، کل اطلاعات، دستگاه‌ها و نشست‌های خود را به‌صورت دائمی پاک کنید.',
        'You can permanently erase your account, devices, and active sessions anytime from Account.'
      ),
    },
  ];

  const killSwitchSteps = [
    {
      step: isFa ? '۱' : '1',
      title: t('باز کردن تنظیمات VPN اندروید', 'Open Android VPN Settings'),
      body: t(
        'در گوشی اندروید وارد Settings → Network & Internet → VPN شوید و چرخ‌دنده کنار Persia Ping را لمس کنید.',
        'Go to Settings → Network & Internet → VPN and tap the gear icon next to Persia Ping.'
      ),
    },
    {
      step: isFa ? '۲' : '2',
      title: t('فعال‌سازی Always-on VPN', 'Enable Always-on VPN'),
      body: t(
        'گزینه Always-on VPN را روشن کنید تا پس از تغییر بین وای‌فای و اینترنت موبایل، اتصال خودکار برقرار بماند.',
        'Turn on Always-on VPN so Persia Ping reconnects automatically across Wi-Fi and cellular switches.'
      ),
    },
    {
      step: isFa ? '۳' : '3',
      title: t('مسدودسازی ترافیک بدون VPN', 'Block connections without VPN'),
      body: t(
        'با فعال کردن «Block connections without VPN»، در صورت قطع ناگهانی شبکه هیچ پکتی خارج از تونل رمزنگاری ارسال نمی‌شود.',
        'Enable "Block connections without VPN" so zero packets leak outside the encrypted tunnel if the network drops.'
      ),
    },
  ];

  return (
    <AnimatePresence>
      {mode && (
        <motion.div
          key="privacy-legal-sheet"
          data-testid={mode === 'privacy' ? 'privacy-legal-sheet' : 'killswitch-guide-sheet'}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="absolute inset-0 z-50 flex items-end justify-center p-3.5 bg-[#060B16]/70 backdrop-blur-md"
        >
          <button
            type="button"
            aria-label={t('بستن پنجره', 'Close dialog')}
            onClick={() => {
              triggerHaptic('tap');
              onClose();
            }}
            className="absolute inset-0 cursor-default"
          />

          <motion.div
            initial={{ opacity: 0, y: 28, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 22, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 380, damping: 30 }}
            className={`relative z-10 w-full rounded-[30px] border p-5 backdrop-blur-2xl overflow-hidden ${
              darkTheme
                ? 'bg-[#121A2A]/95 border-white/[0.14] text-white shadow-[0_28px_70px_rgba(0,0,0,0.72),inset_0_1px_1px_rgba(255,255,255,0.16)]'
                : 'bg-white/95 border-white text-[#0B1730] shadow-[0_24px_64px_rgba(10,30,78,0.24),inset_0_1px_1px_rgba(255,255,255,1)]'
            }`}
          >
            {/* Subtle Grab Handle */}
            <div className="flex justify-center mb-3.5">
              <span
                className={`w-9 h-1 rounded-full ${
                  darkTheme ? 'bg-white/20' : 'bg-slate-300/80'
                }`}
              />
            </div>

            {/* Header */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className={`w-10 h-10 rounded-[14px] flex items-center justify-center shrink-0 ${
                    mode === 'privacy'
                      ? 'bg-[#17C48B]/16 text-[#17C48B]'
                      : 'bg-[#1D78FF]/16 text-[#2292FF]'
                  }`}
                >
                  {mode === 'privacy' ? (
                    <ShieldCheck className="w-5 h-5" />
                  ) : (
                    <Lock className="w-5 h-5" />
                  )}
                </span>
                <div className="min-w-0">
                  <h3 className={`text-[16px] font-extrabold tracking-tight ${headingText}`}>
                    {mode === 'privacy'
                      ? t('حریم خصوصی و قوانین استفاده', 'Privacy & Terms')
                      : t('راهنمای قطع اضطراری (Kill Switch)', 'Kill Switch Setup')}
                  </h3>
                  <p className={`text-[11px] mt-0.5 ${mutedText}`}>
                    {mode === 'privacy'
                      ? t('شفافیت کامل در مورد امنیت و داده‌های شما', 'Clear, plain-language privacy commitments')
                      : t('محافظت در سطح سیستم‌عامل اندروید', 'OS-level leak protection on Android')}
                  </p>
                </div>
              </div>

              <button
                type="button"
                aria-label={t('بستن', 'Close')}
                onClick={() => {
                  triggerHaptic('tap');
                  onClose();
                }}
                className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                  darkTheme
                    ? 'bg-white/[0.08] hover:bg-white/[0.15] text-white/80'
                    : 'bg-[#EFF5FE] hover:bg-[#E1ECFC] text-[#334155]'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body Content */}
            <div className="mt-4 space-y-2.5 max-h-[360px] overflow-y-auto pe-0.5">
              {mode === 'privacy'
                ? privacyItems.map((item) => {
                    const Icon = item.icon;
                    return (
                      <div
                        key={item.title}
                        className={`rounded-[20px] p-3.5 border flex items-start gap-3 ${
                          darkTheme
                            ? 'bg-white/[0.04] border-white/[0.08]'
                            : 'bg-[#F5F9FF] border-[#E4EEF9]'
                        }`}
                      >
                        <span
                          className={`w-8 h-8 rounded-[10px] flex items-center justify-center shrink-0 mt-0.5 ${
                            darkTheme
                              ? 'bg-[#2292FF]/16 text-[#66BCFF]'
                              : 'bg-white text-[#1465F0] shadow-xs'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </span>
                        <div className="min-w-0">
                          <div className={`text-[12.5px] font-bold ${headingText}`}>
                            {item.title}
                          </div>
                          <p className={`text-[11px] leading-relaxed mt-0.5 ${mutedText}`}>
                            {item.body}
                          </p>
                        </div>
                      </div>
                    );
                  })
                : killSwitchSteps.map((item) => (
                    <div
                      key={item.step}
                      className={`rounded-[20px] p-3.5 border flex items-start gap-3 ${
                        darkTheme
                          ? 'bg-white/[0.04] border-white/[0.08]'
                          : 'bg-[#F5F9FF] border-[#E4EEF9]'
                      }`}
                    >
                      <span
                        className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-extrabold shrink-0 mt-0.5 ${
                          darkTheme
                            ? 'bg-[#2292FF]/22 text-[#6EC2FF]'
                            : 'bg-[#E6F1FF] text-[#1465F0]'
                        }`}
                      >
                        {item.step}
                      </span>
                      <div className="min-w-0">
                        <div className={`text-[12.5px] font-bold ${headingText}`}>{item.title}</div>
                        <p className={`text-[11px] leading-relaxed mt-0.5 ${mutedText}`}>
                          {item.body}
                        </p>
                      </div>
                    </div>
                  ))}
            </div>

            {/* Footer Action */}
            <button
              type="button"
              onClick={() => {
                triggerHaptic('success');
                onClose();
              }}
              className="mt-4 w-full h-11 rounded-full bg-gradient-to-r from-[#1465F0] to-[#349DFF] text-white text-[13px] font-bold flex items-center justify-center shadow-[0_12px_26px_rgba(20,101,240,0.34)] transition-transform active:scale-[0.98]"
            >
              {t('متوجه شدم', 'Got it')}
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
