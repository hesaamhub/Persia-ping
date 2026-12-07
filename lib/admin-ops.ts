import type {
  AdminOrderRecord,
  AdminPlanRecord,
  AdminUserRecord,
  TrialSettingsRecord,
} from './admin-data';
import { normalizeTelegramSupportUrl } from './world-map-math';

export type AdminRole = 'super_admin' | 'operations' | 'finance' | 'support';

export type AdminPermission =
  | 'users:read'
  | 'users:write'
  | 'users:delete'
  | 'orders:read'
  | 'orders:verify'
  | 'orders:refund'
  | 'plans:write'
  | 'servers:write'
  | 'promos:write'
  | 'broadcast:write'
  | 'security:write'
  | 'admins:manage'
  | 'export:csv';

export const ROLE_LABELS: Record<AdminRole, { label: string; description: string }> = {
  super_admin: {
    label: 'Super Admin',
    description: 'Full unrestricted access including team RBAC, security policies, billing & server fleet',
  },
  operations: {
    label: 'Operations',
    description: 'Manage server nodes, category rules, remote config, announcements & user access',
  },
  finance: {
    label: 'Finance',
    description: 'Verify or refund Tetra98 orders, manage subscription pricing, promos & CSV exports',
  },
  support: {
    label: 'Support',
    description: 'Inspect users, extend trial/paid days, reset daily quotas & revoke bound devices',
  },
};

export const ROLE_PERMISSIONS: Record<AdminRole, AdminPermission[]> = {
  super_admin: [
    'users:read',
    'users:write',
    'users:delete',
    'orders:read',
    'orders:verify',
    'orders:refund',
    'plans:write',
    'servers:write',
    'promos:write',
    'broadcast:write',
    'security:write',
    'admins:manage',
    'export:csv',
  ],
  operations: [
    'users:read',
    'users:write',
    'orders:read',
    'servers:write',
    'broadcast:write',
    'security:write',
    'export:csv',
  ],
  finance: [
    'users:read',
    'orders:read',
    'orders:verify',
    'orders:refund',
    'plans:write',
    'promos:write',
    'export:csv',
  ],
  support: ['users:read', 'users:write', 'orders:read'],
};

