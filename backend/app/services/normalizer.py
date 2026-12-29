from __future__ import annotations

import base64
import copy
import hashlib
import json
import re
from dataclasses import dataclass, field
from typing import Any, Optional
from urllib.parse import parse_qs, unquote, urlsplit

# Regional Indicator Symbols range (U+1F1E6 .. U+1F1FF)
_FLAG_RE = re.compile(r"[\U0001F1E6-\U0001F1FF]{2}")
IRAN_FLAG = "\U0001F1EE\U0001F1F7"

# Non-proxy sing-box types that must never be exported as selectable VPN servers
_SYSTEM_OUTBOUND_TYPES = frozenset({"direct", "block", "dns", "selector", "urltest"})
_SUPPORTED_PROTOCOLS = frozenset({"vless", "vmess", "shadowsocks", "wireguard"})

# Branded / fun / noisy suffixes to strip from upstream node tags
_STRIP_BRAND_RE = re.compile(r"(?i)\b(ech\s*vpn|echvpn|echclub|marzban|pasarguard|hiddify)\b")
_FUN_WORDS_RE = re.compile(
    r"(?i)\b("
    r"crown|hummus|falafel|kebab|baklava|saffron|lotus|phoenix|dragon|titan|"
    r"vip|pro|ultra|turbo|max|plus|special|premium|fast|lite|gaming|game|"
    r"stream|streaming|netflix|youtube|disney|direct|tunnel|relay|bridge|"
    r"vless|vmess|trojan|ss|shadowsocks|wg|wireguard|reality|grpc|ws|tcp|xtls|vision"
    r")\b"
)

IRAN_SUBTITLE_FA = "ویژه ایرانیان خارج از کشور"
IRAN_SUBTITLE_EN = "For Iranians abroad"

# Country metadata lookup by ISO 3166-1 alpha-2 code
COUNTRY_INFO: dict[str, dict[str, str]] = {
    "NL": {"name_en": "Netherlands", "name_fa": "هلند", "default_city_en": "Amsterdam", "default_city_fa": "آمستردام"},
    "DE": {"name_en": "Germany", "name_fa": "آلمان", "default_city_en": "Frankfurt", "default_city_fa": "فرانکفورت"},
    "GB": {"name_en": "United Kingdom", "name_fa": "انگلستان", "default_city_en": "London", "default_city_fa": "لندن"},
    "US": {"name_en": "United States", "name_fa": "آمریکا", "default_city_en": "New York", "default_city_fa": "نیویورک"},
    "FR": {"name_en": "France", "name_fa": "فرانسه", "default_city_en": "Paris", "default_city_fa": "پاریس"},
    "SE": {"name_en": "Sweden", "name_fa": "سوئد", "default_city_en": "Stockholm", "default_city_fa": "استکهلم"},
    "FI": {"name_en": "Finland", "name_fa": "فنلاند", "default_city_en": "Helsinki", "default_city_fa": "هلسینکی"},
    "TR": {"name_en": "Turkey", "name_fa": "ترکیه", "default_city_en": "Istanbul", "default_city_fa": "استانبول"},
    "AE": {"name_en": "UAE", "name_fa": "امارات", "default_city_en": "Dubai", "default_city_fa": "دبی"},
    "SG": {"name_en": "Singapore", "name_fa": "سنگاپور", "default_city_en": "Singapore", "default_city_fa": "سنگاپور"},
    "JP": {"name_en": "Japan", "name_fa": "ژاپن", "default_city_en": "Tokyo", "default_city_fa": "توکیو"},
    "CA": {"name_en": "Canada", "name_fa": "کانادا", "default_city_en": "Toronto", "default_city_fa": "تورنتو"},
    "CH": {"name_en": "Switzerland", "name_fa": "سوئیس", "default_city_en": "Zurich", "default_city_fa": "زوریخ"},
    "AT": {"name_en": "Austria", "name_fa": "اتریش", "default_city_en": "Vienna", "default_city_fa": "وین"},
    "PL": {"name_en": "Poland", "name_fa": "لهستان", "default_city_en": "Warsaw", "default_city_fa": "ورشو"},
    "IT": {"name_en": "Italy", "name_fa": "ایتالیا", "default_city_en": "Milan", "default_city_fa": "میلان"},
    "ES": {"name_en": "Spain", "name_fa": "اسپانیا", "default_city_en": "Madrid", "default_city_fa": "مادرید"},
    "BR": {"name_en": "Brazil", "name_fa": "برزیل", "default_city_en": "Sao Paulo", "default_city_fa": "سائوپائولو"},
    "BH": {"name_en": "Bahrain", "name_fa": "بحرین", "default_city_en": "Manama", "default_city_fa": "منامه"},
    "IQ": {"name_en": "Iraq", "name_fa": "عراق", "default_city_en": "Baghdad", "default_city_fa": "بغداد"},
    "IR": {"name_en": "Iran", "name_fa": "ایران", "default_city_en": "Tehran", "default_city_fa": "تهران"},
}

