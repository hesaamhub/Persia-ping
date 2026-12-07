'use client';

import React from 'react';
import { Earth, Settings2, Shield, ShieldCheck } from 'lucide-react';
import { PersiaLogoMark } from './PersiaCanvasVisuals';

export type MainTabScreen = 'settings' | 'home' | 'locations' | 'account';

interface LiquidGlassBottomNavProps {
  activeScreen: MainTabScreen;
  onSelect: (screen: MainTabScreen) => void;
  isFa: boolean;
  darkTheme: boolean;
  isConnected?: boolean;
  floatingOverlay?: boolean;
}

/**
 * Liquid-Glass Floating Split Bottom Navigation (matches reference layout):
 * - Physical LTR geometry (`dir="ltr"`) so:
 *   1. Main frosted glass capsule sits on the left with 3 crafted VPN-native icons:
 *      [ Settings2 (تنظیمات) | Shield / ShieldCheck (خانه — DEAD CENTER) | Earth (لوکیشن‌ها) ]
 *   2. Detached matching circular frosted glass orb sits on the FAR RIGHT
 *      with the Persia Ping ribbon-P logo for Account & Subscription.
 * - On Home (`floatingOverlay`), floats cleanly over the full-bleed map with zero stacked glass clash.
 */
export function LiquidGlassBottomNav({
  activeScreen,
  onSelect,
  isFa,
  darkTheme,
  isConnected = false,
  floatingOverlay = false,
}: LiquidGlassBottomNavProps) {
  const t = (fa: string, en: string) => (isFa ? fa : en);

  const HomeIcon = isConnected ? ShieldCheck : Shield;

  const mainTabs: {
    id: 'settings' | 'home' | 'locations';
    label: string;
    icon: typeof Shield;
  }[] = [
    { id: 'settings', label: t('تنظیمات', 'Settings'), icon: Settings2 },
    { id: 'home', label: t('خانه', 'Home'), icon: HomeIcon },
    { id: 'locations', label: t('لوکیشن‌ها', 'Locations'), icon: Earth },
  ];

  const isAccountActive = activeScreen === 'account';

  return (
    <div
      className={
        floatingOverlay
          ? 'absolute inset-x-0 bottom-0 px-4 pt-1 pb-3.5 z-30 pointer-events-none'
          : `shrink-0 px-4 pt-2 pb-3.5 relative z-30 ${
              darkTheme
                ? 'bg-gradient-to-t from-[#0E1117] via-[#0E1117]/95 to-transparent'
                : 'bg-gradient-to-t from-white via-white/95 to-transparent'
            }`
      }
    >
      <nav
        dir="ltr"
        aria-label="Mobile bottom navigation"
        className="flex items-center gap-2.5 pointer-events-auto"
      >
        {/* Main Frosted Liquid-Glass Pill — Home (VPN Shield) is DEAD CENTER */}
        <div
          className={`flex-1 h-[60px] rounded-full p-1.5 grid grid-cols-3 items-center backdrop-blur-2xl transition-colors ${
            darkTheme
              ? 'bg-[#171C26]/92 border border-white/[0.09] shadow-[0_14px_34px_rgba(0,0,0,0.55),inset_0_1px_1px_rgba(255,255,255,0.08)]'
              : 'bg-white/90 border border-white shadow-[0_10px_28px_rgba(15,28,56,0.09),inset_0_1px_2px_rgba(255,255,255,0.95),0_0_0_1px_rgba(220,230,244,0.8)]'
          }`}
        >
          {mainTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeScreen === tab.id;
            const isHomeConnected = tab.id === 'home' && isConnected;
            return (
              <button
                key={tab.id}
                type="button"
                aria-label={tab.label}
                aria-current={active ? 'page' : undefined}
                onClick={() => onSelect(tab.id)}
                className={`h-full rounded-full flex flex-col items-center justify-center gap-0.5 transition-all duration-200 ${
                  active
                    ? darkTheme
                      ? isHomeConnected
                        ? 'bg-[#17C48B]/16 text-[#2BE2A5]'
                        : 'bg-[#258BFF]/18 text-[#60BAFF]'
                      : isHomeConnected
                        ? 'bg-[#E6FAF2] text-[#0E9F6E]'
                        : 'bg-[#EBF4FF] text-[#1465F0]'
                    : darkTheme
                      ? 'text-[#7F8A9E] hover:text-[#D1D8E6]'
                      : 'text-[#8B97AB] hover:text-[#334155]'
                }`}
              >
                <Icon
                  className={`w-[20px] h-[20px] transition-transform duration-200 ${
                    active ? 'scale-105' : ''
                  }`}
                  strokeWidth={active ? 2.25 : 1.85}
                  fill={active ? 'currentColor' : 'none'}
                  fillOpacity={active ? 0.18 : 0}
                />
                <span
                  className={`text-[9.5px] leading-none font-bold tracking-tight ${
                    active
                      ? darkTheme
                        ? isHomeConnected
                          ? 'text-[#2BE2A5]'
                          : 'text-[#F5F7FA]'
                        : isHomeConnected
                          ? 'text-[#0E9F6E]'
                          : 'text-[#1465F0]'
                      : darkTheme
                        ? 'text-[#7F8A9E]'
                        : 'text-[#8B97AB]'
                  }`}
                >
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>

        {/* Detached Far-Right Circular Frosted Glass Orb with Persia Ping Logo → Account & Subscription */}
        <button
          type="button"
          aria-label={t('حساب کاربری و اشتراک', 'Account & Subscription')}
          aria-current={isAccountActive ? 'page' : undefined}
          onClick={() => onSelect('account')}
          className={`w-[60px] h-[60px] rounded-full shrink-0 flex items-center justify-center backdrop-blur-2xl transition-all duration-200 active:scale-95 ${
            isAccountActive
              ? darkTheme
                ? 'bg-[#1D2535] ring-2 ring-[#3CA5FF] shadow-[0_10px_28px_rgba(37,139,255,0.34)]'
                : 'bg-white ring-2 ring-[#1772FF] shadow-[0_12px_28px_rgba(23,114,255,0.22)]'
              : darkTheme
                ? 'bg-[#171C26]/92 border border-white/[0.09] shadow-[0_14px_34px_rgba(0,0,0,0.55),inset_0_1px_1px_rgba(255,255,255,0.08)] hover:bg-[#1F2634]'
                : 'bg-white/90 border border-white shadow-[0_10px_28px_rgba(15,28,56,0.09),inset_0_1px_2px_rgba(255,255,255,0.95),0_0_0_1px_rgba(220,230,244,0.8)] hover:bg-white'
          }`}
        >
          <PersiaLogoMark size={30} variant="mark" />
        </button>
      </nav>
    </div>
  );
}
