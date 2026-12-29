# Architecture Decision Records (ADRs)

This file records the non-negotiable product, security, and platform decisions governing Persia Ping. Any code or infrastructure change must preserve these invariants unless an ADR is explicitly superseded.

---

## ADR-001: Two-Phase Free Tier & Permanent Post-Trial Allowance
- **Status:** Accepted
- **Decision:**
  - Every eligible account may claim a free trial **once per verified email AND once per device** (`trial_days` default `3`, `trial_daily_mb` default `1024` = **1 GiB/day**).
  - Upstream panel accounts for `trial` and `free` subscriptions are configured with a **daily resetting quota** (`data_limit_reset_strategy = "day"` / OpenAPI-detected equivalent) and receive panel groups **`[1, 6]` only — never group `7` (gaming)**.
  - When a trial's `trial_days` window ends, the subscription **downgrades** to `kind = "free"` with a permanent daily allowance (`post_trial_daily_mb` default `100` = **100 MiB/day**), keeping groups `[1, 6]`. An ended trial is **never disabled** unless the user is explicitly blocked or deletes their account.
  - Only expired **paid** subscriptions (`kind = "paid"`, groups `[1, 6, 7]`) disable their upstream panel slots.
- **Consequences:** All three parameters (`trial_days`, `trial_daily_mb`, `post_trial_daily_mb`) remain editable in the Admin Console; API responses expose `traffic_resets_daily: true` for `trial`/`free` phases so the client renders daily resetting quotas accurately.

---

