'use client';

import React, { useMemo, useState } from 'react';
import {
  FileClock,
  Lock,
  Search,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  ROLE_LABELS,
  type AdminOperator,
  type AdminRole,
  type AuditLogEntry,
  type SecurityPolicyConfig,
} from '@/lib/admin-ops';

interface AdminSecuritySectionProps {
  currentRole: AdminRole;
  onSwitchRole: (role: AdminRole) => void;
  operators: AdminOperator[];
  security: SecurityPolicyConfig;
  auditLogs: AuditLogEntry[];
  canManageAdmins: boolean;
  canWriteSecurity: boolean;
  onAddOperator: (op: { username: string; email: string; role: AdminRole }) => void;
  onToggleOperatorStatus: (id: string) => void;
  onSaveSecurityPolicy: (next: SecurityPolicyConfig) => void;
}

export function AdminSecuritySection({
  currentRole,
  onSwitchRole,
  operators,
  security,
  auditLogs,
  canManageAdmins,
  canWriteSecurity,
  onAddOperator,
  onToggleOperatorStatus,
  onSaveSecurityPolicy,
}: AdminSecuritySectionProps) {
  const [newUsername, setNewUsername] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<AdminRole>('support');
  const [policyDraft, setPolicyDraft] = useState<SecurityPolicyConfig>(security);
  const [logSearch, setLogSearch] = useState('');

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter(
      (l) =>
        l.action.toLowerCase().includes(q) ||
        l.actor.toLowerCase().includes(q) ||
        l.target.toLowerCase().includes(q)
    );
  }, [auditLogs, logSearch]);

  function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (newUsername.trim().length < 2 || !newEmail.includes('@')) return;
    onAddOperator({
      username: newUsername.trim(),
      email: newEmail.trim(),
      role: newRole,
    });
    setNewUsername('');
    setNewEmail('');
  }

  return (
    <div data-testid="admin-security-section" className="space-y-6">
      {/* Live RBAC Role Permission Tester */}
      <section className="bg-white dark:bg-[#0D1E3A] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-xl bg-[#EDF4FF] dark:bg-sky-500/15 text-[#1465F0] dark:text-sky-300 inline-flex items-center justify-center">
              <Users className="w-4.5 h-4.5" strokeWidth={1.75} />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Role-Based Access Control (RBAC) &amp; Operators
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Assign granular permissions per team member and preview active role boundaries
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900">
            {(['super_admin', 'operations', 'finance', 'support'] as AdminRole[]).map((role) => (
              <button
                key={role}
                type="button"
                data-testid={`rbac-switch-${role}`}
                onClick={() => onSwitchRole(role)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  currentRole === role
                    ? 'bg-[#1465F0] text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {ROLE_LABELS[role].label}
              </button>
            ))}
          </div>
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-300 mb-5 px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/60 dark:border-slate-800">
          Active session role: <strong>{ROLE_LABELS[currentRole].label}</strong> —{' '}
          {ROLE_LABELS[currentRole].description}
        </p>

        {/* Invite Operator Form */}
        <form
          onSubmit={handleAdd}
          className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 mb-5"
        >
          <input
            type="text"
            disabled={!canManageAdmins}
            placeholder="Username (e.g. ops_mina)"
            value={newUsername}
            onChange={(e) => setNewUsername(e.target.value)}
            className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
          />
          <input
            type="email"
            disabled={!canManageAdmins}
            placeholder="operator@persiaping.app"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
          />
          <select
            aria-label="Operator role"
            disabled={!canManageAdmins}
            value={newRole}
            onChange={(e) => setNewRole(e.target.value as AdminRole)}
            className="px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
          >
            <option value="super_admin">Super Admin</option>
            <option value="operations">Operations</option>
            <option value="finance">Finance</option>
            <option value="support">Support</option>
          </select>
          <button
            type="submit"
            disabled={!canManageAdmins}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#1465F0] hover:bg-[#0F55D4] text-white text-xs font-semibold disabled:opacity-40 transition-colors"
          >
            <UserPlus className="w-3.5 h-3.5" strokeWidth={1.9} />
            <span>Add Operator</span>
          </button>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-2 pr-4">Operator</th>
                <th className="py-2 px-4">Role</th>
                <th className="py-2 px-4">2FA TOTP</th>
                <th className="py-2 px-4">Last Login</th>
                <th className="py-2 pl-4 text-right">Access</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {operators.map((op) => (
                <tr key={op.id}>
                  <td className="py-2.5 pr-4">
                    <div className="font-semibold text-slate-900 dark:text-white">{op.username}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">{op.email}</div>
                  </td>
                  <td className="py-2.5 px-4 text-xs font-semibold text-sky-700 dark:text-sky-300">
                    {ROLE_LABELS[op.role].label}
                  </td>
                  <td className="py-2.5 px-4 text-xs">
                    <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                      <ShieldCheck className="w-3.5 h-3.5" strokeWidth={1.85} />
                      <span>{op.totpEnabled ? 'Verified' : 'Pending'}</span>
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                    {op.lastLogin}
                  </td>
                  <td className="py-2.5 pl-4 text-right">
                    <button
                      type="button"
                      disabled={!canManageAdmins || op.username === 'admin'}
                      onClick={() => onToggleOperatorStatus(op.id)}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-rose-300 hover:text-rose-600 disabled:opacity-40 transition-colors"
                    >
                      {op.status === 'active' ? 'Revoke' : 'Restore'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Anti-Abuse Policy + Immutable Audit Log */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Anti-Abuse & Gateway Hardening */}
        <section className="bg-white dark:bg-[#0D1E3A] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 inline-flex items-center justify-center">
              <Lock className="w-4.5 h-4.5" strokeWidth={1.75} />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Anti-Abuse &amp; Hardening Controls
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Protect free daily trial slots &amp; OTP endpoints from automated abuse
              </p>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              onSaveSecurityPolicy(policyDraft);
            }}
            className="space-y-3.5"
          >
            <label className="flex items-center gap-3 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canWriteSecurity}
                checked={policyDraft.playIntegrityEnforced}
                onChange={(e) =>
                  setPolicyDraft((p) => ({ ...p, playIntegrityEnforced: e.target.checked }))
                }
                className="w-4 h-4 rounded accent-[#1465F0]"
              />
              <span>Enforce Google Play Integrity on Sign-In &amp; Trial Claim</span>
            </label>

            <label className="flex items-center gap-3 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canWriteSecurity}
                checked={policyDraft.blockDisposableEmails}
                onChange={(e) =>
                  setPolicyDraft((p) => ({ ...p, blockDisposableEmails: e.target.checked }))
                }
                className="w-4 h-4 rounded accent-[#1465F0]"
              />
              <span>Block Disposable / Temporary Email Domains</span>
            </label>

            <label className="flex items-center gap-3 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canWriteSecurity}
                checked={policyDraft.enforceAdminTotp2fa}
                onChange={(e) =>
                  setPolicyDraft((p) => ({ ...p, enforceAdminTotp2fa: e.target.checked }))
                }
                className="w-4 h-4 rounded accent-[#1465F0]"
              />
              <span>Require Mandatory TOTP 2FA for All Admin Operators</span>
            </label>

            <div className="grid grid-cols-3 gap-2.5 pt-1">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Slot Cooldown (h)
                </label>
                <input
                  type="number"
                  min={1}
                  max={72}
                  disabled={!canWriteSecurity}
                  value={policyDraft.slotRebindCooldownHours}
                  onChange={(e) =>
                    setPolicyDraft((p) => ({
                      ...p,
                      slotRebindCooldownHours: Number(e.target.value) || 24,
                    }))
                  }
                  className="w-full px-3 py-1.5 text-sm font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Max OTP / hr
                </label>
                <input
                  type="number"
                  min={2}
                  max={20}
                  disabled={!canWriteSecurity}
                  value={policyDraft.maxOtpAttemptsPerHour}
                  onChange={(e) =>
                    setPolicyDraft((p) => ({
                      ...p,
                      maxOtpAttemptsPerHour: Number(e.target.value) || 5,
                    }))
                  }
                  className="w-full px-3 py-1.5 text-sm font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Auto-Block Risk
                </label>
                <input
                  type="number"
                  min={30}
                  max={100}
                  disabled={!canWriteSecurity}
                  value={policyDraft.autoBlockRiskThreshold}
                  onChange={(e) =>
                    setPolicyDraft((p) => ({
                      ...p,
                      autoBlockRiskThreshold: Number(e.target.value) || 70,
                    }))
                  }
                  className="w-full px-3 py-1.5 text-sm font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={!canWriteSecurity}
              className="px-4 py-2 rounded-xl bg-[#1465F0] hover:bg-[#0F55D4] text-white text-xs font-semibold disabled:opacity-40 transition-colors"
            >
              Save Security Policy
            </button>
          </form>
        </section>

        {/* Immutable Audit Trail */}
        <section className="bg-white dark:bg-[#0D1E3A] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <FileClock className="w-4.5 h-4.5 text-sky-600 dark:text-sky-400" strokeWidth={1.8} />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Immutable Audit Log
              </h2>
            </div>
            <span className="text-xs text-slate-500 tabular-nums">{filteredLogs.length} entries</span>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              placeholder="Filter actor, action, or target..."
              value={logSearch}
              onChange={(e) => setLogSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
            />
          </div>

          <div className="max-h-[300px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70 pr-1">
            {filteredLogs.map((log) => (
              <div key={log.id} className="py-2.5 first:pt-0">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {log.action}
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  <span className="font-mono truncate">
                    {log.actor} ({ROLE_LABELS[log.role].label}) · {log.target}
                  </span>
                  <span className="tabular-nums shrink-0">{log.timestamp}</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
