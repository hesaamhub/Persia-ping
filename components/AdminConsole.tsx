'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  Globe,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Moon,
  Plus,
  RotateCcw,
  Search,
  Send,
  Server,
  ShieldCheck,
  Sliders,
  Sun,
  Terminal,
  Trash2,
  UserCog,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  DEFAULT_TELEGRAM_SUPPORT_URL,
  normalizeTelegramSupportUrl,
} from '@/lib/world-map-math';
import {
  API_ENDPOINTS_SPEC,
  INITIAL_ORDERS,
  INITIAL_PLANS,
  INITIAL_TRIAL_SETTINGS,
  INITIAL_USERS,
  SAMPLE_RAW_PROBE_SERVERS,
  type AdminOrderRecord,
  type AdminPlanRecord,
  type AdminUserRecord,
  type TrialSettingsRecord,
} from '@/lib/admin-data';
import {
  canPerform,
  computeDashboardMetrics,
  evaluateLaunchReadiness,
  INITIAL_ADMIN_OPERATORS,
  INITIAL_AUDIT_LOGS,
  INITIAL_PROMO_CODES,
  INITIAL_REMOTE_CONFIG,
  INITIAL_SECURITY_POLICY,
  INITIAL_SERVER_FLEET,
  ROLE_LABELS,
  serializeOrdersCsv,
  serializeUsersCsv,
  type AdminOperator,
  type AdminRole,
  type AppRemoteConfig,
  type AuditLogEntry,
  type PromoCodeRecord,
  type SecurityPolicyConfig,
  type ServerFleetNode,
} from '@/lib/admin-ops';
import {
  DEFAULT_CATEGORY_RULES,
  type CategoryRuleItem,
  type RawServerSample,
} from '@/lib/normalizer';
import { AdminLoginGate } from './AdminLoginGate';
import { NormalizerWorkbench } from './NormalizerWorkbench';
import { PersiaLogoMark } from './PersiaCanvasVisuals';
import { AdminOverviewSection } from './admin/AdminOverviewSection';
import { AdminServersSection } from './admin/AdminServersSection';
import { AdminGrowthSection } from './admin/AdminGrowthSection';
import { AdminSecuritySection } from './admin/AdminSecuritySection';

type AdminTab =
  | 'overview'
  | 'users'
  | 'orders'
  | 'plans'
  | 'servers'
  | 'growth'
  | 'rules'
  | 'security'
  | 'api';

const NAV_ITEMS: {
  id: AdminTab;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}[] = [
  { id: 'overview', label: 'Overview & Launch', icon: LayoutDashboard },
  { id: 'users', label: 'Users & Devices', icon: Users },
  { id: 'orders', label: 'Orders & Billing', icon: CreditCard },
  { id: 'plans', label: 'Plans, Trial & Gateway', icon: Sliders },
  { id: 'servers', label: 'Server Fleet', icon: Globe },
  { id: 'growth', label: 'Promos & Broadcast', icon: Megaphone },
  { id: 'rules', label: 'Category Rules', icon: Server },
  { id: 'security', label: 'RBAC & Security', icon: ShieldCheck },
  { id: 'api', label: 'API & Deploy Spec', icon: Terminal },
];

const PRODUCTION_ENV_VARS = [
  { key: 'DATABASE_URL', scope: 'PostgreSQL 16 (asyncpg)', required: true },
  { key: 'REDIS_URL', scope: 'OTP rate limits, ETag cache, device locks', required: true },
  { key: 'TETRA98_API_KEY', scope: 'Payment initiation & /verify settlement', required: true },
  { key: 'TETRA98_WEBHOOK_SECRET', scope: 'HMAC-SHA256 callback verification', required: true },
  { key: 'GOOGLE_PLAY_INTEGRITY_KEY', scope: 'Hardware attestation on sign-in & trial', required: true },
  { key: 'SMTP_HOST / SMTP_PASSWORD', scope: 'Transactional 6-digit OTP email delivery', required: true },
  { key: 'JWT_PRIVATE_KEY_ED25519', scope: 'Short-lived access + rotating refresh tokens', required: true },
  { key: 'UPSTREAM_PANEL_BASE_URL', scope: 'Automated slot sync for Groups 1, 6, 7', required: true },
];

