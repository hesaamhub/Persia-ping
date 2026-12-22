import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const FLUTTER_LIB = path.join(ROOT, 'flutter_app', 'lib');
const FLUTTER_TEST = path.join(ROOT, 'flutter_app', 'test', 'app_test.dart');
const FLUTTER_VISUAL_TEST = path.join(ROOT, 'flutter_app', 'test', 'visual_snapshot_test.dart');

function collectDartFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectDartFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.dart')) {
      results.push(full);
    }
  }
  return results.sort();
}

/**
 * Strips comments and string literals (including raw and triple-quoted Dart strings)
 * so delimiter balance checks never false-positive on punctuation inside text.
 */
function stripDartStringsAndComments(source: string): string {
  let out = '';
  let i = 0;
  const n = source.length;
  while (i < n) {
    const ch = source[i];
    const next = source[i + 1] ?? '';

    // Single-line comment
    if (ch === '/' && next === '/') {
      while (i < n && source[i] !== '\n') i++;
      out += '\n';
      continue;
    }

    // Block comment
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < n && !(source[i] === '*' && source[i + 1] === '/')) i++;
      i += 2;
      continue;
    }

    // Raw string prefix r'...' or r"..."
    const isRaw = ch === 'r' && (next === '\'' || next === '"');
    const quoteIdx = isRaw ? i + 1 : i;
    const q = source[quoteIdx];
    if (q === '\'' || q === '"') {
      const triple = source[quoteIdx + 1] === q && source[quoteIdx + 2] === q;
      i = quoteIdx + (triple ? 3 : 1);
      while (i < n) {
        if (!isRaw && source[i] === '\\') {
          i += 2;
          continue;
        }
        if (triple) {
          if (source[i] === q && source[i + 1] === q && source[i + 2] === q) {
            i += 3;
            break;
          }
        } else if (source[i] === q) {
          i += 1;
          break;
        }
        i += 1;
      }
      out += ' ';
      continue;
    }

    out += ch;
    i += 1;
  }
  return out;
}

function assertBalancedDelimiters(filePath: string, source: string) {
  const cleaned = stripDartStringsAndComments(source);
  const stack: string[] = [];
  const pairs: Record<string, string> = { ')': '(', ']': '[', '}': '{' };

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (ch === '(' || ch === '[' || ch === '{') {
      stack.push(ch);
    } else if (ch === ')' || ch === ']' || ch === '}') {
      const top = stack.pop();
      assert.equal(
        top,
        pairs[ch],
        `Unbalanced '${ch}' in ${path.relative(ROOT, filePath)} (stack top: ${top ?? 'empty'})`,
      );
    }
  }
  assert.equal(
    stack.length,
    0,
    `Unclosed delimiter(s) ${stack.join('')} in ${path.relative(ROOT, filePath)}`,
  );
}

test('all Flutter Dart files have balanced delimiters and valid relative imports', () => {
  const dartFiles = [...collectDartFiles(FLUTTER_LIB), FLUTTER_TEST, FLUTTER_VISUAL_TEST];
  assert.ok(dartFiles.length >= 22, `Expected >= 22 Dart files, found ${dartFiles.length}`);

  const importRe = /^\s*import\s+['"]([^'"]+)['"]\s*;/gm;

  for (const file of dartFiles) {
    const content = fs.readFileSync(file, 'utf8');
    assertBalancedDelimiters(file, content);

    let match: RegExpExecArray | null;
    while ((match = importRe.exec(content)) !== null) {
      const target = match[1];
      if (target.startsWith('dart:') || target.startsWith('package:')) {
        if (target.startsWith('package:persia_ping/')) {
          const rel = target.slice('package:persia_ping/'.length);
          const resolved = path.join(FLUTTER_LIB, rel);
          assert.ok(
            fs.existsSync(resolved),
            `Broken package import '${target}' in ${path.relative(ROOT, file)}`,
          );
        }
        continue;
      }
      const resolved = path.resolve(path.dirname(file), target);
      assert.ok(
        fs.existsSync(resolved),
        `Broken relative import '${target}' in ${path.relative(ROOT, file)}`,
      );
    }
  }
});

test('Flutter client contains zero deprecated .withOpacity() calls and zero Iran flag emojis', () => {
  const libFiles = collectDartFiles(FLUTTER_LIB);
  const iranFlag = '\u{1F1EE}\u{1F1F7}';

  for (const file of libFiles) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(ROOT, file);
    assert.equal(
      content.includes('.withOpacity('),
      false,
      `Deprecated .withOpacity() found in ${rel} — use .withValues(alpha: ...) instead`,
    );
    assert.equal(
      content.includes(iranFlag),
      false,
      `Iran flag emoji found in ${rel} — Iran Gateway must use a neutral Shield icon`,
    );
    assert.equal(
      content.includes('1F1EE'),
      false,
      `Iran flag Unicode escape found in ${rel}`,
    );
  }
});