CITY_KEYWORDS: dict[str, tuple[str, str, str]] = {
    "amsterdam": ("NL", "Amsterdam", "آمستردام"),
    "rotterdam": ("NL", "Rotterdam", "روتردام"),
    "frankfurt": ("DE", "Frankfurt", "فرانکفورت"),
    "falkenstein": ("DE", "Falkenstein", "فالکنشتاین"),
    "nuremberg": ("DE", "Nuremberg", "نورنبرگ"),
    "berlin": ("DE", "Berlin", "برلین"),
    "munich": ("DE", "Munich", "مونیخ"),
    "london": ("GB", "London", "لندن"),
    "manchester": ("GB", "Manchester", "منچستر"),
    "new york": ("US", "New York", "نیویورک"),
    "los angeles": ("US", "Los Angeles", "لس‌آنجلس"),
    "miami": ("US", "Miami", "میامی"),
    "dallas": ("US", "Dallas", "دالاس"),
    "ashburn": ("US", "Ashburn", "اشبرن"),
    "paris": ("FR", "Paris", "پاریس"),
    "marseille": ("FR", "Marseille", "مارسی"),
    "stockholm": ("SE", "Stockholm", "استکهلم"),
    "helsinki": ("FI", "Helsinki", "هلسینکی"),
    "istanbul": ("TR", "Istanbul", "استانبول"),
    "izmir": ("TR", "Izmir", "ازمیر"),
    "dubai": ("AE", "Dubai", "دبی"),
    "singapore": ("SG", "Singapore", "سنگاپور"),
    "tokyo": ("JP", "Tokyo", "توکیو"),
    "toronto": ("CA", "Toronto", "تورنتو"),
    "zurich": ("CH", "Zurich", "زوریخ"),
    "vienna": ("AT", "Vienna", "وین"),
    "warsaw": ("PL", "Warsaw", "ورشو"),
    "milan": ("IT", "Milan", "میلان"),
    "madrid": ("ES", "Madrid", "مادرید"),
    "sao paulo": ("BR", "Sao Paulo", "سائوپائولو"),
    "manama": ("BH", "Manama", "منامه"),
    "tehran": ("IR", "Tehran", "تهران"),
    "tabriz": ("IR", "Tabriz", "تبریز"),
    "shiraz": ("IR", "Shiraz", "شیراز"),
    "mashhad": ("IR", "Mashhad", "مشهد"),
    "isfahan": ("IR", "Isfahan", "اصفهان"),
}

COUNTRY_NAME_KEYWORDS: dict[str, str] = {
    "netherlands": "NL",
    "holland": "NL",
    "germany": "DE",
    "deutschland": "DE",
    "united kingdom": "GB",
    "britain": "GB",
    "england": "GB",
    "united states": "US",
    "usa": "US",
    "america": "US",
    "france": "FR",
    "sweden": "SE",
    "finland": "FI",
    "turkey": "TR",
    "turkiye": "TR",
    "emirates": "AE",
    "uae": "AE",
    "singapore": "SG",
    "japan": "JP",
    "canada": "CA",
    "switzerland": "CH",
    "austria": "AT",
    "poland": "PL",
    "italy": "IT",
    "spain": "ES",
    "brazil": "BR",
    "bahrain": "BH",
    "iran": "IR",
}

PERSIAN_DIGITS = str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹")

CATEGORY_CATALOG: list[dict[str, Any]] = [
    {"slug": "all", "name_fa": "همه", "name_en": "All", "subtitle_fa": None, "subtitle_en": None, "sort_order": 1},
    {"slug": "disruption", "name_fa": "اختلال", "name_en": "Disruption", "subtitle_fa": None, "subtitle_en": None, "sort_order": 2},
    {"slug": "gaming", "name_fa": "گیمینگ", "name_en": "Gaming", "subtitle_fa": None, "subtitle_en": None, "sort_order": 3},
    {
        "slug": "iran",
        "name_fa": "ایران",
        "name_en": "Iran",
        "subtitle_fa": IRAN_SUBTITLE_FA,
        "subtitle_en": IRAN_SUBTITLE_EN,
        "sort_order": 4,
    },
    {"slug": "streaming", "name_fa": "استریم", "name_en": "Streaming", "subtitle_fa": None, "subtitle_en": None, "sort_order": 5},
]


@dataclass(frozen=True)
class CategoryRuleSpec:
    category_slug: str
    name_fa: str
    name_en: str
    match_type: str  # "group_id" | "compound_flags" | "regex"
    match_value: str
    priority: int = 10
    sort_order: int = 10
    subtitle_fa: Optional[str] = None
    subtitle_en: Optional[str] = None
    is_active: bool = True


