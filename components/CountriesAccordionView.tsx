'use client';

import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpDown,
  Check,
  ChevronDown,
  Earth,
  Gamepad2,
  RotateCcw,
  Search,
  Shield,
  Star,
  Zap,
} from 'lucide-react';
import { ALL_SERVER_NODES, COUNTRY_GROUPS, type ServerNode } from '@/lib/preview-servers';
import { getCountryPopularityRank, type ServerSortMode } from '@/lib/allowance-policy';
import { hasActiveLocationFilters, localizeNumber, triggerHaptic } from '@/lib/ux-craft';
import { CountryFlag } from './CountryFlag';
import { PersiaLogoMark } from './PersiaCanvasVisuals';
import { SpotlightSearchOverlay } from './SpotlightSearchOverlay';

interface CountriesAccordionViewProps {
  isFa: boolean;
  darkTheme: boolean;
  selectedServerId: string;
  autoMode: boolean;
  favorites: string[];
  recentServerIds?: string[];
  onToggleFavorite: (id: string) => void;
  onSelectServer: (node: ServerNode, isAuto?: boolean) => void;
}

function SignalStrengthBars({ pingMs, darkTheme }: { pingMs: number; darkTheme: boolean }) {
  const activeBars = pingMs <= 35 ? 4 : pingMs <= 60 ? 3 : pingMs <= 120 ? 2 : 1;
  const barColor =
    pingMs <= 35
      ? 'bg-[#17C48B]'
      : pingMs <= 65
        ? 'bg-[#2E9BFF]'
        : 'bg-amber-400';
  const idleColor = darkTheme ? 'bg-white/14' : 'bg-slate-900/10';

  return (
    <span className="inline-flex items-end gap-[2.5px] h-3.5 shrink-0" aria-hidden="true">
      {[5, 8, 11, 14].map((h, i) => (
        <span
          key={h}
          style={{ height: h }}
          className={`w-[3px] rounded-full ${i < activeBars ? barColor : idleColor}`}
        />
      ))}
    </span>
  );
}

/**
 * Apple Liquid Glass Locations Directory ("لوکیشن‌ها"):
 * - Continuous luminous atmospheric backdrop matching the Liquid Glass Home screen.
 * - Pinned (non-scrolling) floating glass header with ZERO overflow clipping so the
 *   Popover Sort Menu always renders freely at z-50 above all scrolled cards.
 * - Spotlight-style Liquid Glass Search overlay triggered from the floating Search orb.
 * - Recent Connections horizontal glass strip + Fastest Auto glass card + frosted
 *   accordion country cards with un-zoomed 4:3 flags, zero Iran flag, and per-city ping.
 */
