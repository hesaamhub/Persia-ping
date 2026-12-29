# رانبوک صف همگام‌سازی پنل (panel sync outbox)

وقتی پنل upstream (Marzban / Guard) در دسترس نباشد، تغییر entitlement در Persia Ping
باید هم ثبت شود و هم بعداً اعمال شود. این کار را جدول `panel_sync_jobs` (outbox) انجام
می‌دهد: هر قصد (provision / revoke / delete / reset_usage) هم‌زمان با تغییر محلی — یعنی
**پیش از هر درخواست شبکه‌ای** — نوشته می‌شود و worker با backoff تصاعدی بازخوانی‌اش می‌کند.

## ۱) تشخیص: چه چیزی در انتظار مانده است؟

از API ادمین:

```bash
curl -s -H "Authorization: Bearer <توکن_ادمین>" \\
  "https://<API_DOMAIN>/admin/api/panel/sync-jobs?status=pending&limit=100"
```

هر آیتم این فیلدها را دارد: `user_id`, `slot_index`, `operation`, `generation`,
`attempts`, `max_attempts`, `next_attempt_at`, `last_error`.

از نمای کلی (`GET /admin/api/overview`) دو شمارنده بیرون می‌آید:

- `metrics.panel_sync_pending_jobs` — کاری که در صف است؛
- `metrics.panel_sync_failed_jobs` — کاری که بعد از ۱۲ تلاش **شکست قطعی** خورد و
  نیاز به اپراتور دارد (check `panel_sync_queue` در launch readiness هم قرمز می‌شود).

همچنین هر slot در `panel_accounts` این حالت‌ها را دارد:

| status | معنی |
| --- | --- |
| `pending` | هنوز credential معتبری ندارد؛ `/v1/servers` برای آن device پاسخ `503 PROVISIONING_PENDING` می‌دهد |
| `active` | credential ذخیره شده و قابل استفاده است |
| `disabled` | revoke شده (بلاک/حذف دستگاه)؛ credential پاک شده |
| `deleted` | حساب پنل حذف شده |

و ستون `generation` شمارنده قصد روی همان slot است: هر Intent جدید نسل بالاتر می‌گیرد و
کارهای نسل قبلی به `superseded` تبدیل می‌شوند (پس یک provision قدیمی نمی‌تواند slotی را
که بعداً بلاک شده زنده کند).

## ۲) تخلیه صف

چرخه پس‌زمینه (lifecycle sweep) هر ۵ دقیقه صف را اجرا می‌کند. برای اجرای فوری:

```bash
curl -s -X POST -H "Authorization: Bearer <توکن_ادمین>" \\
  "https://<API_DOMAIN>/admin/api/panel/retry-revocations"
```

این endpoint هم مسیر قدیمی (فلگ `needs_revoke_retry` روی `panel_accounts`) و هم outbox را
با `force_due` اجرا می‌کند؛ خروجی آن شمارش‌های `attempted / succeeded / failed /
exhausted` است. عملیات پنل idempotent طراحی شده‌اند (نام کاربری پنل از
`sha256(<کلید سفارش یا subscription_id>:<slot>)` مشتق می‌شود)، پس اجرای مکرر بی‌خطر است.

## ۳) اگر یک job به `failed` رسید

یعنی ۱۲ تلاش با backoff (۶۰ ثانیه تا ۱ ساعت) شکست خورد. در این حالت:

- یک رکورد `audit_logs` با action `panel_sync.job_exhausted` نوشته شده (شامل `job_id`,
  `operation`, `generation`, `error`)؛
- `panel_accounts.needs_revoke_retry` روی `True` می‌ماند تا در overview دیده شود.

دستکاری manual:

1. علت را از `last_error` و لاگ backend بخوانید:
   ```bash
   docker compose logs backend --since 30m | grep -i "panel sync\\|panel provisioning"
   ```
2. مشکل upstream را حل کنید (کلید API، circuit breaker، ظرفیت پنل).
3. job را دوباره قابل‌اجرا کنید:
   ```bash
   docker compose exec -T postgres psql -U persiaping -d persiaping -c \\
     "update panel_sync_jobs set status='pending', attempts=0, max_attempts=24,
             next_attempt_at=now(), last_error=null
        where id='<job_id>';"
   ```
4. endpoint تخلیه بالا را صدا بزنید و وضعیت slot را دوباره چک کنید.

## ۴) نکات

- رازهای پنل و URL‌های subscription هرگز در `panel_sync_jobs` یا `audit_logs` ذخیره
  نمی‌شوند؛ `payload` فقط groupها، سقف داده و تاریخ انقضا را نگه می‌دارد و credential
  به‌صورت Fernet در `panel_accounts.encrypted_sub_url` است.
- اگر برای یک کاربر بلاک‌شده هنوز job `provision` با وضعیت `pending` می‌بینید، نسلش باید
  از آخرین `revoke` کمتر و وضعیتش `superseded` شده باشد؛ اگر چنین نیست، باگ است و باید
  گزارش شود (تست `test_f1_queued_provision_is_superseded_by_a_later_block`).
- `/v1/servers` وقتی متادیتای گروه در دسترس نباشد به‌جای حدس‌زدن، `503` با
  `CATALOG_METADATA_UNAVAILABLE` برمی‌گرداند — این هم از همان اصل fail-closed می‌آید.
