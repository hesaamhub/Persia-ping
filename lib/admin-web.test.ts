import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const adminApp = require('../backend/admin_web/app.js') as {
  formatApiError: (data: unknown, statusCode?: number, fallbackMessage?: string) => string;
  formatToman: (amount: unknown) => string;
  formatRoleLabel: (role: string) => string;
  buildCsvCell: (value: unknown) => string;
  containsIranFlag: (text: unknown) => boolean;
};

const adminDir = path.resolve(process.cwd(), 'backend/admin_web');
const indexHtml = fs.readFileSync(path.join(adminDir, 'index.html'), 'utf8');
const appJs = fs.readFileSync(path.join(adminDir, 'app.js'), 'utf8');

test('formatApiError formats FastAPI 422 validation arrays without [object Object]', () => {
  const pydantic422 = {
    detail: [
      { loc: ['body', 'trial_daily_mb'], msg: 'Input should be greater than or equal to 100' },
      { loc: ['body', 'post_trial_daily_mb'], msg: 'Input should be greater than or equal to 10' },
    ],
  };
  const msg = adminApp.formatApiError(pydantic422, 422);
  assert.ok(msg.includes('trial_daily_mb: Input should be greater than or equal to 100'));
  assert.ok(msg.includes('post_trial_daily_mb: Input should be greater than or equal to 10'));
  assert.ok(!msg.includes('[object Object]'));
});

test('formatApiError handles string, nested object, and HTTP fallback cleanly', () => {
  assert.equal(adminApp.formatApiError({ detail: 'Invalid 2FA code' }, 401), 'Invalid 2FA code');
  assert.equal(adminApp.formatApiError({ detail: { message: 'Quota exceeded' } }, 429), 'Quota exceeded');
  assert.equal(adminApp.formatApiError(null, 503), 'Request failed (HTTP 503)');
  assert.ok(!adminApp.formatApiError({ detail: { code: 'ERR_X' } }, 400).includes('[object Object]'));
});

test('buildCsvCell neutralizes spreadsheet formula injection', () => {
  assert.equal(adminApp.buildCsvCell('=CMD()'), `"'=CMD()"`);
  assert.equal(adminApp.buildCsvCell('+123'), `"'+123"`);
  assert.equal(adminApp.buildCsvCell('user@example.com'), '"user@example.com"');
});

test('containsIranFlag detects Iran flag emoji and allows neutral labels', () => {
  assert.equal(adminApp.containsIranFlag('🇮🇷 Iran Gateway'), true);
  assert.equal(adminApp.containsIranFlag('Iran Gateway · For Iranians abroad'), false);
});

test('admin_web enforces strict CSP (no inline scripts, event handlers, or unsafe HTML sinks)', () => {
  // No inline event handlers in HTML
  assert.equal(/\son[a-z]+\s*=/i.test(indexHtml), false, 'Found inline event handler in index.html');
  // No inline script blocks (only external <script src="/app.js" defer></script>)
  const scriptMatches = [...indexHtml.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  assert.equal(scriptMatches.length, 1);
  assert.ok(/src="\/app\.js"/i.test(scriptMatches[0][1]));
  assert.equal(scriptMatches[0][2].trim(), '');
  // No inline style attributes in HTML
  assert.equal(/\sstyle\s*=/i.test(indexHtml), false, 'Found inline style attribute in index.html');
  // No innerHTML / outerHTML / eval / document.write in app.js
  assert.equal(/\.(innerHTML|outerHTML)\b|document\.write\b|\beval\s*\(|new\s+Function\b/.test(appJs), false);
});

test('admin_web contains zero mock preview controls or fake launch/node telemetry', () => {
  const combined = indexHtml + '\n' + appJs;
  assert.equal(/Open Interactive Preview/i.test(combined), false);
  assert.equal(/Launch\s*8\/8\s*Ready|Launch\s+ready/i.test(combined), false);
  assert.equal(/Nodes\s+online|Server Fleet Online/i.test(combined), false);
  assert.equal(/rbac-switch/i.test(combined), false);
  // JWT token must never be saved to localStorage/sessionStorage
  assert.equal(/localStorage\.setItem\([^)]*token|sessionStorage\.setItem\([^)]*token/i.test(appJs), false);
});
