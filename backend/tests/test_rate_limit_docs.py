"""Finding 9 — the documented rate-limit matrix must be the real one.

Nginx used to carry a comment claiming `api_auth: 30r/m` while the zone was `120r/m`, and
no document stated what the Redis-backed application limits actually are. Stale numbers in
security documentation are worse than none, so both tables in SECURITY.md are asserted
against the source of truth here: the nginx config files and every `limiter.hit(...)` call
in the API layer.
"""
from __future__ import annotations

import re
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
SECURITY_DOC = REPO_ROOT / "SECURITY.md"
NGINX_CONF = REPO_ROOT / "deploy" / "nginx" / "nginx.conf"
API_CONF = REPO_ROOT / "deploy" / "nginx" / "conf.d" / "api.conf"
ADMIN_CONF = REPO_ROOT / "deploy" / "nginx" / "conf.d" / "admin.conf"
ROUTE_FILES = (
    REPO_ROOT / "backend" / "app" / "api" / "v1" / "routes.py",
    REPO_ROOT / "backend" / "app" / "api" / "admin" / "routes.py",
)

EDGE_ZONES = ("api_general", "api_auth", "admin_zone")


def _nginx_zones() -> dict[str, str]:
    return dict(
        re.findall(r"zone=([a-z_]+):10m rate=([0-9]+r/[sm])", NGINX_CONF.read_text())
    )


def _nginx_bursts() -> dict[str, str]:
    applied = API_CONF.read_text() + ADMIN_CONF.read_text()
    return dict(re.findall(r"limit_req zone=([a-z_]+) burst=(\d+) nodelay", applied))


def _code_limits() -> dict[str, tuple[str, str]]:
    """key prefix -> (limit expression, window_seconds) for every limiter.hit() call."""
    found: dict[str, tuple[str, str]] = {}
    for path in ROUTE_FILES:
        for match in re.finditer(r'limiter\.hit\(([^;]*?)window_seconds=[^,)]+', path.read_text(), re.S):
            segment = match.group(0)
            key = re.search(r'f?"([^"{}]+)', segment).group(1).split(":")[0]
            limit = re.search(r"limit=(.+?),", segment + ",").group(1).strip()
            window = re.search(r"window_seconds=(.+)", segment).group(1).strip().rstrip(")")
            found.setdefault(key, (limit, window))
    return found


def _edge_rows() -> dict[str, tuple[str, str]]:
    rows = {}
    for zone, rate, burst in re.findall(
        r"\|\s*`(api_general|api_auth|admin_zone)`\s*\|\s*`([0-9]+r/[sm])`\s*\|\s*`(\d+) nodelay`",
        SECURITY_DOC.read_text(),
    ):
        rows[zone] = (rate, burst)
    return rows


def _doc_lines() -> list[str]:
    return [line for line in SECURITY_DOC.read_text().splitlines() if line.strip().startswith("|")]


def test_nginx_zone_definitions_are_parsed_and_complete() -> None:
    zones, bursts = _nginx_zones(), _nginx_bursts()
    assert set(EDGE_ZONES) <= set(zones), f"missing zone definition: {sorted(set(EDGE_ZONES) - set(zones))}"
    assert set(EDGE_ZONES) <= set(bursts), f"zone declared but never applied: {sorted(set(EDGE_ZONES) - set(bursts))}"
    # The nginx.conf comment block must not contradict the executable directives: this is
    # exactly the drift that finding 9 reported (`api_auth: 30r/m` above a `120r/m` zone).
    comment = NGINX_CONF.read_text().split("limit_req_zone")[0]
    for zone, rate in zones.items():
        assert re.search(rf"{zone}:\s*{re.escape(rate)}\b", comment), (
            f"nginx.conf comment does not state the real {zone} rate ({rate})"
        )
    assert "limit_req_status 429" in NGINX_CONF.read_text()


def test_security_md_edge_table_matches_nginx_configuration() -> None:
    zones, bursts, rows = _nginx_zones(), _nginx_bursts(), _edge_rows()
    assert set(rows) == set(EDGE_ZONES), f"SECURITY.md edge table rows: {sorted(rows)}"
    for zone, (rate, burst) in rows.items():
        assert zones[zone] == rate, f"{zone}: doc says {rate}, nginx.conf says {zones[zone]}"
        assert bursts[zone] == burst, f"{zone}: doc says burst={burst}, conf.d says {bursts[zone]}"


def test_every_application_rate_limit_is_documented_with_the_same_numbers() -> None:
    limits = _code_limits()
    assert len(limits) >= 15, f"expected the full limiter.hit() inventory, parsed {len(limits)}"
    lines = _doc_lines()
    for key, (limit, window) in sorted(limits.items()):
        expected_limit = (
            "rate_limit_login_per_5m"
            if "login_limit" in limit
            else re.search(r"\d+", limit).group(0)
        )
        hits = [ln for ln in lines if f"`{key}:" in ln and f"`{window}s`" in ln and expected_limit in ln]
        assert hits, (
            f"SECURITY.md does not document `{key}` with limit={expected_limit} "
            f"window={window}s (code: {limit}/{window}s)"
        )


def test_security_md_documents_the_fail_closed_redis_behaviour() -> None:
    doc = SECURITY_DOC.read_text()
    assert "Rate Limiting Matrix" in doc
    assert "503" in doc and "Redis" in doc
    # The healthcheck must keep the password out of argv, as the runbook comment claims.
    compose = (REPO_ROOT / "deploy" / "docker-compose.yml").read_text()
    health = re.search(r"healthcheck:\s*\n\s*test: (\[[^\]]+\])", compose)
    assert health, "redis healthcheck not found in deploy/docker-compose.yml"
    assert "REDIS_PASSWORD" not in health.group(1), (
        f"redis healthcheck still embeds the password in argv: {health.group(1)}"
    )
    assert "REDISCLI_AUTH" in compose
