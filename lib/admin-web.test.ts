import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
interface AdminModule {
  formatApiError: (data: unknown, statusCode?: number, fallbackMessage?: string) => string;
  formatToman: (amount: unknown) => string;
  formatRoleLabel: (role: string) => string;
  buildCsvCell: (value: unknown) => string;
  containsIranFlag: (text: unknown) => boolean;
  hasRole: (...allowed: string[]) => boolean;
  roleAllows: (role: string | null | undefined, ...allowed: string[]) => boolean;
  renderLiveStrip: (overview: unknown, strip: HTMLElement) => HTMLElement;
  buildLoginPayload: (
    username: unknown, password: unknown, rawCode: unknown
  ) => { username: string; password: string; totp_code?: string; backup_code?: string } | null;
  resolveLoginOutcome: (res: unknown) => { step: string; message?: string; token?: string; admin?: unknown };
  panelSyncSummary: (metrics: unknown) => {
    pending: number; failed: number; level: string; text: string; hidden: boolean;
  };
}

const adminApp = require('../backend/admin_web/app.js') as AdminModule;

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

/* -------------------- Behaviour: login, RBAC and the panel-sync queue -------------------- */
/* These exercise the console's decision logic directly instead of grepping app.js: the
   finding this closes is "green tests that never touch the failure path". */

test('buildLoginPayload sends a 6-digit code as TOTP and anything else as a backup code', () => {
  assert.deepEqual(adminApp.buildLoginPayload(' Owner ', 'pw', '123456'), {
    username: 'Owner', password: 'pw', totp_code: '123456',
  });
  assert.deepEqual(adminApp.buildLoginPayload('owner', 'pw', 'AAA-BBB'), {
    username: 'owner', password: 'pw', backup_code: 'AAA-BBB',
  });
  assert.deepEqual(adminApp.buildLoginPayload('owner', 'pw', ''), { username: 'owner', password: 'pw' });
  assert.deepEqual(adminApp.buildLoginPayload('owner', 'pw', null), { username: 'owner', password: 'pw' });
});

test('buildLoginPayload refuses an incomplete credential pair instead of calling the API', () => {
  assert.equal(adminApp.buildLoginPayload('', 'pw', ''), null);
  assert.equal(adminApp.buildLoginPayload('owner', '', ''), null);
  assert.equal(adminApp.buildLoginPayload(null, null, null), null);
  // A whitespace-only username trims to empty and must not be sent either.
  assert.equal(adminApp.buildLoginPayload('   ', 'pw', ''), null);
});

test('resolveLoginOutcome distinguishes setup, success and a malformed 200 body', () => {
  assert.deepEqual(adminApp.resolveLoginOutcome({ totp_setup_required: true }), { step: 'totp_setup' });
  assert.deepEqual(adminApp.resolveLoginOutcome({ access_token: 'jwt', admin: { role: 'owner' } }), {
    step: 'authenticated', token: 'jwt', admin: { role: 'owner' },
  });
  // A 200 without a token (proxy HTML page, empty JSON) must surface as an error, not a hang.
  assert.equal(adminApp.resolveLoginOutcome({}).step, 'error');
  assert.equal(adminApp.resolveLoginOutcome(null).step, 'error');
  assert.equal(adminApp.resolveLoginOutcome('<html>').step, 'error');
  assert.ok(adminApp.resolveLoginOutcome({}).message);
});

test('roleAllows implements the admin RBAC ladder without leaking super_admin privileges', () => {
  assert.equal(adminApp.roleAllows('super_admin', 'finance'), true);
  assert.equal(adminApp.roleAllows('finance', 'finance', 'support'), true);
  assert.equal(adminApp.roleAllows('support', 'finance'), false);
  assert.equal(adminApp.roleAllows('viewer', 'finance', 'support'), false);
  // An unknown/absent operator can never reach a mutating panel.
  assert.equal(adminApp.roleAllows('', 'finance'), false);
  assert.equal(adminApp.roleAllows(null, 'finance'), false);
  assert.equal(adminApp.roleAllows(undefined), false);
  assert.equal(adminApp.roleAllows('operator'), false);
});

test('hasRole falls back to deny when no operator is signed in', () => {
  // Outside a browser there is no `state.admin`, so every capability check must be false.
  assert.equal(adminApp.hasRole('finance'), false);
  assert.equal(adminApp.hasRole('super_admin'), false);
});