DEFAULT_RULE_SPECS: list[CategoryRuleSpec] = [
    CategoryRuleSpec(
        category_slug="disruption",
        name_fa="اختلال",
        name_en="Disruption",
        match_type="compound_flags",
        match_value="2",
        priority=100,
        sort_order=2,
    ),
    CategoryRuleSpec(
        category_slug="iran",
        name_fa="ایران",
        name_en="Iran",
        subtitle_fa=IRAN_SUBTITLE_FA,
        subtitle_en=IRAN_SUBTITLE_EN,
        match_type="group_id",
        match_value="6",
        priority=95,
        sort_order=4,
    ),
    CategoryRuleSpec(
        category_slug="gaming",
        name_fa="گیمینگ",
        name_en="Gaming",
        match_type="group_id",
        match_value="7",
        priority=90,
        sort_order=3,
    ),
    CategoryRuleSpec(
        category_slug="streaming",
        name_fa="استریم",
        name_en="Streaming",
        match_type="regex",
        match_value=r"(?i)\b(stream|streaming|netflix|youtube|disney|hulu|prime)\b",
        priority=80,
        sort_order=5,
    ),
]


def flag_to_country_code(flag: str) -> Optional[str]:
    if len(flag) != 2:
        return None
    a, b = ord(flag[0]) - 0x1F1E6, ord(flag[1]) - 0x1F1E6
    if 0 <= a < 26 and 0 <= b < 26:
        return chr(65 + a) + chr(65 + b)
    return None


def country_code_to_flag(code: str) -> Optional[str]:
    clean = code.strip().upper()
    if len(clean) != 2 or not clean.isalpha():
        return None
    # HARD RULE §0 & §5: NEVER emit the Iran flag anywhere!
    if clean == "IR":
        return None
    return chr(0x1F1E6 + ord(clean[0]) - 65) + chr(0x1F1E6 + ord(clean[1]) - 65)


def extract_flags(raw_tag: str) -> list[str]:
    return _FLAG_RE.findall(raw_tag)


def strip_iran_flag(text: str) -> str:
    """Remove every occurrence of the Iran flag emoji (🇮🇷) from any string."""
    return text.replace(IRAN_FLAG, "")


def _xray_transport(stream: dict[str, Any]) -> Optional[dict[str, Any]]:
    """Translate Xray streamSettings to the sing-box transport schema we ship."""
    network = str(stream.get("network", "tcp")).lower().strip()
    settings = stream.get(f"{network}Settings", {})
    if not isinstance(settings, dict):
        settings = {}

    if network in {"tcp", "raw", ""}:
        header = settings.get("header", {})
        # Xray HTTP camouflage is not the same as a sing-box HTTP transport.
        if isinstance(header, dict) and str(header.get("type", "none")).lower() not in {"", "none"}:
            return None
        return None
    if network == "ws":
        ws_headers = settings.get("headers", {})
        transport: dict[str, Any] = {"type": "ws"}
        path = settings.get("path")
        if isinstance(path, str) and path:
            transport["path"] = path
        if isinstance(ws_headers, dict) and ws_headers:
            transport["headers"] = {str(k): str(v) for k, v in ws_headers.items()}
        return transport
    if network == "grpc":
        service_name = settings.get("serviceName")
        transport = {"type": "grpc"}
        if isinstance(service_name, str) and service_name:
            transport["service_name"] = service_name
        return transport
    if network in {"http", "h2"}:
        hosts = settings.get("host", [])
        if isinstance(hosts, str):
            hosts = [hosts]
        transport = {"type": "http"}
        if isinstance(hosts, list) and hosts:
            transport["host"] = [str(host) for host in hosts if str(host)]
        path = settings.get("path")
        if isinstance(path, str) and path:
            transport["path"] = path
        return transport
    # Do not silently emit a partially equivalent outbound for unsupported Xray
    # transports such as mKCP or XHTTP.
    return None


