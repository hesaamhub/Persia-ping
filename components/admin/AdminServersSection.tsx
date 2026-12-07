'use client';

import React, { useMemo, useState } from 'react';
import {
  Plus,
  RefreshCw,
  Server,
  Shield,
  Trash2,
} from 'lucide-react';
import { CountryFlag } from '../CountryFlag';
import type { ServerFleetNode } from '@/lib/admin-ops';

interface AdminServersSectionProps {
  fleet: ServerFleetNode[];
  canWrite: boolean;
  lastProbeAt: string;
  onProbeUpstream: () => void;
  onCycleNodeStatus: (nodeId: string) => void;
  onAddNode: (node: Omit<ServerFleetNode, 'id' | 'loadPct' | 'activeTunnels' | 'status'>) => void;
  onDeleteNode: (nodeId: string) => void;
}

export function AdminServersSection({
  fleet,
  canWrite,
  lastProbeAt,
  onProbeUpstream,
  onCycleNodeStatus,
  onAddNode,
  onDeleteNode,
}: AdminServersSectionProps) {
  const [groupFilter, setGroupFilter] = useState<'all' | 1 | 6 | 7>('all');
  const [showAddForm, setShowAddForm] = useState(false);
  const [countryCode, setCountryCode] = useState('FI');
  const [countryEn, setCountryEn] = useState('Finland');
  const [cityEn, setCityEn] = useState('Helsinki');
  const [groupId, setGroupId] = useState<1 | 6 | 7>(1);
  const [protocol, setProtocol] = useState<ServerFleetNode['protocol']>('VLESS Reality');
  const [host, setHost] = useState('fi-hel-01.edge.persiaping.net');
  const [pingMs, setPingMs] = useState(39);
  const [maxTunnels, setMaxTunnels] = useState(800);

  const visibleNodes = useMemo(() => {
    if (groupFilter === 'all') return fleet;
    return fleet.filter((n) => n.groupId === groupFilter);
  }, [fleet, groupFilter]);

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!countryCode.trim() || !cityEn.trim() || !host.trim()) return;
    onAddNode({
      countryCode: countryCode.trim().toUpperCase().slice(0, 2),
      countryEn: countryEn.trim() || countryCode.trim().toUpperCase(),
      cityEn: cityEn.trim(),
      groupId,
      protocol,
      host: host.trim(),
      pingMs: Math.max(10, Number(pingMs) || 35),
      maxTunnels: Math.max(100, Number(maxTunnels) || 500),
    });
    setShowAddForm(false);
    setCityEn('');
    setHost('');
  }

  return (
    <div data-testid="admin-servers-section" className="space-y-5">
      {/* Fleet Action Toolbar */}
      <div className="bg-white dark:bg-[#0D1E3A] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-900">
          {(
            [
              ['all', `All Groups (${fleet.length})`],
              [1, 'Group 1 · Standard'],
              [6, 'Group 6 · Iran Gateway'],
              [7, 'Group 7 · Gaming'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={String(val)}
              type="button"
              onClick={() => setGroupFilter(val)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                groupFilter === val
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Last ETag probe: <strong className="text-slate-800 dark:text-slate-200">{lastProbeAt}</strong>
          </span>
          <button
            type="button"
            disabled={!canWrite}
            onClick={onProbeUpstream}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-45 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.8} />
            <span>Probe &amp; Flush Cache</span>
          </button>
          <button
            type="button"
            data-testid="admin-add-node-btn"
            disabled={!canWrite}
            onClick={() => setShowAddForm((s) => !s)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1465F0] hover:bg-[#0F55D4] text-white text-xs font-semibold disabled:opacity-45 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" strokeWidth={2} />
            <span>Add Server Node</span>
          </button>
        </div>
      </div>

      {/* Add New Node Form */}
      {showAddForm && canWrite && (
        <form
          onSubmit={handleCreate}
          className="bg-white dark:bg-[#0D1E3A] border border-sky-200 dark:border-sky-800/70 rounded-2xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Server className="w-4 h-4 text-sky-600" strokeWidth={1.8} />
              <span>Register Upstream VPN Node</span>
            </h3>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-white"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Country ISO (e.g. FI, GB, US)
              </label>
              <input
                type="text"
                maxLength={2}
                required
                value={countryCode}
                onChange={(e) => setCountryCode(e.target.value.toUpperCase())}
                className="w-full px-3 py-2 text-sm font-mono uppercase rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Country Name
              </label>
              <input
                type="text"
                required
                value={countryEn}
                onChange={(e) => setCountryEn(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                City / Node Label
              </label>
              <input
                type="text"
                required
                placeholder="Helsinki #1"
                value={cityEn}
                onChange={(e) => setCityEn(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Upstream Group
              </label>
              <select
                value={groupId}
                onChange={(e) => setGroupId(Number(e.target.value) as 1 | 6 | 7)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
              >
                <option value={1}>Group 1 — Standard Global</option>
                <option value={6}>Group 6 — Iran Gateway</option>
                <option value={7}>Group 7 — Gaming (Paid Only)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Protocol
              </label>
              <select
                value={protocol}
                onChange={(e) => setProtocol(e.target.value as ServerFleetNode['protocol'])}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
              >
                <option value="VLESS Reality">VLESS Reality</option>
                <option value="WireGuard">WireGuard</option>
                <option value="Shadowsocks">Shadowsocks</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Edge Hostname
              </label>
              <input
                type="text"
                required
                placeholder="fi-hel-01.edge.persiaping.net"
                value={host}
                onChange={(e) => setHost(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Ping (ms)
                </label>
                <input
                  type="number"
                  min={10}
                  max={300}
                  value={pingMs}
                  onChange={(e) => setPingMs(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Max Slots
                </label>
                <input
                  type="number"
                  min={100}
                  max={5000}
                  value={maxTunnels}
                  onChange={(e) => setMaxTunnels(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#1465F0] hover:bg-[#0F55D4] text-white text-xs font-semibold"
            >
              Save &amp; Publish Node
            </button>
          </div>
        </form>
      )}

      {/* Fleet Table */}
      <section className="bg-white dark:bg-[#0D1E3A] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-2.5 pr-4">Location &amp; Host</th>
                <th className="py-2.5 px-4">Group &amp; Protocol</th>
                <th className="py-2.5 px-4">Load &amp; Tunnels</th>
                <th className="py-2.5 px-4 text-right">Ping</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 pl-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {visibleNodes.map((node) => (
                <tr key={node.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="py-3 pr-4">
                    <div className="flex items-center gap-3">
                      {node.groupId === 6 || node.countryCode === 'IR' ? (
                        <span className="w-8 h-6 rounded-[7px] bg-gradient-to-br from-[#0B2358] to-[#3CA5FF] text-white inline-flex items-center justify-center shrink-0">
                          <Shield className="w-3.5 h-3.5" strokeWidth={1.85} />
                        </span>
                      ) : (
                        <span className="inline-flex rounded-[6px] overflow-hidden ring-1 ring-black/10 shrink-0">
                          <CountryFlag
                            code={node.countryCode}
                            alt={node.countryEn}
                            shape="rect"
                            size={24}
                          />
                        </span>
                      )}
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {node.countryEn} · {node.cityEn}
                        </div>
                        <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                          {node.host}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Group {node.groupId}
                      {node.groupId === 7 ? ' (Paid)' : node.groupId === 6 ? ' (Iran GW)' : ''}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">{node.protocol}</div>
                  </td>
                  <td className="py-3 px-4 min-w-[160px]">
                    <div className="flex items-center justify-between text-xs tabular-nums mb-1">
                      <span className="font-medium text-slate-700 dark:text-slate-200">
                        {node.loadPct}%
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {node.activeTunnels} / {node.maxTunnels}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          node.loadPct >= 80
                            ? 'bg-rose-500'
                            : node.loadPct >= 60
                              ? 'bg-amber-500'
                              : 'bg-emerald-500'
                        }`}
                        style={{ width: `${node.status === 'offline' ? 0 : node.loadPct}%` }}
                      />
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-emerald-600 dark:text-emerald-400 font-semibold">
                    {node.status === 'offline' ? '—' : `${node.pingMs} ms`}
                  </td>
                  <td className="py-3 px-4 text-xs font-semibold capitalize">
                    <span
                      className={
                        node.status === 'online'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : node.status === 'maintenance'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-rose-600 dark:text-rose-400'
                      }
                    >
                      {node.status}
                    </span>
                  </td>
                  <td className="py-3 pl-4 text-right whitespace-nowrap space-x-2">
                    <button
                      type="button"
                      disabled={!canWrite}
                      onClick={() => onCycleNodeStatus(node.id)}
                      className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-sky-300 hover:text-sky-600 disabled:opacity-40 transition-colors"
                    >
                      {node.status === 'online'
                        ? 'Maintenance'
                        : node.status === 'maintenance'
                          ? 'Take Offline'
                          : 'Bring Online'}
                    </button>
                    <button
                      type="button"
                      disabled={!canWrite}
                      aria-label={`Remove ${node.cityEn}`}
                      onClick={() => onDeleteNode(node.id)}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 hover:border-rose-300 disabled:opacity-40 transition-colors align-middle"
                    >
                      <Trash2 className="w-3.5 h-3.5" strokeWidth={1.8} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
