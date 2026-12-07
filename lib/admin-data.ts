import type { RawServerSample } from './normalizer';

export interface AdminUserRecord {
  id: string;
  email: string;
  status: 'active' | 'blocked';
  planKind: 'paid' | 'trial' | 'none';
  planLabel: string;
  daysLeft: number;
  devicesUsed: number;
  maxDevices: number;
  groups: number[];
  riskScore: number;
  dailyUsedMb?: number;
  createdAt: string;
}

export interface AdminOrderRecord {
  id: string;
  orderCode: string;
  email: string;
  planName: string;
  amountToman: number;
  amountRial: number;
  status: 'paid' | 'pending' | 'expired' | 'refunded';
  method: 'online' | 'card' | null;
  maskedCard: string | null;
  createdAt: string;
}

export interface AdminPlanRecord {
  id: string;
  code: string;
  nameFa: string;
  nameEn: string;
  durationDays: number;
  maxDevices: number;
  priceToman: number;
  groupIds: number[];
  isActive: boolean;
}

export interface TrialSettingsRecord {
  trialEnabled: boolean;
  trialDays: number;
  trialDailyMb: number;
  postTrialDailyMb: number;
  trialGroupIds: number[];
  showNoLogsClaim: boolean;
}

export const INITIAL_USERS: AdminUserRecord[] = [
  {
    id: 'usr-101',
    email: 'sara.moradi@gmail.com',
    status: 'active',
    planKind: 'paid',
    planLabel: 'Monthly Unlimited — 2 Users',
    daysLeft: 24,
    devicesUsed: 2,
    maxDevices: 2,
    groups: [1, 6, 7],
    riskScore: 0,
    dailyUsedMb: 1840,
    createdAt: '2026-11-08',
  },
  {
    id: 'usr-102',
    email: 'amir.hosseini@outlook.com',
    status: 'active',
    planKind: 'trial',
    planLabel: 'Free Trial (3d · 1 GB/day → 100 MB/day)',
    daysLeft: 2,
    devicesUsed: 1,
    maxDevices: 1,
    groups: [1, 6],
    riskScore: 15,
    dailyUsedMb: 420,
    createdAt: '2026-11-30',
  },
  {
    id: 'usr-103',
    email: 'niloofar.k@gmail.com',
    status: 'active',
    planKind: 'paid',
    planLabel: 'Monthly Unlimited — 1 User',
    daysLeft: 11,
    devicesUsed: 1,
    maxDevices: 1,
    groups: [1, 6, 7],
    riskScore: 0,
    dailyUsedMb: 960,
    createdAt: '2026-11-12',
  },
  {
    id: 'usr-104',
    email: 'reza.t@proton.me',
    status: 'blocked',
    planKind: 'none',
    planLabel: 'Suspended',
    daysLeft: 0,
    devicesUsed: 0,
    maxDevices: 1,
    groups: [],
    riskScore: 65,
    dailyUsedMb: 0,
    createdAt: '2026-11-01',
  },
];

export const INITIAL_ORDERS: AdminOrderRecord[] = [
  {
    id: 'ord-901',
    orderCode: 'PP-1764710400-A9F2C10B',
    email: 'sara.moradi@gmail.com',
    planName: 'Monthly Unlimited — 2 Users',
    amountToman: 320_000,
    amountRial: 3_200_000,
    status: 'paid',
    method: 'online',
    maskedCard: '603799******7893',
    createdAt: '2026-12-02 10:14',
  },
  {
    id: 'ord-902',
    orderCode: 'PP-1764708120-7C1D44E0',
    email: 'niloofar.k@gmail.com',
    planName: 'Monthly Unlimited — 1 User',
    amountToman: 195_000,
    amountRial: 1_950_000,
    status: 'paid',
    method: 'card',
    maskedCard: '621986******4102',
    createdAt: '2026-12-01 21:05',
  },
  {
    id: 'ord-903',
    orderCode: 'PP-1764702001-5B901E22',
    email: 'amir.hosseini@outlook.com',
    planName: 'Monthly Unlimited — 1 User',
    amountToman: 195_000,
    amountRial: 1_950_000,
    status: 'pending',
    method: null,
    maskedCard: null,
    createdAt: '2026-12-02 14:22',
  },
  {
    id: 'ord-904',
    orderCode: 'PP-1764681900-3E88A4F1',
    email: 'reza.t@proton.me',
    planName: 'Monthly Unlimited — 2 Users',
    amountToman: 320_000,
    amountRial: 3_200_000,
    status: 'expired',
    method: null,
    maskedCard: null,
    createdAt: '2026-11-30 16:40',
  },
];

