from __future__ import annotations

import re
import sys
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_ROOT.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.core.config import Settings
from app.main import create_app
from app.schemas.api import (
    CreateOrderRequest,
    EmailOtpRequest,
    EmailOtpVerifyRequest,
    GoogleAuthRequest,
    LogoutRequest,
    RefreshTokenRequest,
    RiskSignalsPayload,
    TrialClaimRequest,
)


def _normalize_dart_path(raw_path: str) -> str:
    # Convert Dart string interpolation like /v1/orders/$orderId -> /v1/orders/{order_id}
    path = raw_path.split("?", 1)[0]
    path = re.sub(r"\$\{?[A-Za-z_][A-Za-z0-9_]*\}?", "{param}", path)
    return path


def _normalize_openapi_path(openapi_path: str) -> str:
    return re.sub(r"\{[^}]+\}", "{param}", openapi_path)


def test_flutter_api_client_routes_match_backend_openapi() -> None:
    api_client_path = REPO_ROOT / "flutter_app" / "lib" / "data" / "api_client.dart"
    source = api_client_path.read_text(encoding="utf-8")

    # Extract all _request('METHOD', '/v1/...') calls
    matches = re.findall(
        r"_request\(\s*['\"]([A-Z]+)['\"]\s*,\s*['\"](/v1/[^'\"]+)['\"]",
        source,
    )
    assert matches, "Expected to find _request() calls in flutter_app/lib/data/api_client.dart"

    # Include direct speedfile download path
    if "/v1/speedfile" in source:
        matches.append(("GET", "/v1/speedfile"))

    settings = Settings(
        APP_ENV="test",
        API_DOMAIN="api.persiaping.test",
        DATABASE_URL="sqlite+aiosqlite:///:memory:",
        REDIS_URL="",
        JWT_SECRET_KEY="test-jwt-secret-key-at-least-32-bytes-long",
        ADMIN_JWT_SECRET_KEY="test-admin-secret-key-at-least-32-bytes",
        HASH_PEPPER="test-pepper-secret",
    )
    app = create_app(settings_override=settings, enable_background_tasks=False)
    schema = app.openapi()

    openapi_routes: dict[str, set[str]] = {}
    for path, ops in schema["paths"].items():
        norm = _normalize_openapi_path(path)
        methods = openapi_routes.setdefault(norm, set())
        for method in ops.keys():
            if method.lower() in {"get", "post", "put", "patch", "delete"}:
                methods.add(method.upper())

    missing: list[str] = []
    for method, raw_path in matches:
        norm = _normalize_dart_path(raw_path)
        if method.upper() not in openapi_routes.get(norm, set()):
            missing.append(f"{method.upper()} {raw_path} (normalized: {norm})")

    assert not missing, f"Flutter ApiClient calls routes missing from backend OpenAPI: {missing}"


def test_flutter_payloads_conform_to_strict_pydantic_models() -> None:
    risk = RiskSignalsPayload(
        is_rooted=False,
        is_emulator=False,
        is_debugger_attached=False,
        is_hooking_detected=False,
    )
    assert set(risk.model_dump().keys()) == {
        "is_rooted",
        "is_emulator",
        "is_debugger_attached",
        "is_hooking_detected",
    }

    GoogleAuthRequest.model_validate(
        {
            "id_token": "x" * 32,
            "device_id": "device-12345678",
            "device_label": "Android Device",
            "integrity_nonce": "nonce-abc",
            "integrity_token": "token-xyz",
            "risk_signals": risk.model_dump(),
        }
    )
    EmailOtpRequest.model_validate({"email": "user@example.com", "device_id": "device-12345678"})
    EmailOtpVerifyRequest.model_validate(
        {
            "email": "user@example.com",
            "code": "123456",
            "device_id": "device-12345678",
            "device_label": "Android Device",
            "risk_signals": risk.model_dump(),
        }
    )
    RefreshTokenRequest.model_validate(
        {"refresh_token": "r" * 32, "device_id": "device-12345678"}
    )
    LogoutRequest.model_validate({"refresh_token": "r" * 32})
    TrialClaimRequest.model_validate(
        {
            "integrity_nonce": "nonce-abc",
            "risk_signals": risk.model_dump(),
        }
    )
    CreateOrderRequest.model_validate({"plan_id": "monthly_1u", "discount_code": "PROMO25"})


def test_no_hardcoded_domain_or_spki_pins_in_flutter_client() -> None:
    flutter_root = REPO_ROOT / "flutter_app"
    scan_dirs = [
        flutter_root / "lib",
        flutter_root / "android" / "app" / "src",
        flutter_root / "test",
    ]
    forbidden_patterns = [
        r"api\.echshop\.dpdns\.org",
        r"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
        r"BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB=",
        r"1R3vL",
    ]
    combined = re.compile("|".join(forbidden_patterns))
    hits: list[str] = []

    for base in scan_dirs:
        if not base.exists():
            continue
        for file_path in base.rglob("*"):
            if not file_path.is_file():
                continue
            if file_path.suffix.lower() in {".png", ".jpg", ".webp", ".ttf", ".otf", ".aar", ".jar"}:
                continue
            content = file_path.read_text(encoding="utf-8", errors="ignore")
            if combined.search(content):
                hits.append(str(file_path.relative_to(REPO_ROOT)))

    assert not hits, f"Forbidden hardcoded domain or SPKI pin found in Flutter client files: {hits}"