def _xray_outbound_to_singbox(item: dict[str, Any]) -> Optional[dict[str, Any]]:
    """Convert the supported subset of one Xray JSON outbound to sing-box JSON."""
    protocol = str(item.get("protocol", "")).lower().strip()
    if protocol not in {"vless", "vmess"}:
        return None
    settings = item.get("settings", {})
    if not isinstance(settings, dict):
        return None
    vnext = settings.get("vnext")
    if not isinstance(vnext, list) or len(vnext) != 1 or not isinstance(vnext[0], dict):
        return None
    peer = vnext[0]
    users = peer.get("users")
    if not isinstance(users, list) or len(users) != 1 or not isinstance(users[0], dict):
        return None
    user = users[0]
    server = str(peer.get("address", "")).strip()
    try:
        server_port = int(peer.get("port"))
    except (TypeError, ValueError):
        return None
    user_id = str(user.get("id", "")).strip()
    if not server or not user_id or not (1 <= server_port <= 65535):
        return None

    converted: dict[str, Any] = {
        "type": protocol,
        "tag": str(item.get("tag", "")).strip(),
        "server": server,
        "server_port": server_port,
        "uuid": user_id,
    }
    if protocol == "vmess":
        security = str(user.get("security", "auto")).lower().strip()
        if security not in {"auto", "none", "zero", "aes-128-gcm", "chacha20-poly1305"}:
            return None
        converted["security"] = security
        alter_id = user.get("alterId", 0)
        try:
            converted["alter_id"] = int(alter_id)
        except (TypeError, ValueError):
            return None
    else:
        flow = str(user.get("flow", "")).strip()
        if flow:
            converted["flow"] = flow

    stream_value = item.get("streamSettings", {})
    if not isinstance(stream_value, dict):
        return None
    transport = _xray_transport(stream_value)
    network = str(stream_value.get("network", "tcp")).lower().strip()
    if network not in {"tcp", "raw", ""} and transport is None:
        return None
    if transport is not None:
        converted["transport"] = transport

    security = str(stream_value.get("security", "none")).lower().strip()
    if security in {"tls", "reality"}:
        tls_settings = stream_value.get("tlsSettings", {})
        reality_settings = stream_value.get("realitySettings", {})
        if not isinstance(tls_settings, dict):
            tls_settings = {}
        if not isinstance(reality_settings, dict):
            reality_settings = {}
        tls: dict[str, Any] = {"enabled": True}
        server_name = str(
            (reality_settings if security == "reality" else tls_settings).get("serverName", "")
        ).strip()
        if server_name:
            tls["server_name"] = server_name
        alpn = tls_settings.get("alpn")
        if isinstance(alpn, list) and alpn:
            tls["alpn"] = [str(value) for value in alpn if str(value)]
        fingerprint = str(
            (reality_settings if security == "reality" else tls_settings).get("fingerprint", "")
        ).strip()
        if fingerprint:
            tls["utls"] = {"enabled": True, "fingerprint": fingerprint}
        if security == "reality":
            public_key = str(reality_settings.get("publicKey", "")).strip()
            short_id = str(reality_settings.get("shortId", "")).strip()
            if not public_key:
                return None
            tls["reality"] = {
                "enabled": True,
                "public_key": public_key,
                "short_id": short_id,
            }
        converted["tls"] = tls
    elif security not in {"", "none"}:
        return None

    return converted


def _share_link_to_outbound(line: str) -> Optional[dict[str, Any]]:
    """Convert common VLESS and VMess share links to sing-box outbounds.

    XHTTP and VLESS encryption extensions are intentionally rejected here: the
    Android app currently ships official sing-box 1.11.15, which cannot safely
    consume those fields. Never silently downgrade them to a different transport.
    """
    raw = line.strip()
    if raw.lower().startswith("vmess://"):
        token = raw[len("vmess://"):].split("#", 1)[0]
        try:
            padded = token + "=" * (-len(token) % 4)
            decoded = base64.urlsafe_b64decode(padded.encode("ascii"))
            data = json.loads(decoded.decode("utf-8"))
            host = str(data.get("add", "")).strip()
            port = int(data.get("port", 0))
            user_id = str(data.get("id", "")).strip()
            if not host or not user_id or not 1 <= port <= 65535:
                return None
            security = str(data.get("scy", "auto")).lower().strip() or "auto"
            if security not in {"auto", "none", "zero", "aes-128-gcm", "chacha20-poly1305"}:
                return None
            outbound: dict[str, Any] = {
                "type": "vmess", "tag": str(data.get("ps", "VMess")),
                "server": host, "server_port": port, "uuid": user_id,
                "alter_id": int(data.get("aid", 0) or 0), "security": security,
            }
            if str(data.get("tls", "")).lower() in {"tls", "true", "1"}:
                tls: dict[str, Any] = {"enabled": True}
                sni = str(data.get("sni", "") or data.get("host", "")).strip()
                if sni:
                    tls["server_name"] = sni
                fp = str(data.get("fp", "")).strip()
                if fp:
                    tls["utls"] = {"enabled": True, "fingerprint": fp}
                outbound["tls"] = tls
            net = str(data.get("net", "tcp")).lower().strip()
            if net in {"ws", "grpc", "http", "h2"}:
                transport: dict[str, Any] = {"type": "http" if net == "h2" else net}
                path = str(data.get("path", "")).strip()
                if path:
                    transport["path" if net != "grpc" else "service_name"] = path
                host_header = str(data.get("host", "")).strip()
                if host_header and net == "ws":
                    transport["headers"] = {"Host": host_header}
                elif host_header and net in {"http", "h2"}:
                    transport["host"] = [host_header]
                outbound["transport"] = transport
            elif net not in {"", "tcp", "raw"}:
                return None
            return outbound
        except (ValueError, TypeError, UnicodeDecodeError, json.JSONDecodeError):
            return None

    if raw.lower().startswith("vless://"):
        try:
            parsed = urlsplit(raw)
            query = parse_qs(parsed.query, keep_blank_values=True)
            get = lambda key, default="": query.get(key, [default])[0]
            host = parsed.hostname or ""
            port = parsed.port or 0
            user_id = unquote(parsed.username or "")
            if not host or not user_id or not 1 <= port <= 65535:
                return None
            transport_name = str(get("type", "tcp")).lower().strip() or "tcp"
            encryption = str(get("encryption", "none")).lower().strip() or "none"
            if transport_name in {"xhttp", "splithttp"} or encryption != "none":
                return None
            outbound = {
                "type": "vless", "tag": unquote(parsed.fragment) or host,
                "server": host, "server_port": port, "uuid": user_id,
            }
            flow = str(get("flow", "")).strip()
            if flow:
                outbound["flow"] = flow
            security = str(get("security", "none")).lower().strip() or "none"
            if security in {"tls", "reality"}:
                tls: dict[str, Any] = {"enabled": True}
                sni = str(get("sni", "")).strip()
                if sni:
                    tls["server_name"] = sni
                fp = str(get("fp", "")).strip()
                if fp:
                    tls["utls"] = {"enabled": True, "fingerprint": fp}
                if security == "reality":
                    public_key = str(get("pbk", "")).strip()
                    short_id = str(get("sid", "")).strip()
                    if not public_key:
                        return None
                    tls["reality"] = {"enabled": True, "public_key": public_key, "short_id": short_id}
                outbound["tls"] = tls
            elif security not in {"", "none"}:
                return None
            if transport_name in {"ws", "grpc", "http", "h2"}:
                transport: dict[str, Any] = {"type": "http" if transport_name == "h2" else transport_name}
                path = str(get("path", "")).strip()
                if path:
                    if transport_name == "grpc":
                        transport["service_name"] = path.lstrip("/")
                    else:
                        transport["path"] = path
                host_header = str(get("host", "")).strip()
                if host_header:
                    if transport_name == "ws":
                        transport["headers"] = {"Host": host_header}
                    else:
                        transport["host"] = [host_header]
                outbound["transport"] = transport
            elif transport_name not in {"", "tcp", "raw"}:
                return None
            return outbound
        except (ValueError, TypeError):
            return None
    return None