export function canPerform(role: AdminRole, permission: AdminPermission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export interface AdminOperator {
  id: string;
  username: string;
  email: string;
  role: AdminRole;
  totpEnabled: boolean;
  status: 'active' | 'revoked';
  lastLogin: string;
}

export interface ServerFleetNode {
  id: string;
  countryCode: string;
  countryEn: string;
  cityEn: string;
  groupId: 1 | 6 | 7;
  protocol: 'VLESS Reality' | 'WireGuard' | 'Shadowsocks';
  host: string;
  pingMs: number;
  loadPct: number;
  activeTunnels: number;
  maxTunnels: number;
  status: 'online' | 'maintenance' | 'offline';
}

export interface PromoCodeRecord {
  id: string;
  code: string;
  kind: 'percent' | 'bonus_days';
  value: number;
  maxUses: number;
  usedCount: number;
  expiresAt: string;
  isActive: boolean;
}

export interface AppRemoteConfig {
  minAndroidVersion: string;
  latestAndroidVersion: string;
  forceUpdate: boolean;
  maintenanceMode: boolean;
  maintenanceMessageFa: string;
  maintenanceMessageEn: string;
  announcementEnabled: boolean;
  announcementSeverity: 'info' | 'promo' | 'warning';
  announcementFa: string;
  announcementEn: string;
  gatewayMode: 'live' | 'sandbox';
  gatewayWebhookVerified: boolean;
}

export interface SecurityPolicyConfig {
  playIntegrityEnforced: boolean;
  blockDisposableEmails: boolean;
  slotRebindCooldownHours: number;
  maxOtpAttemptsPerHour: number;
  autoBlockRiskThreshold: number;
  enforceAdminTotp2fa: boolean;
  smtpConfigured: boolean;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  role: AdminRole;
  action: string;
  target: string;
  category: 'users' | 'orders' | 'plans' | 'servers' | 'growth' | 'security';
}

export interface DashboardMetrics {
  totalPaidRevenueToman: number;
  totalPaidRevenueRial: number;
  activeUsers: number;
  paidUsers: number;
  trialUsers: number;
  blockedUsers: number;
  pendingOrders: number;
  paidOrders: number;
  onlineNodes: number;
  totalNodes: number;
  avgFleetLoadPct: number;
  totalActiveTunnels: number;
  activePromos: number;
  conversionRatePct: number;
}

export interface LaunchCheckItem {
  id: string;
  label: string;
  detail: string;
  passed: boolean;
  targetTab: 'users' | 'orders' | 'plans' | 'servers' | 'growth' | 'security' | 'rules' | 'api';
}

export const INITIAL_ADMIN_OPERATORS: AdminOperator[] = [
  {
    id: 'adm-1',
    username: 'admin',
    email: 'founder@persiaping.app',
    role: 'super_admin',
    totpEnabled: true,
    status: 'active',
    lastLogin: '2026-12-06 13:45',
  },
  {
    id: 'adm-2',
    username: 'ops_reza',
    email: 'ops@persiaping.app',
    role: 'operations',
    totpEnabled: true,
    status: 'active',
    lastLogin: '2026-12-06 11:20',
  },
  {
    id: 'adm-3',
    username: 'finance_sara',
    email: 'billing@persiaping.app',
    role: 'finance',
    totpEnabled: true,
    status: 'active',
    lastLogin: '2026-12-05 18:10',
  },
  {
    id: 'adm-4',
    username: 'support_ali',
    email: 'support@persiaping.app',
    role: 'support',
    totpEnabled: true,
    status: 'active',
    lastLogin: '2026-12-06 09:05',
  },
];

export const INITIAL_SERVER_FLEET: ServerFleetNode[] = [
  {
    id: 'node-de-fra-1',
    countryCode: 'DE',
    countryEn: 'Germany',
    cityEn: 'Frankfurt #1',
    groupId: 1,
    protocol: 'VLESS Reality',
    host: 'de-fra-01.edge.persiaping.net',
    pingMs: 28,
    loadPct: 42,
    activeTunnels: 418,
    maxTunnels: 1000,
    status: 'online',
  },
  {
    id: 'node-se-sto-1',
    countryCode: 'SE',
    countryEn: 'Sweden',
    cityEn: 'Stockholm',
    groupId: 1,
    protocol: 'VLESS Reality',
    host: 'se-sto-01.edge.persiaping.net',
    pingMs: 36,
    loadPct: 31,
    activeTunnels: 248,
    maxTunnels: 800,
    status: 'online',
  },
  {
    id: 'node-nl-ams-1',
    countryCode: 'NL',
    countryEn: 'Netherlands',
    cityEn: 'Amsterdam',
    groupId: 1,
    protocol: 'VLESS Reality',
    host: 'nl-ams-01.edge.persiaping.net',
    pingMs: 34,
    loadPct: 54,
    activeTunnels: 540,
    maxTunnels: 1000,
    status: 'online',
  },
  {
    id: 'node-tr-ist-1',
    countryCode: 'TR',
    countryEn: 'Turkey',
    cityEn: 'Istanbul',
    groupId: 1,
    protocol: 'Shadowsocks',
    host: 'tr-ist-01.edge.persiaping.net',
    pingMs: 32,
    loadPct: 48,
    activeTunnels: 288,
    maxTunnels: 600,
    status: 'online',
  },
  {
    id: 'node-ir-gw-1',
    countryCode: 'IR',
    countryEn: 'Iran Gateway',
    cityEn: 'Tehran Secure',
    groupId: 6,
    protocol: 'VLESS Reality',
    host: 'ir-gw-01.edge.persiaping.net',
    pingMs: 24,
    loadPct: 26,
    activeTunnels: 130,
    maxTunnels: 500,
    status: 'online',
  },
  {
    id: 'node-de-game-1',
    countryCode: 'DE',
    countryEn: 'Germany',
    cityEn: 'Frankfurt Gaming',
    groupId: 7,
    protocol: 'WireGuard',
    host: 'de-game-01.edge.persiaping.net',
    pingMs: 26,
    loadPct: 37,
    activeTunnels: 185,
    maxTunnels: 500,
    status: 'online',
  },
  {
    id: 'node-ch-zrh-1',
    countryCode: 'CH',
    countryEn: 'Switzerland',
    cityEn: 'Zurich',
    groupId: 7,
    protocol: 'WireGuard',
    host: 'ch-zrh-01.edge.persiaping.net',
    pingMs: 38,
    loadPct: 19,
    activeTunnels: 95,
    maxTunnels: 500,
    status: 'maintenance',
  },
];

export const INITIAL_PROMO_CODES: PromoCodeRecord[] = [
  {
    id: 'prm-1',
    code: 'LAUNCH30',
    kind: 'percent',
    value: 30,
    maxUses: 500,
    usedCount: 84,
    expiresAt: '2027-01-15',
    isActive: true,
  },
  {
    id: 'prm-2',
    code: 'WELCOME7D',
    kind: 'bonus_days',
    value: 7,
    maxUses: 1000,
    usedCount: 215,
    expiresAt: '2027-02-01',
    isActive: true,
  },
  {
    id: 'prm-3',
    code: 'BETA50',
    kind: 'percent',
    value: 50,
    maxUses: 100,
    usedCount: 100,
    expiresAt: '2026-12-01',
    isActive: false,
  },
];

export const INITIAL_REMOTE_CONFIG: AppRemoteConfig = {
  minAndroidVersion: '1.0.0',
  latestAndroidVersion: '1.0.0',
  forceUpdate: false,
  maintenanceMode: false,
  maintenanceMessageFa: 'در حال ارتقای زیرساخت سرورها هستیم؛ چند دقیقه دیگر دوباره تلاش کنید.',
  maintenanceMessageEn: 'Scheduled server maintenance in progress. Please check back in a few minutes.',
  announcementEnabled: true,
  announcementSeverity: 'promo',
  announcementFa: 'کد تخفیف LAUNCH30 برای ۳۰٪ تخفیف اولین اشتراک نامحدود فعال است.',
  announcementEn: 'Use code LAUNCH30 for 30% off your first Unlimited plan.',
  gatewayMode: 'live',
  gatewayWebhookVerified: true,
};

export const INITIAL_SECURITY_POLICY: SecurityPolicyConfig = {
  playIntegrityEnforced: true,
  blockDisposableEmails: true,
  slotRebindCooldownHours: 24,
  maxOtpAttemptsPerHour: 5,
  autoBlockRiskThreshold: 70,
  enforceAdminTotp2fa: true,
  smtpConfigured: true,
};

export const INITIAL_AUDIT_LOGS: AuditLogEntry[] = [
  {
    id: 'aud-1',
    timestamp: '2026-12-06 13:42',
    actor: 'admin',
    role: 'super_admin',
    action: 'Updated Trial Policy (3d · 1024 MB → 100 MB)',
    target: 'trial_settings',
    category: 'plans',
  },
  {
    id: 'aud-2',
    timestamp: '2026-12-06 12:15',
    actor: 'ops_reza',
    role: 'operations',
    action: 'Placed node into maintenance mode',
    target: 'ch-zrh-01.edge.persiaping.net',
    category: 'servers',
  },
  {
    id: 'aud-3',
    timestamp: '2026-12-06 10:08',
    actor: 'finance_sara',
    role: 'finance',
    action: 'Verified Tetra98 settlement PP-1764710400-A9F2C10B',
    target: 'sara.moradi@gmail.com',
    category: 'orders',
  },
  {
    id: 'aud-4',
    timestamp: '2026-12-05 22:31',
    actor: 'admin',
    role: 'super_admin',
    action: 'Enabled Play Integrity hardware attestation',
    target: 'security_policy',
    category: 'security',
  },
];

export function computeDashboardMetrics(
  users: AdminUserRecord[],
  orders: AdminOrderRecord[],
  fleet: ServerFleetNode[],
  promos: PromoCodeRecord[]
): DashboardMetrics {
  const paidOrdersList = orders.filter((o) => o.status === 'paid');
  const totalPaidRevenueToman = paidOrdersList.reduce((acc, o) => acc + o.amountToman, 0);
  const totalPaidRevenueRial = paidOrdersList.reduce((acc, o) => acc + o.amountRial, 0);
  const activeUsers = users.filter((u) => u.status === 'active').length;
  const paidUsers = users.filter((u) => u.status === 'active' && u.planKind === 'paid').length;
  const trialUsers = users.filter((u) => u.status === 'active' && u.planKind === 'trial').length;
  const blockedUsers = users.filter((u) => u.status === 'blocked').length;
  const pendingOrders = orders.filter((o) => o.status === 'pending').length;

  const onlineList = fleet.filter((n) => n.status === 'online');
  const avgFleetLoadPct =
    onlineList.length > 0
      ? Math.round(onlineList.reduce((acc, n) => acc + n.loadPct, 0) / onlineList.length)
      : 0;
  const totalActiveTunnels = onlineList.reduce((acc, n) => acc + n.activeTunnels, 0);
  const activePromos = promos.filter((p) => p.isActive).length;
  const conversionRatePct =
    activeUsers > 0 ? Math.round((paidUsers / activeUsers) * 100) : 0;

  return {
    totalPaidRevenueToman,
    totalPaidRevenueRial,
    activeUsers,
    paidUsers,
    trialUsers,
    blockedUsers,
    pendingOrders,
    paidOrders: paidOrdersList.length,
    onlineNodes: onlineList.length,
    totalNodes: fleet.length,
    avgFleetLoadPct,
    totalActiveTunnels,
    activePromos,
    conversionRatePct,
  };
}

export function validatePromoDraft(
  draft: { code: string; kind: 'percent' | 'bonus_days'; value: number; maxUses: number; expiresAt: string },
  existingCodes: string[]
): { valid: boolean; error?: string; normalizedCode?: string } {
  const normalized = draft.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (normalized.length < 3 || normalized.length > 20) {
    return { valid: false, error: 'Promo code must be 3–20 letters or numbers.' };
  }
  if (existingCodes.some((c) => c.toUpperCase() === normalized)) {
    return { valid: false, error: `Promo code "${normalized}" already exists.` };
  }
  if (draft.kind === 'percent' && (draft.value < 5 || draft.value > 90)) {
    return { valid: false, error: 'Percentage discount must be between 5% and 90%.' };
  }
  if (draft.kind === 'bonus_days' && (draft.value < 1 || draft.value > 90)) {
    return { valid: false, error: 'Bonus days must be between 1 and 90 days.' };
  }
  if (!Number.isFinite(draft.maxUses) || draft.maxUses < 1) {
    return { valid: false, error: 'Maximum redemptions must be at least 1.' };
  }
  if (!draft.expiresAt.trim()) {
    return { valid: false, error: 'Choose an expiration date.' };
  }
  return { valid: true, normalizedCode: normalized };
}

export function computeDiscountedPrice(priceToman: number, promo: PromoCodeRecord): number {
  if (!promo.isActive || promo.kind !== 'percent') return priceToman;
  const discounted = Math.round(priceToman * (1 - promo.value / 100));
  return Math.max(1000, discounted);
}

export function evaluateLaunchReadiness(input: {
  supportUrl: string;
  trialPolicy: TrialSettingsRecord;
  plans: AdminPlanRecord[];
  fleet: ServerFleetNode[];
  security: SecurityPolicyConfig;
  remoteConfig: AppRemoteConfig;
  operators: AdminOperator[];
}): { score: number; total: number; checks: LaunchCheckItem[] } {
  const supportCheck = normalizeTelegramSupportUrl(input.supportUrl);
  const hasGroup1 = input.fleet.some((n) => n.groupId === 1 && n.status === 'online');
  const hasGroup6 = input.fleet.some((n) => n.groupId === 6 && n.status === 'online');
  const hasGroup7 = input.fleet.some((n) => n.groupId === 7 && n.status === 'online');
  const activePlansCount = input.plans.filter((p) => p.isActive && p.priceToman >= 1000).length;
  const activeSuperAdmins = input.operators.filter(
    (a) => a.role === 'super_admin' && a.status === 'active' && a.totpEnabled
  ).length;

  const checks: LaunchCheckItem[] = [
    {
      id: 'chk-gateway',
      label: 'Tetra98 Payment Gateway Live & HMAC Verified',
      detail:
        input.remoteConfig.gatewayMode === 'live' && input.remoteConfig.gatewayWebhookVerified
          ? 'Live settlement mode with HMAC-SHA256 verification active'
          : 'Switch gateway to Live mode and verify webhook secret',
      passed:
        input.remoteConfig.gatewayMode === 'live' && input.remoteConfig.gatewayWebhookVerified,
      targetTab: 'plans',
    },
    {
      id: 'chk-plans',
      label: 'Active Paid Unlimited Plans Configured',
      detail: `${activePlansCount} active plan${activePlansCount === 1 ? '' : 's'} ready in Toman`,
      passed: activePlansCount >= 1,
      targetTab: 'plans',
    },
    {
      id: 'chk-trial',
      label: 'Free Trial Policy Safe (No Gaming Group 7 Leak)',
      detail: `${input.trialPolicy.trialDays}d · ${input.trialPolicy.trialDailyMb} MB/day → ${input.trialPolicy.postTrialDailyMb} MB/day forever`,
      passed:
        input.trialPolicy.trialDays >= 1 &&
        !input.trialPolicy.trialGroupIds.includes(7) &&
        input.trialPolicy.trialGroupIds.includes(1),
      targetTab: 'plans',
    },
    {
      id: 'chk-fleet',
      label: 'All Upstream Server Groups Online (1, 6 & 7)',
      detail:
        hasGroup1 && hasGroup6 && hasGroup7
          ? 'Standard, Iran Gateway, and Gaming nodes online'
          : 'Ensure at least 1 online node exists in Groups 1, 6, and 7',
      passed: hasGroup1 && hasGroup6 && hasGroup7,
      targetTab: 'servers',
    },
    {
      id: 'chk-support',
      label: 'Telegram Support Destination Validated',
      detail: supportCheck.valid ? supportCheck.url ?? input.supportUrl : 'Fix Telegram support URL',
      passed: supportCheck.valid,
      targetTab: 'plans',
    },
    {
      id: 'chk-integrity',
      label: 'Play Integrity & Disposable Email Blocker Active',
      detail:
        input.security.playIntegrityEnforced && input.security.blockDisposableEmails
          ? 'Android Play Integrity + disposable domain filter enabled'
          : 'Enable anti-abuse protections before public launch',
      passed: input.security.playIntegrityEnforced && input.security.blockDisposableEmails,
      targetTab: 'security',
    },
    {
      id: 'chk-2fa',
      label: 'Super Admin TOTP 2FA Enforced',
      detail: `${activeSuperAdmins} verified Super Admin operator${activeSuperAdmins === 1 ? '' : 's'} with TOTP 2FA`,
      passed: input.security.enforceAdminTotp2fa && activeSuperAdmins >= 1,
      targetTab: 'security',
    },
    {
      id: 'chk-maintenance',
      label: 'Production Traffic Open (Maintenance Off)',
      detail: input.remoteConfig.maintenanceMode
        ? 'Maintenance banner is currently blocking app sessions'
        : `Android v${input.remoteConfig.latestAndroidVersion} accepting live users`,
      passed: !input.remoteConfig.maintenanceMode,
      targetTab: 'growth',
    },
  ];

  const score = checks.filter((c) => c.passed).length;
  return { score, total: checks.length, checks };
}

export function formatCsvCell(value: string | number | boolean | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function serializeOrdersCsv(orders: AdminOrderRecord[]): string {
  const header = ['OrderCode', 'Email', 'Plan', 'AmountToman', 'AmountRial', 'Status', 'Method', 'CreatedAt'];
  const rows = orders.map((o) =>
    [
      o.orderCode,
      o.email,
      o.planName,
      o.amountToman,
      o.amountRial,
      o.status,
      o.method ?? '',
      o.createdAt,
    ]
      .map(formatCsvCell)
      .join(',')
  );
  return [header.join(','), ...rows].join('\n');
}

export function serializeUsersCsv(users: AdminUserRecord[]): string {
  const header = ['ID', 'Email', 'Status', 'Plan', 'DaysLeft', 'Devices', 'Groups', 'RiskScore', 'Joined'];
  const rows = users.map((u) =>
    [
      u.id,
      u.email,
      u.status,
      u.planLabel,
      u.daysLeft,
      `${u.devicesUsed}/${u.maxDevices}`,
      u.groups.join(';'),
      u.riskScore,
      u.createdAt,
    ]
      .map(formatCsvCell)
      .join(',')
  );
  return [header.join(','), ...rows].join('\n');
}
