'use client';

import React, { useState, useSyncExternalStore } from 'react';
import { ShieldCheck, Smartphone } from 'lucide-react';
import { AdminConsole } from './AdminConsole';
import { MobileAppPreview } from './MobileAppPreview';
import {
  DEFAULT_TELEGRAM_SUPPORT_URL,
  normalizeTelegramSupportUrl,
} from '@/lib/world-map-math';
import {
  DEFAULT_DAILY_ALLOWANCE_POLICY,
  sanitizeAllowancePolicy,
  type DailyAllowancePolicy,
} from '@/lib/allowance-policy';

const STORAGE_KEY_SUPPORT_URL = 'persiaping_telegram_support_url';
const SUPPORT_URL_EVENT = 'persiaping-support-url-change';

const STORAGE_KEY_TRIAL_POLICY = 'persiaping_trial_policy_v2';
const TRIAL_POLICY_EVENT = 'persiaping-trial-policy-change';

function subscribeSupportUrl(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => onStoreChange();
  window.addEventListener('storage', handler);
  window.addEventListener(SUPPORT_URL_EVENT, handler);
  return () => {
    window.removeEventListener('storage', handler);
    window.removeEventListener(SUPPORT_URL_EVENT, handler);
  };
}

function getClientSupportUrlSnapshot(): string {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY_SUPPORT_URL);
    if (saved) {
      const parsed = normalizeTelegramSupportUrl(saved);
      if (parsed.valid && parsed.url) return parsed.url;
    }
  } catch {
    // Ignore storage access failures in restricted iframes
  }
  return DEFAULT_TELEGRAM_SUPPORT_URL;
}

function getServerSupportUrlSnapshot(): string {
  return DEFAULT_TELEGRAM_SUPPORT_URL;
}

let cachedPolicyRaw: string | null = null;
let cachedPolicyObj: DailyAllowancePolicy = DEFAULT_DAILY_ALLOWANCE_POLICY;

function subscribeTrialPolicy(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => onStoreChange();
  window.addEventListener('storage', handler);
  window.addEventListener(TRIAL_POLICY_EVENT, handler);
  return () => {
    window.removeEventListener('storage', handler);
    window.removeEventListener(TRIAL_POLICY_EVENT, handler);
  };
}

function getClientTrialPolicySnapshot(): DailyAllowancePolicy {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_TRIAL_POLICY);
    if (raw === cachedPolicyRaw) return cachedPolicyObj;
    cachedPolicyRaw = raw;
    if (raw) {
      cachedPolicyObj = sanitizeAllowancePolicy(JSON.parse(raw) as Partial<DailyAllowancePolicy>);
      return cachedPolicyObj;
    }
  } catch {
    // Ignore storage parse failures
  }
  cachedPolicyObj = DEFAULT_DAILY_ALLOWANCE_POLICY;
  return cachedPolicyObj;
}

function getServerTrialPolicySnapshot(): DailyAllowancePolicy {
  return DEFAULT_DAILY_ALLOWANCE_POLICY;
}

export function PhaseWorkbench({
  initialView = 'app',
  initialAutostart = false,
}: {
  initialView?: 'app' | 'admin';
  initialAutostart?: boolean;
}) {
  const [view, setView] = useState<'app' | 'admin'>(initialView);
  const telegramSupportUrl = useSyncExternalStore(
    subscribeSupportUrl,
    getClientSupportUrlSnapshot,
    getServerSupportUrlSnapshot
  );
  const trialPolicy = useSyncExternalStore(
    subscribeTrialPolicy,
    getClientTrialPolicySnapshot,
    getServerTrialPolicySnapshot
  );

  const handleUpdateTelegramSupportUrl = (nextUrl: string) => {
    try {
      window.localStorage.setItem(STORAGE_KEY_SUPPORT_URL, nextUrl);
      window.dispatchEvent(new Event(SUPPORT_URL_EVENT));
    } catch {
      // Ignore storage write failures
    }
  };

  const handleUpdateTrialPolicy = (nextPolicy: DailyAllowancePolicy) => {
    const clean = sanitizeAllowancePolicy(nextPolicy);
    try {
      const serialized = JSON.stringify(clean);
      cachedPolicyRaw = serialized;
      cachedPolicyObj = clean;
      window.localStorage.setItem(STORAGE_KEY_TRIAL_POLICY, serialized);
      window.dispatchEvent(new Event(TRIAL_POLICY_EVENT));
    } catch {
      // Ignore storage write failures
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* Compact top mode bar switching between Android App Preview & Admin Console */}
      <div className="sticky top-0 z-50 h-14 bg-white/92 dark:bg-[#0E1117]/92 backdrop-blur-md border-b border-slate-200/80 dark:border-white/[0.08] px-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <span>Persia Ping</span>
          <span className="text-xs font-medium text-slate-400 hidden sm:inline">
            · Liquid Glass Workbench
          </span>
        </div>

        <div
          role="tablist"
          aria-label="Workspace view"
          className="flex items-center gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-[#161B24]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={view === 'app'}
            onClick={() => setView('app')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
              view === 'app'
                ? 'bg-[#1E70FF] text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>Android App (Phase 2)</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'admin'}
            onClick={() => setView('admin')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
              view === 'admin'
                ? 'bg-[#1E70FF] text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Admin Console (Phase 1)</span>
          </button>
        </div>
      </div>

      <div className="flex-1">
        {view === 'app' ? (
          <MobileAppPreview
            telegramSupportUrl={telegramSupportUrl}
            trialPolicy={trialPolicy}
          />
        ) : (
          <AdminConsole
            initialAutostart={initialAutostart}
            telegramSupportUrl={telegramSupportUrl}
            onUpdateTelegramSupportUrl={handleUpdateTelegramSupportUrl}
            trialPolicy={trialPolicy}
            onUpdateTrialPolicy={handleUpdateTrialPolicy}
          />
        )}
      </div>
    </div>
  );
}
