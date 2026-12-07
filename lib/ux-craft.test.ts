import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CONNECTION_HANDSHAKE_STAGES,
  HANDSHAKE_TOTAL_DURATION_MS,
  hasActiveLocationFilters,
  localizeNumber,
  triggerHaptic,
  validateEmailDetailed,
} from './ux-craft';

test('CONNECTION_HANDSHAKE_STAGES defines 3 monotonically timed bilingual stages within budget', () => {
  assert.equal(CONNECTION_HANDSHAKE_STAGES.length, 3);
  assert.equal(CONNECTION_HANDSHAKE_STAGES[0].delayMs, 0);
  assert.ok(CONNECTION_HANDSHAKE_STAGES[1].delayMs > CONNECTION_HANDSHAKE_STAGES[0].delayMs);
  assert.ok(CONNECTION_HANDSHAKE_STAGES[2].delayMs > CONNECTION_HANDSHAKE_STAGES[1].delayMs);
  assert.ok(HANDSHAKE_TOTAL_DURATION_MS > CONNECTION_HANDSHAKE_STAGES[2].delayMs);
  for (const stage of CONNECTION_HANDSHAKE_STAGES) {
    assert.ok(stage.labelFa.length > 0 && stage.labelEn.length > 0);
    assert.ok(stage.detailFa.length > 0 && stage.detailEn.length > 0);
  }
});

test('validateEmailDetailed returns specific actionable errors for every invalid shape', () => {
  const emptyFa = validateEmailDetailed('   ', true);
  assert.equal(emptyFa.valid, false);
  assert.equal(emptyFa.reason, 'empty');
  assert.ok(emptyFa.message?.includes('۶'));

  const noAt = validateEmailDetailed('ali.reza', true);
  assert.equal(noAt.valid, false);
  assert.equal(noAt.reason, 'missing_at');
  assert.ok(noAt.message?.includes('@'));

  const noDot = validateEmailDetailed('ali@gmail', false);
  assert.equal(noDot.valid, false);
  assert.equal(noDot.reason, 'missing_domain');
  assert.ok(noDot.message?.includes('gmail.com'));

  const withSpace = validateEmailDetailed('ali @gmail.com', false);
  assert.equal(withSpace.valid, false);
  assert.equal(withSpace.reason, 'invalid_format');

  const ok = validateEmailDetailed('user@persiaping.app', true);
  assert.equal(ok.valid, true);
  assert.equal(ok.reason, 'ok');
  assert.equal(ok.message, null);
});

test('localizeNumber uses Persian digits in fa mode and ASCII digits in en mode', () => {
  assert.equal(localizeNumber(3, true), '۳');
  assert.equal(localizeNumber('100', true), '۱۰۰');
  assert.equal(localizeNumber(3, false), '3');
  assert.equal(localizeNumber('100', false), '100');
});

test('hasActiveLocationFilters flags any non-default category or sort mode', () => {
  assert.equal(hasActiveLocationFilters('all', 'popular'), false);
  assert.equal(hasActiveLocationFilters('gaming', 'popular'), true);
  assert.equal(hasActiveLocationFilters('all', 'ping'), true);
  assert.equal(hasActiveLocationFilters('fav', 'alpha'), true);
});

test('triggerHaptic safely no-ops in Node environment without navigator.vibrate', () => {
  assert.equal(triggerHaptic('tap'), false);
  assert.equal(triggerHaptic('success'), false);
});