## ADR-002: One Device Slot = One Panel User & Single Authoritative `plan.max_devices`
- **Status:** Accepted
- **Decision:**
  - Each device slot on an account maps 1:1 to a dedicated upstream panel user (`PanelAccount`) bound to at most one `Device`.
  - `plan.max_devices` (`1..5`, editable per plan in Admin Console) is the **single authoritative device limit** for paid plans; `trial` and `free` plans have `max_devices = 1`.
  - No secondary global `max_devices_per_account` clamp exists in security policy; login enforcement (`_upsert_device_and_issue_tokens`), `/v1/me`, and `/v1/devices/bind` all read the same `resolve_account_device_limit` / `count_active_user_devices` helpers.
  - Unbinding a device revokes the panel user's subscription URL and immediately clears `PanelAccount.encrypted_sub_url`; rebinding a slot fetches and stores a fresh subscription URL before returning success (failing closed with `503 PANEL_REFRESH_FAILED` if the panel cannot rotate/refresh it).
  - Revocation retries are tracked on indexed `PanelAccount` columns (`needs_revoke_retry`, `revoke_retry_operation`, `revoke_retry_count`, `revoke_retry_after`) with bounded exponential backoff rather than scanning `AuditLog`. **Superseded by [ADR-006](#adr-006-durable-panel-sync-outbox-as-the-single-intent-ledger):** those columns are now a compatibility mirror only, and `panel_sync_jobs` is the authoritative queue.

---

## ADR-003: Strict Upstream Panel Isolation & Iran Group Representation
- **Status:** Accepted
- **Decision:**
  - The Android app must **never** learn that an upstream panel exists (no panel product name, domain, raw tags, or remarks leak into client responses or errors).
  - Server catalogs for authenticated users are fetched **exclusively** from the user's own `/sub/<token>/sing_box` subscription URL and normalized server-side into opaque IDs and clean categories.
  - Iran routes correspond to upstream group `6`, displayed with a **neutral shield icon** and the label **"For Iranians abroad"** — never the Iranian national flag.

---

## ADR-004: Pre-Launch Feature Gates (Play Integrity & Email OTP)
- **Status:** Accepted
- **Decision:**
  - **Play Integrity** stays **OFF by default** (`PLAY_INTEGRITY_ENFORCE=false` across backend defaults, `.env.example`, `deploy/.env.example`, and admin policy defaults) until immediately before production launch.
  - **Email OTP** stays hidden behind the remote `email_otp_enabled` flag (default `false`) until production SMTP is connected. Both `POST /v1/auth/email/request` and `POST /v1/auth/email/verify` enforce this server-side and return `403 EMAIL_OTP_DISABLED` when disabled.

---

## ADR-005: Repository Licensing
- **Status:** **OPEN / UNDECIDED**
- **Decision:** Licensing across the repository (including the backend, admin console, deployment stack, and client components) remains an open legal/business decision.
- **Policy:** Do **not** add, choose, or commit a root `LICENSE` file or alter licensing posture in backend/deploy/CI/docs PRs until product owners explicitly finalize the license decision.

---

## ADR-006: Durable Panel-Sync Outbox as the Single Intent Ledger
- **Status:** Accepted (supersedes the `PanelAccount.needs_revoke_retry` retry design in ADR-002)
- **Decision:**
  - Every entitlement intent (provision / revoke / delete / reset_usage) is recorded in the
    `panel_sync_jobs` table **before** any network call, inside the same transaction that
    writes the local state change. An intent that is not in the outbox does not exist.
  - A monotonic `PanelAccount.generation` per slot is bumped on every new intent. Jobs carry
    the generation they were created for; when a worker picks up a job whose generation is
    older than the slot's, it marks the job `superseded` instead of acting on it. A stale
    queued provision therefore cannot resurrect a slot that was blocked afterwards.
  - Retry policy lives in the job row: bounded exponential backoff (`60s` … `3600s`),
    `max_attempts = 12`, and a terminal `failed` state that is surfaced to operators.
  - `PanelAccount.needs_revoke_retry` survives only as a **compatibility mirror** so that
    dashboards and databases created before migration `0008` keep working; the outbox is the
    authority. `retry_failed_panel_revocations()` drains the outbox (converting legacy flags
    into jobs first) and is the only revoke path — there is deliberately no second queue.
  - Operator surface: `GET /admin/api/panel/sync-jobs` (filter by `status` / `user_id`),
    `POST /admin/api/panel/retry-revocations`, overview checklist item `panel_sync_queue`,
    metrics `panel_sync_pending_jobs` / `panel_sync_failed_jobs`. Runbook:
    [`docs/runbooks/panel-sync.md`](../runbooks/panel-sync.md).
- **Consequences:** Panel downtime no longer loses entitlement changes; it turns them into
  visible, drainable work. Deleting an account enqueues a `delete` job, so the upstream
  account is removed even if the panel is unreachable at that moment.
- **Verified by:** `backend/tests/test_panel_sync_remediation.py` →
  `test_f1_block_with_panel_outage_still_revokes_locally`,
  `test_f1_queued_provision_is_superseded_by_a_later_block`,
  `test_f1_unblock_queues_new_generation_instead_of_clearing_flag`,
  `test_f2_admin_create_user_with_panel_down_returns_pending_not_success`,
  `test_f2_backoff_is_exponential_and_capped`,
  `test_f1_f2_f4_f5_migration_0008_roundtrip` (upgrade, constraint enforcement, downgrade,
  re-upgrade). Run:
  `cd backend && LOG_LEVEL=WARNING pytest tests/test_panel_sync_remediation.py -q`.

---

## ADR-007: Panel Groups Are a Backend-Only Capability
- **Status:** Accepted
- **Decision:**
  - The group vocabulary is fixed and backend-owned: `SERVER_GROUP_IDS = (1, 6, 7)` and
    `PlanGroupId = Literal[1, 6, 7]` in `backend/app/schemas/api.py`, mirrored as
    `VALID_GROUP_IDS` in the Guard client. `1` = base/global, `6` = Iran gateway,
    `7` = gaming (paid only). No group id, group name, or panel label is ever returned to the
    Android client (ADR-003).
  - Attributing an upstream link to a group uses **service metadata only**, in this order:
    explicit group metadata on the entry → `pp_service_id` looked up in the operator-configured
    `GUARD_SERVICE_GROUPS` map (`"9:7,12:6"`, default empty) → `BASE_GROUP_ID` for a Persia
    Ping-managed service. Anything else returns `None`, and the caller **must** drop the node as
    `UNMAPPED_GROUP`; nothing is ever defaulted to group `1` from a name, a tag string, or a
    missing field.
  - The catalog fails closed on unknown metadata: a catalog whose groups are entirely
    unmappable returns `503 CATALOG_METADATA_UNAVAILABLE` rather than showing servers under a
    guessed label, and partially dropped nodes are reported to operators as
    `catalog.dropped_unmapped`.
  - Plan endpoints validate at the boundary (`422`): ids outside `1/6/7`, an empty list, and
    duplicates are rejected; a valid list is sorted ascending. `POST /admin/api/plans` falls
    back to `[1, 6, 7]` when the field is omitted, and `PUT /admin/api/plans/{id}` only touches
    the list when `group_ids` is supplied.
  - Editing a plan's groups affects **future orders only** — it never rewrites entitlements,
    panel accounts, or subscriptions that already exist. The API response states this explicitly
    (`groups_apply_to: "future_orders"`) and the `admin.plan_updated` audit record carries
    `group_ids`, `group_ids_changed`, and a human-readable `affects` string. Revoking an existing
    customer's access stays an explicit action (`PATCH /users/{id}/subscription`).
  - Trial and post-trial group sets pass through `validate_trial_group_ids()`, which intersects
    them with `TRIAL_ALLOWED_GROUPS = [1, 6]`; group `7` can never reach a trial or post-trial
    free subscription even if an operator stores it in the trial settings row.
- **Consequences:** Group drift between the panel and the product cannot be introduced from the
  web console, and an operator who edits a plan sees in both the response and the audit trail
  that live customers are untouched.
- **Verified by:**
  - `backend/tests/test_panel_sync_remediation.py` → `test_f3_resolver_never_defaults_to_group_one`,
    `test_f3_guard_resolver_uses_service_metadata_not_names`,
    `test_f3_unmapped_nodes_are_dropped_from_the_user_catalog`,
    `test_f11_plan_group_ids_validation` (invalid ids → `422`, `[7, 1, 6]` → `[1, 6, 7]`,
    edit audited with `group_ids_changed`, answered with `groups_apply_to: "future_orders"`, and
    an already-issued subscription keeping the groups it was sold with).
  - `backend/tests/test_api_integration.py` → `test_trial_two_phase_settings_migration_and_group7_invariant`
    (a stored `trial_group_ids: [1, 6, 7]` is migrated and re-read as `[1, 6]`).
  - Run: `cd backend && LOG_LEVEL=WARNING pytest tests/test_panel_sync_remediation.py tests/test_api_integration.py -q`.

---

## ADR-008: Failure-Path Tests, Not Source Grep
- **Status:** Accepted
- **Decision:**
  - Green tests that only assert happy paths are treated as missing coverage. Every entitlement
    path that can fail upstream must have a test where the panel double is *down*: admin
    create/update/extend, block/unbind/delete, and the recovery worker that drains the queue.
  - Guard/catalog attribution is tested with ambiguous and stale metadata (a node merely *called*
    "Gaming", an empty probe map), asserting the node is dropped rather than guessed.
  - Concurrency is tested on both engines: the app suite runs the races on SQLite
    (`test_panel_sync_remediation.py::test_f12_*`) and the constraints that make them safe are
    re-asserted against a real PostgreSQL 16 in CI
    (`backend/tests/test_postgres_constraints.py`, job `postgres-smoke`). The SQLite run cannot
    prove the PostgreSQL behaviour, and the file says so in its docstring.
  - The admin console (`backend/admin_web`) is exercised as behaviour, not as text: the login
    payload builder, the login-outcome resolver, the RBAC predicate and the panel-queue summary
    are exported pure functions, and `renderLiveStrip` is run against a real jsdom document so
    the operator-visible chip for queued/failed/exhausted jobs is asserted from the DOM.
  - Tests are never made optional to keep CI green. `build-android-apk` depends on
    `flutter-check` (`needs: [flutter-check, build-libbox]`) and no longer re-runs
    `flutter analyze` / `flutter test` a second time inside the release job, so a red suite
    cannot produce a signed artefact while the suite still runs exactly once.
- **Verified by:** `cd backend && LOG_LEVEL=WARNING pytest -q` (99 passed, 3 Postgres-only
  skipped) and `npm test` at the repository root (58 passed).
  Both constraint files were checked by mutation: dropping `uq_panel_sync_jobs_dedup_key` in a
  live PostgreSQL makes `test_postgres_constraints.py` fail, and editing the nginx comment to
  the old `30r/m` value makes `tests/test_rate_limit_docs.py` fail.
