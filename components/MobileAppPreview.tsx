'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CalendarClock, CreditCard, Moon, Sun } from 'lucide-react';
import { PersiaLogoMark } from './PersiaCanvasVisuals';
import { CountriesAccordionView } from './CountriesAccordionView';
import { HomeVpnStage } from './HomeVpnStage';
import { LoginProtonFlow, type LoginStep } from './LoginProtonFlow';
import { OnboardingPreviewSlides } from './OnboardingPreviewSlides';
import { AccountSubscriptionView } from './AccountSubscriptionView';
import { SettingsView } from './SettingsView';
import { LiquidGlassBottomNav, type MainTabScreen } from './LiquidGlassBottomNav';
import { TrialSplashModal } from './TrialSplashModal';
import { PaywallSheet } from './PaywallSheet';
import { PrivacyLegalSheet, type InfoSheetMode } from './PrivacyLegalSheet';
import { SuccessConfirmationSheet } from './SuccessConfirmationSheet';
import { ALL_SERVER_NODES, type ServerNode } from '@/lib/preview-servers';
import {
  DEFAULT_ORIGIN_IP_LOCATION,
  DEFAULT_TELEGRAM_SUPPORT_URL,
  type DetectedIpLocation,
} from '@/lib/world-map-math';
import {
  DEFAULT_DAILY_ALLOWANCE_POLICY,
  computeAllowanceSnapshot,
  computeSessionTelemetry,
  type DailyAllowancePolicy,
  type SubscriptionTier,
} from '@/lib/allowance-policy';
import {
  DEFAULT_RECOMMENDED_PLAN_ID,
  type SubscriptionPlanId,
} from '@/lib/paywall-plans';
import { HANDSHAKE_TOTAL_DURATION_MS, triggerHaptic } from '@/lib/ux-craft';

type PreviewScreen = 'onboarding' | 'login' | MainTabScreen;
type VpnState = 'disconnected' | 'connecting' | 'connected';

function formatDuration(sec: number): string {
  const h = Math.floor(sec / 3600)
    .toString()
    .padStart(2, '0');
  const m = Math.floor((sec % 3600) / 60)
    .toString()
    .padStart(2, '0');
  const s = (sec % 60).toString().padStart(2, '0');
  return `${h}:${m}:${s}`;
}

