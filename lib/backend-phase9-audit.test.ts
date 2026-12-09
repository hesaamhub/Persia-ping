import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const ROOT = process.cwd();
const read = (relPath: string): string =>
  fs.readFileSync(path.join(ROOT, relPath), "utf8");

test("C1: daily quota reset strategy and traffic_resets_daily contract", () => {
  const panelClient = read("backend/app/services/panel_client.py");
  assert.match(panelClient, /def _detect_reset_strategy\(/);
  assert.match(panelClient, /def _apply_reset_strategy\(/);
  assert.match(panelClient, /reset_daily:\s*bool\s*=\s*False/);

  const provisioning = read("backend/app/services/provisioning.py");
  assert.match(provisioning, /data_limit_bytes\s*=\s*trial_daily_mb\s*\*\s*MIB/);
  assert.match(provisioning, /reset_daily=True/);
  assert.match(provisioning, /reset_daily=\(sub\.kind\s+in\s+\("trial",\s*"free"\)\)/);

  const v1Routes = read("backend/app/api/v1/routes.py");
  assert.match(v1Routes, /"traffic_resets_daily":\s*sub\.kind\s+in\s+\("trial",\s*"free"\)/);
  assert.match(v1Routes, /"traffic_resets_daily":\s*True/);
});

test("C2: unbind clears encrypted_sub_url and bind refreshes credentials", () => {
  const provisioning = read("backend/app/services/provisioning.py");
  assert.match(provisioning, /bound_account\.encrypted_sub_url\s*=\s*None/);
  assert.match(provisioning, /async def _refresh_bound_account_subscription_url\(/);
  assert.match(provisioning, /PANEL_REFRESH_FAILED/);

  const v1Routes = read("backend/app/api/v1/routes.py");
  assert.match(
    v1Routes,
    /bind_device_slot\([\s\S]*panel_client=panel_client[\s\S]*settings=settings/
  );
});

test("C3: Play Integrity defaults to OFF everywhere", () => {
  const configPy = read("backend/app/core/config.py");
  assert.match(configPy, /PLAY_INTEGRITY_ENFORCE:\s*bool\s*=\s*False/);

  const schemasPy = read("backend/app/schemas/api.py");
  assert.match(schemasPy, /play_integrity_enforce:\s*bool\s*=\s*False/);

  const rootEnv = read(".env.example");
  const deployEnv = read("deploy/.env.example");
  assert.match(rootEnv, /^PLAY_INTEGRITY_ENFORCE=false$/m);
  assert.match(deployEnv, /^PLAY_INTEGRITY_ENFORCE=false$/m);
});

test("C4: plan.max_devices is single authoritative cap and legacy global clamp is retired", () => {
  const securityPolicy = read("backend/app/services/security_policy.py");
  assert.doesNotMatch(securityPolicy, /def get_policy_max_devices\b/);
  assert.doesNotMatch(securityPolicy, /def resolve_effective_max_devices\b/);

  const provisioning = read("backend/app/services/provisioning.py");
  assert.match(provisioning, /async def resolve_account_device_limit\(/);
  assert.match(provisioning, /async def count_active_user_devices\(/);

  const adminRoutes = read("backend/app/api/admin/routes.py");
  assert.doesNotMatch(adminRoutes, /resolve_effective_max_devices/);
  assert.doesNotMatch(adminRoutes, /\bfulfill_paid_order\(/);
  assert.match(adminRoutes, /fulfill_paid_order_idempotently\(/);
  assert.match(adminRoutes, /plan\.max_devices\s*=\s*body\.max_devices/);

  const adminWeb = read("backend/admin_web/app.js");
  assert.doesNotMatch(adminWeb, /max_devices_per_account/);
  assert.match(adminWeb, /max_devices:\s*Number\(devEdit\.value\)/);
});

test("C5, C6, C7 & C10: order idempotency, indexed revoke retries, checks, and reversible migration 0005", () => {
  const entities = read("backend/app/models/entities.py");
  assert.match(entities, /uq_orders_user_idempotency_key/);
  assert.match(entities, /needs_revoke_retry/);
  assert.match(entities, /revoke_retry_operation/);
  assert.match(entities, /revoke_retry_count/);
  assert.match(entities, /revoke_retry_after/);
  assert.match(entities, /ix_panel_accounts_revoke_retry/);
  assert.match(entities, /ix_subscriptions_status_expires_at/);
  assert.match(entities, /ix_audit_log_action_created_at/);
  assert.match(entities, /ck_subscriptions_kind/);
  assert.match(entities, /ck_subscriptions_status/);
  assert.match(entities, /ck_panel_accounts_status/);
  assert.match(entities, /ck_orders_status/);

  const mig0005 = read(
    "backend/alembic/versions/0005_phase9_idempotency_retries_indexes_checks.py"
  );
  assert.match(
    mig0005,
    /revision(?::\s*str)?\s*=\s*"0005_phase9_idempotency_retries_indexes_checks"/
  );
  assert.match(
    mig0005,
    /down_revision(?::\s*Union\[str,\s*None\])?\s*=\s*"0004_trial_two_phase_settings"/
  );
  assert.match(mig0005, /def upgrade\(\)/);
  assert.match(mig0005, /def downgrade\(\)/);

  const v1Routes = read("backend/app/api/v1/routes.py");
  assert.match(v1Routes, /Idempotency-Key/);
  assert.match(v1Routes, /PENDING_ORDER_EXISTS/);

  const adminRoutes = read("backend/app/api/admin/routes.py");
  assert.match(adminRoutes, /before_id:\s*Optional\[str\]/);
  assert.match(adminRoutes, /PanelAccount\.needs_revoke_retry\.is_\(True\)/);
});

test("C8 & C9: TLS certbot volumes and hardened v1/admin API contracts", () => {
  const compose = read("deploy/docker-compose.yml");
  assert.match(compose, /certbot_webroot:\/var\/www\/certbot:ro/);
  assert.match(compose, /certbot_conf:\/etc\/letsencrypt:ro/);
  assert.match(compose, /certbot:\s*\n\s*image:\s*certbot\/certbot:/);

  const v1Routes = read("backend/app/api/v1/routes.py");
  assert.match(v1Routes, /CURRENT_DEVICE_NOT_REMOVABLE/);
  assert.match(v1Routes, /EMAIL_OTP_DISABLED/);
  assert.match(v1Routes, /NO_SERVERS_AVAILABLE/);
  assert.match(v1Routes, /NO_SERVERS_FOR_PLAN/);

  // Public /v1/health must not leak upstream_circuit
  const healthBlockMatch = v1Routes.match(
    /@router\.get\("\/health"\)[\s\S]*?(?=\n@router\.|$)/
  );
  assert.ok(healthBlockMatch, "Expected /v1/health route");
  assert.doesNotMatch(healthBlockMatch[0], /upstream_circuit/);

  // Admin /admin/api/health exposes upstream_circuit to authenticated admins
  const adminRoutes = read("backend/app/api/admin/routes.py");
  assert.match(adminRoutes, /@router\.get\("\/health"\)/);
  assert.match(adminRoutes, /upstream_circuit/);
});

test("C11 & C12: CI security audits, render-domains helper, runbooks, ADRs, handoff, and no root LICENSE", () => {
  assert.equal(
    fs.existsSync(path.join(ROOT, "LICENSE")),
    false,
    "Root LICENSE must not exist while licensing ADR-005 remains OPEN"
  );

  const renderDomains = read("deploy/scripts/render-domains.sh");
  assert.match(renderDomains, /API_DOMAIN/);
  assert.match(renderDomains, /ADMIN_DOMAIN/);
  assert.match(renderDomains, /--dry-run/);

  const dependabot = read(".github/dependabot.yml");
  assert.match(dependabot, /package-ecosystem:\s*"pip"/);
  assert.match(dependabot, /package-ecosystem:\s*"npm"/);
  assert.match(dependabot, /package-ecosystem:\s*"github-actions"/);

  const weeklyAudit = read(".github/workflows/security-audit-weekly.yml");
  assert.match(weeklyAudit, /pip-audit/);
  assert.match(weeklyAudit, /npm audit --omit=dev --audit-level=high/);
  assert.doesNotMatch(weeklyAudit, /continue-on-error:\s*true/);

  const testAll = read("scripts/test-all.sh");
  assert.match(testAll, /flutter analyze --no-fatal-infos/);
  assert.doesNotMatch(testAll, /flutter analyze --fatal-infos/);

  const readme = read("README.md");
  assert.doesNotMatch(readme, /PANEL_ADMIN_PASSWORD/);
  assert.match(readme, /PANEL_API_KEY_SECONDARY/);
  assert.match(readme, /render-domains\.sh/);
  assert.match(readme, /docs\/handoff\/DEVICE_UX_V2\.md/);

  const adr = read("docs/adr/README.md");
  assert.match(adr, /ADR-005[\s\S]*OPEN \/ UNDECIDED/);
  assert.ok(fs.existsSync(path.join(ROOT, "docs/README.md")));
  assert.ok(fs.existsSync(path.join(ROOT, "docs/runbooks/tls-renewal.md")));
  assert.ok(fs.existsSync(path.join(ROOT, "docs/runbooks/backup-restore.md")));
  assert.ok(fs.existsSync(path.join(ROOT, "docs/handoff/DEVICE_UX_V2.md")));
});
