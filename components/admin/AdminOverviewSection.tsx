'use client';

import React from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CreditCard,
  Rocket,
  Server,
  ShieldCheck,
  Tag,
  Users,
} from 'lucide-react';
import type {
  AuditLogEntry,
  DashboardMetrics,
  LaunchCheckItem,
} from '@/lib/admin-ops';

interface AdminOverviewSectionProps {
  metrics: DashboardMetrics;
  readiness: { score: number; total: number; checks: LaunchCheckItem[] };
  recentLogs: AuditLogEntry[];
  onNavigateTab: (tab: LaunchCheckItem['targetTab']) => void;
}

export function AdminOverviewSection({
  metrics,
  readiness,
  recentLogs,
  onNavigateTab,
}: AdminOverviewSectionProps) {
  const readyPct = Math.round((readiness.score / Math.max(1, readiness.total)) * 100);

  const kpiCards = [
    {
      label: 'Paid Revenue (Toman)',
      value: `${metrics.totalPaidRevenueToman.toLocaleString()} T`,
      sub: `${metrics.paidOrders} settled · ${metrics.pendingOrders} pending`,
      icon: CreditCard,
      tone: 'bg-[#EDF4FF] dark:bg-sky-500/15 text-[#1465F0] dark:text-sky-300',
      tab: 'orders' as const,
    },
    {
      label: 'Active Subscribers',
      value: `${metrics.activeUsers}`,
      sub: `${metrics.paidUsers} paid · ${metrics.trialUsers} trial · ${metrics.conversionRatePct}% conv.`,
      icon: Users,
      tone: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-300',
      tab: 'users' as const,
    },
    {
      label: 'Server Fleet Online',
      value: `${metrics.onlineNodes} / ${metrics.totalNodes}`,
      sub: `${metrics.totalActiveTunnels.toLocaleString()} tunnels · ${metrics.avgFleetLoadPct}% avg load`,
      icon: Server,
      tone: 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-300',
      tab: 'servers' as const,
    },
    {
      label: 'Active Promo Codes',
      value: `${metrics.activePromos}`,
      sub: `${metrics.blockedUsers} blocked risk accounts`,
      icon: Tag,
      tone: 'bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-300',
      tab: 'growth' as const,
    },
  ];

  return (
    <div data-testid="admin-overview-section" className="space-y-6">
      {/* Executive KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => onNavigateTab(card.tab)}
              className="text-left bg-white dark:bg-[#0D1E3A] border border-slate-200/80 dark:border-slate-800 hover:border-sky-300 dark:hover:border-sky-700 rounded-2xl p-5 transition-colors group"
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {card.label}
                </span>
                <span className={`w-8 h-8 rounded-[10px] inline-flex items-center justify-center ${card.tone}`}>
                  <Icon className="w-4 h-4" strokeWidth={1.75} />
                </span>
              </div>
              <div className="text-2xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-white">
                {card.value}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex items-center justify-between gap-2">
                <span className="truncate">{card.sub}</span>
                <ArrowRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity text-sky-600 shrink-0" />
              </div>
            </button>
          );
        })}
      </div>

      {/* Pre-Launch Readiness Checklist + Recent Audit Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Launch Readiness Checklist (2 cols) */}
        <section
          data-testid="admin-launch-readiness"
          className="lg:col-span-2 bg-white dark:bg-[#0D1E3A] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-3">
              <span className="w-9 h-9 rounded-xl bg-[#EDF4FF] dark:bg-sky-500/15 text-[#1465F0] dark:text-sky-300 inline-flex items-center justify-center">
                <Rocket className="w-4.5 h-4.5" strokeWidth={1.75} />
              </span>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Pre-Launch Readiness Checklist
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Automated checks verifying billing, fleet uptime, anti-abuse &amp; 2FA before public release
                </p>
              </div>
            </div>
            <div className="text-right">
              <div
                className={`text-sm font-bold tabular-nums ${
                  readiness.score === readiness.total
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {readiness.score} / {readiness.total} Ready ({readyPct}%)
              </div>
            </div>
          </div>

          <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden mb-5">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                readiness.score === readiness.total
                  ? 'bg-emerald-500'
                  : 'bg-gradient-to-r from-[#1465F0] to-[#3CA5FF]'
              }`}
              style={{ width: `${readyPct}%` }}
            />
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {readiness.checks.map((item) => (
              <div
                key={item.id}
                className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3 min-w-0">
                  {item.passed ? (
                    <CheckCircle2
                      className="w-4.5 h-4.5 text-emerald-500 shrink-0 mt-0.5"
                      strokeWidth={1.9}
                    />
                  ) : (
                    <AlertTriangle
                      className="w-4.5 h-4.5 text-amber-500 shrink-0 mt-0.5"
                      strokeWidth={1.9}
                    />
                  )}
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {item.label}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {item.detail}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateTab(item.targetTab)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-sky-600 hover:border-sky-300 dark:hover:text-sky-300 transition-colors whitespace-nowrap shrink-0"
                >
                  {item.passed ? 'Review' : 'Fix now'}
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* Recent Admin Audit Feed (1 col) */}
        <section className="bg-white dark:bg-[#0D1E3A] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-sky-600 dark:text-sky-400" strokeWidth={1.8} />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Recent Operations
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('security')}
              className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline"
            >
              Full log
            </button>
          </div>

          <div className="space-y-3.5">
            {recentLogs.slice(0, 6).map((log) => (
              <div
                key={log.id}
                className="pb-3 border-b border-slate-100 dark:border-slate-800/70 last:pb-0 last:border-b-0"
              >
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 leading-snug">
                  {log.action}
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  <span className="truncate font-mono">{log.actor} → {log.target}</span>
                  <span className="tabular-nums shrink-0">{log.timestamp.split(' ')[1]}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800/70 flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400 font-medium">
            <ShieldCheck className="w-4 h-4 shrink-0" strokeWidth={1.8} />
            <span>Zero browsing logs stored · Strict PII isolation</span>
          </div>
        </section>
      </div>
    </div>
  );
}