def parse_share_subscription(text: str) -> dict[str, Any]:
    """Parse a plain-text or base64-encoded VLESS/VMess subscription into JSON shape."""
    payload = text.strip()
    if not payload:
        raise ValueError("Empty subscription")
    candidates = [payload]
    try:
        decoded = base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)).decode("utf-8")
        if decoded and decoded != payload:
            candidates.append(decoded)
    except (ValueError, UnicodeDecodeError):
        pass
    for candidate in candidates:
        lines = [line.strip() for line in candidate.splitlines() if line.strip()]
        if not lines or not all(line.lower().startswith(("vless://", "vmess://")) for line in lines):
            continue
        outbounds = [outbound for line in lines if (outbound := _share_link_to_outbound(line)) is not None]
        if outbounds:
            return {"outbounds": outbounds}
    raise ValueError("Subscription is not supported sing-box JSON or supported VLESS/VMess links")


def extract_proxy_entries(config: dict[str, Any]) -> list[tuple[str, dict[str, Any]]]:
    """
    Extract sing-box outbounds/endpoints, and convert supported Xray VLESS/VMess
    JSON outbounds into sing-box equivalents. Xray inbounds/routing are intentionally
    not copied: the Android app owns its TUN and routing policy.
    """
    entries: list[tuple[str, dict[str, Any]]] = []
    for section in ("outbounds", "endpoints"):
        items = config.get(section)
        if not isinstance(items, list):
            continue
        for item in items:
            if not isinstance(item, dict):
                continue
            item_type = str(item.get("type", "")).lower().strip()
            if not item_type and section == "outbounds" and item.get("protocol"):
                converted = _xray_outbound_to_singbox(item)
                if converted is None:
                    continue
                item_type = str(converted.get("type", "")).lower().strip()
                item = converted
            if not item_type or item_type in _SYSTEM_OUTBOUND_TYPES:
                continue
            if item_type not in _SUPPORTED_PROTOCOLS:
                continue
            if not item.get("tag"):
                continue
            entries.append((section, item))
    return entries


def stable_server_id(group_id: int, raw_tag: str, protocol: str) -> str:
    """
    Generate an opaque, deterministic server ID so client favorites survive server refreshes
    without leaking raw panel tags or node names.
    """
    # Normalize whitespace/case so trivial tag spacing tweaks don't break favorites
    canonical = re.sub(r"\s+", " ", raw_tag.strip()).lower()
    digest = hashlib.sha256(f"pp-v1:{group_id}:{protocol.lower()}:{canonical}".encode("utf-8")).hexdigest()[:16]
    return f"srv_{digest}"


def match_categories(
    raw_tag: str,
    group_id: int,
    rules: list[CategoryRuleSpec],
) -> list[str]:
    """Determine all matching categories for a server (excluding 'all' which is added automatically)."""
    flags = extract_flags(raw_tag)
    categories: list[str] = []

    sorted_rules = sorted((r for r in rules if r.is_active), key=lambda r: (-r.priority, r.sort_order))
    for rule in sorted_rules:
        matched = False
        if rule.match_type == "group_id":
            try:
                matched = int(rule.match_value) == int(group_id)
            except ValueError:
                matched = False
        elif rule.match_type == "compound_flags":
            try:
                min_flags = int(rule.match_value)
            except ValueError:
                min_flags = 2
            matched = len(flags) >= min_flags
        elif rule.match_type == "regex":
            try:
                matched = bool(re.search(rule.match_value, raw_tag))
            except re.error:
                matched = False

        if matched and rule.category_slug not in categories:
            categories.append(rule.category_slug)

    return categories