let idCounter = 1000;
function nextEntityId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${idCounter}`;
}

function nextManualOrderCode(): string {
  idCounter += 1;
  return `PP-176479${idCounter}-MAN${idCounter % 900 + 100}`;
}

function nowTimestamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function triggerCsvDownload(filename: string, csvContent: string) {
  if (typeof window === 'undefined') return;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function AdminConsole({
  initialAutostart = false,
  telegramSupportUrl = DEFAULT_TELEGRAM_SUPPORT_URL,
  onUpdateTelegramSupportUrl,
  trialPolicy = INITIAL_TRIAL_SETTINGS,
  onUpdateTrialPolicy,
}: {
  initialAutostart?: boolean;
  telegramSupportUrl?: string;
  onUpdateTelegramSupportUrl?: (nextUrl: string) => void;
  trialPolicy?: TrialSettingsRecord;
  onUpdateTrialPolicy?: (nextPolicy: TrialSettingsRecord) => void;
}) {
  const [darkMode, setDarkMode] = useState(false);
  const [adminUser, setAdminUser] = useState<string | null>(initialAutostart ? 'admin' : null);
  const [currentRole, setCurrentRole] = useState<AdminRole>('super_admin');
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');

  // Users state
  const [users, setUsers] = useState<AdminUserRecord[]>(INITIAL_USERS);
  const [userSearch, setUserSearch] = useState('');
  const [userTierFilter, setUserTierFilter] = useState<'all' | 'paid' | 'trial' | 'blocked'>('all');
  const [showAddUserForm, setShowAddUserForm] = useState(false);
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPlanKind, setNewUserPlanKind] = useState<'paid' | 'trial'>('paid');
  const [newUserDays, setNewUserDays] = useState(30);
  const [newUserMaxDevices, setNewUserMaxDevices] = useState(2);
  const [inspectedUserId, setInspectedUserId] = useState<string | null>(null);

  // Orders state
  const [orders, setOrders] = useState<AdminOrderRecord[]>(INITIAL_ORDERS);
  const [orderFilter, setOrderFilter] = useState<'all' | 'paid' | 'pending' | 'expired' | 'refunded'>('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [showManualOrderForm, setShowManualOrderForm] = useState(false);
  const [manualOrderEmail, setManualOrderEmail] = useState('');
  const [manualOrderPlanId, setManualOrderPlanId] = useState(INITIAL_PLANS[0].id);
  const [manualOrderMethod, setManualOrderMethod] = useState<'card' | 'online'>('card');
  const [manualOrderCard, setManualOrderCard] = useState('603799******1122');

  // Plans, Trial & Support state
  const [plans, setPlans] = useState<AdminPlanRecord[]>(INITIAL_PLANS);
  const [planDrafts, setPlanDrafts] = useState<Record<string, string>>(() =>
    Object.fromEntries(INITIAL_PLANS.map((p) => [p.id, String(p.priceToman)]))
  );
  const [showAddPlanForm, setShowAddPlanForm] = useState(false);
  const [newPlanNameEn, setNewPlanNameEn] = useState('');
  const [newPlanNameFa, setNewPlanNameFa] = useState('');
  const [newPlanDays, setNewPlanDays] = useState(90);
  const [newPlanDevices, setNewPlanDevices] = useState(2);
  const [newPlanPrice, setNewPlanPrice] = useState(790_000);

  const [trialSettings, setTrialSettings] = useState<TrialSettingsRecord>(trialPolicy);
  const [supportUrlDraft, setSupportUrlDraft] = useState<string>(telegramSupportUrl);
  const [supportUrlError, setSupportUrlError] = useState<string | null>(null);

  // Fleet, Growth, Rules, Security & Audit state
  const [fleet, setFleet] = useState<ServerFleetNode[]>(INITIAL_SERVER_FLEET);
  const [lastProbeAt, setLastProbeAt] = useState('2026-12-06 14:10');
  const [promos, setPromos] = useState<PromoCodeRecord[]>(INITIAL_PROMO_CODES);
  const [remoteConfig, setRemoteConfig] = useState<AppRemoteConfig>(INITIAL_REMOTE_CONFIG);
  const [securityPolicy, setSecurityPolicy] = useState<SecurityPolicyConfig>(INITIAL_SECURITY_POLICY);
  const [operators, setOperators] = useState<AdminOperator[]>(INITIAL_ADMIN_OPERATORS);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(INITIAL_AUDIT_LOGS);
  const [rules, setRules] = useState<CategoryRuleItem[]>(DEFAULT_CATEGORY_RULES);
  const [samples, setSamples] = useState<RawServerSample[]>(SAMPLE_RAW_PROBE_SERVERS);

  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', darkMode);
    }
  }, [darkMode]);

  // Derived permissions
  const perms = useMemo(
    () => ({
      usersWrite: canPerform(currentRole, 'users:write'),
      usersDelete: canPerform(currentRole, 'users:delete'),
      ordersVerify: canPerform(currentRole, 'orders:verify'),
      ordersRefund: canPerform(currentRole, 'orders:refund'),
      plansWrite: canPerform(currentRole, 'plans:write'),
      serversWrite: canPerform(currentRole, 'servers:write'),
      promosWrite: canPerform(currentRole, 'promos:write'),
      broadcastWrite: canPerform(currentRole, 'broadcast:write'),
      securityWrite: canPerform(currentRole, 'security:write'),
      adminsManage: canPerform(currentRole, 'admins:manage'),
      exportCsv: canPerform(currentRole, 'export:csv'),
    }),
    [currentRole]
  );

  // Derived metrics & launch readiness
  const metrics = useMemo(
    () => computeDashboardMetrics(users, orders, fleet, promos),
    [users, orders, fleet, promos]
  );

  const readiness = useMemo(
    () =>
      evaluateLaunchReadiness({
        supportUrl: telegramSupportUrl,
        trialPolicy: trialSettings,
        plans,
        fleet,
        security: securityPolicy,
        remoteConfig,
        operators,
      }),
    [telegramSupportUrl, trialSettings, plans, fleet, securityPolicy, remoteConfig, operators]
  );

  const inspectedUser = useMemo(
    () => users.find((u) => u.id === inspectedUserId) ?? null,
    [users, inspectedUserId]
  );

  function recordAudit(
    action: string,
    target: string,
    category: AuditLogEntry['category'],
    notice?: string
  ) {
    const entry: AuditLogEntry = {
      id: nextEntityId('aud'),
      timestamp: nowTimestamp(),
      actor: adminUser ?? 'admin',
      role: currentRole,
      action,
      target,
      category,
    };
    setAuditLogs((prev) => [entry, ...prev]);
    if (notice) setFeedbackBanner(notice);
  }

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (userTierFilter === 'blocked' && u.status !== 'blocked') return false;
      if (userTierFilter === 'paid' && (u.status !== 'active' || u.planKind !== 'paid')) return false;
      if (userTierFilter === 'trial' && (u.status !== 'active' || u.planKind !== 'trial')) return false;
      if (!q) return true;
      return (
        u.email.toLowerCase().includes(q) ||
        u.planLabel.toLowerCase().includes(q) ||
        u.id.toLowerCase().includes(q)
      );
    });
  }, [users, userSearch, userTierFilter]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      if (orderFilter !== 'all' && o.status !== orderFilter) return false;
      if (!q) return true;
      return (
        o.orderCode.toLowerCase().includes(q) ||
        o.email.toLowerCase().includes(q) ||
        o.planName.toLowerCase().includes(q)
      );
    });
  }, [orders, orderFilter, orderSearch]);

  // --- USER ACTIONS ---
  function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    if (!perms.usersWrite) return;
    const email = newUserEmail.trim().toLowerCase();
    if (!email.includes('@')) {
      setFeedbackBanner('Enter a valid user email address.');
      return;
    }
    if (users.some((u) => u.email.toLowerCase() === email)) {
      setFeedbackBanner(`Account ${email} already exists.`);
      return;
    }
    const created: AdminUserRecord = {
      id: nextEntityId('usr'),
      email,
      status: 'active',
      planKind: newUserPlanKind,
      planLabel:
        newUserPlanKind === 'paid'
          ? `Monthly Unlimited — ${newUserMaxDevices} User${newUserMaxDevices > 1 ? 's' : ''}`
          : `Free Trial (${trialSettings.trialDays}d · ${trialSettings.trialDailyMb} MB/day)`,
      daysLeft: Math.max(1, Number(newUserDays) || 30),
      devicesUsed: 0,
      maxDevices: newUserMaxDevices,
      groups: newUserPlanKind === 'paid' ? [1, 6, 7] : [1, 6],
      riskScore: 0,
      dailyUsedMb: 0,
      createdAt: nowTimestamp().split(' ')[0],
    };
    setUsers((prev) => [created, ...prev]);
    setNewUserEmail('');
    setShowAddUserForm(false);
    recordAudit(
      `Provisioned ${newUserPlanKind} account (${created.daysLeft}d, ${created.maxDevices} slots)`,
      email,
      'users',
      `Created account ${email} and synced upstream slots.`
    );
  }

  function handleExtendUser(userId: string, days: number) {
    if (!perms.usersWrite) return;
    const target = users.find((u) => u.id === userId);
    if (!target) return;
    setUsers((prev) =>
      prev.map((u) => {
        if (u.id !== userId) return u;
        return {
          ...u,
          status: 'active',
          planKind: 'paid',
          planLabel: u.planKind === 'paid' ? u.planLabel : 'Manual Extended — Unlimited',
          daysLeft: u.daysLeft + days,
          groups: [1, 6, 7],
        };
      })
    );
    recordAudit(
      `Extended subscription by +${days} days`,
      target.email,
      'users',
      `Extended ${target.email} by ${days} days and unlocked Groups 1, 6, 7.`
    );
  }

  function handleToggleBlock(userId: string) {
    if (!perms.usersWrite) return;
    const target = users.find((u) => u.id === userId);
    if (!target) return;
    const nextBlocked = target.status !== 'blocked';
    setUsers((prev) =>
      prev.map((u) =>
        u.id === userId
          ? {
              ...u,
              status: nextBlocked ? 'blocked' : 'active',
              devicesUsed: nextBlocked ? 0 : u.devicesUsed,
            }
          : u
      )
    );
    recordAudit(
      nextBlocked ? 'Blocked account & revoked sessions' : 'Restored active account access',
      target.email,
      'users',
      `${nextBlocked ? 'Blocked' : 'Unblocked'} ${target.email}.`
    );
  }

  function handleUpdateUserSlots(userId: string, maxDevices: number) {
    if (!perms.usersWrite) return;
    const target = users.find((u) => u.id === userId);
    if (!target) return;
    setUsers((prev) =>
      prev.map((u) =>
        u.id === userId
          ? { ...u, maxDevices, devicesUsed: Math.min(u.devicesUsed, maxDevices) }
          : u
      )
    );
    recordAudit(
      `Updated max device slots to ${maxDevices}`,
      target.email,
      'users',
      `Updated ${target.email} device limit to ${maxDevices} slots.`
    );
  }

  function handleToggleUserGroup(userId: string, groupId: number) {
    if (!perms.usersWrite) return;
    const target = users.find((u) => u.id === userId);
    if (!target) return;
    const exists = target.groups.includes(groupId);
    const nextGroups = exists
      ? target.groups.filter((g) => g !== groupId)
      : [...target.groups, groupId].sort((a, b) => a - b);
    setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, groups: nextGroups } : u)));
    recordAudit(
      `${exists ? 'Removed' : 'Granted'} upstream Group ${groupId}`,
      target.email,
      'users',
      `Updated server groups for ${target.email}: [${nextGroups.join(', ') || 'none'}].`
    );
  }

  function handleResetDailyQuota(userId: string) {
    if (!perms.usersWrite) return;
    const target = users.find((u) => u.id === userId);
    if (!target) return;
    setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, dailyUsedMb: 0 } : u)));
    recordAudit(
      'Reset daily traffic quota counter to 0 MB',
      target.email,
      'users',
      `Reset daily usage quota for ${target.email}.`
    );
  }

  function handleRevokeDevices(userId: string) {
    if (!perms.usersWrite) return;
    const target = users.find((u) => u.id === userId);
    if (!target) return;
    setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, devicesUsed: 0 } : u)));
    recordAudit(
      'Revoked all bound device slots & refresh tokens',
      target.email,
      'users',
      `Revoked all active device sessions for ${target.email}.`
    );
  }

  function handleDeleteUser(userId: string) {
    if (!perms.usersDelete) return;
    const target = users.find((u) => u.id === userId);
    if (!target) return;
    setUsers((prev) => prev.filter((u) => u.id !== userId));
    setInspectedUserId(null);
    recordAudit(
      'Permanently purged account & upstream slots',
      target.email,
      'users',
      `Deleted ${target.email} and purged PII.`
    );
  }

  // --- ORDER ACTIONS ---
  function handleApproveOrder(orderId: string) {
    if (!perms.ordersVerify) return;
    const order = orders.find((o) => o.id === orderId);
    if (!order || order.status === 'paid') return;

    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId
          ? {
              ...o,
              status: 'paid',
              method: o.method ?? 'online',
              maskedCard: o.maskedCard ?? '603799******VERF',
            }
          : o
      )
    );
    // Activate or extend matching user subscription
    setUsers((prev) =>
      prev.map((u) =>
        u.email.toLowerCase() === order.email.toLowerCase()
          ? {
              ...u,
              status: 'active',
              planKind: 'paid',
              planLabel: order.planName,
              daysLeft: u.daysLeft + 30,
              groups: [1, 6, 7],
            }
          : u
      )
    );
    recordAudit(
      `Verified & settled order ${order.orderCode} (+30d activated)`,
      order.email,
      'orders',
      `Verified ${order.orderCode} and activated ${order.planName} for ${order.email}.`
    );
  }

  function handleRefundOrder(orderId: string) {
    if (!perms.ordersRefund) return;
    const order = orders.find((o) => o.id === orderId);
    if (!order || order.status !== 'paid') return;
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status: 'refunded' } : o))
    );
    recordAudit(
      `Marked order ${order.orderCode} as refunded (${order.amountToman.toLocaleString()} T)`,
      order.email,
      'orders',
      `Refunded order ${order.orderCode}.`
    );
  }

  function handleCreateManualOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!perms.ordersVerify) return;
    const email = manualOrderEmail.trim().toLowerCase();
    const plan = plans.find((p) => p.id === manualOrderPlanId);
    if (!email.includes('@') || !plan) {
      setFeedbackBanner('Select a valid plan and enter the customer email.');
      return;
    }
    const orderCode = nextManualOrderCode();
    const created: AdminOrderRecord = {
      id: nextEntityId('ord'),
      orderCode,
      email,
      planName: plan.nameEn,
      amountToman: plan.priceToman,
      amountRial: plan.priceToman * 10,
      status: 'paid',
      method: manualOrderMethod,
      maskedCard: manualOrderCard.trim() || 'Manual Settlement',
      createdAt: nowTimestamp(),
    };
    setOrders((prev) => [created, ...prev]);
    // Credit user if present
    setUsers((prev) =>
      prev.map((u) =>
        u.email.toLowerCase() === email
          ? {
              ...u,
              status: 'active',
              planKind: 'paid',
              planLabel: plan.nameEn,
              daysLeft: u.daysLeft + plan.durationDays,
              maxDevices: Math.max(u.maxDevices, plan.maxDevices),
              groups: plan.groupIds,
            }
          : u
      )
    );
    setManualOrderEmail('');
    setShowManualOrderForm(false);
    recordAudit(
      `Recorded manual ${manualOrderMethod} order ${orderCode} (${plan.priceToman.toLocaleString()} T)`,
      email,
      'orders',
      `Recorded manual settlement ${orderCode} and activated ${plan.durationDays}d.`
    );
  }

  // --- PLAN, TRIAL & GATEWAY ACTIONS ---
  function handleSavePlanPrice(planId: string) {
    if (!perms.plansWrite) return;
    const parsed = Number(planDrafts[planId]);
    if (!Number.isFinite(parsed) || parsed < 1000) {
      setFeedbackBanner('Enter a valid price in Toman (minimum 1,000).');
      return;
    }
    const plan = plans.find((p) => p.id === planId);
    setPlans((prev) =>
      prev.map((p) => (p.id === planId ? { ...p, priceToman: Math.round(parsed) } : p))
    );
    recordAudit(
      `Updated plan price to ${Math.round(parsed).toLocaleString()} Toman`,
      plan?.code ?? planId,
      'plans',
      `Updated ${plan?.nameEn ?? 'plan'} price to ${Math.round(parsed).toLocaleString()} Toman.`
    );
  }

  function handleTogglePlanActive(planId: string) {
    if (!perms.plansWrite) return;
    const plan = plans.find((p) => p.id === planId);
    if (!plan) return;
    setPlans((prev) => prev.map((p) => (p.id === planId ? { ...p, isActive: !p.isActive } : p)));
    recordAudit(
      `${plan.isActive ? 'Paused' : 'Activated'} subscription plan`,
      plan.code,
      'plans',
      `${plan.isActive ? 'Paused' : 'Activated'} ${plan.nameEn}.`
    );
  }

  function handleCreatePlan(e: React.FormEvent) {
    e.preventDefault();
    if (!perms.plansWrite) return;
    if (!newPlanNameEn.trim() || !newPlanNameFa.trim() || newPlanPrice < 1000) {
      setFeedbackBanner('Provide English name, Persian name, and a valid price in Toman.');
      return;
    }
    const id = nextEntityId('plan');
    const code = `custom_${newPlanDays}d_${newPlanDevices}u`;
    const created: AdminPlanRecord = {
      id,
      code,
      nameEn: newPlanNameEn.trim(),
      nameFa: newPlanNameFa.trim(),
      durationDays: Math.max(7, Number(newPlanDays) || 30),
      maxDevices: Math.max(1, Number(newPlanDevices) || 1),
      priceToman: Math.round(Number(newPlanPrice)),
      groupIds: [1, 6, 7],
      isActive: true,
    };
    setPlans((prev) => [...prev, created]);
    setPlanDrafts((prev) => ({ ...prev, [id]: String(created.priceToman) }));
    setNewPlanNameEn('');
    setNewPlanNameFa('');
    setShowAddPlanForm(false);
    recordAudit(
      `Created plan "${created.nameEn}" (${created.priceToman.toLocaleString()} T)`,
      created.code,
      'plans',
      `Published new subscription plan "${created.nameEn}".`
    );
  }

  function handleSaveTrial(e: React.FormEvent) {
    e.preventDefault();
    if (!perms.plansWrite) return;
    onUpdateTrialPolicy?.(trialSettings);
    recordAudit(
      `Saved trial policy (${trialSettings.trialDays}d · ${trialSettings.trialDailyMb} MB → ${trialSettings.postTrialDailyMb} MB/day)`,
      'trial_settings',
      'plans',
      `Saved daily allowance policy (${trialSettings.trialDays}d · ${trialSettings.trialDailyMb} MB/day → ${trialSettings.postTrialDailyMb} MB/day forever — live in App Preview).`
    );
  }

  function handleSaveSupportLink(e: React.FormEvent) {
    e.preventDefault();
    if (!perms.plansWrite && !perms.broadcastWrite) return;
    const res = normalizeTelegramSupportUrl(supportUrlDraft);
    if (!res.valid || !res.url) {
      setSupportUrlError(res.error ?? 'Enter a valid Telegram link (https://t.me/username).');
      return;
    }
    setSupportUrlError(null);
    setSupportUrlDraft(res.url);
    onUpdateTelegramSupportUrl?.(res.url);
    recordAudit(
      `Updated Telegram support URL`,
      res.url,
      'plans',
      `Updated Telegram support link to ${res.url} (live in App Settings).`
    );
  }

  function handleCopyEndpoint(path: string) {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(path).catch(() => {});
    }
    setCopiedPath(path);
    setTimeout(() => setCopiedPath((prev) => (prev === path ? null : prev)), 1600);
  }

  if (!adminUser) {
    return (
      <AdminLoginGate
        darkMode={darkMode}
        onToggleTheme={() => setDarkMode((d) => !d)}
        onAuthenticated={(user) => setAdminUser(user)}
      />
    );
  }

  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab)!;

  return (
    <div className="min-h-screen bg-[#F5F9FF] dark:bg-[#07142A] text-slate-900 dark:text-slate-100 flex flex-col lg:flex-row">
      {/* Sidebar Navigation */}
      <aside className="w-full lg:w-64 shrink-0 bg-white dark:bg-[#0A1933] border-b lg:border-b-0 lg:border-r border-slate-200/80 dark:border-slate-800/90 flex flex-col">
        <div className="px-5 py-4 flex items-center gap-3 border-b border-slate-200/70 dark:border-slate-800/80">
          <span className="shrink-0">
            <PersiaLogoMark size={36} variant="icon" />
          </span>
          <div className="min-w-0">
            <div className="text-sm font-bold tracking-tight text-slate-900 dark:text-white truncate">
              Persia Ping
            </div>
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Launch Operations
            </div>
          </div>
        </div>

        <nav aria-label="Admin sections" className="p-3 flex lg:flex-col gap-1 overflow-x-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`admin-nav-${item.id}`}
                onClick={() => {
                  setActiveTab(item.id);
                  setFeedbackBanner(null);
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-[#EDF4FF] dark:bg-sky-950/70 text-[#1465F0] dark:text-sky-300'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/70 dark:hover:bg-slate-800/50 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                  <span>{item.label}</span>
                </span>
                {item.id === 'orders' && metrics.pendingOrders > 0 && (
                  <span className="text-[10px] font-bold tabular-nums px-1.5 py-0.5 rounded-md bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300">
                    {metrics.pendingOrders}
                  </span>
                )}
                {item.id === 'overview' && (
                  <span
                    className={`text-[10px] font-bold tabular-nums ${
                      readiness.score === readiness.total
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {readiness.score}/{readiness.total}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="hidden lg:block mt-auto p-4 border-t border-slate-200/70 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400 space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-slate-800 dark:text-slate-200">{adminUser}</span>
            <button
              type="button"
              onClick={() => setActiveTab('security')}
              className="text-[11px] font-semibold text-[#1465F0] dark:text-sky-400 hover:underline"
            >
              {ROLE_LABELS[currentRole].label}
            </button>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            TOTP 2FA verified · {remoteConfig.gatewayMode === 'live' ? 'Gateway Live' : 'Gateway Sandbox'}
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white/85 dark:bg-[#0A1933]/85 backdrop-blur-sm border-b border-slate-200/80 dark:border-slate-800 px-6 lg:px-8 py-3.5 flex items-center justify-between gap-4">
          <div className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 truncate flex items-center gap-2">
            <span>Admin</span>
            <span>/</span>
            <span className="font-semibold text-slate-900 dark:text-white">{activeNav.label}</span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              data-testid="admin-role-indicator"
              onClick={() => setActiveTab('security')}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-sky-300 transition-colors"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#1465F0]" strokeWidth={1.85} />
              <span>Role: {ROLE_LABELS[currentRole].label}</span>
            </button>
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span>{darkMode ? 'Light' : 'Dark'}</span>
            </button>
            <button
              type="button"
              onClick={() => setAdminUser(null)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-5 lg:p-8 max-w-6xl w-full mx-auto space-y-6">
          {/* Page Heading & Key Summary Row */}
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex flex-wrap items-baseline gap-x-2">
                <span>{activeNav.label}</span>
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                Persia Ping production operations · No browsing or connection activity stored
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              <span className="whitespace-nowrap">
                Revenue:{' '}
                <strong className="text-slate-900 dark:text-white">
                  {metrics.totalPaidRevenueToman.toLocaleString()} T
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span className="whitespace-nowrap">
                Nodes:{' '}
                <strong className="text-slate-900 dark:text-white">
                  {metrics.onlineNodes}/{metrics.totalNodes} Online
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span className="whitespace-nowrap">
                Launch:{' '}
                <strong
                  className={
                    readiness.score === readiness.total
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }
                >
                  {readiness.score}/{readiness.total} Ready
                </strong>
              </span>
            </div>
          </div>

          {feedbackBanner && (
            <div
              role="status"
              className="flex items-center justify-between gap-4 px-4 py-3 rounded-xl bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 text-xs font-medium text-sky-900 dark:text-sky-200"
            >
              <span>{feedbackBanner}</span>
              <button
                type="button"
                onClick={() => setFeedbackBanner(null)}
                className="text-sky-700 dark:text-sky-300 hover:underline whitespace-nowrap"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* OVERVIEW & LAUNCH TAB */}
          {activeTab === 'overview' && (
            <AdminOverviewSection
              metrics={metrics}
              readiness={readiness}
              recentLogs={auditLogs}
              onNavigateTab={(tab) => {
                setActiveTab(tab);
                setFeedbackBanner(null);
              }}
            />
          )}

          {/* USERS & DEVICES TAB */}
          {activeTab === 'users' && (
            <div data-testid="admin-users-section" className="space-y-4">
              <section className="bg-white dark:bg-[#0D1E3A] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[240px]">
                    <div className="relative w-full sm:w-72">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="search"
                        aria-label="Search users by email"
                        value={userSearch}
                        onChange={(e) => setUserSearch(e.target.value)}
                        placeholder="Search email, ID, or plan..."
                        className="w-full pl-9 pr-3.5 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
                      />
                    </div>
                    <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900">
                      {(['all', 'paid', 'trial', 'blocked'] as const).map((tier) => (
                        <button
                          key={tier}
                          type="button"
                          onClick={() => setUserTierFilter(tier)}
                          className={`px-2.5 py-1.5 text-xs font-medium rounded-lg capitalize transition-colors ${
                            userTierFilter === tier
                              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {tier}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={!perms.exportCsv}
                      onClick={() => {
                        triggerCsvDownload('persia-ping-users.csv', serializeUsersCsv(filteredUsers));
                        recordAudit(
                          `Exported ${filteredUsers.length} user records to CSV`,
                          'users_export',
                          'users',
                          `Downloaded CSV with ${filteredUsers.length} accounts.`
                        );
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" strokeWidth={1.8} />
                      <span>Export CSV</span>
                    </button>
                    <button
                      type="button"
                      data-testid="admin-add-user-btn"
                      disabled={!perms.usersWrite}
                      onClick={() => setShowAddUserForm((s) => !s)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1465F0] hover:bg-[#0F55D4] text-white text-xs font-semibold disabled:opacity-40 transition-colors"
                    >
                      <UserPlus className="w-3.5 h-3.5" strokeWidth={1.9} />
                      <span>Add User</span>
                    </button>
                  </div>
                </div>

                {showAddUserForm && perms.usersWrite && (
                  <form
                    onSubmit={handleCreateUser}
                    className="rounded-xl border border-sky-200 dark:border-sky-800/70 bg-sky-50/40 dark:bg-sky-950/30 p-4 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end"
                  >
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Account Email
                      </label>
                      <input
                        type="email"
                        required
                        placeholder="user@domain.com"
                        value={newUserEmail}
                        onChange={(e) => setNewUserEmail(e.target.value)}
                        className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Tier
                      </label>
                      <select
                        value={newUserPlanKind}
                        onChange={(e) => setNewUserPlanKind(e.target.value as 'paid' | 'trial')}
                        className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
                      >
                        <option value="paid">Paid Unlimited</option>
                        <option value="trial">Free Trial</option>
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Days
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={365}
                          value={newUserDays}
                          onChange={(e) => setNewUserDays(Number(e.target.value))}
                          className="w-full px-2.5 py-2 text-sm font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Slots
                        </label>
                        <select
                          value={newUserMaxDevices}
                          onChange={(e) => setNewUserMaxDevices(Number(e.target.value))}
                          className="w-full px-2 py-2 text-sm font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
                        >
                          <option value={1}>1</option>
                          <option value={2}>2</option>
                          <option value={3}>3</option>
                          <option value={5}>5</option>
                        </select>
                      </div>
                    </div>
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-xl bg-[#1465F0] hover:bg-[#0F55D4] text-white text-xs font-semibold h-[38px]"
                    >
                      Provision Account
                    </button>
                  </form>
                )}

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                        <th className="py-2.5 pr-4">Account</th>
                        <th className="py-2.5 px-4">Subscription &amp; Groups</th>
                        <th className="py-2.5 px-4 text-right">Days Left</th>
                        <th className="py-2.5 px-4 text-right">Slots</th>
                        <th className="py-2.5 px-4 text-right">Today</th>
                        <th className="py-2.5 px-4">Status</th>
                        <th className="py-2.5 pl-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                      {filteredUsers.map((u) => (
                        <tr key={u.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                          <td className="py-3 pr-4">
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {u.email}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                              {u.id} · Joined {u.createdAt} · Risk {u.riskScore}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="text-slate-800 dark:text-slate-200">{u.planLabel}</div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                              Groups: {u.groups.length ? u.groups.join(', ') : 'none'}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                            {u.daysLeft}d
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {u.devicesUsed} / {u.maxDevices}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
                            {u.dailyUsedMb ?? 0} MB
                          </td>
                          <td className="py-3 px-4 text-xs font-semibold">
                            <span
                              className={
                                u.status === 'active'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }
                            >
                              {u.status === 'active' ? 'Active' : 'Blocked'}
                            </span>
                          </td>
                          <td className="py-3 pl-4 text-right whitespace-nowrap space-x-1.5">
                            <button
                              type="button"
                              data-testid={`inspect-user-${u.id}`}
                              onClick={() => setInspectedUserId(u.id)}
                              className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-sky-300 hover:text-sky-600 transition-colors"
                            >
                              Inspect
                            </button>
                            <button
                              type="button"
                              disabled={!perms.usersWrite}
                              onClick={() => handleExtendUser(u.id, 30)}
                              aria-label={`Extend ${u.email} by 30 days`}
                              className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/60 disabled:opacity-40 transition-colors"
                            >
                              +30d
                            </button>
                            <button
                              type="button"
                              disabled={!perms.usersWrite}
                              onClick={() => handleToggleBlock(u.id)}
                              aria-label={`${u.status === 'blocked' ? 'Unblock' : 'Block'} ${u.email}`}
                              className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-rose-300 hover:text-rose-600 dark:hover:text-rose-400 disabled:opacity-40 transition-colors"
                            >
                              {u.status === 'blocked' ? 'Unblock' : 'Block'}
                            </button>
                          </td>
                        </tr>
                      ))}
                      {filteredUsers.length === 0 && (
                        <tr>
                          <td colSpan={7} className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                            No user accounts match the current filter.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* User Detail Inspector Modal */}
              {inspectedUser && (
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-label={`Inspect ${inspectedUser.email}`}
                  data-testid="user-inspector-modal"
                  className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4"
                >
                  <div className="w-full max-w-lg bg-white dark:bg-[#0D1E3A] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-6 space-y-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <span className="w-10 h-10 rounded-xl bg-[#EDF4FF] dark:bg-sky-500/15 text-[#1465F0] dark:text-sky-300 inline-flex items-center justify-center">
                          <UserCog className="w-5 h-5" strokeWidth={1.75} />
                        </span>
                        <div>
                          <h2 className="text-base font-bold text-slate-900 dark:text-white">
                            {inspectedUser.email}
                          </h2>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {inspectedUser.planLabel} · {inspectedUser.daysLeft}d remaining · Today {inspectedUser.dailyUsedMb ?? 0} MB
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label="Close inspector"
                        onClick={() => setInspectedUserId(null)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Quick Extensions */}
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                        Subscription Days
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {[7, 30, 90].map((d) => (
                          <button
                            key={d}
                            type="button"
                            disabled={!perms.usersWrite}
                            onClick={() => handleExtendUser(inspectedUser.id, d)}
                            className="px-3 py-1.5 rounded-xl border border-sky-200 dark:border-sky-800 text-xs font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/60 disabled:opacity-40"
                          >
                            +{d} Days
                          </button>
                        ))}
                        <button
                          type="button"
                          disabled={!perms.usersWrite}
                          onClick={() => handleResetDailyQuota(inspectedUser.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Reset Daily Quota</span>
                        </button>
                      </div>
                    </div>

                    {/* Device Slots */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                          Max Device Slots (Bound: {inspectedUser.devicesUsed}/{inspectedUser.maxDevices})
                        </span>
                        <button
                          type="button"
                          disabled={!perms.usersWrite || inspectedUser.devicesUsed === 0}
                          onClick={() => handleRevokeDevices(inspectedUser.id)}
                          className="text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline disabled:opacity-40"
                        >
                          Revoke All Devices
                        </button>
                      </div>
                      <div className="flex items-center gap-2">
                        {[1, 2, 3, 5].map((slots) => (
                          <button
                            key={slots}
                            type="button"
                            disabled={!perms.usersWrite}
                            onClick={() => handleUpdateUserSlots(inspectedUser.id, slots)}
                            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors disabled:opacity-40 ${
                              inspectedUser.maxDevices === slots
                                ? 'bg-[#1465F0] border-[#1465F0] text-white'
                                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            {slots} Slot{slots > 1 ? 's' : ''}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Upstream Server Group Access */}
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                        Upstream Server Groups
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {[
                          { id: 1, label: 'Group 1 · Global' },
                          { id: 6, label: 'Group 6 · Iran Gateway' },
                          { id: 7, label: 'Group 7 · Gaming (Paid)' },
                        ].map((g) => {
                          const enabled = inspectedUser.groups.includes(g.id);
                          return (
                            <button
                              key={g.id}
                              type="button"
                              disabled={!perms.usersWrite}
                              onClick={() => handleToggleUserGroup(inspectedUser.id, g.id)}
                              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors disabled:opacity-40 ${
                                enabled
                                  ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                                  : 'border-slate-200 dark:border-slate-700 text-slate-500'
                              }`}
                            >
                              {enabled ? '✓ ' : '+ '}
                              {g.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                      <button
                        type="button"
                        disabled={!perms.usersDelete}
                        onClick={() => handleDeleteUser(inspectedUser.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete Account &amp; Purge PII</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setInspectedUserId(null)}
                        className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold"
                      >
                        Done
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ORDERS & BILLING TAB */}
          {activeTab === 'orders' && (
            <section
              data-testid="admin-orders-section"
              className="bg-white dark:bg-[#0D1E3A] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-xl">
                    {(['all', 'paid', 'pending', 'expired', 'refunded'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setOrderFilter(st)}
                        className={`px-2.5 py-1.5 text-xs font-medium rounded-lg capitalize transition-colors whitespace-nowrap ${
                          orderFilter === st
                            ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                  <div className="relative w-56">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      aria-label="Search orders"
                      value={orderSearch}
                      onChange={(e) => setOrderSearch(e.target.value)}
                      placeholder="Order code or email..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!perms.exportCsv}
                    onClick={() => {
                      triggerCsvDownload('persia-ping-orders.csv', serializeOrdersCsv(filteredOrders));
                      recordAudit(
                        `Exported ${filteredOrders.length} orders to CSV`,
                        'orders_export',
                        'orders',
                        `Downloaded CSV with ${filteredOrders.length} orders.`
                      );
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
                  >
                    <Download className="w-3.5 h-3.5" strokeWidth={1.8} />
                    <span>Export CSV</span>
                  </button>
                  <button
                    type="button"
                    disabled={!perms.ordersVerify}
                    onClick={() => setShowManualOrderForm((s) => !s)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1465F0] hover:bg-[#0F55D4] text-white text-xs font-semibold disabled:opacity-40"
                  >
                    <Plus className="w-3.5 h-3.5" strokeWidth={2} />
                    <span>Record Manual Order</span>
                  </button>
                </div>
              </div>

              {showManualOrderForm && perms.ordersVerify && (
                <form
                  onSubmit={handleCreateManualOrder}
                  className="rounded-xl border border-sky-200 dark:border-sky-800/70 bg-sky-50/40 dark:bg-sky-950/30 p-4 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end"
                >
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Customer Email
                    </label>
                    <input
                      type="email"
                      required
                      placeholder="customer@gmail.com"
                      value={manualOrderEmail}
                      onChange={(e) => setManualOrderEmail(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Plan
                    </label>
                    <select
                      value={manualOrderPlanId}
                      onChange={(e) => setManualOrderPlanId(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
                    >
                      {plans.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.nameEn} ({p.priceToman.toLocaleString()} T)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Method
                    </label>
                    <select
                      value={manualOrderMethod}
                      onChange={(e) => setManualOrderMethod(e.target.value as 'card' | 'online')}
                      className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
                    >
                      <option value="card">Card-to-Card</option>
                      <option value="online">Tetra98 Online</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Masked Card / Ref
                    </label>
                    <input
                      type="text"
                      value={manualOrderCard}
                      onChange={(e) => setManualOrderCard(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-[#1465F0] hover:bg-[#0F55D4] text-white text-xs font-semibold h-[38px]"
                  >
                    Settle &amp; Activate
                  </button>
                </form>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 pr-4">Order Code</th>
                      <th className="py-2.5 px-4">Account &amp; Plan</th>
                      <th className="py-2.5 px-4 text-right">Amount</th>
                      <th className="py-2.5 px-4">Method / Card</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 pl-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {filteredOrders.map((o) => (
                      <tr key={o.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                        <td className="py-3 pr-4">
                          <div className="font-mono text-xs text-slate-800 dark:text-slate-100">
                            {o.orderCode}
                          </div>
                          <div className="text-[11px] text-slate-400 tabular-nums">{o.createdAt}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900 dark:text-slate-100">{o.email}</div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">{o.planName}</div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {o.amountToman.toLocaleString()} T
                          </div>
                          <div className="text-[11px] text-slate-400">{o.amountRial.toLocaleString()} IRR</div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 font-mono">
                          {o.method ? `${o.method} · ${o.maskedCard ?? '—'}` : '—'}
                        </td>
                        <td className="py-3 px-4 text-xs font-semibold capitalize">
                          <span
                            className={
                              o.status === 'paid'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : o.status === 'pending'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : o.status === 'refunded'
                                    ? 'text-indigo-600 dark:text-indigo-400'
                                    : 'text-slate-400'
                            }
                          >
                            {o.status}
                          </span>
                        </td>
                        <td className="py-3 pl-4 text-right whitespace-nowrap space-x-1.5">
                          {o.status === 'pending' && (
                            <button
                              type="button"
                              data-testid={`approve-order-${o.id}`}
                              disabled={!perms.ordersVerify}
                              onClick={() => handleApproveOrder(o.id)}
                              className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 disabled:opacity-40"
                            >
                              Verify &amp; Activate
                            </button>
                          )}
                          {o.status === 'paid' && (
                            <button
                              type="button"
                              disabled={!perms.ordersRefund}
                              onClick={() => handleRefundOrder(o.id)}
                              className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-rose-300 hover:text-rose-600 disabled:opacity-40"
                            >
                              Refund
                            </button>
                          )}
                          {(o.status === 'expired' || o.status === 'refunded') && (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* PLANS, TRIAL & GATEWAY TAB */}
          {activeTab === 'plans' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
              <section className="bg-white dark:bg-[#0D1E3A] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 space-y-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">
                      Unlimited Plans (Toman)
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Unlimited traffic · All server groups (1, 6, 7) · Instant Tetra98 settlement
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!perms.plansWrite}
                    onClick={() => setShowAddPlanForm((s) => !s)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#1465F0] hover:bg-[#0F55D4] text-white text-xs font-semibold disabled:opacity-40 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>New Plan</span>
                  </button>
                </div>

                {showAddPlanForm && perms.plansWrite && (
                  <form
                    onSubmit={handleCreatePlan}
                    className="rounded-xl border border-sky-200 dark:border-sky-800/70 bg-sky-50/40 dark:bg-sky-950/30 p-4 space-y-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        required
                        placeholder="English Name (e.g. 3-Month — 2 Users)"
                        value={newPlanNameEn}
                        onChange={(e) => setNewPlanNameEn(e.target.value)}
                        className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
                      />
                      <input
                        type="text"
                        required
                        dir="rtl"
                        placeholder="نام فارسی (مثلاً سه‌ماهه نامحدود — ۲ کاربره)"
                        value={newPlanNameFa}
                        onChange={(e) => setNewPlanNameFa(e.target.value)}
                        className="px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Days</label>
                        <input
                          type="number"
                          min={7}
                          value={newPlanDays}
                          onChange={(e) => setNewPlanDays(Number(e.target.value))}
                          className="w-full px-2.5 py-1.5 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Slots</label>
                        <input
                          type="number"
                          min={1}
                          max={10}
                          value={newPlanDevices}
                          onChange={(e) => setNewPlanDevices(Number(e.target.value))}
                          className="w-full px-2.5 py-1.5 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 mb-1">Price (Toman)</label>
                        <input
                          type="number"
                          min={1000}
                          value={newPlanPrice}
                          onChange={(e) => setNewPlanPrice(Number(e.target.value))}
                          className="w-full px-2.5 py-1.5 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-xl bg-[#1465F0] text-white text-xs font-semibold"
                    >
                      Publish Plan
                    </button>
                  </form>
                )}

                <div className="space-y-4">
                  {plans.map((plan) => (
                    <div
                      key={plan.id}
                      className="pt-4 border-t border-slate-200/70 dark:border-slate-800 first:pt-0 first:border-t-0"
                    >
                      <div className="flex items-baseline justify-between gap-2 mb-2">
                        <div>
                          <div className="font-semibold text-sm text-slate-900 dark:text-white">
                            {plan.nameEn}
                          </div>
                          <div className="text-xs font-fa text-slate-500 dark:text-slate-400">
                            {plan.nameFa} · {plan.durationDays}d · {plan.maxDevices} slot
                            {plan.maxDevices > 1 ? 's' : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-mono tabular-nums font-semibold text-sky-700 dark:text-sky-300">
                            {plan.priceToman.toLocaleString()} T
                          </span>
                          <button
                            type="button"
                            disabled={!perms.plansWrite}
                            onClick={() => handleTogglePlanActive(plan.id)}
                            className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold border disabled:opacity-40 ${
                              plan.isActive
                                ? 'border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400'
                                : 'border-slate-200 dark:border-slate-700 text-slate-400'
                            }`}
                          >
                            {plan.isActive ? 'Active' : 'Paused'}
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          disabled={!perms.plansWrite}
                          aria-label={`Price in Toman for ${plan.nameEn}`}
                          value={planDrafts[plan.id] ?? String(plan.priceToman)}
                          onChange={(e) =>
                            setPlanDrafts((prev) => ({ ...prev, [plan.id]: e.target.value }))
                          }
                          className="flex-1 px-3 py-2 text-sm font-mono tabular-nums rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 text-slate-900 dark:text-slate-100"
                        />
                        <button
                          type="button"
                          disabled={!perms.plansWrite}
                          onClick={() => handleSavePlanPrice(plan.id)}
                          className="px-4 py-2 rounded-xl bg-[#1465F0] hover:bg-[#0F55D4] text-white text-xs font-semibold disabled:opacity-40 transition-colors whitespace-nowrap"
                        >
                          Save Price
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <div className="space-y-6">
                {/* Free Trial Policy */}
                <section className="bg-white dark:bg-[#0D1E3A] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6">
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Smart Free Trial &amp; Daily Allowance
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 mb-4">
                    Automatic free trial (1 GB/day for 3 days), then 100 MB/day forever · Groups 1 &amp; 6 only
                  </p>

                  <form onSubmit={handleSaveTrial} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label htmlFor="trial-days" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Trial Days
                        </label>
                        <input
                          id="trial-days"
                          type="number"
                          min={1}
                          max={30}
                          disabled={!perms.plansWrite}
                          value={trialSettings.trialDays}
                          onChange={(e) =>
                            setTrialSettings((s) => ({ ...s, trialDays: Number(e.target.value) || 3 }))
                          }
                          className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
                        />
                      </div>
                      <div>
                        <label htmlFor="trial-daily-mb" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Trial Daily (MB)
                        </label>
                        <input
                          id="trial-daily-mb"
                          type="number"
                          min={100}
                          max={20480}
                          disabled={!perms.plansWrite}
                          value={trialSettings.trialDailyMb}
                          onChange={(e) =>
                            setTrialSettings((s) => ({
                              ...s,
                              trialDailyMb: Number(e.target.value) || 1024,
                            }))
                          }
                          className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
                        />
                      </div>
                      <div>
                        <label htmlFor="post-trial-daily-mb" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Post-Trial (MB)
                        </label>
                        <input
                          id="post-trial-daily-mb"
                          type="number"
                          min={0}
                          max={2048}
                          disabled={!perms.plansWrite}
                          value={trialSettings.postTrialDailyMb}
                          onChange={(e) =>
                            setTrialSettings((s) => ({
                              ...s,
                              postTrialDailyMb: Math.max(0, Number(e.target.value) || 0),
                            }))
                          }
                          className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
                        />
                      </div>
                    </div>

                    <label className="flex items-center gap-3 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!perms.plansWrite}
                        checked={trialSettings.trialEnabled}
                        onChange={(e) =>
                          setTrialSettings((s) => ({ ...s, trialEnabled: e.target.checked }))
                        }
                        className="w-4 h-4 rounded accent-[#1465F0]"
                      />
                      <span>
                        Enable automatic {trialSettings.trialDays}-day / {trialSettings.trialDailyMb} MB daily trial →{' '}
                        {trialSettings.postTrialDailyMb} MB/day forever
                      </span>
                    </label>

                    <label className="flex items-center gap-3 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!perms.plansWrite}
                        checked={trialSettings.showNoLogsClaim}
                        onChange={(e) =>
                          setTrialSettings((s) => ({ ...s, showNoLogsClaim: e.target.checked }))
                        }
                        className="w-4 h-4 rounded accent-[#1465F0]"
                      />
                      <span>Expose SHOW_NO_LOGS_CLAIM privacy badge on onboarding</span>
                    </label>

                    <button
                      type="submit"
                      disabled={!perms.plansWrite}
                      className="px-4 py-2 rounded-xl bg-[#1465F0] hover:bg-[#0F55D4] text-white text-xs font-semibold disabled:opacity-40 transition-colors"
                    >
                      Save Trial Settings
                    </button>
                  </form>
                </section>

                {/* Tetra98 Gateway Controls */}
                <section className="bg-white dark:bg-[#0D1E3A] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-bold text-slate-900 dark:text-white">
                        Tetra98 v1 Payment Gateway
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        IRR conversion (Toman × 10) &amp; HMAC-SHA256 webhook verification
                      </p>
                    </div>
                    <span
                      className={`text-xs font-bold ${
                        remoteConfig.gatewayMode === 'live'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {remoteConfig.gatewayMode === 'live' ? 'LIVE' : 'SANDBOX'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={!perms.plansWrite}
                      onClick={() => {
                        const nextMode = remoteConfig.gatewayMode === 'live' ? 'sandbox' : 'live';
                        setRemoteConfig((c) => ({ ...c, gatewayMode: nextMode }));
                        recordAudit(
                          `Switched Tetra98 gateway to ${nextMode.toUpperCase()} mode`,
                          'tetra98_gateway',
                          'plans',
                          `Tetra98 gateway switched to ${nextMode.toUpperCase()} mode.`
                        );
                      }}
                      className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-sky-300 disabled:opacity-40"
                    >
                      Switch to {remoteConfig.gatewayMode === 'live' ? 'Sandbox' : 'Live Production'}
                    </button>
                    <button
                      type="button"
                      disabled={!perms.plansWrite}
                      onClick={() => {
                        setRemoteConfig((c) => ({ ...c, gatewayWebhookVerified: true }));
                        recordAudit(
                          'Verified Tetra98 HMAC-SHA256 callback signature',
                          'tetra98_webhook',
                          'plans',
                          'Tetra98 HMAC-SHA256 webhook handshake verified.'
                        );
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-700 dark:text-emerald-300 disabled:opacity-40"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Verify HMAC Secret</span>
                    </button>
                  </div>
                </section>
              </div>

              {/* Telegram Support Link Configuration */}
              <section className="lg:col-span-2 bg-white dark:bg-[#0D1E3A] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6">
                <div className="flex items-start gap-3 mb-4">
                  <span className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#2AABEE] to-[#229ED9] text-white inline-flex items-center justify-center shrink-0 shadow-[0_6px_16px_rgba(34,158,217,0.32)]">
                    <Send className="w-4.5 h-4.5" strokeWidth={1.8} />
                  </span>
                  <div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">
                      Telegram Support Destination
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Syncs live with Settings → &ldquo;پشتیبانی&rdquo;. Accepts https://t.me/username or @username.
                    </p>
                  </div>
                </div>

                <form onSubmit={handleSaveSupportLink} className="space-y-3">
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                    <div className="flex-1">
                      <label htmlFor="telegram-support-url" className="sr-only">
                        Telegram Support Link
                      </label>
                      <input
                        id="telegram-support-url"
                        type="text"
                        dir="ltr"
                        disabled={!perms.plansWrite && !perms.broadcastWrite}
                        value={supportUrlDraft}
                        onChange={(e) => {
                          setSupportUrlDraft(e.target.value);
                          if (supportUrlError) setSupportUrlError(null);
                        }}
                        placeholder="https://t.me/persiaping_support"
                        className="w-full px-3.5 py-2.5 text-sm font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={!perms.plansWrite && !perms.broadcastWrite}
                      className="px-5 py-2.5 rounded-xl bg-[#229ED9] hover:bg-[#1C8EC5] text-white text-xs font-semibold disabled:opacity-40 transition-colors whitespace-nowrap"
                    >
                      Save Support Link
                    </button>
                  </div>
                  {supportUrlError && (
                    <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                      {supportUrlError}
                    </p>
                  )}
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Active URL:{' '}
                    <a
                      href={telegramSupportUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-mono text-[#229ED9] hover:underline"
                    >
                      {telegramSupportUrl}
                    </a>
                  </div>
                </form>
              </section>
            </div>
          )}

          {/* SERVER FLEET TAB */}
          {activeTab === 'servers' && (
            <AdminServersSection
              fleet={fleet}
              canWrite={perms.serversWrite}
              lastProbeAt={lastProbeAt}
              onProbeUpstream={() => {
                setLastProbeAt(nowTimestamp());
                recordAudit(
                  'Probed all upstream nodes & flushed /v1/servers ETag cache',
                  'server_fleet',
                  'servers',
                  'Upstream fleet probed and ETag cache flushed across all clients.'
                );
              }}
              onCycleNodeStatus={(nodeId) => {
                const node = fleet.find((n) => n.id === nodeId);
                if (!node) return;
                const nextStatus: ServerFleetNode['status'] =
                  node.status === 'online'
                    ? 'maintenance'
                    : node.status === 'maintenance'
                      ? 'offline'
                      : 'online';
                setFleet((prev) =>
                  prev.map((n) => (n.id === nodeId ? { ...n, status: nextStatus } : n))
                );
                recordAudit(
                  `Changed node status to ${nextStatus}`,
                  node.host,
                  'servers',
                  `${node.countryEn} · ${node.cityEn} is now ${nextStatus}.`
                );
              }}
              onAddNode={(draft) => {
                const created: ServerFleetNode = {
                  ...draft,
                  id: `node-${Date.now()}`,
                  loadPct: 12,
                  activeTunnels: 42,
                  status: 'online',
                };
                setFleet((prev) => [created, ...prev]);
                recordAudit(
                  `Registered upstream Group ${draft.groupId} node (${draft.protocol})`,
                  draft.host,
                  'servers',
                  `Published ${draft.countryEn} · ${draft.cityEn} to live fleet.`
                );
              }}
              onDeleteNode={(nodeId) => {
                const node = fleet.find((n) => n.id === nodeId);
                if (!node) return;
                setFleet((prev) => prev.filter((n) => n.id !== nodeId));
                recordAudit(
                  'Removed server node from fleet',
                  node.host,
                  'servers',
                  `Removed ${node.countryEn} · ${node.cityEn} from upstream inventory.`
                );
              }}
            />
          )}

          {/* PROMOS & BROADCAST TAB */}
          {activeTab === 'growth' && (
            <AdminGrowthSection
              promos={promos}
              remoteConfig={remoteConfig}
              canWritePromos={perms.promosWrite}
              canWriteBroadcast={perms.broadcastWrite}
              onAddPromo={(draft) => {
                const created: PromoCodeRecord = {
                  ...draft,
                  id: `prm-${Date.now()}`,
                  usedCount: 0,
                };
                setPromos((prev) => [created, ...prev]);
                recordAudit(
                  `Created promo ${created.code} (${created.kind === 'percent' ? `${created.value}% off` : `+${created.value}d`})`,
                  created.code,
                  'growth',
                  `Promo code ${created.code} is now live.`
                );
              }}
              onTogglePromo={(id) => {
                const p = promos.find((item) => item.id === id);
                if (!p) return;
                setPromos((prev) =>
                  prev.map((item) =>
                    item.id === id ? { ...item, isActive: !item.isActive } : item
                  )
                );
                recordAudit(
                  `${p.isActive ? 'Paused' : 'Activated'} promo code`,
                  p.code,
                  'growth',
                  `Promo code ${p.code} ${p.isActive ? 'paused' : 'activated'}.`
                );
              }}
              onDeletePromo={(id) => {
                const p = promos.find((item) => item.id === id);
                if (!p) return;
                setPromos((prev) => prev.filter((item) => item.id !== id));
                recordAudit('Deleted promo code', p.code, 'growth', `Deleted promo ${p.code}.`);
              }}
              onSaveRemoteConfig={(next) => {
                setRemoteConfig(next);
                recordAudit(
                  `Published remote config (v${next.latestAndroidVersion}, maintenance=${next.maintenanceMode ? 'ON' : 'OFF'})`,
                  'app_remote_config',
                  'growth',
                  'Published remote configuration and broadcast settings to Android clients.'
                );
              }}
            />
          )}

          {/* CATEGORY RULES & NORMALIZER TAB */}
          {activeTab === 'rules' && (
            <NormalizerWorkbench
              rules={rules}
              onToggleRule={(id) => {
                setRules((prev) =>
                  prev.map((r) => (r.id === id ? { ...r, isActive: !r.isActive } : r))
                );
                recordAudit('Toggled category normalization rule', id, 'servers', 'Updated category rule status.');
              }}
              onAddRule={(rule) => {
                setRules((prev) => [...prev, { ...rule, id: `rule-${Date.now()}` }]);
                recordAudit(
                  `Added category rule "${rule.categorySlug}"`,
                  rule.matchValue,
                  'servers',
                  `Added category rule for "${rule.categorySlug}".`
                );
              }}
              onDeleteRule={(id) => {
                setRules((prev) => prev.filter((r) => r.id !== id));
                recordAudit('Removed category rule', id, 'servers', 'Removed category rule.');
              }}
              samples={samples}
              onAddSample={(s) => setSamples((prev) => [s, ...prev])}
              onRemoveSample={(idx) => setSamples((prev) => prev.filter((_, i) => i !== idx))}
            />
          )}

          {/* RBAC & SECURITY TAB */}
          {activeTab === 'security' && (
            <AdminSecuritySection
              currentRole={currentRole}
              onSwitchRole={(role) => {
                setCurrentRole(role);
                setFeedbackBanner(
                  `Active RBAC session switched to ${ROLE_LABELS[role].label} — permissions updated across all tabs.`
                );
              }}
              operators={operators}
              security={securityPolicy}
              auditLogs={auditLogs}
              canManageAdmins={perms.adminsManage}
              canWriteSecurity={perms.securityWrite}
              onAddOperator={(draft) => {
                const created: AdminOperator = {
                  id: `adm-${Date.now()}`,
                  username: draft.username,
                  email: draft.email,
                  role: draft.role,
                  totpEnabled: true,
                  status: 'active',
                  lastLogin: 'Invited (2FA Ready)',
                };
                setOperators((prev) => [...prev, created]);
                recordAudit(
                  `Invited ${ROLE_LABELS[draft.role].label} operator`,
                  draft.username,
                  'security',
                  `Added ${draft.username} (${ROLE_LABELS[draft.role].label}) to admin console.`
                );
              }}
              onToggleOperatorStatus={(id) => {
                const op = operators.find((o) => o.id === id);
                if (!op || op.username === 'admin') return;
                const nextStatus = op.status === 'active' ? 'revoked' : 'active';
                setOperators((prev) =>
                  prev.map((o) => (o.id === id ? { ...o, status: nextStatus } : o))
                );
                recordAudit(
                  `${nextStatus === 'revoked' ? 'Revoked' : 'Restored'} admin operator access`,
                  op.username,
                  'security',
                  `${nextStatus === 'revoked' ? 'Revoked' : 'Restored'} operator ${op.username}.`
                );
              }}
              onSaveSecurityPolicy={(next) => {
                setSecurityPolicy(next);
                recordAudit(
                  `Updated anti-abuse policy (PlayIntegrity=${next.playIntegrityEnforced}, Cooldown=${next.slotRebindCooldownHours}h)`,
                  'security_policy',
                  'security',
                  'Saved anti-abuse and hardening configuration.'
                );
              }}
            />
          )}

          {/* API & DEPLOY SPEC TAB */}
          {activeTab === 'api' && (
            <div className="space-y-6">
              <section className="bg-white dark:bg-[#0D1E3A] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6">
                <div className="mb-4">
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Production Environment Checklist
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Required server secrets for Docker Compose + Nginx TLS 1.2+ deployment in /deploy
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {PRODUCTION_ENV_VARS.map((env) => (
                    <div
                      key={env.key}
                      className="rounded-xl border border-slate-200/80 dark:border-slate-800 px-3.5 py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {env.key}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {env.scope}
                        </div>
                      </div>
                      <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                        Required
                      </span>
                    </div>
                  ))}
                </div>
              </section>

              <section className="bg-white dark:bg-[#0D1E3A] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6">
                <div className="mb-5">
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Backend REST Endpoints (/v1)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    FastAPI (Python 3.12) · PostgreSQL 16 · Redis 7 · Nginx TLS 1.2+ HSTS · Implemented in /backend
                  </p>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                        <th className="py-2.5 pr-4">Method</th>
                        <th className="py-2.5 px-4">Endpoint</th>
                        <th className="py-2.5 px-4">Auth</th>
                        <th className="py-2.5 px-4">Behavior</th>
                        <th className="py-2.5 pl-4 text-right">Copy</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                      {API_ENDPOINTS_SPEC.map((ep) => (
                        <tr key={ep.path} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                          <td className="py-2.5 pr-4 font-mono text-xs font-semibold text-sky-700 dark:text-sky-400 whitespace-nowrap">
                            {ep.method}
                          </td>
                          <td className="py-2.5 px-4 font-mono text-xs text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            {ep.path}
                          </td>
                          <td className="py-2.5 px-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            {ep.scope}
                          </td>
                          <td className="py-2.5 px-4 text-xs text-slate-600 dark:text-slate-300">
                            {ep.summary}
                          </td>
                          <td className="py-2.5 pl-4 text-right">
                            <button
                              type="button"
                              aria-label={`Copy ${ep.path}`}
                              onClick={() => handleCopyEndpoint(ep.path)}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-sky-600 transition-colors"
                            >
                              {copiedPath === ep.path ? (
                                <Check className="w-3.5 h-3.5 text-emerald-500" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
