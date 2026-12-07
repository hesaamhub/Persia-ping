'use client';

import React from 'react';
import Image from 'next/image';
import { Maximize2, MoreHorizontal } from 'lucide-react';
import { CountryFlag } from './CountryFlag';
import type { ServerNode } from '@/lib/preview-servers';

interface HomeConnectedMapCardProps {
  server: ServerNode;
  elapsedText: string;
  isFa: boolean;
  onDisconnect: () => void;
  onOpenCountries: () => void;
  onOpenOptions: () => void;
}

/**
 * Connected-state full-bleed real cartographic map card inspired by Reference 3.
 * Replaces the circular connect dial and flag carousel once connected,
 * while preserving the Persia Ping blue wave dome header above.
 */
export function HomeConnectedMapCard({
  server,
  elapsedText,
  isFa,
  onDisconnect,
  onOpenCountries,
  onOpenOptions,
}: HomeConnectedMapCardProps) {
  const t = (fa: string, en: string) => (isFa ? fa : en);

  const mapSrc =
    server.mapRegion === 'americas'
      ? '/images/map_americas_dark.jpg'
      : '/images/map_europe_dark.jpg';

  const locationTitle = isFa
    ? `${server.cityFa}، ${server.countryFa}`
    : `${server.cityEn}, ${server.countryEn}`;

  const serverTag = `${server.countryEn} #${server.nodeNumber}`;

  return (
    <div className="relative w-full flex-1 min-h-[340px] rounded-[28px] overflow-hidden bg-[#141820] border border-slate-700/45 shadow-[0_18px_42px_rgba(8,20,44,0.22)] flex flex-col justify-between">
      {/* Real High-Resolution Cartographic Map Background */}
      <Image
        src={mapSrc}
        alt={locationTitle}
        fill
        sizes="400px"
        referrerPolicy="no-referrer"
        className="object-cover select-none"
      />

      {/* Measured Bottom & Top Scrims for Crisp Contrast */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-b from-[#10151F]/65 via-transparent to-[#0E131C]/95"
      />

      {/* Real Glowing Emerald Pin positioned accurately on the connected city */}
      <div
        aria-hidden="true"
        style={{ left: `${server.pinX}%`, top: `${server.pinY}%` }}
        className="absolute -translate-x-1/2 -translate-y-1/2 z-10 pointer-events-none"
      >
        <span className="absolute -inset-3 rounded-full bg-[#1ED78A]/28 animate-ping" />
        <span className="relative block w-3.5 h-3.5 rounded-full bg-[#1ED78A] ring-4 ring-[#1ED78A]/30 shadow-[0_0_16px_#1ED78A]" />
      </div>

      {/* Top Row: IP / Server Tag / Live Timer + Expand-to-Countries Button */}
      <div
        dir="ltr"
        className="relative z-20 flex items-start justify-between p-4"
      >
        <div className="space-y-0.5 text-left">
          <div className="text-[12.5px] font-semibold text-white/95 tabular-nums tracking-wide">
            IP {server.publicIp}
          </div>
          <div className="text-[12px] font-medium text-slate-300">
            {serverTag}
          </div>
          <div className="text-[12px] font-mono tabular-nums text-slate-400">
            {elapsedText}
          </div>
        </div>

        <button
          type="button"
          aria-label={t('تغییر کشور', 'Switch country')}
          onClick={onOpenCountries}
          className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/18 border border-white/20 backdrop-blur-md text-white flex items-center justify-center transition-colors"
        >
          <Maximize2 className="w-4 h-4" />
        </button>
      </div>

      {/* Bottom Area: Flag in Emerald Ring + City, Country + Secured + Disconnect Action */}
      <div className="relative z-20 p-4 pt-6 space-y-4">
        <div className="flex items-center gap-3.5">
          {/* Full-Bleed Circular Real Flag wrapped in Emerald Secured Ring */}
          <div className="p-[3px] rounded-full ring-2 ring-[#1ED78A] bg-[#141820] shrink-0">
            <CountryFlag
              code={server.countryCode}
              alt={server.countryEn}
              shape="circle"
              size={44}
            />
          </div>

          <div className="min-w-0 flex-1">
            <h3 className="text-[20px] leading-tight font-bold text-white truncate">
              {locationTitle}
            </h3>
            <div className="flex items-center gap-2 mt-1">
              <span className="text-[13.5px] font-semibold text-[#1ED78A]">
                {t('ایمن و متصل', 'Secured')}
              </span>
              <span className="text-slate-500" aria-hidden="true">
                ·
              </span>
              <span dir="ltr" className="text-xs font-mono tabular-nums text-slate-300">
                {server.pingMs} ms
              </span>
            </div>
          </div>
        </div>

        {/* Bottom Action Row matching Reference 3 (Outline Pill Disconnect + Circular Options) */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onDisconnect}
            className="flex-1 h-12 rounded-full border border-white/30 bg-white/8 hover:bg-white/15 text-white text-sm font-semibold transition-all active:scale-[0.98]"
          >
            {t('قطع اتصال', 'Disconnect')}
          </button>
          <button
            type="button"
            aria-label={t('تغییر سرور', 'Server options')}
            onClick={onOpenOptions}
            className="w-12 h-12 rounded-full border border-white/30 bg-white/8 hover:bg-white/15 text-white flex items-center justify-center shrink-0 transition-colors"
          >
            <MoreHorizontal className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