def _derive_location(raw_tag: str, group_id: int) -> tuple[str, str, str, str, str]:
    """
    Derive (country_code, country_en, country_fa, city_en, city_fa) from raw panel tag + group_id.
    Strips echVPN, strips Iran flag from compound flags, strips fun words.
    """
    # Group 6 is always Iran Gateway (servers inside Iran, for Iranians abroad)
    if group_id == 6:
        lowered = raw_tag.lower()
        for kw, (cc, c_en, c_fa) in CITY_KEYWORDS.items():
            if cc == "IR" and kw in lowered:
                return ("IR", "Iran", "ایران", c_en, c_fa)
        return ("IR", "Iran", "ایران", "Tehran", "تهران")

    flags = extract_flags(raw_tag)
    # Remove Iran flag from compound flags (e.g., 🇳🇱🇮🇷 -> 🇳🇱)
    non_iran_flags = [f for f in flags if f != IRAN_FLAG]

    country_code: Optional[str] = None
    city_en: Optional[str] = None
    city_fa: Optional[str] = None

    # 1. Strip brand names & flags to inspect clean text
    cleaned = strip_iran_flag(raw_tag)
    cleaned = _FLAG_RE.sub(" ", cleaned)
    cleaned = _STRIP_BRAND_RE.sub(" ", cleaned)
    cleaned_lower = re.sub(r"[^a-zA-Z\s]", " ", cleaned).lower()
    cleaned_lower = re.sub(r"\s+", " ", cleaned_lower).strip()

    # 2. Match known city keyword first
    for kw, (cc, c_en, c_fa) in CITY_KEYWORDS.items():
        if cc == "IR":
            continue
        if re.search(rf"\b{re.escape(kw)}\b", cleaned_lower):
            country_code = cc
            city_en = c_en
            city_fa = c_fa
            break

    # 3. Prefer non-Iran flag for country code if not yet found (or override if flag specifies country)
    if non_iran_flags:
        flag_cc = flag_to_country_code(non_iran_flags[0])
        if flag_cc and flag_cc != "IR":
            if country_code is None:
                country_code = flag_cc

    # 4. Fallback: match country name keywords
    if country_code is None:
        for kw, cc in COUNTRY_NAME_KEYWORDS.items():
            if cc == "IR":
                continue
            if re.search(rf"\b{re.escape(kw)}\b", cleaned_lower):
                country_code = cc
                break

    # 5. Strip fun words and extract fallback city token if needed
    if country_code and country_code in COUNTRY_INFO:
        info = COUNTRY_INFO[country_code]
        if not city_en:
            city_en = info["default_city_en"]
            city_fa = info["default_city_fa"]
        return (country_code, info["name_en"], info["name_fa"], city_en, city_fa or city_en)

    # 6. Unknown country fallback — still never leak echVPN / fun words / Iran flag
    safe_words = _FUN_WORDS_RE.sub(" ", cleaned_lower)
    safe_words = re.sub(r"\s+", " ", safe_words).strip()
    fallback_city = safe_words.title() if safe_words and len(safe_words) <= 24 else "Global"
    return ("ZZ", "Global", "جهانی", fallback_city, "جهانی" if fallback_city == "Global" else fallback_city)


# TLS fields the PasarGuard panel emits but our pinned sing-box core (libbox
# v1.11.15, see build-android-apk.yml) does not know. `certificate_public_key_sha256`
# only landed in sing-box 1.13 and `certificate_sha256` in 1.15, and sing-box rejects
# the whole config with `unknown field ...` -> the app showed INVALID_SINGBOX_CONFIG
# for every Reality node (Helsinki/Aurora, Austria). Re-check this list whenever the
# pinned libbox version is bumped.
UNSUPPORTED_TLS_FIELDS: frozenset[str] = frozenset(
    {"certificate_public_key_sha256", "certificate_sha256"}
)


def _strip_unsupported_tls(node: dict[str, Any]) -> list[str]:
    """Remove TLS keys the shipped core cannot parse; returns what was dropped."""
    tls = node.get("tls")
    if not isinstance(tls, dict):
        return []
    dropped = [key for key in UNSUPPORTED_TLS_FIELDS if key in tls]
    for key in dropped:
        tls.pop(key, None)
    # An empty tls block is still "enabled": false is fine, but reality/utls live here,
    # so nothing else is touched.
    return dropped


def sanitize_outbound_config(
    raw_entry: dict[str, Any],
    server_id: str,
    section: str,
) -> dict[str, Any]:
    """
    Deep-copy sing-box outbound/endpoint config, replace raw tag with opaque server_id,
    and strip any fields that could reveal panel remarks or subscription metadata.
    Also drops TLS keys the shipped sing-box core cannot parse (see UNSUPPORTED_TLS_FIELDS).
    """
    sanitized = copy.deepcopy(raw_entry)
    sanitized["tag"] = server_id
    # Strip any non-standard remark/comment fields if present
    for key in ("remark", "remarks", "ps", "panel", "subscription", "group", "node_name"):
        sanitized.pop(key, None)
    _strip_unsupported_tls(sanitized)
    return {
        "section": section,  # "outbounds" or "endpoints" (sing-box 1.11+ WireGuard)
        "config": sanitized,
    }


