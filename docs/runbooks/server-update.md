# آپدیت سرور موجود (بدون نصب از صفر)

این رانبوک برای سروری است که **از قبل** با `deploy/` بالا آمده و `deploy/.env` آن ساخته شده است.
هیچ مرحله‌ای از نصب اولیه (ساخت `.env`، گرفتن اولیهٔ گواهی، bootstrap ادمین) تکرار نمی‌شود.

---

## راه یک‌دستوری (پیشنهادی)

اگر نمی‌خواهی مرحله‌به‌مرحله دستی بروی، همین اسکریپت همهٔ کارها را با ترتیب درست انجام می‌دهد
(بکاپ → pull → محافظت `.env` → رندر دامنه → مایگریشن → بیلد → health-check) و در صورت خطا
**خودش به نسخهٔ قبلی برمی‌گردد**:

```bash
cd /opt/persia-ping
git fetch origin && git checkout main && git pull --ff-only origin main

./deploy/scripts/update_server.sh --dry-run    # فقط نمایش برنامه، بدون هیچ تغییری
./deploy/scripts/update_server.sh              # اجرای واقعی (قبل از هر فاز تأیید می‌گیرد)
```

گزینه‌ها: `--yes` (بدون پرسش)، `--skip-backup` (توصیه نمی‌شود)، `--no-rollback`،
`--no-db-restore` (هرگز دیتابیس را restore نکن)، `--restore-db` (مجوز صریح restore در اجرای
غیرتعاملی)، `--branch NAME`، `--env-file PATH`.

اگر اسکریپت جایی خطا داد، همین بخش‌های دستی پایین را برای تشخیص به‌کار ببر.

---

## ۰) قبل از شروع — این‌ها را چک کن

روی سرور، در پوشه‌ای که مخزن کلون شده:

```bash
cd /opt/persia-ping            # مسیر واقعی مخزن روی سرور خودت
git rev-parse --short HEAD     # باید همان کامیت origin/main (بعد از pull) باشد
git status --short             # باید خالی باشد؛ اگر فایل تغییریافته داری، اول stash کن
cd deploy && docker compose ps
```

انتظار: سرویس‌های `postgres`، `redis`، `backend`، `nginx` همه `running` (و `backend` در ستون status مقدار `healthy`).

> اگر `git status` تمیز نبود، `git stash push -u -m "pre-update"` بزن تا بعداً قابل برگشت باشد.

---

## ۱) بکاپ دیتابیس (اجباری)

```bash
cd /opt/persia-ping/deploy
export BACKUP_ENCRYPTION_PASSPHRASE="$(grep -m1 '^BACKUP_ENCRYPTION_PASSPHRASE=' .env | cut -d= -f2-)"
./scripts/backup_db.sh
ls -lh backups/ | tail -3
```

انتظار: یک فایل `persiaping_<UTC timestamp>.sql.gz.gpg` تازه. **اگر این مرحله خطا داد، ادامه نده.**

نسخهٔ دیتابیس را هم یادداشت کن:

```bash
docker compose exec -T postgres psql -U "${POSTGRES_USER:-persiaping}" -d "${POSTGRES_DB:-persiaping}" -c "select version_num from alembic_version;"
```

---

## ۲) گرفتن کد جدید

```bash
cd /opt/persia-ping
git fetch origin
git checkout main
git pull --ff-only origin main
git log --oneline -1          # باید همان کامیت origin/main باشد
```

انتظار: `HEAD` روی همان کامیت `origin/main` باشد و `git status --short` خالی باشد.

---

## ۳) متغیرهای محیطی: فقط دو مورد

`.env` را باز کن:

```bash
cd /opt/persia-ping/deploy && cp .env .env.bak.$(date -u +%Y%m%dT%H%M%SZ)
nano .env
```

**۳-الف) `PLAY_INTEGRITY_ENFORCE` را روی `false` بگذار** (توصیه‌شده تا زمان انتشار در Play):

```bash
grep -n '^PLAY_INTEGRITY_ENFORCE=' .env || echo 'PLAY_INTEGRITY_ENFORCE=false' >> .env
```

اگر مقدارش `true` است، دستی به `false` تغییرش بده. اگر کلید را نداری، خط بالا اضافه‌اش می‌کند.

**۳-ب) وجود این دو کلید را چک کن** (از قبل در `.env.example` هستند و در کد اجباری‌اند):

```bash
grep -nE '^(TRUSTED_PROXY_CIDRS|REQUIRE_REDIS_IN_PRODUCTION)=' .env
```

