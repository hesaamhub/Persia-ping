'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpDown,
  Check,
  ChevronLeft,
  ChevronRight,
  Gift,
  Maximize2,
  Minimize2,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
} from 'lucide-react';
import { CountryFlag } from './CountryFlag';
import { InteractiveWorldMap } from './InteractiveWorldMap';
import { ConnectionStatusPill } from './ConnectionStatusPill';
import { SpotlightSearchOverlay } from './SpotlightSearchOverlay';
import { ALL_SERVER_NODES, type ServerNode } from '@/lib/preview-servers';
import type { DetectedIpLocation } from '@/lib/world-map-math';
import {
  filterAndSortServers,
  formatDataVolumeCompact,
  type AllowanceSnapshot,
  type ServerSortMode,
  type SessionTelemetry,
} from '@/lib/allowance-policy';
import {
  CONNECTION_HANDSHAKE_STAGES,
  localizeNumber,
  triggerHaptic,
} from '@/lib/ux-craft';

interface HomeVpnStageProps {
  vpnState: 'disconnected' | 'connecting' | 'connected';
  isFa: boolean;
  darkTheme: boolean;
  autoMode: boolean;
  activeServer: ServerNode;
  recentServerIds: string[];
  originIpLocation: DetectedIpLocation;
  elapsedText: string;
  telemetry: SessionTelemetry;
  allowance: AllowanceSnapshot;
  onPowerToggle: () => void;
  onSelectServer: (node: ServerNode, isAuto: boolean, autoConnectNow: boolean) => void;
  onOpenAccount: () => void;
  onOpenTrialSplash: () => void;
}

/**
 * Apple Liquid Glass Floating Home Stage over Full-Screen World Map:
 * - Zero stacked glass clashes: every floating card sits cleanly ABOVE the bottom nav bar.
 * - Top Row: Floating Expandable Connection Status Pill + Circular Spotlight Search Orb.
 * - Staged 3-Step Security Handshake ("Labor Illusion") + Brief Emerald Success Pulse
 *   when transitioning to Connected, plus saved Onboarding profile awareness.
 */
