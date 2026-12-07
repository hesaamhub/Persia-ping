import type { ServerNode } from './preview-servers';
import { toPersianDigits } from './paywall-plans';

export type SubscriptionTier = 'trial' | 'free_forever' | 'unlimited';
export type ServerSortMode = 'popular' | 'ping' | 'alpha';

export interface DailyAllowancePolicy {
  trialEnabled: boolean;
  /** Number of days the automatic high-allowance trial lasts (user spec: 3 days). */
  trialDays: number;
  /** Daily allowance during the trial window in MB (user spec: 1024 MB = 1 GB/day). */
  trialDailyMb: number;
  /** Ongoing daily allowance after the trial ends in MB (user spec: 100 MB/day forever). */
  postTrialDailyMb: number;
  trialGroupIds: number[];
  showNoLogsClaim: boolean;
}

export const DEFAULT_DAILY_ALLOWANCE_POLICY: DailyAllowancePolicy = {
  trialEnabled: true,
  trialDays: 3,
  trialDailyMb: 1024,
  postTrialDailyMb: 100,
  trialGroupIds: [1, 6],
  showNoLogsClaim: true,
};

export interface AllowanceSnapshot {
  tier: SubscriptionTier;
  isUnlimited: boolean;
  isTrialPhase: boolean;
  isPostTrialFree: boolean;
  trialDayNumber: number;
  trialTotalDays: number;
  dailyLimitMb: number;
  usedMb: number;
  remainingMb: number;
  usageRatio: number; // 0..1
  isExhausted: boolean;
  isLowRemaining: boolean;
  resetCountdown: string;
}

export function sanitizeAllowancePolicy(
  input: Partial<DailyAllowancePolicy>
): DailyAllowancePolicy {
  const trialDays = Math.min(30, Math.max(1, Math.round(Number(input.trialDays ?? 3) || 3)));
  const trialDailyMb = Math.min(
    20480,
    Math.max(100, Math.round(Number(input.trialDailyMb ?? 1024) || 1024))
  );
  const postTrialDailyMb = Math.min(
    2048,
    Math.max(0, Math.round(Number(input.postTrialDailyMb ?? 100) || 100))
  );
  const rawGroups = Array.isArray(input.trialGroupIds) ? input.trialGroupIds : [1, 6];
  const trialGroupIds = Array.from(
    new Set(rawGroups.filter((g) => g === 1 || g === 6))
  ).sort((a, b) => a - b);

  return {
    trialEnabled: input.trialEnabled ?? true,
    trialDays,
    trialDailyMb,
    postTrialDailyMb,
    trialGroupIds: trialGroupIds.length > 0 ? trialGroupIds : [1, 6],
    showNoLogsClaim: input.showNoLogsClaim ?? true,
  };
}

export function formatDataVolume(mb: number, isFa: boolean): string {
  const safeMb = Math.max(0, mb);
  if (safeMb >= 1024) {
    const gb = safeMb / 1024;
    const formatted = Number.isInteger(gb) ? String(gb) : gb.toFixed(2).replace(/\.?0+$/, '');
    return isFa ? `${toPersianDigits(formatted)} گیگابایت` : `${formatted} GB`;
  }
  const rounded = Math.round(safeMb);
  return isFa ? `${toPersianDigits(rounded)} مگابایت` : `${rounded} MB`;
}

export function formatDataVolumeCompact(mb: number): string {
  const safeMb = Math.max(0, mb);
  if (safeMb >= 1024) {
    const gb = safeMb / 1024;
    const formatted = Number.isInteger(gb) ? String(gb) : gb.toFixed(1).replace(/\.0$/, '');
    return `${formatted} GB`;
  }
  return `${Math.round(safeMb)} MB`;
}

export function formatResetCountdown(secondsRemaining: number): string {
  const clamped = Math.max(0, Math.floor(secondsRemaining));
  const h = Math.floor(clamped / 3600)
    .toString()
    .padStart(2, '0');
  const m = Math.floor((clamped % 3600) / 60)
    .toString()
    .padStart(2, '0');
  const s = (clamped % 60).toString().padStart(2, '0');
  return `${h}:${m}:${s}`;
}

