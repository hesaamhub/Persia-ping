import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CATEGORY_RULES,
  IRAN_FLAG,
  IRAN_SUBTITLE_EN,
  IRAN_SUBTITLE_FA,
  computeStableServerId,
  normalizeServerSamples,
  type RawServerSample,
} from './normalizer';

test('normalizer strips echVPN, fun suffixes, and removes Iran flag everywhere', () => {
  const samples: RawServerSample[] = [
    { groupId: 1, protocol: 'vless', section: 'outbounds', rawTag: '🇳🇱🇮🇷 Amsterdam Crown echVPN' },
    { groupId: 6, protocol: 'vless', section: 'outbounds', rawTag: '🇮🇷 Tehran Hummus echVPN' },
    { groupId: 7, protocol: 'wireguard', section: 'endpoints', rawTag: '🇩🇪 Frankfurt Gaming Pro' },
  ];

  const result = normalizeServerSamples(samples, DEFAULT_CATEGORY_RULES, [1, 6, 7]);
  const serialized = JSON.stringify(result);

  assert.equal(serialized.includes(IRAN_FLAG), false);
  assert.equal(serialized.includes('echVPN'), false);
  assert.equal(serialized.includes('Crown'), false);
  assert.equal(serialized.includes('Hummus'), false);

  const nl = result.servers[0];
  assert.equal(nl.labelEn, 'Amsterdam 1');
  assert.equal(nl.flag, '🇳🇱');
  assert.equal(nl.categories.includes('disruption'), true);

  const ir = result.servers[1];
  assert.equal(ir.flag, null);
  assert.equal(ir.iconType, 'shield');
  assert.equal(ir.labelEn, 'Tehran 1');
  assert.equal(ir.subtitleFa, IRAN_SUBTITLE_FA);
  assert.equal(ir.subtitleEn, IRAN_SUBTITLE_EN);

  const wg = result.servers[2];
  assert.equal(wg.section, 'endpoints');
  assert.equal(wg.categories.includes('gaming'), true);

  // Streaming has 0 servers so it must be hidden
  const slugs = result.categories.map((c) => c.slug);
  assert.equal(slugs.includes('streaming'), false);
});

test('trial group filter excludes Gaming group 7 and keeps Groups 1 & 6', () => {
  const samples: RawServerSample[] = [
    { groupId: 1, protocol: 'vless', section: 'outbounds', rawTag: '🇳🇱 Amsterdam' },
    { groupId: 6, protocol: 'vless', section: 'outbounds', rawTag: '🇮🇷 Tehran' },
    { groupId: 7, protocol: 'wireguard', section: 'endpoints', rawTag: '🇩🇪 Frankfurt WG' },
  ];

  const trialResult = normalizeServerSamples(samples, DEFAULT_CATEGORY_RULES, [1, 6]);
  assert.equal(trialResult.servers.length, 2);
  assert.equal(trialResult.categories.some((c) => c.slug === 'gaming'), false);
  assert.equal(trialResult.categories.some((c) => c.slug === 'iran'), true);
});

test('stable server IDs remain identical across whitespace/casing differences', () => {
  const a = computeStableServerId(1, '🇳🇱 Amsterdam Crown', 'vless');
  const b = computeStableServerId(1, '  🇳🇱  amsterdam   crown ', 'VLESS');
  assert.equal(a, b);
  assert.equal(a.startsWith('srv_'), true);
});