@dataclass
class RawProbeServer:
    group_id: int
    section: str  # "outbounds" | "endpoints"
    raw_entry: dict[str, Any]


# Persia Ping group ids that exist today: 1 = Global+, 6 = Iran Gateway, 7 = Gaming (paid-only).
VALID_GROUP_IDS: frozenset[int] = frozenset({1, 6, 7})
# Group every plan includes, so attributing a node here can never widen an entitlement.
BASE_GROUP_ID: int = 1


def group_id_from_metadata(entry: dict[str, Any]) -> Optional[int]:
    """Read an *explicit* group id carried by the panel payload itself.

    Only machine-readable metadata is trusted — never the display name. Returns None
    when the entry does not state its group.
    """
    for holder in (
        entry,
        entry.get("settings") if isinstance(entry.get("settings"), dict) else None,
        entry.get("metadata") if isinstance(entry.get("metadata"), dict) else None,
    ):
        if not isinstance(holder, dict):
            continue
        for key in ("group_id", "pp_group_id", "group"):
            raw = holder.get(key)
            if raw is None:
                continue
            if isinstance(raw, bool):
                continue
            try:
                candidate = int(raw)
            except (TypeError, ValueError):
                continue
            if candidate in VALID_GROUP_IDS:
                return candidate
    return None


def resolve_group_id(
    raw_tag: str,
    entry: dict[str, Any],
    *,
    tag_to_group: Optional[dict[str, int]] = None,
    panel_client: Any = None,
) -> Optional[int]:
    """Attribute one outbound to a Persia Ping group, or refuse to guess.

    Order of authority (all of it panel-side metadata, no name analysis):
      1. an explicit group id inside the subscription entry,
      2. the provider adapter's own entry-aware resolver (e.g. Guard maps the link's
         service id — panel metadata — to a group),
      3. the probe catalog's tag -> group map, which is built from the panel's own
         per-group users,
      4. None -> the caller MUST drop the node (``UNMAPPED_GROUP``).

    Returning None instead of a default is the whole point: the previous ``.get(tag, 1)``
    silently labelled unknown nodes — gaming nodes included — as the base group, which
    leaked paid-only capacity to trial accounts.
    """
    explicit = group_id_from_metadata(entry)
    if explicit is not None:
        return explicit

    resolver = getattr(panel_client, "group_id_for_entry", None)
    if callable(resolver):
        try:
            mapped = resolver(entry)
        except Exception:  # noqa: BLE001 - a broken adapter must not invent a group
            mapped = None
        if mapped is not None:
            try:
                mapped_int = int(mapped)
            except (TypeError, ValueError):
                return None
            return mapped_int if mapped_int in VALID_GROUP_IDS else None

    if tag_to_group:
        mapped = tag_to_group.get(raw_tag)
        if mapped is not None:
            try:
                mapped_int = int(mapped)
            except (TypeError, ValueError):
                return None
            return mapped_int if mapped_int in VALID_GROUP_IDS else None

    return None


@dataclass
class NormalizedServer:
    id: str
    label_en: str
    label_fa: str
    city_en: str
    city_fa: str
    country_code: str
    country_en: str
    country_fa: str
    flag: Optional[str]  # Strictly None for Iran (group 6) — NEVER 🇮🇷!
    icon_type: str  # "flag" | "shield"
    subtitle_fa: Optional[str]
    subtitle_en: Optional[str]
    categories: list[str]
    group_id: int
    singbox_section: str
    singbox_config: dict[str, Any]
    _dedup_key: str = field(default="", repr=False)

    def to_public_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "label_en": self.label_en,
            "label_fa": self.label_fa,
            "city_en": self.city_en,
            "city_fa": self.city_fa,
            "country_code": self.country_code,
            "country_en": self.country_en,
            "country_fa": self.country_fa,
            "flag": self.flag,
            "icon_type": self.icon_type,
            "subtitle_fa": self.subtitle_fa,
            "subtitle_en": self.subtitle_en,
            "categories": self.categories,
            "config_section": self.singbox_section,
            "outbound": self.singbox_config,
        }


