'use client';

import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpDown,
  Check,
  RotateCcw,
  Search,
  Shield,
  X,
  Zap,
} from 'lucide-react';
import { ALL_SERVER_NODES, type ServerNode } from '@/lib/preview-servers';
import { filterAndSortServers, type ServerSortMode } from '@/lib/allowance-policy';
import { localizeNumber, triggerHaptic } from '@/lib/ux-craft';
import { CountryFlag } from './CountryFlag';

interface SpotlightSearchOverlayProps {
  open: boolean;
  isFa: boolean;
  selectedServerId: string;
  autoMode: boolean;
  onClose: () => void;
  onSelectServer: (node: ServerNode, isAuto: boolean) => void;
}

/**
 * Spotlight-Style Floating Liquid Glass Server Search over the Full-Screen World Map:
 * - Dynamic floating glass server window hovers directly above the floating glass search bar.
 * - Includes an inline Popover Sort Menu (Popularity, Lowest Ping, Alphabetical A-Z).
 * - One tap on any result connects immediately and dismisses the overlay.
 */
export function SpotlightSearchOverlay({
  open,
  isFa,
  selectedServerId,
  autoMode,
  onClose,
  onSelectServer,
}: SpotlightSearchOverlayProps) {
  const [query, setQuery] = useState('');
  const [sortMode, setSortMode] = useState<ServerSortMode>('popular');
  const [sortMenuOpen, setSortMenuOpen] = useState(false);

  const t = (fa: string, en: string) => (isFa ? fa : en);

  const results = useMemo(
    () => filterAndSortServers(ALL_SERVER_NODES, query, sortMode, isFa),
    [query, sortMode, isFa]
  );

  const sortLabel =
    sortMode === 'ping'
      ? t('کمترین پینگ', 'Lowest Ping')
      : sortMode === 'alpha'
        ? t('الفبا (A-Z)', 'A–Z')
        : t('محبوب‌ترین', 'Popular');

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="spotlight-overlay"
          data-testid="spotlight-search-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="absolute inset-0 z-50 flex flex-col justify-end p-4 pb-6 bg-[#090D16]/68 backdrop-blur-md"
        >
          {/* Backdrop Click to Close */}
          <button
            type="button"
            aria-label={t('بستن جستجو', 'Close search')}
            onClick={() => {
              setSortMenuOpen(false);
              onClose();
            }}
            className="absolute inset-0 cursor-default"
          />

          {/* Dynamic Floating Liquid-Glass Results Window */}
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            className="relative z-10 flex flex-col max-h-[430px] rounded-[28px] bg-[#131926]/86 backdrop-blur-2xl border border-white/[0.14] shadow-[0_24px_60px_rgba(0,0,0,0.6),inset_0_1px_1px_rgba(255,255,255,0.18)] overflow-hidden mb-3"
          >
            {/* Header Bar with Popover Sort Trigger */}
            <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-bold text-white">
                {t('جستجوی سریع لوکیشن', 'Quick Server Search')}
              </span>

              <div className="relative flex items-center gap-1.5">
                <button
                  type="button"
                  data-testid="spotlight-sort-trigger"
                  aria-expanded={sortMenuOpen}
                  onClick={() => setSortMenuOpen((o) => !o)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-[11px] font-semibold text-white/90 transition-colors"
                >
                  <ArrowUpDown className="w-3 h-3 text-[#55B5FF]" />
                  <span>{sortLabel}</span>
                </button>

                <button
                  type="button"
                  aria-label={t('بستن', 'Close')}
                  onClick={() => {
                    setSortMenuOpen(false);
                    onClose();
                  }}
                  className="w-7 h-7 rounded-xl bg-white/[0.08] hover:bg-white/[0.16] text-white/80 flex items-center justify-center transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>

                {/* Popover Sort Menu */}
                <AnimatePresence>
                  {sortMenuOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: -6, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -6, scale: 0.96 }}
                      transition={{ duration: 0.14 }}
                      className="absolute top-full end-0 mt-1.5 w-36 rounded-2xl bg-[#1A2233]/96 backdrop-blur-2xl border border-white/[0.16] shadow-[0_16px_38px_rgba(0,0,0,0.65)] p-1.5 z-30"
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
                          className={`w-full px-2.5 py-2 rounded-xl text-[11.5px] font-semibold flex items-center justify-between transition-colors ${
                            sortMode === mode
                              ? 'bg-[#2292FF]/24 text-[#6EC2FF]'
                              : 'text-white/80 hover:bg-white/[0.08]'
                          }`}
                        >
                          <span>{label}</span>
                          {sortMode === mode && <Check className="w-3.5 h-3.5" />}
                        </button>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>

            {/* Scrollable Dynamic Server List */}
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {/* Quick Fastest Auto Option when query is empty */}
              {!query.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    onSelectServer(ALL_SERVER_NODES[0], true);
                    setQuery('');
                    onClose();
                  }}
                  className={`w-full px-3 py-2.5 rounded-2xl flex items-center justify-between gap-2.5 text-start transition-colors ${
                    autoMode
                      ? 'bg-[#2292FF]/22 border border-[#3CA5FF]/45'
                      : 'hover:bg-white/[0.06] border border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-full bg-gradient-to-br from-[#1465F0] to-[#17C48B] text-white inline-flex items-center justify-center shrink-0">
                      <Zap className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-[13px] font-bold text-white truncate">
                        {t('سریع‌ترین سرور خودکار', 'Fastest Auto Server')}
                      </div>
                      <div className="text-[10.5px] text-white/60">
                        {t('انتخاب هوشمند کمترین پینگ', 'Smart lowest latency')}
                      </div>
                    </div>
                  </div>
                  <span className="text-[11px] font-bold text-[#2BE2A5]">
                    {t('خودکار', 'Auto')}
                  </span>
                </button>
              )}

              {results.length === 0 ? (
                <div
                  data-testid="spotlight-empty-state"
                  className="py-7 px-4 text-center space-y-3"
                >
                  <span className="w-10 h-10 mx-auto rounded-full bg-white/[0.08] text-[#66BCFF] inline-flex items-center justify-center">
                    <Search className="w-4.5 h-4.5" />
                  </span>
                  <div className="space-y-1">
                    <div className="text-[13px] font-bold text-white">
                      {t('سروری با این نام پیدا نشد', 'No matching servers found')}
                    </div>
                    <p className="text-[11px] text-white/60 leading-relaxed">
                      {t(
                        'عبارت جستجو را پاک کنید یا یکی از لوکیشن‌های پرسرعت زیر را انتخاب کنید.',
                        'Clear your search or jump straight to a popular low-ping server.'
                      )}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-1.5 pt-0.5">
                    {ALL_SERVER_NODES.slice(0, 3).map((quickNode) => (
                      <button
                        key={quickNode.id}
                        type="button"
                        onClick={() => {
                          triggerHaptic('tap');
                          onSelectServer(quickNode, false);
                          setQuery('');
                          onClose();
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/[0.12] text-[11px] font-semibold text-white transition-colors"
                      >
                        <CountryFlag
                          code={quickNode.countryCode}
                          alt={quickNode.countryEn}
                          shape="circle"
                          size={16}
                        />
                        <span>{isFa ? quickNode.countryFa : quickNode.countryEn}</span>
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    data-testid="spotlight-clear-search-cta"
                    onClick={() => {
                      triggerHaptic('selection');
                      setQuery('');
                      setSortMode('popular');
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-gradient-to-r from-[#1465F0] to-[#349DFF] text-white text-[11.5px] font-bold shadow-[0_8px_18px_rgba(20,101,240,0.34)] active:scale-95 transition-transform"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{t('پاک کردن جستجو', 'Clear Search')}</span>
                  </button>
                </div>
              ) : (
                results.map((node) => {
                  const isCurrent = !autoMode && node.id === selectedServerId;
                  return (
                    <button
                      key={node.id}
                      type="button"
                      onClick={() => {
                        triggerHaptic('tap');
                        onSelectServer(node, false);
                        setQuery('');
                        onClose();
                      }}
                      className={`w-full px-3 py-2.5 rounded-2xl flex items-center justify-between gap-2.5 text-start transition-colors ${
                        isCurrent
                          ? 'bg-[#2292FF]/22 border border-[#3CA5FF]/45'
                          : 'hover:bg-white/[0.06] border border-transparent'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {node.isIranGateway ? (
                          <span className="w-9 h-9 rounded-full bg-gradient-to-br from-[#0E3178] to-[#3CA5FF] text-white inline-flex items-center justify-center shrink-0">
                            <Shield className="w-4 h-4" />
                          </span>
                        ) : (
                          <span className="inline-flex items-center justify-center rounded-full overflow-hidden ring-1 ring-white/20 shrink-0">
                            <CountryFlag
                              code={node.countryCode}
                              alt={node.countryEn}
                              shape="circle"
                              size={36}
                            />
                          </span>
                        )}
                        <div className="min-w-0">
                          <div className="text-[13px] font-bold text-white truncate">
                            {isFa
                              ? `${node.countryFa} · ${node.cityFa}`
                              : `${node.countryEn} · ${node.cityEn}`}
                          </div>
                          <div className="text-[10.5px] text-white/55">
                            {node.isIranGateway
                              ? t('مسیر ویژه ایرانیان خارج کشور', 'Iran Gateway')
                              : `#${localizeNumber(node.nodeNumber, isFa)} · ${
                                  node.category === 'gaming'
                                    ? t('گیمینگ', 'Gaming')
                                    : t('استاندارد', 'Standard')
                                }`}
                          </div>
                        </div>
                      </div>

                      <span
                        dir="ltr"
                        className={`text-[11.5px] font-mono font-bold tabular-nums shrink-0 ${
                          node.pingMs <= 35
                            ? 'text-[#2BE2A5]'
                            : node.pingMs <= 65
                              ? 'text-[#66BCFF]'
                              : 'text-amber-300'
                        }`}
                      >
                        {node.pingMs} ms
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </motion.div>

          {/* Floating Liquid-Glass Spotlight Input Bar */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 14 }}
            transition={{ type: 'spring', stiffness: 380, damping: 28 }}
            className="relative z-10 flex items-center gap-2.5 h-[52px] px-4 rounded-full bg-[#171E2E]/92 backdrop-blur-2xl border border-white/[0.18] shadow-[0_16px_38px_rgba(0,0,0,0.55),inset_0_1px_1px_rgba(255,255,255,0.22)] focus-within:border-[#4FB3FF]"
          >
            <Search className="w-4.5 h-4.5 text-[#55B5FF] shrink-0" />
            <input
              type="text"
              autoFocus
              aria-label={t('جستجوی کشور یا شهر', 'Search country or city')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('نام کشور یا شهر را بنویسید (مثلاً آلمان، سوئد)...', 'Type country or city (e.g. Germany, Sweden)...')}
              className="flex-1 bg-transparent text-[13px] text-white placeholder:text-white/50 outline-none"
            />
            {query && (
              <button
                type="button"
                aria-label={t('پاک کردن', 'Clear')}
                onClick={() => setQuery('')}
                className="w-6 h-6 rounded-full bg-white/12 text-white/80 flex items-center justify-center hover:bg-white/20"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
