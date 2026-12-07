import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPersonalizedSetup } from './onboarding-profile';

test('gaming goal recommends Frankfurt #1 gaming server with manual lock', () => {
  const setup = buildPersonalizedSetup('gaming', 'mci');
  assert.equal(setup.recommendedServer.id, 'de-fra-1');
  assert.equal(setup.recommendedServer.category, 'gaming');
  assert.equal(setup.autoMode, false);
  assert.ok(setup.mirrorHeadlineFa.includes('همراه اول'));
  assert.ok(setup.backupServers.length >= 2);
});

test('iran_abroad goal recommends Iran Gateway server with isIranGateway flag', () => {
  const setup = buildPersonalizedSetup('iran_abroad', 'wifi');
  assert.equal(setup.recommendedServer.id, 'ir-thr-1');
  assert.equal(setup.recommendedServer.isIranGateway, true);
  assert.equal(setup.autoMode, false);
});

test('work goal recommends Zurich clean European IP and streaming recommends Amsterdam', () => {
  const work = buildPersonalizedSetup('work', 'mixed');
  assert.equal(work.recommendedServer.id, 'ch-zrh-1');

  const stream = buildPersonalizedSetup('streaming', 'irancell');
  assert.equal(stream.recommendedServer.id, 'nl-ams-1');
  assert.ok(stream.mirrorSummaryFa.includes('ایرانسل'));
});

test('social goal enables smart autoMode for seamless anti-disruption switching', () => {
  const social = buildPersonalizedSetup('social', 'mixed');
  assert.equal(social.autoMode, true);
  assert.equal(social.recommendedServer.countryCode, 'DE');
});
