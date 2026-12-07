'use client';

import React, { useState } from 'react';
import {
  Megaphone,
  Plus,
  Smartphone,
  Tag,
  Trash2,
} from 'lucide-react';
import {
  validatePromoDraft,
  type AppRemoteConfig,
  type PromoCodeRecord,
} from '@/lib/admin-ops';

interface AdminGrowthSectionProps {
  promos: PromoCodeRecord[];
  remoteConfig: AppRemoteConfig;
  canWritePromos: boolean;
  canWriteBroadcast: boolean;
  onAddPromo: (promo: Omit<PromoCodeRecord, 'id' | 'usedCount'>) => void;
  onTogglePromo: (id: string) => void;
  onDeletePromo: (id: string) => void;
  onSaveRemoteConfig: (next: AppRemoteConfig) => void;
}

export function AdminGrowthSection({
  promos,
  remoteConfig,
  canWritePromos,
  canWriteBroadcast,
  onAddPromo,
  onTogglePromo,
  onDeletePromo,
  onSaveRemoteConfig,
}: AdminGrowthSectionProps) {
  const [codeDraft, setCodeDraft] = useState('');
  const [kindDraft, setKindDraft] = useState<'percent' | 'bonus_days'>('percent');
  const [valueDraft, setValueDraft] = useState(25);
  const [maxUsesDraft, setMaxUsesDraft] = useState(250);
  const [expiresDraft, setExpiresDraft] = useState('2027-03-30');
  const [promoError, setPromoError] = useState<string | null>(null);

  const [configDraft, setConfigDraft] = useState<AppRemoteConfig>(remoteConfig);

  function handleCreatePromo(e: React.FormEvent) {
    e.preventDefault();
    const check = validatePromoDraft(
      {
        code: codeDraft,
        kind: kindDraft,
        value: Number(valueDraft),
        maxUses: Number(maxUsesDraft),
        expiresAt: expiresDraft,
      },
      promos.map((p) => p.code)
    );
    if (!check.valid || !check.normalizedCode) {
      setPromoError(check.error ?? 'Invalid promo code details.');
      return;
    }
    setPromoError(null);
    onAddPromo({
      code: check.normalizedCode,
      kind: kindDraft,
      value: Number(valueDraft),
      maxUses: Number(maxUsesDraft),
      expiresAt: expiresDraft,
      isActive: true,
    });
    setCodeDraft('');
  }

  function handleSaveConfig(e: React.FormEvent) {
    e.preventDefault();
    onSaveRemoteConfig(configDraft);
  }

  return (
    <div data-testid="admin-growth-section" className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
      {/* Promo & Gift Codes */}
      <section className="bg-white dark:bg-[#0D1E3A] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 space-y-5">
        <div className="flex items-center gap-3">
          <span className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-300 inline-flex items-center justify-center">
            <Tag className="w-4.5 h-4.5" strokeWidth={1.75} />
          </span>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Discount &amp; Gift Promo Codes
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Launch campaigns, percentage discounts &amp; bonus subscription days
            </p>
          </div>
        </div>

        <form onSubmit={handleCreatePromo} className="space-y-3 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              aria-label="New promo code"
              disabled={!canWritePromos}
              placeholder="e.g. LAUNCH25"
              value={codeDraft}
              onChange={(e) => {
                setCodeDraft(e.target.value.toUpperCase());
                if (promoError) setPromoError(null);
              }}
              className="px-3 py-2 text-sm font-mono uppercase rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
            />
            <select
              aria-label="Promo type"
              disabled={!canWritePromos}
              value={kindDraft}
              onChange={(e) => setKindDraft(e.target.value as 'percent' | 'bonus_days')}
              className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
            >
              <option value="percent">Percentage Off (%)</option>
              <option value="bonus_days">Bonus Free Days (+d)</option>
            </select>
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                {kindDraft === 'percent' ? 'Discount %' : 'Bonus Days'}
              </label>
              <input
                type="number"
                min={1}
                max={90}
                disabled={!canWritePromos}
                value={valueDraft}
                onChange={(e) => setValueDraft(Number(e.target.value))}
                className="w-full px-3 py-1.5 text-sm font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Max Uses
              </label>
              <input
                type="number"
                min={1}
                disabled={!canWritePromos}
                value={maxUsesDraft}
                onChange={(e) => setMaxUsesDraft(Number(e.target.value))}
                className="w-full px-3 py-1.5 text-sm font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Expires
              </label>
              <input
                type="date"
                disabled={!canWritePromos}
                value={expiresDraft}
                onChange={(e) => setExpiresDraft(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
              />
            </div>
          </div>

          {promoError && (
            <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
              {promoError}
            </p>
          )}

          <button
            type="submit"
            data-testid="admin-create-promo-btn"
            disabled={!canWritePromos}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1465F0] hover:bg-[#0F55D4] text-white text-xs font-semibold disabled:opacity-45 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" strokeWidth={2} />
            <span>Create Promo Code</span>
          </button>
        </form>

        <div className="space-y-3">
          {promos.map((p) => {
            const pct = Math.min(100, Math.round((p.usedCount / Math.max(1, p.maxUses)) * 100));
            return (
              <div
                key={p.id}
                className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                      {p.code}
                    </span>
                    <span className="text-xs font-semibold text-sky-700 dark:text-sky-300">
                      {p.kind === 'percent' ? `${p.value}% OFF` : `+${p.value} Days`}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!canWritePromos}
                      onClick={() => onTogglePromo(p.id)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors disabled:opacity-40 ${
                        p.isActive
                          ? 'border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400'
                          : 'border-slate-200 dark:border-slate-700 text-slate-500'
                      }`}
                    >
                      {p.isActive ? 'Active' : 'Paused'}
                    </button>
                    <button
                      type="button"
                      disabled={!canWritePromos}
                      aria-label={`Delete promo ${p.code}`}
                      onClick={() => onDeletePromo(p.id)}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 disabled:opacity-40"
                    >
                      <Trash2 className="w-3.5 h-3.5" strokeWidth={1.8} />
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  <span>
                    Used {p.usedCount} / {p.maxUses} ({pct}%)
                  </span>
                  <span>Expires {p.expiresAt}</span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#1465F0]"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* App Remote Config, Version Enforcement & Broadcasts */}
      <section className="bg-white dark:bg-[#0D1E3A] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 space-y-5">
        <div className="flex items-center gap-3">
          <span className="w-9 h-9 rounded-xl bg-[#EDF4FF] dark:bg-sky-500/15 text-[#1465F0] dark:text-sky-300 inline-flex items-center justify-center">
            <Megaphone className="w-4.5 h-4.5" strokeWidth={1.75} />
          </span>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              App Remote Config &amp; Broadcasts
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Force updates, emergency maintenance mode &amp; live in-app announcements
            </p>
          </div>
        </div>

        <form onSubmit={handleSaveConfig} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Min Android Version
              </label>
              <input
                type="text"
                disabled={!canWriteBroadcast}
                value={configDraft.minAndroidVersion}
                onChange={(e) =>
                  setConfigDraft((c) => ({ ...c, minAndroidVersion: e.target.value }))
                }
                className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Latest Release Version
              </label>
              <input
                type="text"
                disabled={!canWriteBroadcast}
                value={configDraft.latestAndroidVersion}
                onChange={(e) =>
                  setConfigDraft((c) => ({ ...c, latestAndroidVersion: e.target.value }))
                }
                className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
              />
            </div>
          </div>

          <div className="space-y-2.5 pt-1">
            <label className="flex items-center gap-3 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canWriteBroadcast}
                checked={configDraft.forceUpdate}
                onChange={(e) =>
                  setConfigDraft((c) => ({ ...c, forceUpdate: e.target.checked }))
                }
                className="w-4 h-4 rounded accent-[#1465F0]"
              />
              <span className="inline-flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5 text-slate-400" />
                Require users below Min Version to update before connecting
              </span>
            </label>

            <label className="flex items-center gap-3 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canWriteBroadcast}
                checked={configDraft.maintenanceMode}
                onChange={(e) =>
                  setConfigDraft((c) => ({ ...c, maintenanceMode: e.target.checked }))
                }
                className="w-4 h-4 rounded accent-rose-600"
              />
              <span className={configDraft.maintenanceMode ? 'text-rose-600 dark:text-rose-400 font-semibold' : ''}>
                Enable Global Maintenance Mode (pauses new client tunnels)
              </span>
            </label>

            <label className="flex items-center gap-3 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canWriteBroadcast}
                checked={configDraft.announcementEnabled}
                onChange={(e) =>
                  setConfigDraft((c) => ({ ...c, announcementEnabled: e.target.checked }))
                }
                className="w-4 h-4 rounded accent-[#1465F0]"
              />
              <span>Display Live In-App Announcement Banner</span>
            </label>
          </div>

          <div className="space-y-2.5 pt-1">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Announcement (Persian — RTL)
              </label>
              <textarea
                rows={2}
                dir="rtl"
                disabled={!canWriteBroadcast}
                value={configDraft.announcementFa}
                onChange={(e) =>
                  setConfigDraft((c) => ({ ...c, announcementFa: e.target.value }))
                }
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Announcement (English — LTR)
              </label>
              <textarea
                rows={2}
                dir="ltr"
                disabled={!canWriteBroadcast}
                value={configDraft.announcementEn}
                onChange={(e) =>
                  setConfigDraft((c) => ({ ...c, announcementEn: e.target.value }))
                }
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={!canWriteBroadcast}
            className="px-4 py-2.5 rounded-xl bg-[#1465F0] hover:bg-[#0F55D4] text-white text-xs font-semibold disabled:opacity-45 transition-colors"
          >
            Publish Remote Config
          </button>
        </form>
      </section>
    </div>
  );
}
