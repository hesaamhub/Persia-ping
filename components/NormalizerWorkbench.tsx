'use client';

import React, { useMemo, useState } from 'react';
import { Plus, Shield, Trash2 } from 'lucide-react';
import {
  type CategoryRuleItem,
  type RawServerSample,
  IRAN_FLAG,
  normalizeServerSamples,
} from '@/lib/normalizer';

interface NormalizerWorkbenchProps {
  rules: CategoryRuleItem[];
  onToggleRule: (id: string) => void;
  onAddRule: (rule: Omit<CategoryRuleItem, 'id'>) => void;
  onDeleteRule: (id: string) => void;
  samples: RawServerSample[];
  onAddSample: (sample: RawServerSample) => void;
  onRemoveSample: (index: number) => void;
}

export function NormalizerWorkbench({
  rules,
  onToggleRule,
  onAddRule,
  onDeleteRule,
  samples,
  onAddSample,
  onRemoveSample,
}: NormalizerWorkbenchProps) {
  const [audienceMode, setAudienceMode] = useState<'paid' | 'trial'>('paid');
  const [newTag, setNewTag] = useState('');
  const [newGroupId, setNewGroupId] = useState<number>(1);
  const [newProtocol, setNewProtocol] = useState<'vless' | 'shadowsocks' | 'wireguard'>('vless');

  const [ruleSlug, setRuleSlug] = useState('streaming');
  const [ruleNameFa, setRuleNameFa] = useState('استریم');
  const [ruleNameEn, setRuleNameEn] = useState('Streaming');
  const [ruleMatchType, setRuleMatchType] = useState<'group_id' | 'compound_flags' | 'regex'>('regex');
  const [ruleMatchValue, setRuleMatchValue] = useState('');
  const [ruleError, setRuleError] = useState<string | null>(null);

  const normalized = useMemo(() => {
    const allowedGroups = audienceMode === 'trial' ? [1, 6] : [1, 6, 7];
    return normalizeServerSamples(samples, rules, allowedGroups);
  }, [samples, rules, audienceMode]);

  const hasAnyIranFlag = useMemo(() => {
    const serialized = JSON.stringify(normalized);
    return serialized.includes(IRAN_FLAG);
  }, [normalized]);

  function handleAddSample(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = newTag.trim();
    if (!cleaned) return;
    onAddSample({
      groupId: newGroupId,
      protocol: newProtocol,
      section: newProtocol === 'wireguard' ? 'endpoints' : 'outbounds',
      rawTag: cleaned,
    });
    setNewTag('');
  }

  function handleAddRule(e: React.FormEvent) {
    e.preventDefault();
    setRuleError(null);
    if (!ruleSlug.trim() || !ruleMatchValue.trim()) {
      setRuleError('Provide both a category slug and a match value.');
      return;
    }
    if (ruleMatchType === 'regex') {
      try {
        new RegExp(ruleMatchValue, 'i');
      } catch {
        setRuleError('Invalid regular expression syntax.');
        return;
      }
    }
    onAddRule({
      categorySlug: ruleSlug.trim().toLowerCase(),
      nameFa: ruleNameFa.trim() || ruleSlug.trim(),
      nameEn: ruleNameEn.trim() || ruleSlug.trim(),
      subtitleFa: null,
      subtitleEn: null,
      matchType: ruleMatchType,
      matchValue: ruleMatchValue.trim(),
      priority: 75,
      sortOrder: 6,
      isActive: true,
    });
    setRuleMatchValue('');
  }

  return (
    <div className="space-y-8">
      {/* Category Rules Table */}
      <section className="bg-white dark:bg-[#0D1E3A] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              Category Mapping Rules
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Stored in PostgreSQL · Empty categories are automatically hidden from the mobile app
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-2.5 pr-4">Category</th>
                <th className="py-2.5 px-4">Match Type</th>
                <th className="py-2.5 px-4">Pattern / Group</th>
                <th className="py-2.5 px-4 text-right">Priority</th>
                <th className="py-2.5 px-4">State</th>
                <th className="py-2.5 pl-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {rules.map((rule) => (
                <tr key={rule.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="py-3 pr-4">
                    <div className="font-medium text-slate-900 dark:text-slate-100">
                      {rule.nameEn}{' '}
                      <span className="font-fa text-slate-500 dark:text-slate-400 font-normal">
                        · {rule.nameFa}
                      </span>
                    </div>
                    {rule.subtitleEn && (
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {rule.subtitleEn} · <span className="font-fa">{rule.subtitleFa}</span>
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-300">
                    {rule.matchType}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-700 dark:text-slate-200 max-w-xs truncate">
                    {rule.matchValue}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-600 dark:text-slate-300">
                    {rule.priority}
                  </td>
                  <td className="py-3 px-4 text-xs font-medium">
                    <span className={rule.isActive ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400'}>
                      {rule.isActive ? 'Active' : 'Paused'}
                    </span>
                  </td>
                  <td className="py-3 pl-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onToggleRule(rule.id)}
                      className="text-xs font-medium text-sky-700 dark:text-sky-400 hover:underline mr-3"
                    >
                      {rule.isActive ? 'Pause' : 'Enable'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteRule(rule.id)}
                      aria-label={`Delete rule ${rule.nameEn}`}
                      className="inline-flex items-center text-slate-400 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <form onSubmit={handleAddRule} className="mt-5 pt-5 border-t border-slate-200/80 dark:border-slate-800 grid grid-cols-1 md:grid-cols-6 gap-3">
          <input
            type="text"
            aria-label="Category slug"
            value={ruleSlug}
            onChange={(e) => setRuleSlug(e.target.value)}
            placeholder="slug (e.g. streaming)"
            className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 text-slate-900 dark:text-slate-100"
          />
          <input
            type="text"
            aria-label="English label"
            value={ruleNameEn}
            onChange={(e) => setRuleNameEn(e.target.value)}
            placeholder="English name"
            className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 text-slate-900 dark:text-slate-100"
          />
          <input
            type="text"
            aria-label="Persian label"
            value={ruleNameFa}
            onChange={(e) => setRuleNameFa(e.target.value)}
            placeholder="نام فارسی"
            className="px-3 py-2 text-xs font-fa rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 text-slate-900 dark:text-slate-100"
          />
          <select
            aria-label="Rule match type"
            value={ruleMatchType}
            onChange={(e) => setRuleMatchType(e.target.value as 'group_id' | 'compound_flags' | 'regex')}
            className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 text-slate-900 dark:text-slate-100"
          >
            <option value="regex">regex</option>
            <option value="group_id">group_id</option>
            <option value="compound_flags">compound_flags</option>
          </select>
          <input
            type="text"
            aria-label="Match value"
            value={ruleMatchValue}
            onChange={(e) => setRuleMatchValue(e.target.value)}
            placeholder="Regex or group ID"
            className="px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 text-slate-900 dark:text-slate-100"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Rule</span>
          </button>
        </form>
        {ruleError && <p className="text-xs text-red-600 dark:text-red-400 mt-2">{ruleError}</p>}
      </section>

      {/* Live Normalizer Preview */}
      <section className="bg-white dark:bg-[#0D1E3A] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              Live Server Normalizer Preview
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Strips upstream suffixes, removes the Iran flag everywhere, assigns stable IDs, and separates Trial vs Paid groups
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-xl">
            <button
              type="button"
              onClick={() => setAudienceMode('paid')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                audienceMode === 'paid'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Paid (Groups 1, 6, 7)
            </button>
            <button
              type="button"
              onClick={() => setAudienceMode('trial')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                audienceMode === 'trial'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Trial (Groups 1, 6 only)
            </button>
          </div>
        </div>

        {/* Add Raw Sample Form */}
        <form onSubmit={handleAddSample} className="grid grid-cols-1 md:grid-cols-12 gap-3 mb-6">
          <input
            type="text"
            aria-label="Raw upstream server tag"
            value={newTag}
            onChange={(e) => setNewTag(e.target.value)}
            placeholder="Test raw tag (e.g. NL Amsterdam Crown)"
            className="md:col-span-6 px-3.5 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 text-slate-900 dark:text-slate-100"
          />
          <select
            aria-label="Probe group"
            value={newGroupId}
            onChange={(e) => setNewGroupId(Number(e.target.value))}
            className="md:col-span-2 px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 text-slate-900 dark:text-slate-100"
          >
            <option value={1}>Group 1 (Global+)</option>
            <option value={6}>Group 6 (Iran Gateway)</option>
            <option value={7}>Group 7 (Gaming Pro)</option>
          </select>
          <select
            aria-label="Protocol"
            value={newProtocol}
            onChange={(e) => setNewProtocol(e.target.value as 'vless' | 'shadowsocks' | 'wireguard')}
            className="md:col-span-2 px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 text-slate-900 dark:text-slate-100"
          >
            <option value="vless">VLESS</option>
            <option value="shadowsocks">Shadowsocks</option>
            <option value="wireguard">WireGuard (endpoints)</option>
          </select>
          <button
            type="submit"
            className="md:col-span-2 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Test Tag</span>
          </button>
        </form>

        {/* Visible Categories Summary */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 mb-4 border-b border-slate-200/80 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-semibold text-slate-900 dark:text-white">Visible Categories:</span>
            {normalized.categories.map((cat, idx) => (
              <span key={cat.slug} className="tabular-nums">
                {idx > 0 && <span className="mr-3 text-slate-300 dark:text-slate-600">·</span>}
                <span>
                  {cat.nameEn} (<span className="font-fa">{cat.nameFa}</span>) {cat.count}
                </span>
              </span>
            ))}
          </div>
          <span className={hasAnyIranFlag ? 'text-red-600 font-semibold' : 'text-emerald-700 dark:text-emerald-400 font-medium'}>
            {hasAnyIranFlag ? 'Warning: Iran flag detected' : 'Verified: Zero Iran flag emitted'}
          </span>
        </div>

        {/* Normalized Output Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-2.5 pr-4">App Display Label</th>
                <th className="py-2.5 px-4">Categories</th>
                <th className="py-2.5 px-4">sing-box Section</th>
                <th className="py-2.5 px-4">Stable Opaque ID</th>
                <th className="py-2.5 pl-4 text-right">Raw Input</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {normalized.servers.map((srv, idx) => (
                <tr key={srv.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="py-3 pr-4">
                    <div className="flex items-center gap-2.5">
                      {srv.iconType === 'shield' ? (
                        <span
                          aria-label="Neutral shield icon"
                          className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-sky-100 dark:bg-sky-900/60 text-sky-700 dark:text-sky-300 shrink-0"
                        >
                          <Shield className="w-3.5 h-3.5" />
                        </span>
                      ) : (
                        <span className="text-base leading-none w-6 text-center shrink-0">
                          {srv.flag}
                        </span>
                      )}
                      <div>
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {srv.labelEn}{' '}
                          <span className="font-fa text-slate-500 dark:text-slate-400 font-normal">
                            · {srv.labelFa}
                          </span>
                        </div>
                        {srv.subtitleEn && (
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {srv.subtitleEn} · <span className="font-fa">{srv.subtitleFa}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                    {srv.categories.join(' · ')}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-300">
                    {srv.section}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                    {srv.id}
                  </td>
                  <td className="py-3 pl-4 text-right">
                    <button
                      type="button"
                      onClick={() => onRemoveSample(idx)}
                      className="text-xs text-slate-400 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                    >
                      Remove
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