export function CountriesAccordionView({
  isFa,
  darkTheme,
  selectedServerId,
  autoMode,
  favorites,
  recentServerIds = [],
  onToggleFavorite,
  onSelectServer,
}: CountriesAccordionViewProps) {
  const [filter, setFilter] = useState<'all' | 'gaming' | 'fav' | 'iran'>('all');
  const [sortMode, setSortMode] = useState<ServerSortMode>('popular');
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const [spotlightOpen, setSpotlightOpen] = useState(false);
  const [expandedCodes, setExpandedCodes] = useState<string[]>(['DE']);

  const t = (fa: string, en: string) => (isFa ? fa : en);
  const mutedText = darkTheme ? 'text-[#8F9BB0]' : 'text-[#5B6B85]';

  const recentServers = useMemo(() => {
    const resolved = recentServerIds
      .map((id) => ALL_SERVER_NODES.find((n) => n.id === id))
      .filter((n): n is ServerNode => Boolean(n && !n.isIranGateway));
    return resolved.slice(0, 5);
  }, [recentServerIds]);

  const toggleCountry = (code: string) => {
    setExpandedCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const filteredCountries = useMemo(() => {
    const mapped = COUNTRY_GROUPS.map((group) => {
      const matchingNodes = group.nodes
        .filter((n) => {
          if (filter === 'gaming' && n.category !== 'gaming') return false;
          if (filter === 'fav' && !favorites.includes(n.id)) return false;
          if (filter === 'iran' && !n.isIranGateway) return false;
          return true;
        })
        .sort((a, b) => a.pingMs - b.pingMs);
      return { ...group, nodes: matchingNodes };
    }).filter((g) => g.nodes.length > 0);

    return mapped.sort((a, b) => {
      if (sortMode === 'ping') {
        const minA = Math.min(...a.nodes.map((n) => n.pingMs));
        const minB = Math.min(...b.nodes.map((n) => n.pingMs));
        return minA - minB;
      }
      if (sortMode === 'alpha') {
        return (isFa ? a.nameFa : a.nameEn).localeCompare(
          isFa ? b.nameFa : b.nameEn,
          isFa ? 'fa' : 'en'
        );
      }
      return getCountryPopularityRank(a.code) - getCountryPopularityRank(b.code);
    });
  }, [favorites, filter, isFa, sortMode]);

  const sortModeLabel =
    sortMode === 'ping'
      ? t('کمترین پینگ', 'Lowest Ping')
      : sortMode === 'alpha'
        ? t('الفبا (A–Z)', 'A–Z')
        : t('محبوب‌ترین', 'Popularity');

  const glassCardClass = darkTheme
    ? 'bg-[#161D2C]/76 backdrop-blur-2xl border border-white/[0.11] shadow-[0_14px_34px_rgba(0,0,0,0.38),inset_0_1px_1px_rgba(255,255,255,0.12)]'
    : 'bg-white/78 backdrop-blur-2xl border border-white/90 shadow-[0_10px_28px_rgba(16,42,96,0.065),inset_0_1px_1px_rgba(255,255,255,0.95)]';

  const glassOrbClass = darkTheme
    ? 'bg-[#171F30]/82 hover:bg-[#1F2A40]/92 backdrop-blur-2xl border border-white/[0.14] text-white shadow-[0_8px_22px_rgba(0,0,0,0.42),inset_0_1px_1px_rgba(255,255,255,0.16)]'
    : 'bg-white/82 hover:bg-white/95 backdrop-blur-2xl border border-white/95 text-[#0E1626] shadow-[0_8px_22px_rgba(16,42,96,0.08),inset_0_1px_1px_rgba(255,255,255,1)]';

  return (
    <div
      className={`relative flex-1 flex flex-col overflow-hidden ${
        darkTheme
          ? 'bg-gradient-to-b from-[#0A1326] via-[#0C111C] to-[#0B0E16]'
          : 'bg-gradient-to-b from-[#DCEBFF] via-[#EDF5FF] to-[#E5F0FF]'
      }`}
    >
      {/* Ambient Atmospheric Sapphire Glow (Non-Interactive) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 inset-x-0 h-[280px] blur-3xl"
        style={{
          background: darkTheme
            ? 'radial-gradient(ellipse at 50% 20%, rgba(34,146,255,0.28), rgba(14,42,102,0.10) 58%, transparent 80%)'
            : 'radial-gradient(ellipse at 50% 18%, rgba(56,168,255,0.28), rgba(20,101,240,0.08) 58%, transparent 82%)',
        }}
      />

      {/* Click-away Backdrop for Popover Sort Menu */}
      {sortMenuOpen && (
        <button
          type="button"
          aria-label={t('بستن منوی مرتب‌سازی', 'Close sort menu')}
          onClick={() => setSortMenuOpen(false)}
          className="absolute inset-0 z-30 cursor-default"
        />
      )}

      {/* ── PINNED FLOATING LIQUID GLASS HEADER (Never Scrolls, Never Clips Popovers) ── */}
      <div
        data-testid="locations-fixed-header"
        className="relative z-40 shrink-0 px-4 pt-5 pb-3 space-y-3"
      >
        {/* Top Row: Brand Mark + Title + Floating Glass Sort & Spotlight Search Orbs */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="rounded-[13px] shadow-[0_8px_18px_rgba(20,101,240,0.22)] shrink-0">
              <PersiaLogoMark size={36} variant="icon" />
            </div>
            <h2
              className={`text-[21px] leading-none font-extrabold tracking-tight ${
                darkTheme ? 'text-white' : 'text-[#0B1730]'
              }`}
            >
              {t('لوکیشن‌ها', 'Locations')}
            </h2>
          </div>

          <div className="relative flex items-center gap-2 shrink-0">
            {/* Floating Liquid Glass Popover Sort Button */}
            <button
              type="button"
              data-testid="locations-sort-btn"
              aria-expanded={sortMenuOpen}
              aria-label={t('مرتب‌سازی لوکیشن‌ها', 'Sort locations')}
              onClick={() => setSortMenuOpen((o) => !o)}
              className={`relative w-10 h-10 rounded-full flex items-center justify-center transition-all active:scale-95 ${
                sortMenuOpen
                  ? 'bg-[#1D78FF] text-white border border-[#59B8FF]/60 shadow-[0_8px_22px_rgba(29,120,255,0.42)]'
                  : glassOrbClass
              }`}
            >
              <ArrowUpDown className="w-4 h-4" />
            </button>

            {/* Floating Liquid Glass Spotlight Search Trigger */}
            <button
              type="button"
              data-testid="locations-spotlight-btn"
              aria-label={t('جستجوی سریع لوکیشن', 'Quick location search')}
              onClick={() => {
                setSortMenuOpen(false);
                setSpotlightOpen(true);
              }}
              className={`w-10 h-10 rounded-full flex items-center justify-center transition-all active:scale-95 ${glassOrbClass}`}
            >
              <Search className="w-4 h-4" />
            </button>

            {/* Unclipped Apple Liquid Glass Popover Sort Menu (z-50) */}
            <AnimatePresence>
              {sortMenuOpen && (
                <motion.div
                  data-testid="locations-sort-popover"
                  initial={{ opacity: 0, y: -8, scale: 0.94 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -8, scale: 0.94 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                  className={`absolute top-full end-0 mt-2.5 w-44 rounded-[22px] p-1.5 z-50 backdrop-blur-2xl ${
                    darkTheme
                      ? 'bg-[#151E30]/95 border border-white/[0.16] shadow-[0_22px_48px_rgba(0,0,0,0.68),inset_0_1px_1px_rgba(255,255,255,0.18)]'
                      : 'bg-white/95 border border-white shadow-[0_20px_46px_rgba(12,35,84,0.18),inset_0_1px_1px_rgba(255,255,255,1)]'
                  }`}
                >
                  <div
                    className={`px-3 pt-1.5 pb-1 text-[10px] font-bold ${
                      darkTheme ? 'text-[#8F9BB0]' : 'text-[#6A7B96]'
                    }`}
                  >
                    {t('مرتب‌سازی بر اساس', 'Sort by')}
                  </div>
                  {(
                    [
                      ['popular', t('محبوب‌ترین', 'Popularity')],
                      ['ping', t('کمترین پینگ', 'Lowest Ping')],
                      ['alpha', t('الفبا (A–Z)', 'A–Z')],
                    ] as [ServerSortMode, string][]
                  ).map(([mode, label]) => {
                    const active = sortMode === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => {
                          setSortMode(mode);
                          setSortMenuOpen(false);
                        }}
                        className={`w-full px-3 py-2.5 rounded-2xl text-[12px] font-bold flex items-center justify-between transition-colors ${
                          active
                            ? darkTheme
                              ? 'bg-[#2292FF]/24 text-[#74C5FF]'
                              : 'bg-[#EBF4FF] text-[#1465F0]'
                            : darkTheme
                              ? 'text-white/85 hover:bg-white/[0.08]'
                              : 'text-[#13223D] hover:bg-[#F3F8FF]'
                        }`}
                      >
                        <span>{label}</span>
                        {active && <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2.6} />}
                      </button>
                    );
                  })}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Floating Liquid Glass Segmented Category Control */}
        <div
          className={`grid grid-cols-4 gap-1 p-1 rounded-full backdrop-blur-2xl ${
            darkTheme
              ? 'bg-[#141C2B]/80 border border-white/[0.11] shadow-[inset_0_1px_1px_rgba(255,255,255,0.10)]'
              : 'bg-white/70 border border-white/90 shadow-[0_8px_22px_rgba(16,42,96,0.055),inset_0_1px_1px_rgba(255,255,255,0.95)]'
          }`}
        >
          {(
            [
              ['all', t('همه', 'All'), Earth],
              ['gaming', t('گیمینگ', 'Gaming'), Gamepad2],
              ['fav', t('محبوب', 'Saved'), Star],
              ['iran', t('ایران', 'Iran'), Shield],
            ] as const
          ).map(([key, label, Icon]) => {
            const active = filter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`relative inline-flex items-center justify-center gap-1 py-2 px-1.5 rounded-full text-[11px] font-bold whitespace-nowrap transition-colors ${
                  active
                    ? 'text-white'
                    : darkTheme
                      ? 'text-[#9BA8BE] hover:text-white'
                      : 'text-[#4B5B76] hover:text-[#0E1626]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="locationsFilterLiquidPill"
                    transition={{ type: 'spring', stiffness: 440, damping: 32 }}
                    className="absolute inset-0 rounded-full bg-gradient-to-r from-[#1465F0] to-[#349DFF] shadow-[0_6px_16px_rgba(20,101,240,0.36)]"
                  />
                )}
                <Icon className="relative z-10 w-3.5 h-3.5 shrink-0" />
                <span className="relative z-10">{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ── SCROLLABLE LIQUID GLASS COUNTRY FEED (Header Stays Pinned Above) ── */}
      <div
        data-testid="locations-scroll-list"
        className="relative z-10 flex-1 overflow-y-auto px-4 pt-1 pb-28 space-y-2.5"
      >
        {/* Fastest Auto-Connect Floating Glass Card */}
        <button
          type="button"
          onClick={() => onSelectServer(COUNTRY_GROUPS[0].nodes[0], true)}
          className={`w-full rounded-[24px] px-4 py-3.5 flex items-center justify-between gap-3 text-start transition-all active:scale-[0.99] ${
            autoMode
              ? darkTheme
                ? 'bg-[#15243D]/86 backdrop-blur-2xl border border-[#3CA5FF]/55 shadow-[0_14px_32px_rgba(0,0,0,0.42),inset_0_1px_1px_rgba(120,200,255,0.22)]'
                : 'bg-white/90 backdrop-blur-2xl border border-[#3CA5FF]/60 shadow-[0_12px_28px_rgba(20,101,240,0.12),inset_0_1px_1px_rgba(255,255,255,1)]'
              : glassCardClass
          }`}
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <span className="w-[46px] h-[36px] rounded-[13px] bg-gradient-to-br from-[#1465F0] via-[#1E82FF] to-[#17C48B] text-white inline-flex items-center justify-center shrink-0 shadow-[0_8px_18px_rgba(23,114,255,0.30)]">
              <Zap className="w-4.5 h-4.5" fill="currentColor" fillOpacity={0.22} />
            </span>
            <div className="min-w-0">
              <div
                className={`text-[13.5px] font-extrabold truncate ${
                  darkTheme ? 'text-[#F5F8FC]' : 'text-[#0B1730]'
                }`}
              >
                {t('سریع‌ترین لوکیشن خودکار', 'Fastest Auto Location')}
              </div>
              <div className={`text-[11px] truncate mt-0.5 ${mutedText}`}>
                {t('انتخاب هوشمند کم‌ترین پینگ از ۱۲+ کشور', 'Auto-picks lowest latency from 12+ countries')}
              </div>
            </div>
          </div>

          {autoMode ? (
            <span className="w-6 h-6 rounded-full bg-[#17C48B] text-white flex items-center justify-center shrink-0 shadow-[0_4px_12px_rgba(23,196,139,0.45)]">
              <Check className="w-3.5 h-3.5" strokeWidth={2.8} />
            </span>
          ) : (
            <span
              className={`text-[11px] font-bold shrink-0 ${
                darkTheme ? 'text-[#66BCFF]' : 'text-[#1465F0]'
              }`}
            >
              {t('خودکار', 'Auto')}
            </span>
          )}
        </button>

        {/* Horizontal Recent Connections Strip (Liquid Glass Pills — From Video Architecture) */}
        {filter === 'all' && recentServers.length > 0 && (
          <div className="space-y-1.5 pt-0.5">
            <div className={`px-1 text-[11px] font-bold ${mutedText}`}>
              {t('اتصال‌های اخیر', 'Recent Connections')}
            </div>
            <div className="flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {recentServers.map((node) => {
                const isSelected = !autoMode && selectedServerId === node.id;
                return (
                  <button
                    key={node.id}
                    type="button"
                    onClick={() => onSelectServer(node, false)}
                    className={`shrink-0 inline-flex items-center gap-2 ps-2 pe-3 py-1.5 rounded-full backdrop-blur-2xl transition-all active:scale-95 ${
                      isSelected
                        ? darkTheme
                          ? 'bg-[#1D3254]/90 border border-[#4CB2FF]/65 text-white shadow-[0_8px_18px_rgba(20,101,240,0.28)]'
                          : 'bg-white/95 border border-[#258BFF]/60 text-[#0B1730] shadow-[0_8px_20px_rgba(20,101,240,0.14)]'
                        : darkTheme
                          ? 'bg-[#161D2C]/76 border border-white/[0.11] text-white/90 hover:bg-[#1E283D]/88'
                          : 'bg-white/78 border border-white/90 text-[#11203B] shadow-[0_6px_16px_rgba(16,42,96,0.05)] hover:bg-white/95'
                    }`}
                  >
                    <span className="inline-flex items-center justify-center rounded-full overflow-hidden ring-1 ring-black/10 shrink-0">
                      <CountryFlag
                        code={node.countryCode}
                        alt={node.countryEn}
                        shape="circle"
                        size={24}
                      />
                    </span>
                    <div className="text-start leading-tight">
                      <div className="text-[11px] font-bold whitespace-nowrap">
                        {isFa ? node.countryFa : node.countryEn}
                      </div>
                      <div className={`text-[9.5px] whitespace-nowrap ${mutedText}`}>
                        {isFa ? node.cityFa : node.cityEn}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Clean Unboxed Section Header + Active Sort Readout + One-Tap Reset Filters (Wyatt #11) */}
        <div className="flex items-center justify-between gap-2 px-1 pt-1">
          <span className={`text-[11.5px] font-bold truncate ${mutedText}`}>
            {filter === 'gaming'
              ? t('سرورهای بهینه گیمینگ', 'Gaming Optimized Locations')
              : filter === 'fav'
                ? t('لوکیشن‌های منتخب شما', 'Your Saved Locations')
                : filter === 'iran'
                  ? t('مسیر ویژه ایرانیان خارج از کشور', 'Iran Gateway Routes')
                  : t('فهرست کشورها و سرورها', 'Countries & Regions')}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            {hasActiveLocationFilters(filter, sortMode) && (
              <button
                type="button"
                data-testid="locations-reset-filters-btn"
                onClick={() => {
                  triggerHaptic('selection');
                  setFilter('all');
                  setSortMode('popular');
                }}
                className={`inline-flex items-center gap-1 text-[10.5px] font-bold transition-colors ${
                  darkTheme
                    ? 'text-[#66BCFF] hover:text-sky-200'
                    : 'text-[#1465F0] hover:text-[#0E4EC2]'
                }`}
              >
                <RotateCcw className="w-3 h-3" />
                <span>{t('بازنشانی', 'Reset')}</span>
              </button>
            )}
            <span className={`text-[10.5px] font-semibold ${mutedText}`}>
              {sortModeLabel}
            </span>
          </div>
        </div>

        {/* Liquid Glass Country Accordion Cards */}
        {filteredCountries.length === 0 ? (
          <div className={`py-10 px-5 rounded-[24px] text-center space-y-2.5 ${glassCardClass}`}>
            <span
              className={`w-11 h-11 mx-auto rounded-full inline-flex items-center justify-center ${
                darkTheme ? 'bg-white/[0.08] text-[#66BCFF]' : 'bg-[#EAF3FF] text-[#1465F0]'
              }`}
            >
              {filter === 'fav' ? <Star className="w-5 h-5" /> : <Earth className="w-5 h-5" />}
            </span>
            <div className={`text-[13px] font-bold ${darkTheme ? 'text-white' : 'text-[#0B1730]'}`}>
              {filter === 'fav'
                ? t('هنوز سروری به محبوب‌ها اضافه نکرده‌اید', 'No saved servers yet')
                : t('لوکیشنی با این فیلتر پیدا نشد', 'No locations match this filter')}
            </div>
            <p className={`text-[11px] leading-relaxed ${mutedText}`}>
              {filter === 'fav'
                ? t(
                    'با لمس ستاره کنار هر سرور، سریع‌ترین دسترسی را همیشه اینجا داشته باشید.',
                    'Tap the star icon next to any server to pin it here for quick access.'
                  )
                : t(
                    'فیلتر دیگری انتخاب کنید یا همه لوکیشن‌ها را ببینید.',
                    'Try another category or return to all global locations.'
                  )}
            </p>
            <button
              type="button"
              onClick={() => setFilter('all')}
              className="mt-1 inline-flex items-center justify-center px-4 py-2 rounded-full bg-gradient-to-r from-[#1465F0] to-[#349DFF] text-white text-[11.5px] font-bold shadow-[0_6px_16px_rgba(20,101,240,0.32)] active:scale-95 transition-transform"
            >
              {t('نمایش همه لوکیشن‌ها', 'Show All Locations')}
            </button>
          </div>
        ) : (
          filteredCountries.map((country) => {
            const codeLower = country.code.toLowerCase();
            const isIran = codeLower === 'ir' || Boolean(country.isIranGateway);
            const isExpanded = expandedCodes.includes(country.code);
            const hasActiveNode =
              !autoMode && country.nodes.some((n) => n.id === selectedServerId);

            return (
              <div
                key={country.code}
                className={`rounded-[24px] overflow-hidden transition-all ${
                  hasActiveNode
                    ? darkTheme
                      ? 'bg-[#162136]/86 backdrop-blur-2xl border border-[#3CA5FF]/60 shadow-[0_14px_32px_rgba(0,0,0,0.42)]'
                      : 'bg-white/92 backdrop-blur-2xl border border-[#258BFF]/55 shadow-[0_12px_28px_rgba(23,114,255,0.12)]'
                    : glassCardClass
                }`}
              >
                {/* Country Row */}
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() => toggleCountry(country.code)}
                  className={`w-full px-3.5 py-3 flex items-center justify-between gap-3 text-start transition-colors ${
                    darkTheme ? 'hover:bg-white/[0.03]' : 'hover:bg-white/60'
                  }`}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    {isIran ? (
                      /* Iran Gateway — ZERO Iran flag */
                      <span className="w-[46px] h-[36px] rounded-[12px] bg-gradient-to-br from-[#0B2358] via-[#1552C0] to-[#3CA5FF] text-white inline-flex items-center justify-center shrink-0 shadow-sm">
                        <Shield className="w-4.5 h-4.5" />
                      </span>
                    ) : (
                      <span
                        className={`inline-flex items-center justify-center rounded-[11px] overflow-hidden shrink-0 ${
                          darkTheme
                            ? 'ring-1 ring-white/15 shadow-[0_4px_12px_rgba(0,0,0,0.35)]'
                            : 'ring-1 ring-black/8 shadow-[0_4px_12px_rgba(14,27,51,0.08)]'
                        }`}
                      >
                        <CountryFlag
                          code={country.code}
                          alt={country.nameEn}
                          shape="rect"
                          size={36}
                        />
                      </span>
                    )}

                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[14.5px] font-bold tracking-tight truncate ${
                            darkTheme ? 'text-[#F5F8FC]' : 'text-[#0B1730]'
                          }`}
                        >
                          {isFa ? country.nameFa : country.nameEn}
                        </span>
                        {hasActiveNode && (
                          <span className="text-[10px] font-bold text-[#17C48B] shrink-0">
                            · {t('فعال', 'Active')}
                          </span>
                        )}
                      </div>
                      <div className={`text-[11px] mt-0.5 ${mutedText}`}>
                        {isIran
                          ? t('ویژه ایرانیان خارج از کشور', 'For Iranians abroad')
                          : t(
                              `${localizeNumber(country.nodes.length, true)} سرور در دسترس`,
                              `${country.nodes.length} ${country.nodes.length === 1 ? 'server' : 'servers'}`
                            )}
                      </div>
                    </div>
                  </div>

                  {/* Frosted Circular Chevron */}
                  <span
                    className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-all duration-200 ${
                      isExpanded
                        ? darkTheme
                          ? 'rotate-180 bg-[#2292FF]/22 text-[#66BCFF]'
                          : 'rotate-180 bg-[#E6F1FF] text-[#1465F0]'
                        : darkTheme
                          ? 'bg-white/[0.06] text-[#8F9BB0]'
                          : 'bg-[#EEF4FC] text-[#5B6B85]'
                    }`}
                  >
                    <ChevronDown className="w-4 h-4" />
                  </span>
                </button>

                {/* Nested Cities / Regions Drawer */}
                <AnimatePresence initial={false}>
                  {isExpanded && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.18 }}
                      className={`overflow-hidden border-t ${
                        darkTheme
                          ? 'bg-[#0F1522]/72 border-white/[0.07]'
                          : 'bg-[#F5F9FF]/75 border-[#E6EEF9]'
                      }`}
                    >
                      <div
                        className={`divide-y ${
                          darkTheme ? 'divide-white/[0.06]' : 'divide-[#E9F0FA]'
                        }`}
                      >
                        {country.nodes.map((node) => {
                          const isCurrent = !autoMode && node.id === selectedServerId;
                          const isFav = favorites.includes(node.id);
                          return (
                            <div
                              key={node.id}
                              className={`px-4 py-2.5 flex items-center justify-between gap-2 transition-colors ${
                                isCurrent
                                  ? darkTheme
                                    ? 'bg-[#182842]/80'
                                    : 'bg-[#E6F2FF]/90'
                                  : darkTheme
                                    ? 'hover:bg-white/[0.03]'
                                    : 'hover:bg-white/80'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => onSelectServer(node, false)}
                                className="flex-1 flex items-center gap-2.5 text-start min-w-0 py-0.5"
                              >
                                <div className="min-w-0">
                                  <div
                                    className={`text-[13px] font-bold truncate ${
                                      isCurrent
                                        ? darkTheme
                                          ? 'text-[#74C5FF]'
                                          : 'text-[#1465F0]'
                                        : darkTheme
                                          ? 'text-[#F1F5FA]'
                                          : 'text-[#0E1626]'
                                    }`}
                                  >
                                    {isFa
                                      ? `${node.cityFa} #${localizeNumber(node.nodeNumber, true)}`
                                      : `${node.cityEn} #${node.nodeNumber}`}
                                  </div>
                                  {node.category === 'gaming' && (
                                    <div className={`inline-flex items-center gap-1 text-[10.5px] mt-0.5 ${mutedText}`}>
                                      <Gamepad2 className="w-3 h-3 text-[#258BFF]" />
                                      <span>{t('بهینه برای گیمینگ', 'Gaming optimized')}</span>
                                    </div>
                                  )}
                                </div>
                              </button>

                              {/* Per-Server Signal Strength + Ping + Favorite */}
                              <div className="flex items-center gap-2.5 shrink-0">
                                <SignalStrengthBars pingMs={node.pingMs} darkTheme={darkTheme} />
                                <span
                                  dir="ltr"
                                  className={`text-[11.5px] font-bold font-mono tabular-nums min-w-[44px] text-end ${
                                    node.pingMs <= 35
                                      ? 'text-[#17C48B]'
                                      : node.pingMs <= 65
                                        ? darkTheme
                                          ? 'text-[#55B5FF]'
                                          : 'text-[#1772FF]'
                                        : 'text-amber-500'
                                  }`}
                                >
                                  {node.pingMs} ms
                                </span>
                                <button
                                  type="button"
                                  aria-label={`Favorite ${node.cityEn} #${node.nodeNumber}`}
                                  onClick={() => {
                                    triggerHaptic('selection');
                                    onToggleFavorite(node.id);
                                  }}
                                  className="p-1.5 text-[#7F8A9E] hover:text-amber-400 transition-colors"
                                >
                                  <Star
                                    className={`w-4 h-4 ${
                                      isFav ? 'fill-amber-400 text-amber-400' : ''
                                    }`}
                                  />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })
        )}
      </div>

      {/* Spotlight-Style Floating Liquid Glass Server Search Overlay (z-50 Above Bottom Nav) */}
      <SpotlightSearchOverlay
        open={spotlightOpen}
        isFa={isFa}
        selectedServerId={selectedServerId}
        autoMode={autoMode}
        onClose={() => setSpotlightOpen(false)}
        onSelectServer={(node, isAuto) => {
          setSpotlightOpen(false);
          onSelectServer(node, isAuto);
        }}
      />
    </div>
  );
}