- `TRUSTED_PROXY_CIDRS` باید شامل subnet پروکسی میزبان باشد؛ برای پروفایل پیش‌فرض host networking (`DEPLOYMENT_NETWORK_MODE=host`) مقادیر loopback (`127.0.0.1/32,::1/128`) کافی‌اند؛ برای bridge networking باید `DEPLOYMENT_NETWORK_MODE=bridge` و subnet شبکه‌ای (مانند `172.30.0.0/24`) در CIDRs ثبت شود؛ وگرنه همهٔ کاربران یک IP دیده می‌شوند و rate limit اشتباه کار می‌کند.
- `REQUIRE_REDIS_IN_PRODUCTION=true` باید موجود باشد.

اگر نبودند:

```bash
printf '%s\n' \
  'TRUSTED_PROXY_CIDRS=127.0.0.1/32,::1/128' \
  'DEPLOYMENT_NETWORK_MODE=host' \
  'REQUIRE_REDIS_IN_PRODUCTION=true' >> .env
```

سپس صحت فایل را چک کن:

```bash
cd /opt/persia-ping && ./scripts/check-env-parity.sh
cd /opt/persia-ping/deploy && docker compose config >/dev/null && echo "compose config OK"
```

---

## ۴) دامنه‌ها را رندر کن (ایمن و idempotent)

```bash
cd /opt/persia-ping
./deploy/scripts/render-domains.sh --dry-run
./deploy/scripts/render-domains.sh
```

انتظار: با دامنه‌های خودت (`API_DOMAIN` / `ADMIN_DOMAIN`) پر می‌شود و پیام موفقیت می‌دهد.
اگر از قبل دامنه‌ها درست بودند، هیچ تغییری اعمال نمی‌شود.

---

## ۵) مایگریشن دیتابیس (قبل از بالا آوردن بک‌اند جدید)

```bash
cd /opt/persia-ping/deploy
docker compose up -d postgres redis
./scripts/migrate.sh
docker compose exec -T postgres psql -U "${POSTGRES_USER:-persiaping}" -d "${POSTGRES_DB:-persiaping}" -c "select version_num from alembic_version;"
```

انتظار: نسخهٔ نهایی **`0007_order_reconcile_terminal`**.

> اگر روی سرور نسخهٔ قبلی `0002` بوده، این دستور مایگریشن‌های `0003` تا `0007` را پشت سر هم اجرا می‌کند؛ مشکلی نیست و تکرارش هم بی‌خطر است.

---

## ۶) بیلد و ری‌استارت بک‌اند + ادمین‌پنل

```bash
cd /opt/persia-ping/deploy
docker compose up -d --build backend nginx
docker compose ps
docker compose logs --tail=60 backend
```

انتظار در لاگ: اپ بالا آمده و خطای `Invalid production startup secrets` یا `REQUIRE_REDIS_IN_PRODUCTION` **نباید** باشد.

سلامت:

```bash
curl -fsS https://<API_DOMAIN>/v1/health && echo
curl -fsS -o /dev/null -w '%{http_code}\n' https://<ADMIN_DOMAIN>/
```

انتظار: `{"status":"ok"...}` و کد `200`.

> `backend/admin_web` به‌صورت bind-mount در nginx خوانده می‌شود، پس تغییرات پنل ادمین با همین `git pull` فعال می‌شود و نیازی به build جدا ندارد.

---

## ۷) اگر چیزی خراب شد — برگشت

`update_server.sh` در صورت خطای پس از سوییچ به کد جدید، rollback را با این **ترتیب** انجام
می‌دهد (ترتیب مهم است؛ قبلاً کد قدیمی قبل از restore روشن می‌شد):

1. `git reset --hard <pre-update-HEAD>` و بازیابی `.env` از بکاپ.
2. **توقف writerها**: `docker compose stop backend nginx` — تا وقتی تصمیم دیتابیس گرفته نشده
   هیچ ریکوئستی اسکیما را تغییر نمی‌دهد.
3. **خواندن revision واقعی دیتابیس** (`select version_num from alembic_version`) و مقایسه با
   head مایگریشن‌های همان نسخهٔ قدیمی (`git ls-tree <OLD_REF> backend/alembic/versions/`).
   اگر برابر باشند اصلاً restore لازم نیست و پیام «no restore needed» چاپ می‌شود.
