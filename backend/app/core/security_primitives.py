from __future__ import annotations

import base64
import hashlib
import hmac
import secrets
import struct
import time
from typing import Optional
from urllib.parse import quote

import segno

# Curated disposable / throwaway email domain blocklist
DISPOSABLE_EMAIL_DOMAINS: frozenset[str] = frozenset(
    {
        "10minutemail.com",
        "10minutemail.net",
        "20minutemail.com",
        "33mail.com",
        "anonbox.net",
        "burnermail.io",
        "dispostable.com",
        "dropmail.me",
        "emailondeck.com",
        "fakeinbox.com",
        "fakemail.net",
        "getairmail.com",
        "getnada.com",
        "guerrillamail.biz",
        "guerrillamail.com",
        "guerrillamail.de",
        "guerrillamail.info",
        "guerrillamail.net",
        "guerrillamail.org",
        "harakirimail.com",
        "inboxkitten.com",
        "jetable.org",
        "mailcatch.com",
        "maildrop.cc",
        "mailinator.com",
        "mailnesia.com",
        "mailpoof.com",
        "mailsac.com",
        "mintemail.com",
        "moakt.com",
        "mohmal.com",
        "mytemp.email",
        "nada.email",
        "sharklasers.com",
        "spam4.me",
        "spamgourmet.com",
        "temp-mail.io",
        "temp-mail.org",
        "tempail.com",
        "tempinbox.com",
        "tempmail.com",
        "tempmail.net",
        "tempmailo.com",
        "tempr.email",
        "throwawaymail.com",
        "tmpmail.net",
        "tmpmail.org",
        "trashmail.com",
        "trashmail.net",
        "yopmail.com",
        "yopmail.fr",
        "yopmail.net",
    }
)


def normalize_email(email: str) -> str:
    normalized = email.strip().lower()
    if "@" not in normalized:
        return normalized
    local, domain = normalized.rsplit("@", 1)
    # Gmail treats dots and plus-addressing as aliases. Normalize only Google's
    # consumer domains; other providers may assign these as distinct mailboxes.
    if domain in {"gmail.com", "googlemail.com"}:
        local = local.split("+", 1)[0].replace(".", "")
        domain = "gmail.com"
    return f"{local}@{domain}"


def is_disposable_email(email: str) -> bool:
    normalized = normalize_email(email)
    if "@" not in normalized:
        return True
    domain = normalized.rsplit("@", 1)[1].strip(".")
    if domain in DISPOSABLE_EMAIL_DOMAINS:
        return True
    # Also block subdomains of known disposable hosts
    parts = domain.split(".")
    if len(parts) > 2:
        parent = ".".join(parts[-2:])
        if parent in DISPOSABLE_EMAIL_DOMAINS:
            return True
    return False


def hmac_sha256_hex(secret: str, value: str) -> str:
    return hmac.new(secret.encode("utf-8"), value.encode("utf-8"), hashlib.sha256).hexdigest()


def hash_identifier(value: str, pepper: str) -> str:
    """Deterministically hash email, device_id, or IP with server pepper (privacy-preserving)."""
    return hmac_sha256_hex(pepper, value.strip().lower())


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def generate_otp_code() -> str:
    """Generate a cryptographically secure 6-digit numeric OTP code."""
    return f"{secrets.randbelow(1_000_000):06d}"


def hash_otp_code(email: str, code: str, pepper: str) -> str:
    return hmac_sha256_hex(pepper, f"otp:{normalize_email(email)}:{code.strip()}")


def verify_otp_code(email: str, code: str, expected_hash: str, pepper: str) -> bool:
    computed = hash_otp_code(email, code, pepper)
    return hmac.compare_digest(computed, expected_hash)


def generate_refresh_token() -> str:
    return secrets.token_urlsafe(48)


def generate_panel_username() -> str:
    """Generate opaque random panel username (pp_xxxxxxxxxx) that NEVER contains email."""
    return f"pp_{secrets.token_hex(5)}"


def generate_order_code() -> str:
    """Generate unique Tetra98-compatible order_id (1-64 chars, A-Z a-z 0-9 _ . : -)."""
    ts = int(time.time())
    rand = secrets.token_hex(4).upper()
    return f"PP-{ts}-{rand}"


