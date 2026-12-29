# PII & Data Retention

What personal data Persia Ping stores, how long it lives, and what account deletion
actually removes. Every claim below is machine-enforced, not aspirational:

| Claim | Test |
| --- | --- |
| OTP rows are hash-only, and deletion purges them | `backend/tests/test_panel_sync_remediation.py::test_f4_otp_rows_are_hash_only_and_purged_on_delete` |
| Expired/consumed OTP rows are swept | `::test_f4_expired_otp_rows_are_swept` |
| Concurrent verification issues exactly one session | `::test_f12_concurrent_first_email_logins_converge` (SQLite) and `backend/tests/test_postgres_constraints.py::test_otp_single_use_claim_wins_exactly_once_under_real_concurrency` (real PostgreSQL, CI) |
| Panel deletion is queued durably, not lost | `::test_f1_block_with_panel_outage_still_revokes_locally` |
| Migration `0008` adds/removes these columns cleanly | `::test_f1_f2_f4_f5_migration_0008_roundtrip` |
| Log redaction patterns | `backend/tests/test_unit_core.py` (`redact_sensitive_text`) |

Run them with: `cd backend && LOG_LEVEL=WARNING pytest tests/test_panel_sync_remediation.py tests/test_unit_core.py -q`.

## Stored identifiers

| Table | Field | Form | Why |
| --- | --- | --- | --- |
| `users` | `email` | plaintext | the account itself; needed to sign in and to reach the user |
| `users` | `google_sub` | plaintext | stable Google identity key |
| `email_codes` | `email` | **`NULL` on new rows** | legacy column, kept nullable so old databases still migrate |
| `email_codes` | `email_hash` | keyed hash (`HMAC(SHA-256, HASH_PEPPER, email)`) | OTP lookup without storing the address |
| `devices` | `device_id_hash` | keyed hash | the raw Android device id is never stored |
| `trial_claims` | `email_hash`, `device_id_hash`, `ip_hash` | keyed hashes | free-trial abuse prevention survives deletion |
| `audit_logs` | `actor_id`, `target_id`, `metadata_json` | internal ids, structured events | operator accountability |

The address is deliberately absent from `email_codes`: a verification-code row must not
turn into a permanent register of everyone who ever tried to sign in.

## Account deletion (`POST /v1/account/delete`, `DELETE /admin/api/users/{id}`)

`delete_user_account()` runs these steps in order:

1. **OTP purge** — the account's email is captured *before* anonymisation (afterwards it
   is unrecoverable) and every `email_codes` row matching that address or its hash is
   deleted.
2. **Panel teardown** — each slot bumps its `generation`, drops its cached subscription
   URL, and queues a durable `delete` outbox job; the upstream call is then attempted
   inline. A failure leaves the job `pending` for the worker instead of vanishing.
3. **Sessions** — every refresh token is revoked.
4. **Devices** — marked revoked, label cleared to `Deleted Device`, risk signals cleared.
5. **Subscriptions** — marked `revoked`.
6. **User row anonymised** — `email` becomes `deleted_<uuid>@deleted.invalid`,
   `google_sub` cleared, `email_verified` false, `status='deleted'`, `deleted_at` stamped.
7. **Audit** — one `account.deleted` row (with `email_codes_purged` count).

### What is deliberately *retained*

- **`trial_claims` hashes.** They are keyed hashes, not identifiers, and deleting them
  would let a user recycle the free trial by deleting and re-registering. The pepper can
  be rotated (`HASH_PEPPER`) to make historical claim hashes unlinkable — that also
  invalidates existing OTP lookups, so it is a deliberate, disruptive operation.
- **`audit_logs` rows.** They record operator actions (blocks, refunds, manual grants) and
  are the accountability trail for abuse handling. Retention policy:
  - rows are **never** written with secrets, passwords, hashes, panel URLs or raw device
    ids — only ids, counts, reasons and error class names;
  - they reference the anonymised `user_id`, which after deletion resolves to a tombstone
    with no email;
  - purging is an operator decision, not an automated cascade, so a support dispute can
    still be reconstructed. To purge for one user:
    ```sql
    delete from audit_logs where target_type='user' and target_id = '<user_id>';
    ```
    (also remove `actor_type='user' and actor_id='<user_id>'` rows).

## Automatic retention sweepers

| What | Where | Window |
| --- | --- | --- |
| Expired/consumed `email_codes` | `purge_expired_email_codes()` in the lifecycle sweep | `expires_at`/`consumed_at` older than 30 min |
| Expired subscriptions | `expire_stale_subscriptions()` | at expiry |
| Trial → free allowance transition | `transition_trial_to_free_allowance()` | after trial days |
| Exhausted panel jobs | kept in `panel_sync_jobs` with `status='failed'` | until an operator resolves them (see `docs/runbooks/panel-sync.md`) |

OTP codes themselves live 10 minutes (`expires_at`); the 30-minute sweeper window is
grace for a late verification click and clock skew.

## Logs

`backend/app/core/logging.py` runs every log record through `redact_sensitive_text()`,
which regex-scrubs: `Bearer …` tokens, `X-Api-Key` values, `whsec_…` webhook secrets,
any `https://…/sub/…` subscription URL, UUIDs, and `otp|code|token|password|secret`
key/value pairs. Panel usernames are still logged — they are opaque `pp_<10 hex>` values
and the only way to correlate a support ticket with an upstream account — while
subscription URLs and gateway secrets are not.
