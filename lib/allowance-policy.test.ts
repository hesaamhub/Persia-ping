import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_DAILY_ALLOWANCE_POLICY,
  computeAllowanceSnapshot,
  computeSessionTelemetry,
  filterAndSortServers,
  formatDataVolume,
  formatDataVolumeCompact,
  formatResetCountdown,
  sanitizeAllowancePolicy,
} from './allowance-policy';
import { ALL_SERVER_NODES } from './preview-servers';

test('default policy enforces 3 days of 1 GB/day trial then 100 MB/day forever', () => {
  assert.equal(DEFAULT_DAILY_ALLOWANCE_POLICY.trialDays, 3);
  assert.equal(DEFAULT_DAILY_ALLOWANCE_POLICY.trialDailyMb, 1024);
  assert.equal(DEFAULT_DAILY_ALLOWANCE_POLICY.postTrialDailyMb, 100);
  assert.deepEqual(DEFAULT_DAILY_ALLOWANCE_POLICY.trialGroupIds, [1, 6]);
});

test('trial days 1..3 grant 1024 MB daily and day 4+ drops to 100 MB forever', () => {
  const day2 = computeAllowanceSnapshot({
    policy: DEFAULT_DAILY_ALLOWANCE_POLICY,
    tier: 'trial',
    trialDayNumber: 2,
    usedMb: 256,
    secondsUntilReset: 32030,
  });
  assert.equal(day2.isTrialPhase, true);
  assert.equal(day2.dailyLimitMb, 1024);
  assert.equal(day2.remainingMb, 768);
  assert.equal(day2.usageRatio, 0.25);
  assert.equal(day2.isExhausted, false);
  assert.equal(day2.resetCountdown, '08:53:50');

  // Day 4 automatically transitions to post-trial 100 MB/day tier
  const day4 = computeAllowanceSnapshot({
    policy: DEFAULT_DAILY_ALLOWANCE_POLICY,
    tier: 'trial',
    trialDayNumber: 4,
    usedMb: 40,
    secondsUntilReset: 3600,
  });
  assert.equal(day4.isTrialPhase, false);
  assert.equal(day4.isPostTrialFree, true);
  assert.equal(day4.dailyLimitMb, 100);
  assert.equal(day4.remainingMb, 60);
  assert.equal(day4.isExhausted, false);
});

test('exhausted daily allowance flags isExhausted and clamps usage ratio to 1', () => {
  const exhausted = computeAllowanceSnapshot({
    policy: DEFAULT_DAILY_ALLOWANCE_POLICY,
    tier: 'free_forever',
    usedMb: 120,
    secondsUntilReset: 90,
  });
  assert.equal(exhausted.dailyLimitMb, 100);
  assert.equal(exhausted.remainingMb, 0);
  assert.equal(exhausted.usageRatio, 1);
  assert.equal(exhausted.isExhausted, true);
  assert.equal(exhausted.resetCountdown, '00:01:30');
});

test('unlimited tier never exhausts and reports Infinity remaining', () => {
  const paid = computeAllowanceSnapshot({
    policy: DEFAULT_DAILY_ALLOWANCE_POLICY,
    tier: 'unlimited',
    usedMb: 8500,
    secondsUntilReset: 0,
  });
  assert.equal(paid.isUnlimited, true);
  assert.equal(paid.isExhausted, false);
  assert.equal(paid.remainingMb, Infinity);
});

test('sanitizeAllowancePolicy strips gaming group 7 and clamps bounds', () => {
  const clean = sanitizeAllowancePolicy({
    trialDays: 99,
    trialDailyMb: 50,
    postTrialDailyMb: -20,
    trialGroupIds: [1, 6, 7],
  });
  assert.equal(clean.trialDays, 30);
  assert.equal(clean.trialDailyMb, 100);
  assert.equal(clean.postTrialDailyMb, 0);
  assert.deepEqual(clean.trialGroupIds, [1, 6]);
});

test('formatters produce clean bilingual volume and countdown strings', () => {
  assert.equal(formatDataVolume(1024, true), '۱ گیگابایت');
  assert.equal(formatDataVolume(1024, false), '1 GB');
  assert.equal(formatDataVolume(100, true), '۱۰۰ مگابایت');
  assert.equal(formatDataVolumeCompact(1024), '1 GB');
  assert.equal(formatDataVolumeCompact(240), '240 MB');
  assert.equal(formatResetCountdown(32030), '08:53:50');
});

test('filterAndSortServers supports bilingual spotlight queries and ping/alpha/popular sort', () => {
  const swedenFa = filterAndSortServers(ALL_SERVER_NODES, 'سوئد', 'popular', true);
  assert.ok(swedenFa.length >= 2);
  assert.ok(swedenFa.every((n) => n.countryCode === 'SE'));

  const byPing = filterAndSortServers(ALL_SERVER_NODES, '', 'ping', false);
  for (let i = 1; i < byPing.length; i++) {
    assert.ok(byPing[i - 1].pingMs <= byPing[i].pingMs);
  }

  const byAlpha = filterAndSortServers(ALL_SERVER_NODES, '', 'alpha', false);
  assert.equal(byAlpha[0].countryEn, 'Austria');
});

test('computeSessionTelemetry returns deterministic live metrics when connected', () => {
  const idle = computeSessionTelemetry(0, 28);
  assert.equal(idle.downloadMbps, 0);
  assert.equal(idle.sessionDataMb, 0);

  const live = computeSessionTelemetry(50, 28);
  assert.equal(live.protocol, 'VLESS · Reality');
  assert.ok(live.downloadMbps > 50);
  assert.ok(live.uploadMbps > 15);
  assert.equal(live.sessionDataMb, 21);
});
