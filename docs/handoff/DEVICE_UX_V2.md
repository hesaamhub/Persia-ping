# Handoff Specification: Client & Android Build Updates (`DEVICE_UX_V2`)

- **From:** Backend / Deploy / CI / Docs (Phase 9)
- **To:** Assistant 1 (`flutter_app/**`, `.github/workflows/build-android-apk.yml`, `android/**`)
- **Purpose:** Synchronize the Flutter Android client and Android CI workflow with the Phase 9 backend contract hardening without crossing repository ownership boundaries.

---

## 1. Daily Resetting Quota Display (`traffic_resets_daily`)

### Backend Contract Change
- `GET /v1/me` → `subscription.traffic_resets_daily: bool`
  - `true` for `kind == "trial"` (1 GiB/day for `trial_days`, default 3 days) and `kind == "free"` (permanent 100 MiB/day allowance).
  - `false` for `kind == "paid"` (plan total quota).
- `POST /v1/trial/claim` → `201 Created` includes `"traffic_resets_daily": true` and `data_limit_bytes == trial_daily_mb * 1024 * 1024` (1 GiB/day, **not** 3 GiB).

### Required Flutter UI Updates
- Parse `traffic_resets_daily` (default `false` if omitted) on the subscription model.
- When `traffic_resets_daily == true`, render the quota label with a **"/ day"** / **"روزانه"** cadence (e.g., `1 GB / day` during trial, `100 MB / day` in post-trial free allowance) instead of a lifetime total.
- When `subscription.kind == "free"`, show an informational banner explaining the user is on the permanent free daily allowance (`100 MiB/day`) with an upgrade CTA — never show an "Account Disabled / Expired" screen for an ended trial.

---

## 2. Device Slot Bind, Unbind & Current-Device Protection

### Backend Contract Changes
- `POST /v1/devices/bind`:
  - Refreshes the slot's upstream subscription URL whenever a fresh/previously-unbound slot is bound.
  - On transient upstream panel refresh failure, returns **HTTP `503`** with structured body:
    ```json
    {
      "detail": {
        "code": "PANEL_REFRESH_FAILED",
        "message": "Could not refresh connection credentials. Please retry."
      }
    }
    ```
    The slot remains unblocked and immediately retryable.
  - On cooldown violation: **HTTP `429`** with `detail.code == "SLOT_COOLDOWN"` and `detail.retry_after_seconds`.
  - On slot exhaustion: **HTTP `409`** with `detail.code == "DEVICE_LIMIT_REACHED"`.
- `DELETE /v1/devices/{device_id}`:
  - Removing the currently authenticated device (`is_current == true`) is now rejected with **HTTP `409`**:
    ```json
    {
      "detail": {
        "code": "CURRENT_DEVICE_NOT_REMOVABLE",
        "message": "You cannot remove the device you are currently using. Sign out or delete your account instead."
      }
    }
    ```

### Required Flutter UI Updates
1. **Device Management screen:**
   - Hide or disable the "Remove / Unbind" button on the device row where `is_current == true`, showing a "This device" / "این دستگاه" badge instead.
   - Handle `409 CURRENT_DEVICE_NOT_REMOVABLE` gracefully if triggered out-of-band (show localized inline toast/dialog directing the user to Sign Out or Delete Account).
2. **Connect / Bind flow (`POST /v1/devices/bind`):**
   - Handle `503 PANEL_REFRESH_FAILED` with a retryable inline banner ("Connection setup temporarily unavailable — Retry") without clearing the user's session or logging them out.
   - Handle `429 SLOT_COOLDOWN` by displaying a countdown using `detail.retry_after_seconds`.
   - Handle `409 DEVICE_LIMIT_REACHED` by opening the Device Management sheet so the user can free a slot.
3. **Plan Device Cap:**
   - Display `plan.max_devices` (1..5) directly from `GET /v1/plans` and `GET /v1/me` (`subscription.max_devices`); no client-side global cap override.

---

## 3. Idempotent Order Creation & Duplicate Pending Handling