export function MobileAppPreview({
  telegramSupportUrl = DEFAULT_TELEGRAM_SUPPORT_URL,
  trialPolicy = DEFAULT_DAILY_ALLOWANCE_POLICY,
}: {
  telegramSupportUrl?: string;
  trialPolicy?: DailyAllowancePolicy;
}) {
  const [lang, setLang] = useState<'fa' | 'en'>('fa');
  const [darkTheme, setDarkTheme] = useState(false);
  const [screen, setScreen] = useState<PreviewScreen>('home');
  const [slideIdx, setSlideIdx] = useState(0);
  const [showNoLogsClaim, setShowNoLogsClaim] = useState(trialPolicy.showNoLogsClaim);
  const [originIpLocation, setOriginIpLocation] = useState<DetectedIpLocation>(
    DEFAULT_ORIGIN_IP_LOCATION
  );

  // Auth state (Proton Welcome + Email + 6-box OTP)
  const [loginStep, setLoginStep] = useState<LoginStep>('welcome');
  const [emailInput, setEmailInput] = useState('user@persiaping.app');
  const [signedInEmail, setSignedInEmail] = useState('user@persiaping.app');
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);

  // VPN & Connection state
  const [vpnState, setVpnState] = useState<VpnState>('disconnected');
  const [autoMode, setAutoMode] = useState(true);
  const [selectedServerId, setSelectedServerId] = useState<string>('de-fra-1');
  const [recentServerIds, setRecentServerIds] = useState<string[]>([
    'de-fra-1',
    'se-sto-1',
    'nl-ams-1',
    'fr-par-1',
    'tr-ist-1',
  ]);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [favorites, setFavorites] = useState<string[]>(['de-fra-1', 'se-sto-1']);

  // Smart Free Trial (1 GB/day for 3 days -> 100 MB/day forever) state
  const [tier, setTier] = useState<SubscriptionTier>('trial');
  const [trialDayNumber, setTrialDayNumber] = useState<number>(1);
  const [usedMbToday, setUsedMbToday] = useState<number>(180);
  const [secondsUntilReset, setSecondsUntilReset] = useState<number>(8 * 3600 + 53 * 60 + 50);
  const [trialSplashOpen, setTrialSplashOpen] = useState<boolean>(false);
  const [paywallOpen, setPaywallOpen] = useState<boolean>(false);
  const [infoSheetMode, setInfoSheetMode] = useState<InfoSheetMode>(null);
  const [successSheetOpen, setSuccessSheetOpen] = useState<boolean>(false);
  const connectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Plans & Devices state (pre-select Best Value annual plan per Mobbin conversion benchmarks)
  const [planUsers, setPlanUsers] = useState<1 | 2>(1);
  const [selectedPlanId, setSelectedPlanId] = useState<SubscriptionPlanId>(
    DEFAULT_RECOMMENDED_PLAN_ID
  );
  const [devices, setDevices] = useState([
    { id: 'dev-1', label: 'Samsung Galaxy S24', isCurrent: true },
    { id: 'dev-2', label: 'Pixel 8 Pro', isCurrent: false },
  ]);

  // Settings state
  const [autoConnect, setAutoConnect] = useState(true);
  const [pauseNotifications, setPauseNotifications] = useState(false);
  const [splitMode, setSplitMode] = useState<'off' | 'exclude' | 'include'>('off');
  const [dnsPreset, setDnsPreset] = useState('Default (DoH)');
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const isFa = lang === 'fa';
  const t = (fa: string, en: string) => (isFa ? fa : en);

  const activeServer = useMemo(
    () => ALL_SERVER_NODES.find((s) => s.id === selectedServerId) ?? ALL_SERVER_NODES[0],
    [selectedServerId]
  );

  const telemetry = useMemo(
    () => computeSessionTelemetry(vpnState === 'connected' ? elapsedSec : 0, activeServer.pingMs),
    [vpnState, elapsedSec, activeServer.pingMs]
  );

  const allowance = useMemo(
    () =>
      computeAllowanceSnapshot({
        policy: trialPolicy,
        tier,
        trialDayNumber,
        usedMb: usedMbToday + (vpnState === 'connected' ? telemetry.sessionDataMb : 0),
        secondsUntilReset,
      }),
    [trialPolicy, tier, trialDayNumber, usedMbToday, vpnState, telemetry.sessionDataMb, secondsUntilReset]
  );

  // Resolve client IP origin location (defaults cleanly to Iran / Tehran in preview)
  useEffect(() => {
    let active = true;
    fetch('/api/geoip')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: DetectedIpLocation | null) => {
        if (active && data && typeof data.lat === 'number' && typeof data.lon === 'number') {
          setOriginIpLocation(data);
        }
      })
      .catch(() => {
        // Retain clean Iran fallback on offline/network errors
      });
    return () => {
      active = false;
    };
  }, []);

  // Live connection timer & daily reset countdown tick
  useEffect(() => {
    const id = setInterval(() => {
      setSecondsUntilReset((prev) => (prev > 0 ? prev - 1 : 86400));
      if (vpnState === 'connected') {
        setElapsedSec((prev) => prev + 1);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [vpnState]);

  // Resend OTP cooldown countdown
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const id = setTimeout(() => setResendCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(id);
  }, [resendCooldown]);

  const triggerToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 2600);
  };

  const recordRecentServer = (nodeId: string) => {
    setRecentServerIds((prev) => [nodeId, ...prev.filter((id) => id !== nodeId)].slice(0, 6));
  };

  const clearPendingConnect = () => {
    if (connectTimerRef.current) {
      clearTimeout(connectTimerRef.current);
      connectTimerRef.current = null;
    }
  };

  useEffect(() => clearPendingConnect, []);

  const handlePowerToggle = () => {
    if (vpnState === 'connected' || vpnState === 'connecting') {
      clearPendingConnect();
      setVpnState('disconnected');
      setElapsedSec(0);
      return;
    }
    if (allowance.isExhausted) {
      setPaywallOpen(true);
      return;
    }
    clearPendingConnect();
    setVpnState('connecting');
    connectTimerRef.current = setTimeout(() => {
      connectTimerRef.current = null;
      setVpnState('connected');
      setElapsedSec(1);
    }, HANDSHAKE_TOTAL_DURATION_MS);
  };

  const handleSelectServer = (node: ServerNode, isAuto = false, autoConnectNow = true) => {
    setAutoMode(isAuto);
    setSelectedServerId(node.id);
    if (!node.isIranGateway) {
      recordRecentServer(node.id);
    }
    if (!autoConnectNow) return;
    if (allowance.isExhausted) {
      setPaywallOpen(true);
      return;
    }
    clearPendingConnect();
    setVpnState('connecting');
    connectTimerRef.current = setTimeout(() => {
      connectTimerRef.current = null;
      setVpnState('connected');
      setElapsedSec(1);
    }, HANDSHAKE_TOTAL_DURATION_MS);
  };

  const toggleFavorite = (id: string) => {
    setFavorites((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const phoneBaseBg = darkTheme
    ? 'bg-[#0E1117] text-[#F5F7FA]'
    : 'bg-[#FFFFFF] text-[#0E1626]';

  const isMainTab =
    screen === 'settings' ||
    screen === 'home' ||
    screen === 'locations' ||
    screen === 'account';

  return (
    <div
      className={`min-h-[calc(100vh-56px)] py-6 px-4 transition-colors duration-300 ${
        darkTheme
          ? 'bg-gradient-to-br from-[#0A0C10] via-[#10141C] to-[#0B0E14]'
          : 'bg-gradient-to-br from-[#E2F1FF] via-[#F2F8FF] to-[#E6F2FF]'
      }`}
    >
      <div className="max-w-6xl mx-auto flex flex-col lg:flex-row items-center lg:items-start justify-center gap-8">
        {/* Left Interactive Preview Controls */}
        <div className="w-full lg:w-[320px] shrink-0 space-y-4">
          <div
            className={`rounded-[28px] border p-5 transition-colors ${
              darkTheme
                ? 'bg-[#161B24]/95 border-white/[0.08] shadow-[0_20px_48px_rgba(0,0,0,0.45)]'
                : 'bg-white/92 border-white shadow-[0_16px_44px_rgba(14,27,51,0.07)]'
            }`}
          >
            <div className="flex items-center gap-3 mb-4">
              <PersiaLogoMark size={46} variant="icon" />
              <div>
                <h1 className={`text-lg font-bold tracking-tight ${darkTheme ? 'text-[#F5F7FA]' : 'text-slate-900'}`}>
                  Persia Ping
                </h1>
                <p className={`text-xs ${darkTheme ? 'text-[#8F99AB]' : 'text-slate-500'}`}>
                  Liquid Glass App Preview
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 mb-4">
              <button
                type="button"
                onClick={() => setLang((l) => (l === 'fa' ? 'en' : 'fa'))}
                className={`px-3 py-2 rounded-2xl border text-xs font-semibold transition-colors ${
                  darkTheme
                    ? 'border-white/[0.10] bg-[#1E2532] text-[#E6ECF5] hover:bg-[#252E3D]'
                    : 'border-slate-200 text-slate-800 hover:bg-sky-50'
                }`}
              >
                {lang === 'fa' ? 'فارسی (RTL)' : 'English (LTR)'}
              </button>
              <button
                type="button"
                onClick={() => setDarkTheme((d) => !d)}
                className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-2xl border text-xs font-semibold transition-colors ${
                  darkTheme
                    ? 'border-[#3CA5FF]/40 bg-[#1E2532] text-[#F5F7FA] hover:bg-[#252E3D]'
                    : 'border-slate-200 text-slate-800 hover:bg-sky-50'
                }`}
              >
                {darkTheme ? <Moon className="w-3.5 h-3.5 text-[#55B5FF]" /> : <Sun className="w-3.5 h-3.5 text-amber-500" />}
                <span>{darkTheme ? 'Obsidian Dark' : 'Light Sky'}</span>
              </button>
            </div>

            <div className={`text-[11px] font-semibold mb-2 ${darkTheme ? 'text-[#8F99AB]' : 'text-slate-500'}`}>
              Jump to Screen
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  ['onboarding', 'Onboarding (5)'],
                  ['login', 'Login / OTP'],
                  ['home', 'Home'],
                  ['locations', 'Locations'],
                  ['account', 'Plans & Account'],
                  ['settings', 'Settings'],
                ] as [PreviewScreen, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setScreen(key);
                    if (key === 'login') setLoginStep('welcome');
                    if (key === 'onboarding') setSlideIdx(0);
                  }}
                  className={`px-3 py-2 rounded-xl text-xs font-medium text-start transition-colors ${
                    screen === key
                      ? 'bg-[#1D78FF] text-white shadow-sm'
                      : darkTheme
                        ? 'bg-[#1E2532] text-[#CBD3E2] hover:bg-[#262F40]'
                        : 'bg-slate-100/80 text-slate-700 hover:bg-sky-50'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Connection State Quick Switcher */}
            <div className={`mt-4 pt-3.5 border-t ${darkTheme ? 'border-white/[0.08]' : 'border-slate-100'}`}>
              <div className={`text-[11px] font-semibold mb-2 ${darkTheme ? 'text-[#8F99AB]' : 'text-slate-500'}`}>
                Home State Preview
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ['disconnected', 'Red · Off', 'bg-rose-500 text-white'],
                    ['connecting', 'Gray · Sync', 'bg-slate-500 text-white'],
                    ['connected', 'Blue · On', 'bg-[#1D78FF] text-white'],
                  ] as [VpnState, string, string][]
                ).map(([st, label, activeCls]) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => {
                      setScreen('home');
                      setVpnState(st);
                      if (st === 'disconnected') setElapsedSec(0);
                      if (st === 'connected' && elapsedSec === 0) setElapsedSec(51);
                    }}
                    className={`px-2 py-1.5 rounded-xl text-[11px] font-semibold transition-colors ${
                      vpnState === st
                        ? activeCls
                        : darkTheme
                          ? 'bg-[#1E2532] text-[#9BA5B8]'
                          : 'bg-slate-100/80 text-slate-600'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Daily Allowance / Trial Tier Quick Switcher */}
            <div className={`mt-3.5 pt-3.5 border-t ${darkTheme ? 'border-white/[0.08]' : 'border-slate-100'}`}>
              <div className={`text-[11px] font-semibold mb-2 ${darkTheme ? 'text-[#8F99AB]' : 'text-slate-500'}`}>
                Daily Allowance Tier ({trialPolicy.trialDays}d · {trialPolicy.trialDailyMb}MB → {trialPolicy.postTrialDailyMb}MB)
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setScreen('home');
                    setTier('trial');
                    setTrialDayNumber(1);
                    setUsedMbToday(180);
                  }}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold transition-colors ${
                    tier === 'trial' && !allowance.isExhausted
                      ? 'bg-[#1D78FF] text-white'
                      : darkTheme
                        ? 'bg-[#1E2532] text-[#9BA5B8]'
                        : 'bg-slate-100/80 text-slate-600'
                  }`}
                >
                  1 GB Trial (Day 1/3)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setScreen('home');
                    setTier('free_forever');
                    setUsedMbToday(32);
                  }}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold transition-colors ${
                    tier === 'free_forever' && !allowance.isExhausted
                      ? 'bg-[#17C48B] text-white'
                      : darkTheme
                        ? 'bg-[#1E2532] text-[#9BA5B8]'
                        : 'bg-slate-100/80 text-slate-600'
                  }`}
                >
                  100 MB Free
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setScreen('home');
                    setVpnState('disconnected');
                    setTier('free_forever');
                    setUsedMbToday(trialPolicy.postTrialDailyMb);
                  }}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold transition-colors ${
                    allowance.isExhausted
                      ? 'bg-rose-500 text-white'
                      : darkTheme
                        ? 'bg-[#1E2532] text-[#9BA5B8]'
                        : 'bg-slate-100/80 text-slate-600'
                  }`}
                >
                  Limit Reached
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setScreen('home');
                    setTier('unlimited');
                    setUsedMbToday(0);
                  }}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold transition-colors ${
                    tier === 'unlimited'
                      ? 'bg-indigo-600 text-white'
                      : darkTheme
                        ? 'bg-[#1E2532] text-[#9BA5B8]'
                        : 'bg-slate-100/80 text-slate-600'
                  }`}
                >
                  Unlimited Paid
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setScreen('home');
                  setPaywallOpen(false);
                  setTrialSplashOpen(true);
                }}
                className={`mt-2 w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border text-[11.5px] font-semibold transition-colors ${
                  darkTheme
                    ? 'border-[#3CA5FF]/35 bg-[#1B263B] text-[#66BCFF] hover:bg-[#22314C]'
                    : 'border-[#CFE3FC] bg-[#EFF6FF] text-[#1465F0] hover:bg-[#E1F0FF]'
                }`}
              >
                <CalendarClock className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Preview Trial Timeline Splash</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setTrialSplashOpen(false);
                  setPaywallOpen(true);
                }}
                className={`mt-1.5 w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border text-[11.5px] font-semibold transition-colors ${
                  darkTheme
                    ? 'border-amber-400/35 bg-amber-500/12 text-amber-300 hover:bg-amber-500/20'
                    : 'border-amber-200 bg-amber-50/90 text-amber-800 hover:bg-amber-100/80'
                }`}
              >
                <CreditCard className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Preview Upgrade Paywall</span>
              </button>
            </div>

            <label
              className={`mt-3.5 pt-3 border-t flex items-center gap-2.5 text-xs cursor-pointer ${
                darkTheme ? 'border-white/[0.08] text-[#9BA5B8]' : 'border-slate-100 text-slate-600'
              }`}
            >
              <input
                type="checkbox"
                checked={showNoLogsClaim}
                onChange={(e) => setShowNoLogsClaim(e.target.checked)}
                className="rounded accent-[#2292FF]"
              />
              <span>SHOW_NO_LOGS_CLAIM</span>
            </label>
          </div>
        </div>

        {/* Android Smartphone Frame (392 × 804) */}
        <div
          dir={isFa ? 'rtl' : 'ltr'}
          role="region"
          aria-label="Persia Ping Mobile App Preview"
          className={`relative w-[392px] h-[804px] rounded-[50px] border-[8px] ${
            darkTheme ? 'border-[#1C212C]' : 'border-[#0E1626]'
          } shadow-[0_32px_84px_rgba(8,24,62,0.28)] overflow-hidden flex flex-col select-none transition-colors duration-300 ${phoneBaseBg}`}
        >
          {/* Toast Overlay */}
          <AnimatePresence>
            {toastMsg && (
              <motion.div
                initial={{ opacity: 0, y: -14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -14 }}
                className="absolute top-6 inset-x-5 z-50 px-4 py-2.5 rounded-2xl bg-[#0E1626]/92 text-white text-xs font-medium text-center shadow-xl backdrop-blur-md"
              >
                {toastMsg}
              </motion.div>
            )}
          </AnimatePresence>

          {/* ── ACTIVE SCREEN WITH FUNCTIONAL FADE TRANSITION (No transform stacking-context trap) ── */}
          <motion.div
            key={screen}
            initial={{ opacity: 0.65 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="flex-1 flex flex-col overflow-hidden"
          >
            {screen === 'home' ? (
              <HomeVpnStage
                vpnState={vpnState}
                isFa={isFa}
                darkTheme={darkTheme}
                autoMode={autoMode}
                activeServer={activeServer}
                recentServerIds={recentServerIds}
                originIpLocation={originIpLocation}
                elapsedText={formatDuration(elapsedSec)}
                telemetry={telemetry}
                allowance={allowance}
                onPowerToggle={handlePowerToggle}
                onSelectServer={handleSelectServer}
                onOpenAccount={() => {
                  if (allowance.isUnlimited) {
                    setScreen('account');
                  } else {
                    setPaywallOpen(true);
                  }
                }}
                onOpenTrialSplash={() => setTrialSplashOpen(true)}
              />
            ) : screen === 'onboarding' ? (
              <OnboardingPreviewSlides
                slideIdx={slideIdx}
                setSlideIdx={setSlideIdx}
                isFa={isFa}
                darkTheme={darkTheme}
                showNoLogsClaim={showNoLogsClaim}
                trialPolicy={trialPolicy}
                onToggleLang={() => setLang((l) => (l === 'fa' ? 'en' : 'fa'))}
                onFinish={(setup) => {
                  if (setup) {
                    setSelectedServerId(setup.recommendedServer.id);
                    setAutoMode(setup.autoMode);
                    if (!setup.recommendedServer.isIranGateway) {
                      recordRecentServer(setup.recommendedServer.id);
                    }
                    triggerToast(
                      isFa
                        ? `مسیر پیشنهادی (${setup.recommendedServer.countryFa}) ذخیره شد`
                        : `Saved recommended route (${setup.recommendedServer.countryEn})`
                    );
                  }
                  setLoginStep('welcome');
                  setScreen('login');
                }}
              />
            ) : screen === 'login' ? (
              <LoginProtonFlow
                step={loginStep}
                setStep={setLoginStep}
                isFa={isFa}
                darkTheme={darkTheme}
                showNoLogsClaim={showNoLogsClaim}
                emailInput={emailInput}
                setEmailInput={setEmailInput}
                otpDigits={otpDigits}
                setOtpDigits={setOtpDigits}
                loginError={loginError}
                setLoginError={setLoginError}
                resendCooldown={resendCooldown}
                setResendCooldown={setResendCooldown}
                onToggleLang={() => setLang((l) => (l === 'fa' ? 'en' : 'fa'))}
                onOpenPrivacy={() => setInfoSheetMode('privacy')}
                onSuccessLogin={(msg) => {
                  if (emailInput.includes('@')) {
                    setSignedInEmail(emailInput.trim());
                  }
                  setScreen('home');
                  if (trialPolicy.trialEnabled) {
                    setTrialSplashOpen(true);
                  }
                  triggerToast(msg);
                }}
                onToast={triggerToast}
              />
            ) : screen === 'locations' ? (
              <CountriesAccordionView
                isFa={isFa}
                darkTheme={darkTheme}
                selectedServerId={selectedServerId}
                autoMode={autoMode}
                favorites={favorites}
                recentServerIds={recentServerIds}
                onToggleFavorite={toggleFavorite}
                onSelectServer={(node, isAuto) => {
                  handleSelectServer(node, isAuto ?? false, true);
                  setScreen('home');
                }}
              />
            ) : screen === 'account' ? (
              <AccountSubscriptionView
                isFa={isFa}
                darkTheme={darkTheme}
                showNoLogsClaim={showNoLogsClaim}
                emailInput={signedInEmail}
                telegramSupportUrl={telegramSupportUrl}
                allowance={allowance}
                planUsers={planUsers}
                setPlanUsers={setPlanUsers}
                selectedPlanId={selectedPlanId}
                setSelectedPlanId={setSelectedPlanId}
                devices={devices}
                onRevokeDevice={(id) =>
                  setDevices((prev) => prev.filter((item) => item.id !== id))
                }
                onOpenPaywall={() => setPaywallOpen(true)}
                onSubscribe={() => {
                  triggerHaptic('success');
                  setTier('unlimited');
                  setSuccessSheetOpen(true);
                }}
                onSignOut={() => {
                  clearPendingConnect();
                  setVpnState('disconnected');
                  setLoginStep('welcome');
                  setScreen('login');
                }}
                onRequestDelete={() => setDeleteDialogOpen(true)}
              />
            ) : (
              <SettingsView
                isFa={isFa}
                darkTheme={darkTheme}
                emailInput={signedInEmail}
                telegramSupportUrl={telegramSupportUrl}
                allowance={allowance}
                autoConnect={autoConnect}
                pauseNotifications={pauseNotifications}
                splitMode={splitMode}
                dnsPreset={dnsPreset}
                onToggleLang={() => setLang((l) => (l === 'fa' ? 'en' : 'fa'))}
                onToggleTheme={() => setDarkTheme((d) => !d)}
                onToggleAutoConnect={() => setAutoConnect((v) => !v)}
                onToggleNotifications={() => setPauseNotifications((v) => !v)}
                onCycleSplitMode={() =>
                  setSplitMode((m) =>
                    m === 'off' ? 'exclude' : m === 'exclude' ? 'include' : 'off'
                  )
                }
                onCycleDns={() =>
                  setDnsPreset((p) =>
                    p === 'Default (DoH)'
                      ? 'Cloudflare'
                      : p === 'Cloudflare'
                        ? 'Quad9'
                        : 'Default (DoH)'
                  )
                }
                onOpenAccount={() => setScreen('account')}
                onOpenPrivacy={() => setInfoSheetMode('privacy')}
                onOpenKillSwitch={() => setInfoSheetMode('killswitch')}
                onToast={triggerToast}
              />
            )}
          </motion.div>

          {/* Unified Floating Liquid-Glass Split Bottom Navigation Bar Across All Main Tabs */}
          {isMainTab && (
            <LiquidGlassBottomNav
              activeScreen={screen as MainTabScreen}
              onSelect={(next) => {
                triggerHaptic('selection');
                setScreen(next);
              }}
              isFa={isFa}
              darkTheme={darkTheme}
              isConnected={vpnState === 'connected'}
              floatingOverlay
            />
          )}

          {/* Animated 3-Day Free Trial Risk-Reduction Timeline Splash Screen */}
          <TrialSplashModal
            open={trialSplashOpen}
            isFa={isFa}
            darkTheme={darkTheme}
            policy={trialPolicy}
            onClose={() => setTrialSplashOpen(false)}
            onUpgradePlans={() => setPaywallOpen(true)}
          />

          {/* Dedicated Mobbin-Backed Apple Liquid Glass Upgrade Paywall Sheet */}
          <PaywallSheet
            open={paywallOpen}
            isFa={isFa}
            darkTheme={darkTheme}
            showNoLogsClaim={showNoLogsClaim}
            allowance={allowance}
            planUsers={planUsers}
            setPlanUsers={setPlanUsers}
            selectedPlanId={selectedPlanId}
            setSelectedPlanId={setSelectedPlanId}
            onClose={() => setPaywallOpen(false)}
            onSubscribe={() => {
              triggerHaptic('success');
              setTier('unlimited');
              setPaywallOpen(false);
              setSuccessSheetOpen(true);
            }}
          />

          {/* Real Interactive Liquid Glass Privacy Policy & Kill Switch Guide Sheet */}
          <PrivacyLegalSheet
            mode={infoSheetMode}
            isFa={isFa}
            darkTheme={darkTheme}
            showNoLogsClaim={showNoLogsClaim}
            onClose={() => setInfoSheetMode(null)}
          />

          {/* Celebratory Liquid Glass Subscription Success Confirmation Sheet (Wyatt #4) */}
          <SuccessConfirmationSheet
            open={successSheetOpen}
            isFa={isFa}
            darkTheme={darkTheme}
            planUsers={planUsers}
            selectedPlanId={selectedPlanId}
            onContinueToHome={() => {
              setSuccessSheetOpen(false);
              setScreen('home');
            }}
          />

          {/* Delete Account Confirmation Modal */}
          <AnimatePresence>
            {deleteDialogOpen && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-6"
              >
                <div
                  className={`w-full rounded-[28px] p-5 space-y-4 shadow-2xl border ${
                    darkTheme
                      ? 'bg-[#161B24] border-white/[0.10] text-[#F5F7FA]'
                      : 'bg-white border-slate-100 text-[#0E1626]'
                  }`}
                >
                  <div className="text-base font-bold">
                    {t('حذف دائمی حساب کاربری؟', 'Delete account permanently?')}
                  </div>
                  <p className={`text-xs leading-relaxed ${darkTheme ? 'text-[#8F99AB]' : 'text-[#7A889F]'}`}>
                    {t(
                      'تمام دستگاه‌ها، نشست‌ها و اشتراک فعال شما بلافاصله حذف می‌شود و قابل بازگشت نیست.',
                      'All connected devices, sessions, and your subscription will be permanently removed.'
                    )}
                  </p>
                  <div className="flex items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setDeleteDialogOpen(false)}
                      className={`flex-1 h-10 rounded-xl text-xs font-bold border ${
                        darkTheme
                          ? 'border-white/15 bg-white/5 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-700'
                      }`}
                    >
                      {t('انصراف', 'Cancel')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteDialogOpen(false);
                        setVpnState('disconnected');
                        setLoginStep('welcome');
                        setScreen('login');
                        triggerToast(t('حساب کاربری حذف شد', 'Account deleted'));
                      }}
                      className="flex-1 h-10 rounded-xl bg-rose-500 text-white text-xs font-bold shadow-sm"
                    >
                      {t('حذف حساب', 'Delete')}
                    </button>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