def hash_password(password: str, iterations: int = 600_000) -> str:
    """PBKDF2-HMAC-SHA256 password hash (OWASP-recommended work factor)."""
    salt = secrets.token_bytes(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
    return f"pbkdf2_sha256${iterations}${base64.b64encode(salt).decode()}${base64.b64encode(dk).decode()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        scheme, iter_s, salt_b64, dk_b64 = stored_hash.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        iterations = int(iter_s)
        salt = base64.b64decode(salt_b64)
        expected = base64.b64decode(dk_b64)
        computed = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
        return hmac.compare_digest(computed, expected)
    except Exception:
        return False


def generate_totp_secret() -> str:
    """Generate a Base32 RFC 6238 TOTP secret (160 bits)."""
    return base64.b32encode(secrets.token_bytes(20)).decode("ascii").rstrip("=")


def compute_totp_code(secret_b32: str, for_time: Optional[int] = None, interval: int = 30, digits: int = 6) -> str:
    padded = secret_b32.strip().upper().replace(" ", "")
    padded += "=" * ((8 - len(padded) % 8) % 8)
    key = base64.b32decode(padded, casefold=True)
    counter = int((for_time if for_time is not None else time.time()) // interval)
    msg = struct.pack(">Q", counter)
    digest = hmac.new(key, msg, hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    code_int = struct.unpack(">I", digest[offset : offset + 4])[0] & 0x7FFFFFFF
    return f"{code_int % (10 ** digits):0{digits}d}"


def verify_totp_code_with_step(
    secret_b32: str,
    code: str,
    window: int = 1,
    for_time: Optional[int] = None,
    interval: int = 30,
) -> Optional[int]:
    """Verify a 6-digit TOTP code and return the matched 30-second time-step, or None."""
    clean = code.strip().replace(" ", "")
    if not clean.isdigit() or len(clean) != 6:
        return None
    now = int(for_time if for_time is not None else time.time())
    base_step = now // interval
    for delta in range(-window, window + 1):
        candidate_step = base_step + delta
        expected = compute_totp_code(secret_b32, for_time=candidate_step * interval, interval=interval)
        if hmac.compare_digest(clean, expected):
            return candidate_step
    return None


def verify_totp_code(
    secret_b32: str,
    code: str,
    window: int = 1,
    for_time: Optional[int] = None,
    interval: int = 30,
) -> bool:
    return (
        verify_totp_code_with_step(
            secret_b32,
            code,
            window=window,
            for_time=for_time,
            interval=interval,
        )
        is not None
    )


def generate_backup_codes(count: int = 8) -> list[str]:
    """Generate single-use 10-character alphanumeric admin recovery codes (XXXX-XXXXXX)."""
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    codes: list[str] = []
    for _ in range(count):
        raw = "".join(secrets.choice(alphabet) for _ in range(10))
        codes.append(f"{raw[:5]}-{raw[5:]}")
    return codes


def normalize_backup_code(code: str) -> str:
    return code.strip().upper().replace("-", "").replace(" ", "")


def hash_backup_code(code: str, pepper: str) -> str:
    return hmac_sha256_hex(pepper, f"admin_backup:{normalize_backup_code(code)}")


def verify_backup_code(code: str, stored_hashes: list[str], pepper: str) -> Optional[int]:
    """Return index of matched backup code hash or None (constant-time scan)."""
    candidate = hash_backup_code(code, pepper)
    matched_idx: Optional[int] = None
    for idx, stored in enumerate(stored_hashes):
        if isinstance(stored, str) and hmac.compare_digest(candidate, stored):
            matched_idx = idx
    return matched_idx


def build_totp_uri(secret_b32: str, username: str, issuer: str = "Persia Ping Admin") -> str:
    label = quote(f"{issuer}:{username}")
    return f"otpauth://totp/{label}?secret={secret_b32}&issuer={quote(issuer)}&digits=6&period=30"


def build_totp_qr_svg(totp_uri: str, scale: int = 5) -> str:
    """Render an otpauth URI as an inline SVG QR code for the enrollment screen.

    Authenticator apps scan QR codes; they cannot read the raw URI, which is why
    the enrollment box was impossible to complete before. Pure-python (segno),
    no network access and no JS dependency.
    """
    qr = segno.make(totp_uri, error="m")
    return qr.svg_inline(scale=scale, border=2)


def compute_risk_score(signals: dict[str, object]) -> int:
    """Compute a soft risk score from Android signals without hard-blocking users."""
    score = 0
    if signals.get("is_rooted"):
        score += 30
    if signals.get("is_emulator"):
        score += 35
    if signals.get("is_debugger_attached"):
        score += 25
    if signals.get("is_hooking_detected"):
        score += 35
    if signals.get("play_integrity_basic_only"):
        score += 15
    return min(score, 100)
