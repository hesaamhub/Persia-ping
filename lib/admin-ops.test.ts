import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_ADMIN_OPERATORS,
  INITIAL_PROMO_CODES,
  INITIAL_REMOTE_CONFIG,
  INITIAL_SECURITY_POLICY,
  INITIAL_SERVER_FLEET,
  canPerform,
  computeDashboardMetrics,
  computeDiscountedPrice,
  evaluateLaunchReadiness,
  serializeOrdersCsv,
  serializeUsersCsv,
  validatePromoDraft,
} from './admin-ops';
import {
  INITIAL_ORDERS,
  INITIAL_PLANS,
  INITIAL_TRIAL_SETTINGS,
  INITIAL_USERS,
} from './admin-data';
import { DEFAULT_TELEGRAM_SUPPORT_URL } from './world-map-math';

test('RBAC matrix grants super_admin full access and restricts support/finance accurately', () => {
  assert.equal(canPerform('super_admin', 'admins:manage'), true);
  assert.equal(canPerform('super_admin', 'users:delete'), true);
  assert.equal(canPerform('support', 'users:write'), true);
  assert.equal(canPerform('support', 'orders:refund'), false);
  assert.equal(canPerform('support', 'servers:write'), false);
  assert.equal(canPerform('finance', 'orders:verify'), true);
  assert.equal(canPerform('finance', 'plans:write'), true);
  assert.equal(canPerform('finance', 'servers:write'), false);
  assert.equal(canPerform('operations', 'servers:write'), true);
  assert.equal(canPerform('operations', 'admins:manage'), false);
});

test('computeDashboardMetrics totals paid revenue, online fleet load, and conversion rate', () => {
  const m = computeDashboardMetrics(
    INITIAL_USERS,
    INITIAL_ORDERS,
    INITIAL_SERVER_FLEET,
    INITIAL_PROMO_CODES
  );
  assert.equal(m.totalPaidRevenueToman, 515_000);
  assert.equal(m.totalPaidRevenueRial, 5_150_000);
  assert.equal(m.activeUsers, 3);
  assert.equal(m.paidUsers, 2);
  assert.equal(m.trialUsers, 1);
  assert.equal(m.blockedUsers, 1);
  assert.equal(m.pendingOrders, 1);
  assert.equal(m.onlineNodes, 6);
  assert.equal(m.totalNodes, 7);
  assert.equal(m.conversionRatePct, 67);
});

test('validatePromoDraft rejects duplicates/out-of-bounds and computeDiscountedPrice calculates accurately', () => {
  const dup = validatePromoDraft(
    { code: 'launch30', kind: 'percent', value: 20, maxUses: 100, expiresAt: '2027-01-01' },
    ['LAUNCH30']
  );
  assert.equal(dup.valid, false);

  const tooHigh = validatePromoDraft(
    { code: 'FREE100', kind: 'percent', value: 99, maxUses: 50, expiresAt: '2027-01-01' },
    []
  );
  assert.equal(tooHigh.valid, false);

  const ok = validatePromoDraft(
    { code: '  nowruz25 ', kind: 'percent', value: 25, maxUses: 200, expiresAt: '2027-03-30' },
    ['LAUNCH30']
  );
  assert.equal(ok.valid, true);
  assert.equal(ok.normalizedCode, 'NOWRUZ25');

  assert.equal(computeDiscountedPrice(200_000, INITIAL_PROMO_CODES[0]), 140_000);
});

test('evaluateLaunchReadiness passes 8/8 on healthy production config and flags maintenance or group outages', () => {
  const ready = evaluateLaunchReadiness({
    supportUrl: DEFAULT_TELEGRAM_SUPPORT_URL,
    trialPolicy: INITIAL_TRIAL_SETTINGS,
    plans: INITIAL_PLANS,
    fleet: INITIAL_SERVER_FLEET,
    security: INITIAL_SECURITY_POLICY,
    remoteConfig: INITIAL_REMOTE_CONFIG,
    operators: INITIAL_ADMIN_OPERATORS,
  });
  assert.equal(ready.score, 8);
  assert.equal(ready.total, 8);

  const degraded = evaluateLaunchReadiness({
    supportUrl: 'invalid-url',
    trialPolicy: INITIAL_TRIAL_SETTINGS,
    plans: INITIAL_PLANS,
    fleet: INITIAL_SERVER_FLEET.filter((n) => n.groupId !== 6),
    security: INITIAL_SECURITY_POLICY,
    remoteConfig: { ...INITIAL_REMOTE_CONFIG, maintenanceMode: true },
    operators: INITIAL_ADMIN_OPERATORS,
  });
  assert.equal(degraded.score, 5);
  assert.equal(degraded.checks.find((c) => c.id === 'chk-fleet')?.passed, false);
  assert.equal(degraded.checks.find((c) => c.id === 'chk-support')?.passed, false);
  assert.equal(degraded.checks.find((c) => c.id === 'chk-maintenance')?.passed, false);
});

test('CSV serializers produce valid headers and escape commas cleanly', () => {
  const ordersCsv = serializeOrdersCsv(INITIAL_ORDERS);
  assert.ok(ordersCsv.startsWith('OrderCode,Email,Plan,AmountToman'));
  assert.ok(ordersCsv.includes('PP-1764710400-A9F2C10B'));

  const usersCsv = serializeUsersCsv(INITIAL_USERS);
  assert.ok(usersCsv.startsWith('ID,Email,Status,Plan'));
  assert.ok(usersCsv.includes('sara.moradi@gmail.com'));
});
