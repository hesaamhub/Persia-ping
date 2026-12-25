# Runbook: TLS Issuance & Renewal (Let's Encrypt + Nginx)

This runbook covers issuing and renewing TLS certificates for `API_DOMAIN` and `ADMIN_DOMAIN` using the Docker Compose `certbot` profile and the ACME HTTP-01 webroot already exposed by `deploy/nginx/conf.d/api.conf` and `deploy/nginx/conf.d/admin.conf`.

## Prerequisites
- DNS `A` / `AAAA` records for `API_DOMAIN` and `ADMIN_DOMAIN` point to the host's public IP.
- Ports `80` and `443` are reachable from the internet.
- `deploy/.env` contains valid, distinct `API_DOMAIN` and `ADMIN_DOMAIN` values.

---

## 1. Render Nginx `server_name` Directives

Never hand-edit placeholder `example.com` entries in production; use the validating helper script:

```bash
./deploy/scripts/render-domains.sh --dry-run
./deploy/scripts/render-domains.sh
```

---

## 2. Bootstrap Initial Certificates

Because `api.conf` and `admin.conf` reference `/etc/nginx/certs/{api,admin}.{fullchain,privkey}.pem`, place temporary self-signed certs in `deploy/certs/` only if Nginx has never started yet, start Nginx, and then run Certbot against the shared `certbot_webroot` volume:

```bash
cd deploy
source .env

# Optional one-time bootstrap if deploy/certs/*.pem do not exist yet:
mkdir -p certs
for prefix in api admin; do
  if [ ! -f "certs/${prefix}.fullchain.pem" ]; then
    openssl req -x509 -nodes -newkey rsa:2048 -days 1 \
      -keyout "certs/${prefix}.privkey.pem" \
      -out "certs/${prefix}.fullchain.pem" \
      -subj "/CN=bootstrap.invalid"
  fi
done

docker compose up -d nginx

# Issue API_DOMAIN certificate via HTTP-01 webroot
docker compose --profile certbot run --rm certbot certonly \
  --webroot -w /var/www/certbot \
  -d "${API_DOMAIN}" \
  --email "ops@${API_DOMAIN#*.}" \
  --agree-tos --no-eff-email

# Issue ADMIN_DOMAIN certificate via HTTP-01 webroot
docker compose --profile certbot run --rm certbot certonly \
  --webroot -w /var/www/certbot \
  -d "${ADMIN_DOMAIN}" \
  --email "ops@${ADMIN_DOMAIN#*.}" \
  --agree-tos --no-eff-email
```

---

## 3. Sync Issued Certificates into `deploy/certs/` and Reload Nginx

Nginx mounts `certbot_conf:/etc/letsencrypt:ro` and `./certs:/etc/nginx/certs:ro`. Copy the issued live chain/key pairs into `deploy/certs/` with restrictive permissions, validate the Nginx config, and reload cleanly without dropping active connections. The canonical implementation of these steps is:

```bash
cd deploy
./scripts/sync-certs-and-reload.sh --dry-run   # preview
./scripts/sync-certs-and-reload.sh             # sync + nginx -t + reload
```

The script (`deploy/scripts/sync-certs-and-reload.sh`) reads `API_DOMAIN` / `ADMIN_DOMAIN` from `deploy/.env`, cats `/etc/letsencrypt/live/<domain>/{fullchain,privkey}.pem` out of the certbot container, chmods private keys `600` and fullchains `644`, runs `nginx -t` **before** reloading (a broken config is never used to reload nginx), then reloads via `nginx -s reload`. Reproduction steps for the same flow (for manual recovery):

```bash
docker compose --profile certbot run --rm --entrypoint sh certbot -c \
  "cat /etc/letsencrypt/live/${API_DOMAIN}/fullchain.pem" > certs/api.fullchain.pem
docker compose --profile certbot run --rm --entrypoint sh certbot -c \
  "cat /etc/letsencrypt/live/${API_DOMAIN}/privkey.pem" > certs/api.privkey.pem
# (same for admin with ${ADMIN_DOMAIN} -> certs/admin.*.pem)
chmod 600 certs/api.privkey.pem certs/admin.privkey.pem
chmod 644 certs/api.fullchain.pem certs/admin.fullchain.pem
docker compose exec nginx nginx -t && docker compose exec nginx nginx -s reload
```

---

## 4. Automated Renewal (Host Cron / Systemd Timer)

Run renewal twice daily (Let's Encrypt certificates renew automatically when fewer than 30 days remain):

```cron
17 3,15 * * * root cd /opt/persia-ping/deploy && docker compose --profile certbot run --rm certbot renew --webroot -w /var/www/certbot --quiet && /opt/persia-ping/deploy/scripts/sync-certs-and-reload.sh
```

Note the cron pipes the renewal result into the real script (not an inline copy of the commands), so validation and the reload happen under the same logic every time.

After every renewal, verify TLS chains from an external machine:

```bash
openssl s_client -servername "${API_DOMAIN}" -connect "${API_DOMAIN}:443" -showcerts </dev/null 2>/dev/null \
  | openssl x509 -noout -dates -subject -issuer
```

---

## 5. Android Pinning Safety Rule

- **NEVER pin leaf certificates** in Android `SPKI_PINS`. Leaf certificates rotate every ~60–90 days under Let's Encrypt and will brick clients if pinned.
- Always pin **at least two CA / intermediate SPKI SHA-256 hashes** (current issuing CA + backup CA, e.g., ISRG Root X1 / R10 / R11 / backup CA) and rotate via the procedure in root [`README.md`](../../README.md#4-rotating-android-ca-spki-pins-spki_pins).