test('panelSyncSummary escalates the outbox counters into an operator-visible state', () => {
  assert.deepEqual(
    adminApp.panelSyncSummary({ panel_sync_pending_jobs: 0, panel_sync_failed_jobs: 0 }),
    { pending: 0, failed: 0, level: 'ok', text: 'Panel queue clear', hidden: true },
  );
  const queued = adminApp.panelSyncSummary({ panel_sync_pending_jobs: 3, panel_sync_failed_jobs: 0 });
  assert.equal(queued.hidden, false);
  assert.equal(queued.level, 'warn');
  assert.equal(queued.pending, 3);
  assert.ok(queued.text.includes('3 panel changes queued'), queued.text);

  const failed = adminApp.panelSyncSummary({ panel_sync_pending_jobs: 3, panel_sync_failed_jobs: 1 });
  assert.equal(failed.level, 'err', 'an exhausted job outranks a queued one');
  assert.ok(failed.text.includes('needs recovery'), failed.text);
  assert.equal(adminApp.panelSyncSummary({ panel_sync_failed_jobs: 1 }).pending, 0);

  // Missing metrics (older backend) must read as "clear", never as NaN.
  const empty = adminApp.panelSyncSummary(undefined);
  assert.equal(empty.hidden, true);
  assert.equal(Number.isNaN(empty.pending), false);
});

test('renderLiveStrip paints the real panel-queue state into a DOM strip (jsdom)', async () => {
  // Behavioural coverage, not a source grep: load the console inside a real DOM and assert
  // what an operator actually sees for each queue state returned by GET /admin/api/overview.
  const { JSDOM } = await import('jsdom');
  // An explicit origin is required, not cosmetic: jsdom gives a document loaded without a
  // `url` an opaque origin, and `window.localStorage` is then unavailable (undefined on
  // jsdom 26, a thrown "localStorage is not available for opaque origins" on others). The
  // console reads localStorage for its theme preference, so without a real origin this test
  // passes on Node 22 and fails on Node 20 (package.json declares node >=20).
  const dom = new JSDOM(
    '<div id="liveStatusStrip" class="live-strip"></div>' +
    '<span id="pendingOrdersBadge" class="nav-badge hidden">0</span>',
    { runScripts: 'outside-only', url: 'https://admin.example.test/' }
  );
  // Fail loudly instead of silently degrading if the origin ever stops working.
  assert.ok(dom.window.localStorage, 'jsdom must expose localStorage for a real origin');
  const g = globalThis as Record<string, unknown>;
  const previous = { window: g.window, document: g.document, localStorage: g.localStorage };
  g.window = dom.window;
  g.document = dom.window.document;
  g.localStorage = dom.window.localStorage;
  try {
    const resolved = require.resolve('../backend/admin_web/app.js');
    delete require.cache[resolved];
    const app = require('../backend/admin_web/app.js') as AdminModule;
    assert.equal(typeof app.renderLiveStrip, 'function', 'app.js must export renderLiveStrip for DOM tests');

  const strip = dom.window.document.getElementById('liveStatusStrip') as HTMLElement;
  const queued = app.renderLiveStrip(
    { metrics: { panel_configured: true, panel_reachable: false, panel_sync_pending_jobs: 2, today_revenue_toman: 0 } },
    strip
  );
  const chips = [...queued.querySelectorAll('span')].map((n) => (n.textContent || '').trim());
  assert.ok(chips.includes('2 panel changes queued for retry'), chips.join(' | '));
  assert.ok(queued.querySelector('span.strip-warn'), 'a queued backlog must render as a warning');
  assert.ok(chips.some((t) => t.startsWith('Degraded')), 'an unreachable panel must stay visible');

  const failed = app.renderLiveStrip(
    { metrics: { panel_configured: true, panel_reachable: true, panel_sync_failed_jobs: 1 } },
    strip
  );
  assert.ok(failed.querySelector('span.strip-err'), 'an exhausted job must render as an error');
  assert.ok(
    [...failed.querySelectorAll('span')].some((n) => (n.textContent || '').includes('needs recovery')),
    [...failed.querySelectorAll('span')].map((n) => n.textContent).join(' | ')
  );

  // A clear queue renders no chip, and the strip must not keep stale text.
  const clear = app.renderLiveStrip({ metrics: { panel_configured: true, panel_reachable: true } }, strip);
  const clearText = [...clear.querySelectorAll('span')].map((n) => n.textContent || '').join(' ');
  assert.ok(!/panel (change|sync)/.test(clearText), `stale queue chip survived: ${clearText}`);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete g[key];
      else g[key] = value;
    }
  }
});