### Backend Contract Changes
- `POST /v1/orders` now accepts:
  - HTTP header `Idempotency-Key: <unique-key>` (preferred, up to 128 chars) **and/or** JSON body field `client_order_id`.
  - Replaying the same `(user, idempotency_key)` for an unexpired pending/paid order returns the existing order idempotently (HTTP `201`) instead of creating a duplicate checkout.
  - Attempting to start a **second distinct** pending order for the same `(user, plan_code)` while an unexpired `pending` order already exists returns **HTTP `409`**:
    ```json
    {
      "detail": {
        "code": "PENDING_ORDER_EXISTS",
        "message": "You already have an active pending order for this plan.",
        "order_id": 42,
        "order_code": "PP-..."
      }
    }
    ```

### Required Flutter Client Updates
- Generate one UUIDv4 `idempotencyKey` per checkout button tap (stored in memory until the user explicitly changes plan or cancels) and send it in both the `Idempotency-Key` request header and `client_order_id` body field.
- If `POST /v1/orders` returns `409 PENDING_ORDER_EXISTS`, fetch `GET /v1/orders/{detail.order_id}` (or prompt the user to resume/complete the existing pending checkout) rather than displaying a generic failure error.

---

## 4. Empty Server Catalog vs. Upstream Outage (`GET /v1/servers`)

### Backend Contract Change
- When upstream fetching succeeds cleanly (or returns a valid empty subscription list) and produces zero usable servers:
  - Returns **HTTP `200 OK`** with:
    ```json
    {
      "servers": [],
      "categories": [],
      "reason": "NO_SERVERS_AVAILABLE"
    }
    ```
    (or `"reason": "NO_SERVERS_FOR_PLAN"` when the user has no active/free subscription).
- Genuine upstream outages / circuit-open / network errors continue to return **HTTP `503`**.

### Required Flutter UI Updates
- Parse the optional `reason` field on the `/v1/servers` response.
- When `statusCode == 200` and `servers.isEmpty`, render a calm empty state ("No servers available for your plan right now" + Pull-to-refresh / Contact support) instead of an error screen.
- Reserve the "Service temporarily unavailable" error banner for `503` / network failures.
- Keep Iran (group 6) rendered with the **neutral shield icon** and **"For Iranians abroad"** copy — never an Iran flag.

---

## 5. Structured Trial Claim Errors & Email OTP Remote Flag

### Backend Contract Changes
- `POST /v1/trial/claim` now returns structured error bodies (`detail.code` + `detail.message`):
  - `403 TRIAL_DISABLED`
  - `403 EMAIL_NOT_VERIFIED`
  - `409 TRIAL_ALREADY_CLAIMED`
  - `409 SUBSCRIPTION_EXISTS`
- `POST /v1/auth/email/request` and `POST /v1/auth/email/verify` now enforce the remote `email_otp_enabled` flag server-side and return **HTTP `403`** with `detail.code == "EMAIL_OTP_DISABLED"` while SMTP is unconnected.

### Required Flutter Client Updates
- Map `detail.code` on `POST /v1/trial/claim` to localized Persian/English user messages instead of displaying raw English strings.
- Continue hiding the Email OTP login UI whenever `GET /v1/config` reports `email_otp_enabled == false`, and handle `403 EMAIL_OTP_DISABLED` defensively by refreshing `/v1/config`.

---

## 6. Android CI Workflow Cleanup (`.github/workflows/build-android-apk.yml`)

### Observation
- `scripts/test-all.sh` and `README.md` have been aligned to `flutter analyze --no-fatal-infos` to match `.github/workflows/build-android-apk.yml`.
- In `.github/workflows/build-android-apk.yml`, both the `flutter-check` job and the `build-android-apk` job currently invoke `flutter test`, causing duplicate test execution on pushes/tags.

### Suggested Follow-Up for Assistant 1
- Make `build-android-apk` depend on `needs: [flutter-check]` (or skip the redundant `flutter test` step inside `build-android-apk` when `flutter-check` already ran) to save CI minutes without reducing coverage.
