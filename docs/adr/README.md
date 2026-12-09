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
  - Revocation retries are tracked on indexed `PanelAccount` columns (`needs_revoke_retry`, `revoke_retry_operation`, `revoke_retry_count`, `revoke_retry_after`) with bounded exponential backoff rather than scanning `AuditLog`.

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