export const INITIAL_PLANS: AdminPlanRecord[] = [
  {
    id: 'plan-1u',
    code: 'monthly_unlimited_1',
    nameFa: 'ماهانه نامحدود — ۱ کاربره',
    nameEn: 'Monthly Unlimited — 1 User',
    durationDays: 30,
    maxDevices: 1,
    priceToman: 195_000,
    groupIds: [1, 6, 7],
    isActive: true,
  },
  {
    id: 'plan-2u',
    code: 'monthly_unlimited_2',
    nameFa: 'ماهانه نامحدود — ۲ کاربره',
    nameEn: 'Monthly Unlimited — 2 Users',
    durationDays: 30,
    maxDevices: 2,
    priceToman: 320_000,
    groupIds: [1, 6, 7],
    isActive: true,
  },
];

export const INITIAL_TRIAL_SETTINGS: TrialSettingsRecord = {
  trialEnabled: true,
  trialDays: 3,
  trialDailyMb: 1024,
  postTrialDailyMb: 100,
  trialGroupIds: [1, 6],
  showNoLogsClaim: true,
};

export const SAMPLE_RAW_PROBE_SERVERS: RawServerSample[] = [
  {
    groupId: 1,
    protocol: 'vless',
    section: 'outbounds',
    rawTag: '🇳🇱🇮🇷 Amsterdam Crown echVPN',
  },
  {
    groupId: 1,
    protocol: 'vless',
    section: 'outbounds',
    rawTag: '🇩🇪🇮🇷 Frankfurt Hummus echVPN',
  },
  {
    groupId: 1,
    protocol: 'shadowsocks',
    section: 'outbounds',
    rawTag: '🇸🇪 Stockholm VIP echVPN',
  },
  {
    groupId: 6,
    protocol: 'vless',
    section: 'outbounds',
    rawTag: '🇮🇷 Tehran Hummus echVPN',
  },
  {
    groupId: 7,
    protocol: 'wireguard',
    section: 'endpoints',
    rawTag: '🇩🇪 Frankfurt Gaming Pro',
  },
  {
    groupId: 1,
    protocol: 'vless',
    section: 'outbounds',
    rawTag: '🇺🇸 New York Netflix Stream',
  },
];

export const API_ENDPOINTS_SPEC = [
  { method: 'POST', path: '/v1/attest/nonce', scope: 'Public', summary: 'Issue 5-minute single-use Play Integrity nonce' },
  { method: 'POST', path: '/v1/auth/google', scope: 'Public', summary: 'Verify Google ID token (iss, aud, exp, email_verified) + Play Integrity' },
  { method: 'POST', path: '/v1/auth/email/request', scope: 'Public', summary: 'Send hashed 6-digit OTP via SMTP; blocks disposable domains' },
  { method: 'POST', path: '/v1/auth/email/verify', scope: 'Public', summary: 'Verify 6-digit OTP (10m expiry, max 5 tries), issue JWT + refresh token' },
  { method: 'POST', path: '/v1/auth/refresh', scope: 'Public', summary: 'Rotate device-bound refresh token with family reuse detection' },
  { method: 'POST', path: '/v1/auth/logout', scope: 'User JWT', summary: 'Revoke current refresh token family' },
  { method: 'GET', path: '/v1/me', scope: 'User JWT', summary: 'Plan, remaining days/traffic, slots, SHOW_NO_LOGS_CLAIM flag' },
  { method: 'GET / DELETE', path: '/v1/devices', scope: 'User JWT', summary: 'List bound slots or remove device (24h slot re-bind cooldown)' },
  { method: 'GET', path: '/v1/servers', scope: 'User JWT', summary: 'ETag-cached normalized servers, categories, VLESS/SS/WG outbounds & endpoints' },
  { method: 'POST', path: '/v1/trial/claim', scope: 'User JWT', summary: 'Claim 3d / 1 GB daily trial (then 100 MB/day forever) on Groups 1 & 6 only' },
  { method: 'GET', path: '/v1/plans', scope: 'Public', summary: 'Active unlimited plans priced in Toman' },
  { method: 'POST / GET', path: '/v1/orders', scope: 'User JWT', summary: 'Create Tetra98 v1 payment (IRR) and poll server-verified status' },
  { method: 'GET / POST', path: '/v1/payments/callback', scope: 'Gateway', summary: 'Verify return via POST /payments/{token}/verify & HMAC-SHA256 webhooks' },
  { method: 'GET', path: '/v1/speedfile', scope: 'User JWT', summary: 'First-party streaming payload (1–10 MB) for in-app speed test' },
  { method: 'POST', path: '/v1/account/delete', scope: 'User JWT', summary: 'Delete upstream slot users, revoke sessions, purge PII' },
  { method: 'GET', path: '/v1/health', scope: 'Public', summary: 'Database connectivity and upstream circuit breaker state' },
];