test('Flutter UI preserves every required legacy and Phase 2 widget test key', () => {
  const allLibSource = collectDartFiles(FLUTTER_LIB)
    .map((f) => fs.readFileSync(f, 'utf8'))
    .join('\n');
  const testSource = fs.readFileSync(FLUTTER_TEST, 'utf8');

  const requiredKeys = [
    // Gate & Auth
    'maintenance_gate_screen',
    'force_update_gate_screen',
    'google_signin_btn',
    'email_otp_input',
    'request_otp_btn',
    'otp_code_input',
    'verify_otp_btn',
    // Onboarding
    'onboarding_flow',
    'onboarding_primary_cta',
    'onboarding_security_architecture',
    // Split floating Liquid Glass bottom nav
    'nav_tab_settings',
    'nav_tab_home',
    'nav_tab_locations',
    'nav_tab_account',
    // Home & World Map
    'world_map_canvas',
    'home_status_pill',
    'home_primary_cta',
    'home_trial_gift_btn',
    'home_spotlight_btn',
    'vpn_error_banner',
    'daily_allowance_card',
    // Locations & Device Limit Paywall
    'locations_filter_all',
    'locations_filter_gaming',
    'locations_filter_fav',
    'locations_filter_iran',
    'locations_gaming_lock_card',
    'device_limit_paywall_sheet',
    'paywall_manage_devices_btn',
    'paywall-primary-cta',
    'paywall-users-1',
    'paywall-users-2',
    // Account & Delete Account
    'account_membership_card',
    'account_plan_users_1',
    'account_plan_users_2',
    'account_promo_input',
    'account_subscribe_btn',
    'account_error_banner',
    'delete_account_btn',
    'delete_account_step1_dialog',
    'delete_account_step1_confirm',
    'delete_account_step2_dialog',
    'delete_account_step2_confirm',
    // Devices
    'devices_cooldown_notice',
    'devices_error_banner',
    'current_device_non_removable',
    'remove_device_confirm_dialog',
    'confirm_remove_device_btn',
    // Settings, Speed Test, Sheets & About/Licenses
    'settings_killswitch_btn',
    'settings_privacy_btn',
    'settings_about_licenses_tile',
    'kill_switch_guide_sheet',
    'privacy_legal_sheet',
    'about_singbox_link',
    'about_source_link',
    'about_flutter_licenses_btn',
  ];

  for (const key of requiredKeys) {
    const keyRe = new RegExp(`Key\\(\\s*'${key}'`);
    assert.ok(
      keyRe.test(allLibSource),
      `Missing widget Key('${key}') in flutter_app/lib/`,
    );
  }

  for (const dynamicPrefix of [
    'onboarding_goal_',
    'onboarding_network_',
    'favorite_server_',
    'device_tile_',
    'remove_device_',
  ]) {
    const dynRe = new RegExp(`Key\\(\\s*'${dynamicPrefix}`);
    assert.ok(
      dynRe.test(allLibSource),
      `Missing dynamic widget key prefix Key('${dynamicPrefix}...') in flutter_app/lib/`,
    );
  }

  // Ensure key Phase 2 & Phase 3 tests exist in app_test.dart
  for (const testKey of [
    'onboarding_security_architecture',
    'nav_tab_settings',
    'locations_gaming_lock_card',
    'account_plan_users_2',
    'kill_switch_guide_sheet',
    'privacy_legal_sheet',
    'disableAnimations: true',
  ]) {
    assert.ok(
      testSource.includes(testKey),
      `Missing test coverage for '${testKey}' in flutter_app/test/app_test.dart`,
    );
  }
});

test('Flutter Liquid Glass UI architecture, code-only motion, and GPL-3.0 credits are wired cleanly with zero fake servers', () => {
  const libFiles = collectDartFiles(FLUTTER_LIB);
  const allLibSource = libFiles.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  const pubspec = fs.readFileSync(path.join(ROOT, 'flutter_app', 'pubspec.yaml'), 'utf8');

  for (const symbol of [
    'class AmbientBackdrop',
    'class LiquidGlassCard',
    'class LiquidGlassOrb',
    'class PrimaryPillButton',
    'class ServerBadgeIcon',
    'class WorldMapCanvas',
    'class PersiaMotion',
    'class TactilePress',
    'class AnimatedRollingNumber',
    'class GlassPageRoute',
    'disableAnimationsOf',
    'enum PersiaLogoVariant',
    'GNU GPL-3.0-or-later',
    'SagerNet / sing-box',
    'Vazirmatn',
    'Plus Jakarta Sans',
  ]) {
    assert.ok(allLibSource.includes(symbol), `Expected '${symbol}' in flutter_app/lib/`);
  }

  // Phase 3 code-only motion guard: no Lottie or Rive runtime packages
  assert.equal(/\blottie\s*:/.test(pubspec), false, 'Unexpected lottie dependency in pubspec.yaml');
  assert.equal(/\brive\s*:/.test(pubspec), false, 'Unexpected rive dependency in pubspec.yaml');

  // Ensure no hardcoded mock/fake server arrays or placeholder RFC1918/example VPN hosts leaked into UI screens
  const uiDir = path.join(FLUTTER_LIB, 'ui');
  for (const file of collectDartFiles(uiDir)) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(ROOT, file);
    assert.equal(
      content.includes('example.com'),
      false,
      `Found placeholder example.com host in UI file ${rel}`,
    );
    assert.equal(
      content.includes('192.168.') || content.includes('10.0.0.'),
      false,
      `Found hardcoded mock IP address in UI file ${rel}`,
    );
  }
});

