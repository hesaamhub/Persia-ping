'use client';

import React from 'react';
import { motion } from 'motion/react';
import { ChevronLeft, ChevronRight, Power, Zap } from 'lucide-react';
import { CountryFlag } from './CountryFlag';
import { GLOBAL_CAROUSEL_COUNTRIES, type ServerNode } from '@/lib/preview-servers';

interface HomeDisconnectedStageProps {
  vpnState: 'disconnected' | 'connecting';
  isFa: boolean;
  darkTheme: boolean;
  autoMode: boolean;
  activeServer: ServerNode;
  onPowerToggle: () => void;
  onSelectServer: (node: ServerNode, isAuto: boolean, autoConnectNow: boolean) => void;
  onOpenLocations: () => void;
}

/**
 * Refined Home Stage BEFORE Connection (Disconnected / Connecting):
 * - Replaces dated dashed-sunburst dial with a sculpted Apple/Braun-inspired
 *   tactile ceramic-glass hardware connection orb with crisp bevels & soft aura.
 * - Replaces jumbled loose flags with a clean snap-scroll horizontal carousel of
 *   uniform frosted location pods covering ALL 12 global countries + Fastest Auto.
 * - Zero overlapping flags, zero emojis, zero Iran flag.
 */
export function HomeDisconnectedStage({
  vpnState,
  isFa,
  darkTheme,
  autoMode,
  activeServer,
  onPowerToggle,
  onSelectServer,
  onOpenLocations,
}: HomeDisconnectedStageProps) {
  const t = (fa: string, en: string) => (isFa ? fa : en);
  const mutedText = darkTheme ? 'text-sky-200/65' : 'text-[#7C8BA1]';
  const isConnecting = vpnState === 'connecting';

  return (
    <div className="flex-1 flex flex-col justify-between items-center pt-1 pb-1">
      {/* Compact Selected Destination Row */}
      <button
        type="button"
        onClick={onOpenLocations}
        className={`w-full max-w-[310px] rounded-[20px] border px-3.5 py-2.5 flex items-center justify-between gap-2.5 transition-all ${
          darkTheme
            ? 'bg-[#0D214C]/85 border-sky-300/18 hover:border-sky-300/35'
            : 'bg-[#F6F9FE] border-[#E8EFFA] hover:border-[#C5DDFC]'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {autoMode ? (
            <span className="w-8 h-8 rounded-full bg-gradient-to-br from-[#1468F5] to-[#4FB3FF] text-white flex items-center justify-center shrink-0 shadow-xs">
              <Zap className="w-4 h-4" />
            </span>
          ) : (
            <span className="rounded-full ring-1 ring-black/10 shrink-0 block">
              <CountryFlag
                code={activeServer.countryCode}
                alt={activeServer.countryEn}
                shape="circle"
                size={32}
              />
            </span>
          )}
          <div className="min-w-0 text-start">
            <div className={`text-[10px] font-medium ${mutedText}`}>
              {t('لوکیشن انتخابی', 'Selected Location')}
            </div>
            <div className="text-[13px] font-bold truncate">
              {autoMode
                ? t('سریع‌ترین لوکیشن خودکار', 'Fastest Auto Location')
                : isFa
                  ? `${activeServer.countryFa} · ${activeServer.cityFa}`
                  : `${activeServer.countryEn} · ${activeServer.cityEn}`}
            </div>
          </div>
        </div>
        {isFa ? (
          <ChevronLeft className={`w-4 h-4 shrink-0 ${mutedText}`} />
        ) : (
          <ChevronRight className={`w-4 h-4 shrink-0 ${mutedText}`} />
        )}
      </button>

      {/* Sculptural Ceramic-Glass Tactile Connection Orb (Lower-Center Thumb Anchor) */}
      <div className="relative flex flex-col items-center justify-center my-2">
        {/* Soft Atmospheric Under-Glow */}
        <div
          aria-hidden="true"
          className={`absolute w-[188px] h-[188px] rounded-full blur-3xl transition-colors duration-500 ${
            isConnecting
              ? darkTheme
                ? 'bg-slate-400/20'
                : 'bg-slate-300/40'
              : darkTheme
                ? 'bg-rose-500/28'
                : 'bg-rose-400/26'
          }`}
        />

        {/* Outer Recessed Glass Housing */}
        <div
          className={`relative w-[166px] h-[166px] rounded-full p-[12px] flex items-center justify-center transition-all duration-300 ${
            isConnecting
              ? darkTheme
                ? 'bg-gradient-to-b from-slate-700/45 to-slate-900/80 ring-1 ring-white/15 shadow-[inset_0_2px_8px_rgba(0,0,0,0.45),0_18px_40px_rgba(2,8,24,0.45)]'
                : 'bg-gradient-to-b from-[#F1F5F9] to-[#E2E8F0] ring-1 ring-white shadow-[inset_0_3px_10px_rgba(15,23,42,0.08),0_20px_42px_rgba(71,85,105,0.16)]'
              : darkTheme
                ? 'bg-gradient-to-b from-rose-500/20 to-[#1A0D28]/90 ring-1 ring-rose-400/30 shadow-[inset_0_2px_10px_rgba(0,0,0,0.5),0_20px_44px_rgba(225,29,72,0.28)]'
                : 'bg-gradient-to-b from-[#FFF1F3] to-[#FFE1E6] ring-1 ring-white shadow-[inset_0_3px_10px_rgba(225,29,72,0.10),0_22px_46px_rgba(244,63,94,0.18)]'
          }`}
        >
          {/* Animated Orbital Sweep Ring while Connecting */}
          {isConnecting && (
            <motion.span
              aria-hidden="true"
              animate={{ rotate: 360 }}
              transition={{ repeat: Infinity, duration: 1.15, ease: 'linear' }}
              className="absolute inset-[5px] rounded-full border-[2.5px] border-transparent border-t-slate-500 border-r-slate-400/50"
            />
          )}

          {/* Tactile Pressed Center Dome */}
          <motion.button
            type="button"
            aria-label={isConnecting ? t('لغو اتصال', 'Cancel connection') : t('اتصال', 'Connect')}
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.94 }}
            onClick={onPowerToggle}
            className={`relative w-full h-full rounded-full flex flex-col items-center justify-center gap-1.5 transition-all duration-300 overflow-hidden ${
              isConnecting
                ? darkTheme
                  ? 'bg-gradient-to-b from-[#334155] via-[#1E293B] to-[#0F172A] text-slate-100 ring-1 ring-white/20 shadow-[0_12px_28px_rgba(0,0,0,0.45)]'
                  : 'bg-gradient-to-b from-[#FFFFFF] via-[#F8FAFC] to-[#E2E8F0] text-[#334155] ring-1 ring-white shadow-[0_12px_28px_rgba(71,85,105,0.20),inset_0_1px_2px_rgba(255,255,255,1)]'
                : darkTheme
                  ? 'bg-gradient-to-b from-[#FF5470] via-[#E11D48] to-[#9F1239] text-white ring-1 ring-rose-300/45 shadow-[0_16px_36px_rgba(225,29,72,0.52),inset_0_2px_3px_rgba(255,255,255,0.35)]'
                  : 'bg-gradient-to-b from-[#FF5E78] via-[#F43254] to-[#D9163F] text-white ring-1 ring-white/40 shadow-[0_16px_38px_rgba(244,50,84,0.38),inset_0_2px_4px_rgba(255,255,255,0.42)]'
            }`}
          >
            {/* Subtle Top Specular Glass Reflection */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-0 inset-x-4 h-[44%] rounded-b-full bg-gradient-to-b from-white/28 to-transparent"
            />
            <Power className="relative z-10 w-9 h-9" strokeWidth={2.25} />
            <span className="relative z-10 text-[12px] font-bold tracking-tight">
              {isConnecting ? t('در حال اتصال', 'Connecting') : t('لمس برای اتصال', 'Tap to Connect')}
            </span>
          </motion.button>
        </div>
      </div>

      {/* Clean Uniform Frosted Country Pods Carousel — ZERO Overlap, All 12 Countries */}
      <div className="w-full space-y-2">
        <div className="flex items-center justify-between px-1">
          <span className={`text-[11px] font-bold ${mutedText}`}>
            {t('انتخاب سریع لوکیشن', 'Quick Location')}
          </span>
          <button
            type="button"
            onClick={onOpenLocations}
            className={`text-[11px] font-bold ${
              darkTheme ? 'text-sky-300' : 'text-[#1772FF]'
            }`}
          >
            {t('همه لوکیشن‌ها', 'All Locations')}
          </button>
        </div>

        <div className="w-full overflow-x-auto pb-1">
          <div className="flex items-stretch gap-2.5 w-max px-0.5">
            {/* First Pod: Fastest Auto */}
            <button
              type="button"
              onClick={() =>
                onSelectServer(GLOBAL_CAROUSEL_COUNTRIES[0].nodes[0], true, false)
              }
              className={`w-[74px] shrink-0 rounded-[20px] px-2 py-2.5 border flex flex-col items-center justify-center gap-2 transition-all ${
                autoMode
                  ? darkTheme
                    ? 'bg-[#12306E] border-[#4AAEFF] shadow-[0_8px_20px_rgba(23,114,255,0.28)]'
                    : 'bg-[#EEF6FF] border-[#268EFF] shadow-[0_8px_18px_rgba(23,114,255,0.14)]'
                  : darkTheme
                    ? 'bg-[#0C1F48]/90 border-sky-300/14 hover:border-sky-300/30'
                    : 'bg-[#F8FAFD] border-[#E8EFF8] hover:border-[#CFE2FA]'
              }`}
            >
              <span
                className={`w-10 h-10 rounded-full flex items-center justify-center ${
                  autoMode
                    ? 'bg-gradient-to-br from-[#1468F5] to-[#4EB4FF] text-white shadow-sm'
                    : darkTheme
                      ? 'bg-[#142D66] text-sky-200'
                      : 'bg-white text-[#1772FF] shadow-xs'
                }`}
              >
                <Zap className="w-4.5 h-4.5" />
              </span>
              <span
                className={`text-[10.5px] font-bold truncate max-w-full ${
                  autoMode
                    ? darkTheme
                      ? 'text-white'
                      : 'text-[#1468F5]'
                    : mutedText
                }`}
              >
                {t('سریع‌ترین', 'Fastest')}
              </span>
            </button>

            {/* All 12 Global Countries — Uniform Sculpted Pods with Clean Circular Real Flags */}
            {GLOBAL_CAROUSEL_COUNTRIES.map((country) => {
              const isSel = !autoMode && activeServer.countryCode === country.code;
              return (
                <button
                  key={country.code}
                  type="button"
                  onClick={() => onSelectServer(country.nodes[0], false, false)}
                  className={`w-[74px] shrink-0 rounded-[20px] px-2 py-2.5 border flex flex-col items-center justify-center gap-2 transition-all ${
                    isSel
                      ? darkTheme
                        ? 'bg-[#12306E] border-[#4AAEFF] shadow-[0_8px_20px_rgba(23,114,255,0.28)]'
                        : 'bg-[#EEF6FF] border-[#268EFF] shadow-[0_8px_18px_rgba(23,114,255,0.14)]'
                      : darkTheme
                        ? 'bg-[#0C1F48]/90 border-sky-300/14 hover:border-sky-300/30'
                        : 'bg-[#F8FAFD] border-[#E8EFF8] hover:border-[#CFE2FA]'
                  }`}
                >
                  <span
                    className={`rounded-full block transition-transform ${
                      isSel
                        ? 'ring-2 ring-[#1772FF] ring-offset-1 scale-[1.03]'
                        : 'ring-1 ring-black/10'
                    } ${darkTheme ? 'ring-offset-[#12306E]' : 'ring-offset-[#EEF6FF]'}`}
                  >
                    <CountryFlag
                      code={country.code}
                      alt={country.nameEn}
                      shape="circle"
                      size={40}
                    />
                  </span>
                  <span
                    className={`text-[10.5px] font-bold truncate max-w-full ${
                      isSel
                        ? darkTheme
                          ? 'text-white'
                          : 'text-[#1468F5]'
                        : darkTheme
                          ? 'text-sky-100/80'
                          : 'text-[#3B4963]'
                    }`}
                  >
                    {isFa ? country.nameFa : country.nameEn}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
