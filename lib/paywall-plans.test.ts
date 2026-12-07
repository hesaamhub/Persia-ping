import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_RECOMMENDED_PLAN_ID,
  formatDailyPocketPrice,
  formatToman,
  getPlanLabels,
  getSubscriptionPlans,
} from './paywall-plans';

test('getSubscriptionPlans orders yearly first and computes exact anchor strikethrough & savings', () => {
  const plans1 = getSubscriptionPlans(1);
  assert.equal(plans1.length, 3);
  assert.equal(plans1[0].id, 'yearly');
  assert.equal(DEFAULT_RECOMMENDED_PLAN_ID, 'yearly');

  const yearly = plans1[0];
  assert.equal(yearly.priceToman, 1_390_000);
  assert.equal(yearly.anchorPriceToman, 2_160_000); // 180,000 * 12
  assert.equal(yearly.savingsPercent, 36);
  assert.equal(yearly.dailyEquivalentToman, 3_800); // 1,390,000 / 365 = 3808 -> 3800

  const quarterly = plans1[1];
  assert.equal(quarterly.priceToman, 450_000);
  assert.equal(quarterly.anchorPriceToman, 540_000); // 180,000 * 3
  assert.equal(quarterly.savingsPercent, 17);
  assert.equal(quarterly.dailyEquivalentToman, 5_000);

  const monthly = plans1[2];
  assert.equal(monthly.anchorPriceToman, null);
  assert.equal(monthly.savingsPercent, 0);
  assert.equal(monthly.dailyEquivalentToman, 6_000);
});

test('getSubscriptionPlans scales cleanly for 2-user tier with valid anchor math', () => {
  const plans2 = getSubscriptionPlans(2);
  const yearly2 = plans2.find((p) => p.id === 'yearly')!;
  const quarterly2 = plans2.find((p) => p.id === 'quarterly')!;

  assert.equal(yearly2.priceToman, 2_290_000);
  assert.equal(yearly2.anchorPriceToman, 3_480_000); // 290,000 * 12
  assert.equal(yearly2.savingsPercent, 34);
  assert.equal(yearly2.dailyEquivalentToman, 6_300);

  assert.equal(quarterly2.priceToman, 740_000);
  assert.equal(quarterly2.anchorPriceToman, 870_000); // 290,000 * 3
  assert.equal(quarterly2.savingsPercent, 15);
});

test('formatters produce clean Persian and English Toman & daily pocket-change strings', () => {
  assert.equal(formatToman(1_390_000, true), '۱,۳۹۰,۰۰۰ تومان');
  assert.equal(formatToman(1_390_000, false), '1,390,000 Toman');
  assert.equal(formatDailyPocketPrice(3_800, true), 'فقط روزی ۳,۸۰۰ تومان');
  assert.equal(formatDailyPocketPrice(3_800, false), 'Just 3,800 Toman/day');

  const yearly = getSubscriptionPlans(1)[0];
  const faLabels = getPlanLabels(yearly, true);
  assert.ok(faLabels.badge?.includes('۳۶٪'));
});
