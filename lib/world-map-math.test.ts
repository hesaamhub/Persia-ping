import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeMapCameraTransform,
  getCountryNumericId,
  getZoomForCountry,
  normalizeTelegramSupportUrl,
} from './world-map-math';

test('computeMapCameraTransform centers target point at exact anchor coordinates', () => {
  const viewportWidth = 392;
  const viewportHeight = 420;
  const cases = [
    { name: 'Iran (Tehran)', targetX: 615.4, targetY: 162.8, zoom: getZoomForCountry('IR') },
    { name: 'Germany (Frankfurt)', targetX: 502.1, targetY: 121.3, zoom: getZoomForCountry('DE') },
    { name: 'USA (New York)', targetX: 294.7, targetY: 147.2, zoom: getZoomForCountry('US') },
    { name: 'Singapore', targetX: 760.2, targetY: 256.5, zoom: getZoomForCountry('SG') },
  ];

  for (const c of cases) {
    const cam = computeMapCameraTransform({
      targetX: c.targetX,
      targetY: c.targetY,
      viewportWidth,
      viewportHeight,
      zoom: c.zoom,
      anchorXRatio: 0.5,
      anchorYRatio: 0.62,
    });

    const renderedX = c.targetX * cam.scale + cam.tx;
    const renderedY = c.targetY * cam.scale + cam.ty;

    assert.ok(
      Math.abs(renderedX - viewportWidth * 0.5) < 1e-6,
      `${c.name} X not centered: got ${renderedX}`
    );
    assert.ok(
      Math.abs(renderedY - viewportHeight * 0.62) < 1e-6,
      `${c.name} Y not centered: got ${renderedY}`
    );
  }
});

test('getCountryNumericId resolves ISO numeric IDs for Iran and VPN server countries', () => {
  assert.equal(getCountryNumericId('IR'), '364');
  assert.equal(getCountryNumericId('de'), '276');
  assert.equal(getCountryNumericId('US'), '840');
  assert.equal(getCountryNumericId('SG'), '702');
  assert.equal(getCountryNumericId('XX'), null);
});

test('normalizeTelegramSupportUrl accepts @handle, t.me, and https://t.me links', () => {
  const fromAt = normalizeTelegramSupportUrl('@persiaping_help');
  assert.equal(fromAt.valid, true);
  assert.equal(fromAt.url, 'https://t.me/persiaping_help');
  assert.equal(fromAt.handle, '@persiaping_help');

  const fromBare = normalizeTelegramSupportUrl('t.me/Echclub_Admin');
  assert.equal(fromBare.valid, true);
  assert.equal(fromBare.url, 'https://t.me/Echclub_Admin');

  const fromFull = normalizeTelegramSupportUrl('https://telegram.me/PersiaPingSupport');
  assert.equal(fromFull.valid, true);
  assert.equal(fromFull.url, 'https://t.me/PersiaPingSupport');
});

test('normalizeTelegramSupportUrl rejects unsafe schemes and non-Telegram domains', () => {
  assert.equal(normalizeTelegramSupportUrl('javascript:alert(1)').valid, false);
  assert.equal(normalizeTelegramSupportUrl('https://evil.example.com/phish').valid, false);
  assert.equal(normalizeTelegramSupportUrl('   ').valid, false);
  assert.equal(normalizeTelegramSupportUrl('https://t.me/').valid, false);
});