4. **restore فقط با مجوز صریح اپراتور**، پیش از روشن‌کردن کد قدیمی:
   - ترمینال تعاملی: با نمایش revision فعلی و revision مورد انتظار می‌پرسد (`y/N`).
   - اجرای غیرتعاملی (stdin نه tty): هیچ‌وقت صامتاً restore نمی‌کند؛ پیام امن + دستور دستی
     چاپ می‌کند و کد قدیمی را روی همان اسکیما بالا می‌آورد.
   - برای اجازهٔ از پیش‌داده‌شده در CI/اسکریپت: `--restore-db` (تنها راه restore خودکار در
     اجرای غیرتعاملی).
   - `--no-db-restore` یعنی هرگز restore نکن.
   - `--restore-db` با `--no-db-restore` یا با `--skip-backup` در تضاد است و اسکریپت همان‌جا
     رد می‌شود.
5. اگر restore **شکست بخورد** عمداً خارج می‌شود و backend را بالا **نمی‌آورد** (اسکیما ممکن است
   نصفه باشد)؛ دستورهای بازیابی دستی چاپ می‌شود.
6. فقط حالا کانتینرهای کد قدیمی build و start می‌شوند.

اسکریپت در حالت dry-run هم همین مراحل را با پیشوند `[dry-run]` نشان می‌دهد و چیزی تغییر
نمی‌دهد.

برای restore دستی (خودش دو فاز است — اول staging، بعد cutover با rename؛ توضیح کامل در
[`backup-restore.md`](backup-restore.md)):

```bash
# فاز ۱: فقط staging و بررسی — به دیتابیس پروداکشن دست نمی‌زند
cd /opt/persia-ping/deploy
./scripts/restore_db.sh backups/persiaping_<TIMESTAMP>.sql.gz.gpg

# فاز ۲: cutover (backend/nginx را خودش stop می‌کند و نسخهٔ قبلی را به‌عنوان
# persiaping_restore_prev نگه می‌دارد تا بتوان فوراً برگشت)
./scripts/restore_db.sh --force --yes backups/persiaping_<TIMESTAMP>.sql.gz.gpg
```

اگر می‌خواهید کلا rollback نکنید (مثلاً بخواهید کد جدید را نگه دارید): `--no-rollback` — در این صورت اسکریپت کد و فایل‌های بکاپ نگه‌داری می‌شود و برگشتی انجام نمی‌شود.

---

## ۸) چیزهایی که در این آپدیت عوض شده (برای اطلاع)

| تغییر | اثر روی سرور |
|---|---|
| مایگریشن‌های `0003`–`0007` | جدول‌ها/ایندکس‌ها/کنسترینت‌ها/ستون‌های جدید؛ با `migrate.sh` اعمال می‌شوند |
| حجم‌های `certbot_webroot` و `certbot_conf` در compose | پوشهٔ `/.well-known/acme-challenge` حالا واقعاً به nginx وصل است → تمدید خودکار Let's Encrypt ممکن شد |
| سرویس `certbot` با پروفایل `certbot` | فقط با `--profile certbot` اجرا می‌شود؛ در حالت عادی روشن نمی‌شود |
| `render-domains.sh` | رندر امن `server_name` از `.env` |
| `PLAY_INTEGRITY_ENFORCE=false` به‌عنوان مقدار پیش‌فرض | اگر در `.env` `true` باشد، **همان `true` معتبر است** و باید دستی `false` کنی |
| بامپ پکیج‌های بک‌اند (fastapi، SQLAlchemy، redis، …) | با `--build` داخل ایمیج نصب می‌شوند؛ نیازی به کار دستی نیست |

---

## ۹) اختیاری: تمدید گواهی

اگر می‌خواهی certbot همیشه بالا باشد (stateful renewal):

```bash
cd /opt/persia-ping/deploy
docker compose --profile certbot up -d certbot
docker compose --profile certbot logs --tail=30 certbot
```

جزئیات: [`docs/runbooks/tls-renewal.md`](../runbooks/tls-renewal.md).

---

## ۱۰) چک‌لیست نهایی

- [ ] بکاپ گرفته شد و فایلش موجود است
- [ ] `HEAD` همان کامیت `origin/main` است
- [ ] `.env` بکاپ گرفته شد و `PLAY_INTEGRITY_ENFORCE=false` ست است
- [ ] `alembic_version` = `0007_order_reconcile_terminal`
- [ ] `/v1/health` مقدار ok می‌دهد و پنل ادمین `200` می‌دهد
- [ ] `docker compose ps` همه سالم
- [ ] اپ اندروید نسخهٔ قبلی هنوز وصل می‌شود (سازگاری API حفظ شده؛ فقط فیلدهای جدید اضافه شده‌اند)