export function computeAllowanceSnapshot(params: {
  policy: DailyAllowancePolicy;
  tier: SubscriptionTier;
  trialDayNumber?: number;
  usedMb: number;
  secondsUntilReset: number;
}): AllowanceSnapshot {
  const { policy, tier, usedMb, secondsUntilReset } = params;
  const trialTotalDays = Math.max(1, policy.trialDays);
  const requestedDay = Math.max(1, Math.round(params.trialDayNumber ?? 1));

  if (tier === 'unlimited') {
    return {
      tier: 'unlimited',
      isUnlimited: true,
      isTrialPhase: false,
      isPostTrialFree: false,
      trialDayNumber: 0,
      trialTotalDays,
      dailyLimitMb: Infinity,
      usedMb: Math.max(0, usedMb),
      remainingMb: Infinity,
      usageRatio: 0,
      isExhausted: false,
      isLowRemaining: false,
      resetCountdown: formatResetCountdown(secondsUntilReset),
    };
  }

  // If the account is in trial tier and within trialDays, use trialDailyMb (default 1024 MB = 1 GB).
  // Once past trialDays or explicitly in free_forever tier, fall back to postTrialDailyMb (default 100 MB).
  const isTrialPhase = tier === 'trial' && requestedDay <= trialTotalDays;
  const dailyLimitMb = isTrialPhase ? policy.trialDailyMb : policy.postTrialDailyMb;
  const clampedUsed = Math.max(0, Math.min(usedMb, dailyLimitMb));
  const remainingMb = Math.max(0, dailyLimitMb - clampedUsed);
  const usageRatio = dailyLimitMb > 0 ? Math.min(1, clampedUsed / dailyLimitMb) : 1;
  const isExhausted = dailyLimitMb <= 0 || remainingMb <= 0;
  const isLowRemaining = !isExhausted && usageRatio >= 0.8;

  return {
    tier: isTrialPhase ? 'trial' : 'free_forever',
    isUnlimited: false,
    isTrialPhase,
    isPostTrialFree: !isTrialPhase,
    trialDayNumber: isTrialPhase ? requestedDay : trialTotalDays,
    trialTotalDays,
    dailyLimitMb,
    usedMb: clampedUsed,
    remainingMb,
    usageRatio,
    isExhausted,
    isLowRemaining,
    resetCountdown: formatResetCountdown(secondsUntilReset),
  };
}

/**
 * Deterministic popularity weight for VPN nodes (Germany, Sweden, Netherlands, Turkey, UK, France, US...).
 */
const POPULAR_COUNTRY_RANK: Record<string, number> = {
  DE: 1,
  NL: 2,
  SE: 3,
  TR: 4,
  GB: 5,
  FR: 6,
  FI: 7,
  CH: 8,
  US: 9,
  AT: 10,
  CA: 11,
  SG: 12,
  IR: 13,
};

export function getCountryPopularityRank(code: string): number {
  return POPULAR_COUNTRY_RANK[code.toUpperCase()] ?? 99;
}

export function filterAndSortServers(
  nodes: ServerNode[],
  query: string,
  sortMode: ServerSortMode,
  isFa = true
): ServerNode[] {
  const q = query.trim().toLowerCase();
  const filtered = q
    ? nodes.filter(
        (n) =>
          n.countryFa.toLowerCase().includes(q) ||
          n.countryEn.toLowerCase().includes(q) ||
          n.cityFa.toLowerCase().includes(q) ||
          n.cityEn.toLowerCase().includes(q) ||
          n.countryCode.toLowerCase().includes(q)
      )
    : [...nodes];

  return filtered.sort((a, b) => {
    if (sortMode === 'ping') {
      return a.pingMs - b.pingMs || a.id.localeCompare(b.id);
    }
    if (sortMode === 'alpha') {
      const nameA = isFa ? `${a.countryFa} ${a.cityFa}` : `${a.countryEn} ${a.cityEn}`;
      const nameB = isFa ? `${b.countryFa} ${b.cityFa}` : `${b.countryEn} ${b.cityEn}`;
      return nameA.localeCompare(nameB, isFa ? 'fa' : 'en');
    }
    // Default: 'popular'
    const rankDiff =
      getCountryPopularityRank(a.countryCode) - getCountryPopularityRank(b.countryCode);
    if (rankDiff !== 0) return rankDiff;
    return a.pingMs - b.pingMs;
  });
}

export interface SessionTelemetry {
  protocol: string;
  downloadMbps: number;
  uploadMbps: number;
  sessionDataMb: number;
}

/**
 * Deterministic realistic connection telemetry derived from elapsed seconds & server ping
 * (zero Math.random() flicker, stable for testing & smooth UI updates).
 */
export function computeSessionTelemetry(elapsedSec: number, pingMs: number): SessionTelemetry {
  if (elapsedSec <= 0) {
    return {
      protocol: 'VLESS · Reality',
      downloadMbps: 0,
      uploadMbps: 0,
      sessionDataMb: 0,
    };
  }
  const baseDown = Math.max(28, 165 - pingMs * 0.72);
  const wave = Math.sin(elapsedSec * 0.7) * 6.4 + Math.cos(elapsedSec * 0.35) * 3.1;
  const downloadMbps = Number(Math.max(12, baseDown + wave).toFixed(1));
  const uploadMbps = Number(Math.max(6, downloadMbps * 0.36).toFixed(1));
  // Realistic incremental session data usage (~0.42 MB/sec average while active)
  const sessionDataMb = Number((elapsedSec * 0.42).toFixed(1));
  return {
    protocol: pingMs <= 45 ? 'VLESS · Reality' : 'Hysteria2 · QUIC',
    downloadMbps,
    uploadMbps,
    sessionDataMb,
  };
}
