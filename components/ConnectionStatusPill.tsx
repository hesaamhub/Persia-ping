'use client';

import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Clock,
  Cpu,
  Globe2,
  HardDrive,
} from 'lucide-react';
import type { ServerNode } from '@/lib/preview-servers';
import type { DetectedIpLocation } from '@/lib/world-map-math';
import type { SessionTelemetry } from '@/lib/allowance-policy';

interface ConnectionStatusPillProps {
  vpnState: 'disconnected' | 'connecting' | 'connected';
  isExhausted: boolean;
  isFa: boolean;
  activeServer: ServerNode;
  originIpLocation: DetectedIpLocation;
  elapsedText: string;
  telemetry: SessionTelemetry;
}

/**
 * Floating Liquid-Glass Dynamic Connection Status Pill (below top notch):
 * - Compact single-line frosted island displaying live tunnel state.
 * - Tapping expands smoothly via spring physics into a translucent Liquid Glass
 *   telemetry drawer showing IP address, active protocol, session duration,
 *   live throughput speed, and data consumed in the current session.
 */
export function ConnectionStatusPill({
  vpnState,
  isExhausted,
  isFa,
  activeServer,
  originIpLocation,
  elapsedText,
  telemetry,
}: ConnectionStatusPillProps) {
  const [expanded, setExpanded] = useState(false);
  const t = (fa: string, en: string) => (isFa ? fa : en);

  const isConnected = vpnState === 'connected';
  const isConnecting = vpnState === 'connecting';

  const statusDotClass = isConnected
    ? 'bg-[#2BE2A5] shadow-[0_0_10px_rgba(43,226,165,0.9)]'
    : isConnecting
      ? 'bg-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.85)]'
      : 'bg-[#FF5470] shadow-[0_0_10px_rgba(255,84,112,0.9)]';

  const statusLabel = isConnected
    ? t(
        `متصل · ${activeServer.countryFa}`,
        `Connected · ${activeServer.countryEn}`
      )
    : isConnecting
      ? t('در حال برقراری اتصال...', 'Connecting...')
      : isExhausted
        ? t('سهمیه روزانه تمام شد', 'Daily limit reached')
        : t('محافظت غیرفعال', 'Not protected');

  const pillBorderTone = isConnected
    ? 'border-[#2BE2A5]/35 shadow-[0_14px_36px_rgba(6,24,24,0.48),inset_0_1px_1px_rgba(255,255,255,0.22)]'
    : isConnecting
      ? 'border-sky-300/30 shadow-[0_14px_34px_rgba(6,16,38,0.48),inset_0_1px_1px_rgba(255,255,255,0.18)]'
      : 'border-[#FF627E]/35 shadow-[0_14px_34px_rgba(32,8,18,0.48),inset_0_1px_1px_rgba(255,255,255,0.16)]';

  const displayIp = isConnected ? activeServer.publicIp : originIpLocation.ip;
  const displayGeo = isConnected
    ? isFa
      ? `${activeServer.cityFa}، ${activeServer.countryFa}`
      : `${activeServer.cityEn}, ${activeServer.countryEn}`
    : isFa
      ? `${originIpLocation.cityFa}، ${originIpLocation.countryFa}`
      : `${originIpLocation.cityEn}, ${originIpLocation.countryEn}`;

  return (
    <div className="relative z-40 flex flex-col items-center">
      <motion.div
        layout
        transition={{ type: 'spring', stiffness: 360, damping: 30 }}
        className={`backdrop-blur-2xl bg-[#101622]/84 border overflow-hidden ${pillBorderTone} ${
          expanded
            ? 'fixed sm:absolute top-0 left-1/2 -translate-x-1/2 w-[312px] rounded-[26px]'
            : 'rounded-full'
        }`}
      >
        {/* Compact Pill Trigger */}
        <button
          type="button"
          data-testid="connection-status-pill"
          aria-expanded={expanded}
          aria-label={t('جزئیات وضعیت اتصال', 'Connection status details')}
          onClick={() => setExpanded((prev) => !prev)}
          className={`flex items-center justify-between gap-2.5 text-white transition-colors hover:bg-white/[0.04] active:scale-[0.99] ${
            expanded ? 'w-full px-4 py-3' : 'px-4 py-2'
          }`}
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            <span className={`w-2 h-2 rounded-full shrink-0 ${statusDotClass}`} />
            <span
              className={`text-[12px] font-bold tracking-tight truncate ${
                isConnected
                  ? 'text-[#E7FFF6]'
                  : isConnecting
                    ? 'text-sky-100'
                    : 'text-[#FFD5DD]'
              }`}
            >
              {statusLabel}
            </span>
          </span>

          <span className="inline-flex items-center gap-1.5 shrink-0">
            {isConnected && !expanded && (
              <span dir="ltr" className="text-[11px] font-mono tabular-nums text-[#2BE2A5]">
                {elapsedText}
              </span>
            )}
            <ChevronDown
              className={`w-3.5 h-3.5 text-white/65 transition-transform duration-200 ${
                expanded ? 'rotate-180' : ''
              }`}
            />
          </span>
        </button>

        {/* Fluid Expanded Liquid-Glass Telemetry Panel */}
        <AnimatePresence initial={false}>
          {expanded && (
            <motion.div
              key="pill-telemetry"
              data-testid="connection-pill-details"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="overflow-hidden border-t border-white/[0.09]"
            >
              <div className="px-4 py-3.5 space-y-3 text-white">
                {/* IP Address & Geo Row */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[11px] text-white/65">
                    <Globe2 className="w-3.5 h-3.5 text-[#55B5FF]" />
                    <span>{t('آدرس IP', 'IP Address')}</span>
                  </div>
                  <div className="text-end">
                    <div dir="ltr" className="text-[12px] font-mono font-bold tabular-nums text-white">
                      {displayIp}
                    </div>
                    <div className="text-[10px] text-white/55">{displayGeo}</div>
                  </div>
                </div>

                {/* 2x2 Compact Glass Metrics Grid */}
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-2xl bg-white/[0.06] border border-white/[0.07] px-3 py-2">
                    <div className="flex items-center gap-1.5 text-[10px] text-white/60">
                      <Cpu className="w-3 h-3 text-[#55B5FF]" />
                      <span>{t('پروتکل', 'Protocol')}</span>
                    </div>
                    <div dir="ltr" className="mt-1 text-[11.5px] font-mono font-bold text-white truncate">
                      {isConnected ? telemetry.protocol : t('آماده (Reality)', 'Ready (Reality)')}
                    </div>
                  </div>

                  <div className="rounded-2xl bg-white/[0.06] border border-white/[0.07] px-3 py-2">
                    <div className="flex items-center gap-1.5 text-[10px] text-white/60">
                      <Clock className="w-3 h-3 text-[#2BE2A5]" />
                      <span>{t('مدت اتصال', 'Duration')}</span>
                    </div>
                    <div dir="ltr" className="mt-1 text-[11.5px] font-mono font-bold tabular-nums text-[#2BE2A5]">
                      {isConnected ? elapsedText : '00:00:00'}
                    </div>
                  </div>

                  <div className="rounded-2xl bg-white/[0.06] border border-white/[0.07] px-2.5 py-2">
                    <div className="flex items-center justify-between gap-1 text-[10px] text-white/60">
                      <span className="inline-flex items-center gap-1">
                        <Activity className="w-3 h-3 text-sky-300" />
                        <span>{t('سرعت لحظه‌ای', 'Live Speed')}</span>
                      </span>
                      <span dir="ltr" className="text-[9px] font-mono text-white/45">
                        Mbps
                      </span>
                    </div>
                    <div
                      dir="ltr"
                      className="mt-1 flex items-center justify-between gap-1 text-[11px] font-mono font-bold tabular-nums text-white"
                    >
                      <span className="inline-flex items-center gap-0.5 text-[#2BE2A5]">
                        <ArrowDown className="w-2.5 h-2.5 shrink-0" />
                        {isConnected ? `${telemetry.downloadMbps}` : '0.0'}
                      </span>
                      <span className="inline-flex items-center gap-0.5 text-[#66BCFF]">
                        <ArrowUp className="w-2.5 h-2.5 shrink-0" />
                        {isConnected ? `${telemetry.uploadMbps}` : '0.0'}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-2xl bg-white/[0.06] border border-white/[0.07] px-3 py-2">
                    <div className="flex items-center gap-1.5 text-[10px] text-white/60">
                      <HardDrive className="w-3 h-3 text-amber-300" />
                      <span>{t('حجم این نشست', 'Session Data')}</span>
                    </div>
                    <div dir="ltr" className="mt-1 text-[11.5px] font-mono font-bold tabular-nums text-white">
                      {isConnected ? `${telemetry.sessionDataMb.toFixed(1)} MB` : '0.0 MB'}
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}