export function HomeVpnStage({
  vpnState,
  isFa,
  darkTheme,
  autoMode,
  activeServer,
  recentServerIds,
  originIpLocation,
  elapsedText,
  telemetry,
  allowance,
  onPowerToggle,
  onSelectServer,
  onOpenAccount,
  onOpenTrialSplash,
}: HomeVpnStageProps) {
  const [drawerExpanded, setDrawerExpanded] = useState(false);
  const [spotlightOpen, setSpotlightOpen] = useState(false);
  const [sortMode, setSortMode] = useState<ServerSortMode>('popular');
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const [handshakeIdx, setHandshakeIdx] = useState(0);
  const [justConnected, setJustConnected] = useState(false);
  const prevVpnStateRef = useRef(vpnState);

  const t = (fa: string, en: string) => (isFa ? fa : en);
  const isConnected = vpnState === 'connected';
  const isConnecting = vpnState === 'connecting';
  const isExhausted = allowance.isExhausted && !isConnected;

  // Drive deterministic 3-stage security handshake while connecting
  useEffect(() => {
    if (!isConnecting) return;
    const timers = CONNECTION_HANDSHAKE_STAGES.map((stage, idx) =>
      setTimeout(() => setHandshakeIdx(idx), stage.delayMs)
    );
    return () => {
      timers.forEach((id) => clearTimeout(id));
    };
  }, [isConnecting]);

  // Brief tactile emerald success pulse when transitioning connecting -> connected
  useEffect(() => {
    const prev = prevVpnStateRef.current;
    prevVpnStateRef.current = vpnState;
    if (prev === 'connecting' && vpnState === 'connected') {
      const tStart = setTimeout(() => {
        setJustConnected(true);
        triggerHaptic('success');
      }, 0);
      const tEnd = setTimeout(() => setJustConnected(false), 1800);
      return () => {
        clearTimeout(tStart);
        clearTimeout(tEnd);
      };
    }
    return undefined;
  }, [vpnState]);

  const activeHandshake =
    CONNECTION_HANDSHAKE_STAGES[Math.min(handshakeIdx, CONNECTION_HANDSHAKE_STAGES.length - 1)];

  // Active IP geographic location shown on the full-screen map
  const mapCountryCode =
    isConnected || isConnecting ? activeServer.countryCode : originIpLocation.countryCode;
  const mapLat = isConnected || isConnecting ? activeServer.lat : originIpLocation.lat;
  const mapLon = isConnected || isConnecting ? activeServer.lon : originIpLocation.lon;
  const mapLabel =
    isConnected || isConnecting
      ? `${activeServer.cityEn}, ${activeServer.countryEn}`
      : `${originIpLocation.cityEn}, ${originIpLocation.countryEn}`;

  // Recent Connections strip (unique non-Iran nodes with quick one-tap connect)
  const recentNodes = useMemo(() => {
    const resolved: ServerNode[] = [];
    for (const id of recentServerIds) {
      const found = ALL_SERVER_NODES.find((n) => n.id === id);
      if (found && !resolved.some((r) => r.id === found.id)) {
        resolved.push(found);
      }
    }
    return resolved;
  }, [recentServerIds]);

  const drawerServers = useMemo(
    () => filterAndSortServers(ALL_SERVER_NODES, '', sortMode, isFa),
    [sortMode, isFa]
  );

  // Dual-Theme Apple Liquid Glass surface tokens (clean contrast over full-screen map)
  const glassCardClass = darkTheme
    ? 'bg-[#121825]/76 border-white/[0.13] text-white shadow-[0_18px_42px_rgba(0,0,0,0.52),inset_0_1px_1px_rgba(255,255,255,0.16)]'
    : 'bg-white/86 border-white/95 text-[#0E1626] shadow-[0_18px_40px_rgba(8,22,52,0.28),inset_0_1px_2px_rgba(255,255,255,0.95)]';

  const glassSubtleText = darkTheme ? 'text-[#9BA6BC]' : 'text-[#5C6B82]';

  const allowanceSurfaceClass = allowance.isExhausted
    ? darkTheme
      ? 'bg-[#2B121B]/86 border-[#FF5B79]/45 text-white shadow-[0_14px_34px_rgba(45,6,18,0.55),inset_0_1px_1px_rgba(255,140,165,0.24)]'
      : 'bg-[#FFF3F5]/94 border-[#FCA5B5] text-[#4C0D1B] shadow-[0_14px_32px_rgba(120,16,42,0.20),inset_0_1px_1px_rgba(255,255,255,0.95)]'
    : glassCardClass;

  const sortLabel =
    sortMode === 'ping'
      ? t('کمترین پینگ', 'Lowest Ping')
      : sortMode === 'alpha'
        ? t('الفبا', 'A–Z')
        : t('محبوب‌ترین', 'Popular');

  return (
    <div className="relative flex-1 flex flex-col overflow-hidden bg-[#111620]">
      {/* ── FULL-BLEED ANIMATED WORLD MAP SPANNING ENTIRE HOME VIEWPORT ── */}
      <InteractiveWorldMap
        vpnState={vpnState}
        activeCountryCode={mapCountryCode}
        activeLat={mapLat}
        activeLon={mapLon}
        originLat={originIpLocation.lat}
        originLon={originIpLocation.lon}
        activeLabel={mapLabel}
        anchorYRatio={drawerExpanded ? 0.19 : 0.29}
      />

      {/* State-Driven Atmospheric Top & Bottom Scrims */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none transition-all duration-500"
        style={{
          background: isConnected
            ? 'radial-gradient(ellipse 115% 58% at 50% 0%, rgba(28, 134, 255, 0.34) 0%, rgba(23, 196, 139, 0.16) 44%, rgba(14, 17, 23, 0.04) 76%)'
            : isConnecting
              ? 'radial-gradient(ellipse 115% 58% at 50% 0%, rgba(148, 163, 184, 0.28) 0%, rgba(51, 65, 85, 0.14) 48%, rgba(14, 17, 23, 0.08) 78%)'
              : 'radial-gradient(ellipse 115% 60% at 50% 0%, rgba(232, 65, 98, 0.36) 0%, rgba(158, 32, 66, 0.16) 45%, rgba(14, 17, 23, 0.06) 78%)',
        }}
      />

      {/* Subtle Bottom Mist so Floating Liquid Glass Cards & Bottom Nav Pop with Zero Clash */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 h-[360px] pointer-events-none"
        style={{
          background: darkTheme
            ? 'linear-gradient(180deg, rgba(14,17,23,0) 0%, rgba(14,17,23,0.42) 58%, rgba(14,17,23,0.86) 100%)'
            : 'linear-gradient(180deg, rgba(16,24,40,0) 0%, rgba(16,24,40,0.28) 54%, rgba(236,244,255,0.84) 100%)',
        }}
      />

      {/* ── TOP ROW: FLOATING EXPANDABLE CONNECTION PILL + CIRCULAR SPOTLIGHT SEARCH ORB ── */}
      <div className="relative z-30 flex items-start justify-between gap-2 px-4 pt-5">
        {/* Left Free Trial Gift Details Orb */}
        <button
          type="button"
          data-testid="home-trial-gift-btn"
          aria-label={t('جزئیات تست رایگان', 'Free trial details')}
          onClick={onOpenTrialSplash}
          className="w-9 h-9 rounded-full bg-[#101622]/72 hover:bg-[#182133]/88 backdrop-blur-2xl border border-white/15 text-sky-200 flex items-center justify-center shrink-0 shadow-[0_10px_24px_rgba(0,0,0,0.42),inset_0_1px_1px_rgba(255,255,255,0.18)] transition-transform active:scale-95"
        >
          <Gift className="w-4 h-4" strokeWidth={1.75} />
        </button>

        {/* Center Expandable Dynamic Connection Status Pill */}
        <div className="flex-1 flex justify-center min-w-0">
          <ConnectionStatusPill
            vpnState={vpnState}
            isExhausted={isExhausted}
            isFa={isFa}
            activeServer={activeServer}
            originIpLocation={originIpLocation}
            elapsedText={elapsedText}
            telemetry={telemetry}
          />
        </div>

        {/* Right Circular Liquid Glass Spotlight Search Trigger */}
        <button
          type="button"
          data-testid="spotlight-search-trigger"
          aria-label={t('جستجوی سریع لوکیشن', 'Spotlight server search')}
          onClick={() => setSpotlightOpen(true)}
          className="w-9 h-9 rounded-full bg-[#101622]/72 hover:bg-[#182133]/88 backdrop-blur-2xl border border-white/15 text-white flex items-center justify-center shrink-0 shadow-[0_10px_24px_rgba(0,0,0,0.42),inset_0_1px_1px_rgba(255,255,255,0.18)] transition-transform active:scale-95"
        >
          <Search className="w-4 h-4" />
        </button>
      </div>

      {/* ── LOWER FLOATING LIQUID GLASS STACK (STOPS CLEANLY ABOVE BOTTOM NAV — ZERO OVERLAP) ── */}
      <div className="relative z-20 mt-auto px-4 pb-[88px] flex flex-col gap-2.5">
        {/* 1. FREE DAILY ALLOWANCE GLASS CARD (Hidden when Unlimited Paid OR when Drawer Expanded) */}
        <AnimatePresence initial={false}>
          {!allowance.isUnlimited && !drawerExpanded && (
            <motion.button
              key="allowance-card"
              type="button"
              data-testid="daily-allowance-card"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10, height: 0, marginBottom: 0 }}
              transition={{ duration: 0.2 }}
              onClick={allowance.isExhausted ? onOpenAccount : onOpenTrialSplash}
              className={`w-full rounded-[24px] backdrop-blur-2xl border px-4 py-3 text-start transition-colors ${allowanceSurfaceClass}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[12.5px] font-extrabold tracking-tight truncate">
                    {t('سهمیه روزانه رایگان', 'Free daily allowance')}
                  </span>
                  <span
                    className={`text-[10px] font-bold shrink-0 ${
                      allowance.isExhausted
                        ? darkTheme
                          ? 'text-[#FF8DA3]'
                          : 'text-[#C81E45]'
                        : darkTheme
                          ? 'text-[#66BCFF]'
                          : 'text-[#1465F0]'
                    }`}
                  >
                    {allowance.isExhausted
                      ? t('· به پایان رسید', '· Exhausted')
                      : allowance.isTrialPhase
                        ? t(
                            `· روز ${localizeNumber(allowance.trialDayNumber, true)} از ${localizeNumber(allowance.trialTotalDays, true)}`,
                            `· Day ${allowance.trialDayNumber}/${allowance.trialTotalDays}`
                          )
                        : t('· رایگان همیشگی', '· Free forever')}
                  </span>
                </div>

                {isFa ? (
                  <ChevronLeft className={`w-4 h-4 shrink-0 ${glassSubtleText}`} />
                ) : (
                  <ChevronRight className={`w-4 h-4 shrink-0 ${glassSubtleText}`} />
                )}
              </div>

              {/* Liquid Progress Track */}
              <div
                className={`mt-2.5 h-[6px] w-full rounded-full overflow-hidden ${
                  allowance.isExhausted
                    ? darkTheme
                      ? 'bg-[#FF5B79]/22'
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
                      : allowance.isLowRemaining
                        ? 'bg-gradient-to-r from-amber-400 to-orange-500'
                        : 'bg-gradient-to-r from-[#1465F0] via-[#268EFF] to-[#2BE2A5]'
                  }`}
                />
              </div>

              {/* Usage & Live Reset Countdown Row */}
              <div className="mt-2 flex items-center justify-between gap-2 text-[10.5px] font-medium tabular-nums">
                <span
                  className={
                    allowance.isExhausted
                      ? darkTheme
                        ? 'text-[#FFA1B3] font-bold'
                        : 'text-[#B91C3C] font-bold'
                      : glassSubtleText
                  }
                >
                  {isFa ? (
                    <>
                      <bdi dir="ltr" className="font-mono font-bold">
                        {formatDataVolumeCompact(allowance.usedMb)}
                      </bdi>{' '}
                      از{' '}
                      <bdi dir="ltr" className="font-mono font-bold">
                        {formatDataVolumeCompact(allowance.dailyLimitMb)}
                      </bdi>{' '}
                      مصرف امروز
                    </>
                  ) : (
                    `${formatDataVolumeCompact(allowance.usedMb)} of ${formatDataVolumeCompact(allowance.dailyLimitMb)} used today`
                  )}
                </span>
                <span
                  className={
                    allowance.isExhausted
                      ? darkTheme
                        ? 'text-[#FF9EB0]'
                        : 'text-[#B91C3C]'
                      : glassSubtleText
                  }
                >
                  {isFa ? (
                    <>
                      ریست{' '}
                      <bdi dir="ltr" className="font-mono">
                        {allowance.resetCountdown}
                      </bdi>
                    </>
                  ) : (
                    <>
                      Resets in{' '}
                      <bdi dir="ltr" className="font-mono">
                        {allowance.resetCountdown}
                      </bdi>
                    </>
                  )}
                </span>
              </div>
            </motion.button>
          )}
        </AnimatePresence>

        {/* 2. FLOATING MAIN CONNECTION LIQUID GLASS CARD (Expandable Inline Server Drawer) */}
        <motion.div
          layout
          transition={{ type: 'spring', stiffness: 320, damping: 30 }}
          className={`rounded-[28px] backdrop-blur-2xl border p-4 transition-colors ${glassCardClass}`}
        >
          {/* Card Header: Status Shield + Title + Expand Drawer Affordance */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`relative w-11 h-11 rounded-[16px] flex items-center justify-center shrink-0 border transition-colors ${
                  isConnected
                    ? 'bg-[#17C48B]/18 border-[#17C48B]/45 text-[#17C48B]'
                    : isConnecting
                      ? 'bg-[#2292FF]/18 border-[#3CA5FF]/45 text-[#3CA5FF]'
                      : isExhausted
                        ? 'bg-rose-500/18 border-rose-500/40 text-rose-500'
                        : 'bg-[#FF4D6D]/16 border-[#FF4D6D]/35 text-[#FF4D6D]'
                }`}
              >
                {/* Brief Emerald Success Halo Right After Connecting Completes (Wyatt #4) */}
                <AnimatePresence>
                  {justConnected && (
                    <motion.span
                      aria-hidden="true"
                      initial={{ scale: 0.9, opacity: 0.75 }}
                      animate={{ scale: 1.55, opacity: 0 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.85, ease: 'easeOut' }}
                      className="pointer-events-none absolute inset-0 rounded-[16px] border-2 border-[#17C48B]"
                    />
                  )}
                </AnimatePresence>
                {isConnected ? (
                  <ShieldCheck className="w-5 h-5" strokeWidth={2.2} />
                ) : isConnecting ? (
                  <motion.span
                    animate={{ scale: [1, 1.08, 1] }}
                    transition={{ duration: 0.9, repeat: Infinity, ease: 'easeInOut' }}
                  >
                    <Shield className="w-5 h-5" strokeWidth={2.2} />
                  </motion.span>
                ) : isExhausted ? (
                  <ShieldAlert className="w-5 h-5" strokeWidth={2.2} />
                ) : (
                  <ShieldOff className="w-5 h-5" strokeWidth={2.2} />
                )}
              </div>

              <div className="min-w-0">
                <h2 className="text-[15.5px] font-extrabold tracking-tight leading-snug truncate">
                  {isConnected
                    ? isFa
                      ? `${activeServer.cityFa}، ${activeServer.countryFa}`
                      : `${activeServer.cityEn}, ${activeServer.countryEn}`
                    : isConnecting
                      ? isFa
                        ? activeHandshake.labelFa
                        : activeHandshake.labelEn
                      : isExhausted
                        ? t('سهمیه رایگان امروز تمام شد', 'Today’s free data used')
                        : t('شما محافظت نشده‌اید', 'You’re unprotected')}
                </h2>
                <p
                  className={`text-[11.5px] leading-snug mt-0.5 truncate ${
                    justConnected && isConnected
                      ? 'text-[#12A374] font-bold'
                      : glassSubtleText
                  }`}
                >
                  {isConnected ? (
                    justConnected ? (
                      t('اتصال امن با موفقیت برقرار شد', 'Encrypted tunnel established')
                    ) : isFa ? (
                      <>
                        ایمن و رمزگذاری‌شده · پینگ{' '}
                        <bdi dir="ltr" className="font-mono font-bold">
                          {activeServer.pingMs} ms
                        </bdi>
                      </>
                    ) : (
                      <>
                        Encrypted route ·{' '}
                        <bdi dir="ltr" className="font-mono font-bold">
                          {activeServer.pingMs} ms
                        </bdi>{' '}
                        ping
                      </>
                    )
                  ) : isConnecting ? (
                    isFa ? (
                      activeHandshake.detailFa
                    ) : (
                      activeHandshake.detailEn
                    )
                  ) : isExhausted ? (
                    t(
                      'برای ادامه با حجم نامحدود اشتراک تهیه کنید',
                      'Choose a plan for unlimited high-speed VPN'
                    )
                  ) : autoMode ? (
                    t(
                      'آماده اتصال سریع به بهترین سرور خودکار',
                      'Connect to VPN for instant online security'
                    )
                  ) : isFa ? (
                    `لوکیشن انتخابی: ${activeServer.countryFa} · ${activeServer.cityFa}`
                  ) : (
                    `Selected: ${activeServer.countryEn} · ${activeServer.cityEn}`
                  )}
                </p>
              </div>
            </div>

            {/* Expand / Collapse Drawer Icon Button */}
            <button
              type="button"
              data-testid="home-drawer-expand-btn"
              aria-expanded={drawerExpanded}
              aria-label={
                drawerExpanded
                  ? t('بستن فهرست سریع سرورها', 'Collapse quick server drawer')
                  : t('باز کردن فهرست سریع سرورها', 'Expand quick server drawer')
              }
              onClick={() => {
                triggerHaptic('selection');
                setDrawerExpanded((prev) => !prev);
                setSortMenuOpen(false);
              }}
              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                darkTheme
                  ? 'bg-white/[0.08] hover:bg-white/[0.15] text-white/80'
                  : 'bg-[#EEF4FC] hover:bg-[#E1ECFA] text-[#334155]'
              }`}
            >
              {drawerExpanded ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          {/* 3-Stage Handshake Progress Bar (Replaces Generic Spinner During Connecting) */}
          <AnimatePresence initial={false}>
            {isConnecting && (
              <motion.div
                key="handshake-progress"
                data-testid="home-handshake-stages"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.16 }}
                className="overflow-hidden"
              >
                <div className="mt-3 grid grid-cols-3 gap-1.5">
                  {CONNECTION_HANDSHAKE_STAGES.map((stage, idx) => {
                    const reached = idx <= handshakeIdx;
                    return (
                      <div
                        key={stage.id}
                        className={`h-1.5 rounded-full overflow-hidden ${
                          darkTheme ? 'bg-white/[0.10]' : 'bg-[#DCE8F8]'
                        }`}
                      >
                        <motion.div
                          initial={{ width: '0%' }}
                          animate={{ width: reached ? '100%' : '0%' }}
                          transition={{ duration: 0.34, ease: [0.16, 1, 0.3, 1] }}
                          className={`h-full rounded-full ${
                            idx === 2
                              ? 'bg-[#17C48B]'
                              : 'bg-gradient-to-r from-[#1465F0] to-[#3CA5FF]'
                          }`}
                        />
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Primary Action CTA Button (Functional State Morph + Connecting Progress Sweep) */}
          <div className="mt-3.5">
            <motion.button
              type="button"
              data-testid={
                isExhausted
                  ? 'home-choose-plan-cta'
                  : isConnected
                    ? 'home-disconnect-cta'
                    : 'home-quick-connect-cta'
              }
              whileTap={{ scale: 0.98 }}
              onClick={() => {
                triggerHaptic('tap');
                if (isExhausted) {
                  onOpenAccount();
                } else {
                  onPowerToggle();
                }
              }}
              className={`relative overflow-hidden w-full h-[48px] rounded-full text-[14px] font-bold tracking-tight flex items-center justify-center gap-2 transition-all duration-300 ${
                isExhausted
                  ? 'bg-gradient-to-r from-[#E11D48] via-[#F43F5E] to-[#FB7185] text-white shadow-[0_12px_26px_rgba(225,29,72,0.38)]'
                  : isConnected
                    ? darkTheme
                      ? 'bg-white/[0.10] hover:bg-white/[0.16] border border-white/[0.18] text-white'
                      : 'bg-[#EFF4FC] hover:bg-[#E2ECF9] border border-[#D4E1F2] text-[#0E1626]'
                    : isConnecting
                      ? darkTheme
                        ? 'bg-[#1D283A] text-sky-100 border border-sky-400/30'
                        : 'bg-[#E2ECF9] text-[#173056] border border-[#C3DAF8]'
                      : 'bg-gradient-to-r from-[#1465F0] via-[#1E88FF] to-[#32AFFF] text-white shadow-[0_12px_28px_rgba(20,101,240,0.40)]'
              }`}
            >
              {isConnecting && (
                <motion.span
                  aria-hidden="true"
                  initial={{ x: '-100%' }}
                  animate={{ x: '200%' }}
                  transition={{ duration: 1.15, repeat: Infinity, ease: 'easeInOut' }}
                  className="pointer-events-none absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-[#3CA5FF]/30 to-transparent"
                />
              )}
              <motion.span
                key={isExhausted ? 'exhausted' : vpnState}
                initial={{ opacity: 0.7, y: 3 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                className="relative z-10 inline-flex items-center justify-center gap-2"
              >
                {isExhausted ? (
                  <span>{t('انتخاب اشتراک نامحدود', 'Choose plan')}</span>
                ) : isConnected ? (
                  <span>{t('قطع اتصال', 'Disconnect')}</span>
                ) : isConnecting ? (
                  <span>{t('لغو اتصال', 'Cancel connection')}</span>
                ) : (
                  <span>{t('اتصال سریع', 'Quick connect')}</span>
                )}
              </motion.span>
            </motion.button>
          </div>

          {/* Expandable Inline Server Drawer with Popover Sort Menu (Never Extends Below Bottom Nav!) */}
          <AnimatePresence initial={false}>
            {drawerExpanded && (
              <motion.div
                key="inline-server-drawer"
                data-testid="home-expanded-drawer"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                className="overflow-hidden"
              >
                <div
                  className={`mt-3.5 pt-3 border-t ${
                    darkTheme ? 'border-white/[0.10]' : 'border-[#E2EAF5]'
                  }`}
                >
                  {/* Drawer Controls Header + Popover Sort Menu */}
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <span className={`text-[11.5px] font-bold ${glassSubtleText}`}>
                      {t('انتخاب سریع سرور', 'Quick Server Picker')}
                    </span>

                    <div className="relative">
                      <button
                        type="button"
                        data-testid="drawer-sort-popover-btn"
                        aria-expanded={sortMenuOpen}
                        onClick={() => setSortMenuOpen((o) => !o)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-bold border transition-colors ${
                          darkTheme
                            ? 'bg-white/[0.07] border-white/[0.12] text-white/90 hover:bg-white/[0.12]'
                            : 'bg-[#F2F6FD] border-[#DCE7F6] text-[#1E293B] hover:bg-[#E7F0FC]'
                        }`}
                      >
                        <ArrowUpDown className="w-3 h-3 text-[#2292FF]" />
                        <span>{sortLabel}</span>
                      </button>

                      <AnimatePresence>
                        {sortMenuOpen && (
                          <motion.div
                            initial={{ opacity: 0, y: -4, scale: 0.95 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: -4, scale: 0.95 }}
                            transition={{ duration: 0.14 }}
                            className={`absolute top-full end-0 mt-1.5 w-36 rounded-2xl border p-1.5 z-30 shadow-xl ${
                              darkTheme
                                ? 'bg-[#192233] border-white/[0.15] text-white'
                                : 'bg-white border-[#DCE6F5] text-[#0E1626]'
                            }`}
                          >
                            {(
                              [
                                ['popular', t('محبوب‌ترین', 'Popularity')],
                                ['ping', t('کمترین پینگ', 'Lowest Ping')],
                                ['alpha', t('الفبا (A–Z)', 'A–Z')],
                              ] as [ServerSortMode, string][]
                            ).map(([mode, label]) => (
                              <button
                                key={mode}
                                type="button"
                                onClick={() => {
                                  setSortMode(mode);
                                  setSortMenuOpen(false);
                                }}
                                className={`w-full px-2.5 py-1.5 rounded-xl text-[11px] font-semibold flex items-center justify-between transition-colors ${
                                  sortMode === mode
                                    ? darkTheme
                                      ? 'bg-[#2292FF]/24 text-[#6EC2FF]'
                                      : 'bg-[#EAF3FF] text-[#1465F0]'
                                    : darkTheme
                                      ? 'text-white/80 hover:bg-white/[0.07]'
                                      : 'text-slate-700 hover:bg-slate-100'
                                }`}
                              >
                                <span>{label}</span>
                                {sortMode === mode && <Check className="w-3 h-3" />}
                              </button>
                            ))}
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  </div>

                  {/* Scrollable Server List cleanly bounded above the Bottom Nav */}
                  <div className="max-h-[215px] overflow-y-auto space-y-1.5 pe-0.5">
                    {drawerServers.map((node) => {
                      const isSel = !autoMode && node.id === activeServer.id;
                      return (
                        <button
                          key={node.id}
                          type="button"
                          onClick={() => {
                            if (allowance.isExhausted) {
                              onOpenAccount();
                              return;
                            }
                            onSelectServer(node, false, true);
                            setDrawerExpanded(false);
                          }}
                          className={`w-full px-3 py-2 rounded-2xl flex items-center justify-between gap-2.5 text-start border transition-colors ${
                            isSel
                              ? darkTheme
                                ? 'bg-[#2292FF]/22 border-[#3CA5FF]/55'
                                : 'bg-[#EAF3FF] border-[#258BFF]/50'
                              : darkTheme
                                ? 'bg-white/[0.04] border-transparent hover:bg-white/[0.08]'
                                : 'bg-[#F5F8FE] border-transparent hover:bg-[#ECF3FD]'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {node.isIranGateway ? (
                              <span className="w-7 h-7 rounded-full bg-gradient-to-br from-[#0E3178] to-[#3CA5FF] text-white inline-flex items-center justify-center shrink-0">
                                <Shield className="w-3.5 h-3.5" />
                              </span>
                            ) : (
                              <span className="inline-flex items-center justify-center rounded-full overflow-hidden ring-1 ring-black/10 shrink-0">
                                <CountryFlag
                                  code={node.countryCode}
                                  alt={node.countryEn}
                                  shape="circle"
                                  size={28}
                                />
                              </span>
                            )}
                            <div className="min-w-0">
                              <div className="text-[12.5px] font-bold truncate">
                                {isFa
                                  ? `${node.countryFa} · ${node.cityFa}`
                                  : `${node.countryEn} · ${node.cityEn}`}
                              </div>
                            </div>
                          </div>
                          <span
                            dir="ltr"
                            className={`text-[11px] font-mono font-bold tabular-nums shrink-0 ${
                              node.pingMs <= 35
                                ? 'text-[#17C48B]'
                                : node.pingMs <= 65
                                  ? darkTheme
                                    ? 'text-[#66BCFF]'
                                    : 'text-[#1465F0]'
                                  : 'text-amber-500'
                            }`}
                          >
                            {node.pingMs} ms
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>

        {/* 3. FLOATING HORIZONTAL RECENT CONNECTIONS STRIP (Smoothly Slides Down & Fades Out on Expand) */}
        <AnimatePresence initial={false}>
          {!drawerExpanded && (
            <motion.div
              key="recent-connections-strip"
              data-testid="recent-connections-strip"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 18, height: 0 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="overflow-x-auto -mx-1 px-1 pb-0.5"
            >
              <div className="flex items-center gap-2 w-max">
                {recentNodes.map((node) => {
                  const isSel = !autoMode && node.id === activeServer.id;
                  return (
                    <button
                      key={node.id}
                      type="button"
                      onClick={() => {
                        if (allowance.isExhausted) {
                          onOpenAccount();
                          return;
                        }
                        onSelectServer(node, false, true);
                      }}
                      className={`h-[50px] px-3 rounded-[20px] backdrop-blur-2xl border flex items-center gap-2.5 text-start transition-all active:scale-95 ${
                        isSel
                          ? darkTheme
                            ? 'bg-[#17305A]/88 border-[#4AAEFF]/70 text-white shadow-[0_10px_24px_rgba(20,101,240,0.34)]'
                            : 'bg-white/95 border-[#258BFF] text-[#0E1626] shadow-[0_10px_24px_rgba(20,101,240,0.22)]'
                          : darkTheme
                            ? 'bg-[#131926]/76 border-white/[0.12] text-white hover:bg-[#1A2233]/85 shadow-[0_10px_24px_rgba(0,0,0,0.42)]'
                            : 'bg-white/86 border-white/95 text-[#0E1626] hover:bg-white shadow-[0_10px_24px_rgba(8,22,52,0.18)]'
                      }`}
                    >
                      <span className="inline-flex items-center justify-center rounded-full overflow-hidden ring-1 ring-black/12 shrink-0">
                        <CountryFlag
                          code={node.countryCode}
                          alt={node.countryEn}
                          shape="circle"
                          size={26}
                        />
                      </span>
                      <div className="min-w-0 leading-tight">
                        <div className="text-[11.5px] font-bold truncate max-w-[82px]">
                          {isFa ? node.countryFa : node.countryEn}
                        </div>
                        <div className={`text-[10px] truncate max-w-[82px] ${glassSubtleText}`}>
                          {isFa ? node.cityFa : node.cityEn}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Spotlight-Style Floating Liquid Glass Search Overlay */}
      <SpotlightSearchOverlay
        open={spotlightOpen}
        isFa={isFa}
        selectedServerId={activeServer.id}
        autoMode={autoMode}
        onClose={() => setSpotlightOpen(false)}
        onSelectServer={(node, isAuto) => {
          if (allowance.isExhausted) {
            onOpenAccount();
            return;
          }
          onSelectServer(node, isAuto, true);
        }}
      />
    </div>
  );
}