def normalize_server_catalog(
    raw_servers: list[RawProbeServer],
    rules: Optional[list[CategoryRuleSpec]] = None,
    allowed_group_ids: Optional[set[int]] = None,
    stale: bool = False,
    updated_at: Optional[str] = None,
) -> dict[str, Any]:
    """
    Normalize raw sing-box outbounds/endpoints into clean Persia Ping catalog:
    - Strips echVPN and fun suffixes
    - Removes 🇮🇷 everywhere (incl. compound flags)
    - Assigns categories from DB rules, hides empty categories
    - Labels nodes cleanly as 'City N'
    - Preserves stable deterministic IDs
    """
    active_rules = rules if rules is not None else DEFAULT_RULE_SPECS
    filtered = [
        item for item in raw_servers
        if allowed_group_ids is None or item.group_id in allowed_group_ids
    ]

    # Count per (country_code, city_en, is_iran_gateway) to assign "City 1", "City 2" cleanly
    city_counters: dict[tuple[str, str, bool], int] = {}
    normalized_items: list[NormalizedServer] = []
    seen_ids: set[str] = set()

    for item in filtered:
        raw_tag = str(item.raw_entry.get("tag", "")).strip()
        protocol = str(item.raw_entry.get("type", "")).lower().strip()
        if not raw_tag or protocol not in _SUPPORTED_PROTOCOLS:
            continue

        srv_id = stable_server_id(item.group_id, raw_tag, protocol)
        if srv_id in seen_ids:
            continue
        seen_ids.add(srv_id)

        cc, country_en, country_fa, city_en, city_fa = _derive_location(raw_tag, item.group_id)
        matched_cats = match_categories(raw_tag, item.group_id, active_rules)
        categories = ["all"] + [c for c in matched_cats if c != "all"]

        is_iran_gateway = (item.group_id == 6) or ("iran" in matched_cats) or (cc == "IR")
        counter_key = (cc, city_en, is_iran_gateway)
        city_counters[counter_key] = city_counters.get(counter_key, 0) + 1
        idx = city_counters[counter_key]

        label_en = strip_iran_flag(f"{city_en} {idx}")
        label_fa = strip_iran_flag(f"{city_fa} {str(idx).translate(PERSIAN_DIGITS)}")

        if is_iran_gateway:
            flag = None
            icon_type = "shield"
            subtitle_fa = IRAN_SUBTITLE_FA
            subtitle_en = IRAN_SUBTITLE_EN
        else:
            flag = country_code_to_flag(cc)
            icon_type = "flag" if flag else "shield"
            subtitle_fa = None
            subtitle_en = None

        sanitized = sanitize_outbound_config(item.raw_entry, srv_id, item.section)

        normalized_items.append(
            NormalizedServer(
                id=srv_id,
                label_en=label_en,
                label_fa=label_fa,
                city_en=strip_iran_flag(city_en),
                city_fa=strip_iran_flag(city_fa),
                country_code=cc,
                country_en=country_en,
                country_fa=country_fa,
                flag=flag,
                icon_type=icon_type,
                subtitle_fa=subtitle_fa,
                subtitle_en=subtitle_en,
                categories=categories,
                group_id=item.group_id,
                singbox_section=sanitized["section"],
                singbox_config=sanitized["config"],
            )
        )

    # Build categories list — HIDE any category with 0 servers (§5)
    rule_meta: dict[str, dict[str, Any]] = {c["slug"]: dict(c) for c in CATEGORY_CATALOG}
    for r in active_rules:
        if r.is_active:
            rule_meta[r.category_slug] = {
                "slug": r.category_slug,
                "name_fa": r.name_fa,
                "name_en": r.name_en,
                "subtitle_fa": r.subtitle_fa,
                "subtitle_en": r.subtitle_en,
                "sort_order": r.sort_order,
            }

    category_counts: dict[str, int] = {}
    for srv in normalized_items:
        for cat in srv.categories:
            category_counts[cat] = category_counts.get(cat, 0) + 1

    visible_categories = []
    for slug, meta in sorted(rule_meta.items(), key=lambda kv: kv[1]["sort_order"]):
        count = category_counts.get(slug, 0)
        if count > 0:
            visible_categories.append(
                {
                    "slug": slug,
                    "name_fa": meta["name_fa"],
                    "name_en": meta["name_en"],
                    "subtitle_fa": meta.get("subtitle_fa"),
                    "subtitle_en": meta.get("subtitle_en"),
                    "count": count,
                }
            )

    # Group countries summary
    countries_map: dict[str, dict[str, Any]] = {}
    for srv in normalized_items:
        if srv.country_code not in countries_map:
            countries_map[srv.country_code] = {
                "country_code": srv.country_code,
                "country_en": srv.country_en,
                "country_fa": srv.country_fa,
                "flag": srv.flag,  # None for IR!
                "icon_type": srv.icon_type,
                "subtitle_fa": srv.subtitle_fa,
                "subtitle_en": srv.subtitle_en,
                "server_count": 0,
            }
        countries_map[srv.country_code]["server_count"] += 1

    payload = {
        "stale": stale,
        "updated_at": updated_at,
        "categories": visible_categories,
        "countries": list(countries_map.values()),
        "servers": [s.to_public_dict() for s in normalized_items],
    }
    return payload


def compute_catalog_etag(payload: dict[str, Any]) -> str:
    """Compute a stable weak ETag ignoring volatile updated_at timestamps."""
    stable_view = {
        "stale": payload.get("stale"),
        "categories": payload.get("categories"),
        "countries": payload.get("countries"),
        "servers": payload.get("servers"),
    }
    raw = json.dumps(stable_view, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    return f'W/"{hashlib.sha256(raw).hexdigest()[:24]}"'
