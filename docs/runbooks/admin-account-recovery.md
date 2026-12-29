# رانبوک بازیابی حساب کاربری ادمین (رمز عبور / دو مرحله‌ای)

این رانبوک تنها مسیر رسمی بازیابی حساب اپراتور پنل yönetimi است. **هیچ endpoint
HTTP برای این کار وجود ندارد و نباید اضافه شود**؛ مسیر بازیابی عمداً فقط از روی
خودِ سرور (دسترسی shell) قابل اجراست، چون یک مسیر بازیابیِ تحت وب دقیقاً همان چیزی
است که فهرست اپراتورها را به تصاحب حساب تبدیل می‌کند.

## ۱) پیش‌نیازها

- دسترسی shell روی هاست دیپلوی (کاربر `docker`).
- مقدار `ADMIN_PASSWORD_RESET_SECRET` در `deploy/.env` با طول حداقل ۱۶ کاراکتر.
  این راز از راز بازیابی ۲FA جداست تا نشت یکی، هم رمز و هم ۲FA را با هم باز نکند.
- یک ترمینال تعاملی (TTY). فرمان در حالت non-interactive اجرا نمی‌شود.

اگر راز تنظیم نشده باشد فرمان با خطای صریح رد می‌شود:

```bash
cd deploy
grep -c '^ADMIN_PASSWORD_RESET_SECRET=..*' .env || echo "راز تنظیم نشده است"
```

## ۲) بازیابی رمز عبور

```bash
docker compose exec backend python -m app.cli reset-admin-password --username <نام_کاربری>
```

فرمان به‌ترتیب این را می‌پرسد و هیچ‌کدام به history شل یا `ps` راه نمی‌یابد
(همه با `getpass` و بدون echo):

1. `ADMIN_PASSWORD_RESET_SECRET`
2. رمز جدید (حداقل ۱۲ کاراکتر)
3. تکرار رمز جدید

رمز **نمی‌تواند** به‌صورت آرگومان فرمان داده شود؛ گزینه‌ای برای آن وجود ندارد.

اگر اپراتور هنوز کد پشتیبان نداشته باشد، ۸ کد جدید یک‌بار‌مصرف چاپ می‌شود. همان
لحظه آن‌ها را در password manager ذخیره کنید — دوباره نمایش داده نمی‌شوند.

### بازیابی کامل (رمز + پاک‌کردن ۲FA)

وقتی گوشی/اپ احراز هویت هم گم شده:

```bash
docker compose exec backend python -m app.cli reset-admin-password \
  --username <نام_کاربری> --reset-2fa
```

با `--reset-2fa` ثبت ۲FA، سکرت و کدهای پشتیبان پاک می‌شوند و اپراتور در ورود بعدی
مجبور به enroll مجدد می‌شود (QR در پاسخ `/admin/api/auth/login` برگردانده می‌شود).

فقط بازیابی ۲FA (بدون تغییر رمز) مسیر جداگانه‌اش را دارد:

```bash
docker compose exec backend python -m app.cli reset-admin-2fa --username <نام_کاربری>
```

این فرمان از `ADMIN_2FA_RESET_SECRET` استفاده می‌کند.

## ۳) اثر روی نشست‌های فعال

هر دو فرمان `AdminUser.session_version` را یک واحد بالا می‌برند. چون هر توکن ادمین
در لحظه ساخت، عدد `sv` همان نسخه را در خود نگه می‌دارد و `get_current_admin` آن را با
مقدار پایگاه داده مقایسه می‌کند:

- تمام توکن‌هایی که **قبل** از ریست صادر شده بودند بلااستفاده می‌شوند و با
  `401` و کد `ADMIN_SESSION_REVOKED` پاسخ می‌گیرند؛
- کاربر باید دوباره وارد شود (۲FA + رمز جدید).

این تنها راهی است که «رمز را عوض کردم» واقعاً به «نشست‌های قبلی باطل شد» معنا می‌شود.

## ۴) راستی‌آزمایی بعد از بازیابی

۱. بررسی رکورد ممیزی (هیچ‌جا رمز یا هش آن ثبت نمی‌شود):

```bash
docker compose exec -T postgres psql -U persiaping -d persiaping -c \
  "select action, target_id, metadata_json->>'session_version' as sv, created_at
     from audit_logs where action in ('admin.password_reset_cli','admin.totp_reset_cli')
    order by created_at desc limit 5;"
```

۲. توکن قدیمی باید مردود شود:

```bash
curl -s -o /dev/null -w '%{http_code}\n' -H "Authorization: Bearer <توکن_قدیمی>" \
  https://<ADMIN_DOMAIN>/admin/api/me     # انتظار: 401
```

۳. ورود جدید با رمز تازه و یک کد TOTP معتبر موفق است:

```bash
curl -s -X POST https://<ADMIN_DOMAIN>/admin/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"username":"<نام_کاربری>","password":"<رمز_جدید>"}'
```

پاسخ یا `totp_setup_required: true` (اگر `--reset-2fa` اجرا شده) یا یک
`access_token` جدید است.

## ۵) اگر دسترسی به هاست هم گم شده

تنها مسیر پشتیبان، بازنویسی مستقیم ستون `password_hash` از یک نشست `psql` است. این
کار **آخرین** گزینه است چون `session_version` را بالا نمی‌برد و رکورد ممیزی نمی‌نویسد.
اگر مجبور به آن شدید، بلافاصله بعدش:

```sql
update admin_users set session_version = session_version + 1 where username = '<نام_کاربری>';
```

و سپس یک رکورد `audit_logs` دستی با `action = 'admin.password_reset_manual'` اضافه کنید
تا ردپای اتفاق باقی بماند.

## ۶) نکات امنیتی

- `ADMIN_PASSWORD_RESET_SECRET` را در مخزن commit نکنید؛ فقط در `deploy/.env` روی هاست.
- پس از یک بازیابی اضطراری، راز را بچرخانید (مقدار تازه در `.env` + `docker compose up -d backend`).
- کدهای پشتیبان جایگزین ۲FA نیستند؛ هرکدام یک‌بار‌مصرف‌اند و در پایگاه فقط هش آن‌ها ذخیره می‌شود.