test('Phase 4 visual QA suite, quota-safe CI, and docs/ bundle exclusion are configured', () => {
  const visualTest = fs.readFileSync(FLUTTER_VISUAL_TEST, 'utf8');
  const apkWorkflow = fs.readFileSync(
    path.join(ROOT, '.github', 'workflows', 'build-android-apk.yml'),
    'utf8',
  );
  const pubspec = fs.readFileSync(path.join(ROOT, 'flutter_app', 'pubspec.yaml'), 'utf8');

  assert.ok(visualTest.includes('Size(390, 844)'), 'Expected 390x844 visual QA viewport');
  assert.ok(visualTest.includes('CAPTURE_VISUAL_QA'), 'Expected CAPTURE_VISUAL_QA opt-in export');
  assert.equal(
    apkWorkflow.includes('flutter-visual-qa-screenshots'),
    false,
    'Visual QA screenshots must not consume limited GitHub Actions artifact storage',
  );
  assert.equal(
    pubspec.includes('docs/design-reference'),
    false,
    'docs/design-reference must never be bundled in flutter_app/pubspec.yaml',
  );
});



test('Android onboarding art, login horizon, launcher mark, and live-plan paywall match the preview contract', () => {
  const pubspec = fs.readFileSync(path.join(ROOT, 'flutter_app', 'pubspec.yaml'), 'utf8');
  const onboarding = fs.readFileSync(
    path.join(FLUTTER_LIB, 'ui', 'screens', 'onboarding_screen.dart'),
    'utf8',
  );
  const main = fs.readFileSync(path.join(FLUTTER_LIB, 'main.dart'), 'utf8');
  const login = fs.readFileSync(path.join(FLUTTER_LIB, 'ui', 'screens', 'login_screen.dart'), 'utf8');
  const sheets = fs.readFileSync(path.join(FLUTTER_LIB, 'ui', 'widgets', 'app_sheets.dart'), 'utf8');
  const icon = fs.readFileSync(
    path.join(ROOT, 'flutter_app', 'android', 'app', 'src', 'main', 'res', 'drawable', 'ic_launcher_foreground.xml'),
    'utf8',
  );
  const nativeSplash = fs.readFileSync(
    path.join(ROOT, 'flutter_app', 'android', 'app', 'src', 'main', 'res', 'drawable', 'launch_background.xml'),
    'utf8',
  );

  for (const asset of ['onboarding_global_prism.jpg', 'login_earth_horizon.jpg']) {
    assert.ok(pubspec.includes(`assets/images/${asset}`), `Missing Flutter asset registration: ${asset}`);
    assert.ok(fs.existsSync(path.join(ROOT, 'flutter_app', 'assets', 'images', asset)), `Missing Flutter image asset: ${asset}`);
  }
  assert.ok(onboarding.includes('assets/images/onboarding_global_prism.jpg'));
  assert.ok(login.includes('assets/images/login_earth_horizon.jpg'));
  assert.ok(main.includes('child: const _BootSplash()'));
  assert.ok(main.includes('variant: PersiaLogoVariant.mark'));
  assert.ok(main.includes("Key('boot_splash_logo')"));
  assert.ok(main.includes("Key('boot_splash_progress')"));
  assert.ok(main.includes('LinearProgressIndicator('), 'Boot splash should show a blue progress line');
  assert.equal(main.includes('RotationTransition('), false, 'Boot logo must remain static');
  assert.equal(main.includes('CircularProgressIndicator('), false, 'Boot splash must not show a spinner');
  assert.equal(nativeSplash.includes('ic_launcher_squircle'), false, 'Native splash logo must not be boxed');
  assert.equal(fs.existsSync(path.join(ROOT, 'flutter_app', 'android', 'app', 'src', 'main', 'res', 'drawable', 'ic_launcher_squircle.xml')), false, 'Legacy boxed splash asset must be removed');
  assert.ok(icon.includes('M14.04,83.16'), 'Launcher should use the same ribbon-P silhouette as the preview');
  assert.ok(sheets.includes('class _PaywallComparisonSheetState'));
  assert.ok(sheets.includes('paywall-primary-cta'));
  assert.ok(sheets.includes('c.startCheckout(selected)'));
  assert.ok(sheets.includes('c.requiresVpnDisconnectForCheckout'));
});
