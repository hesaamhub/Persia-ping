from __future__ import annotations

import contextvars
import logging
import re
import traceback
from typing import Any

# Request correlation ID propagated across async handlers and logs
request_id_ctx: contextvars.ContextVar[str] = contextvars.ContextVar("request_id", default="-")

# Patterns that must NEVER appear in application logs (tokens, UUIDs, sub URLs, OTPs, API keys)
_REDACT_PATTERNS = [
    (re.compile(r"(Bearer\s+)[A-Za-z0-9._\-~+/]+=*", re.IGNORECASE), r"\1[REDACTED]"),
    (re.compile(r"(X-Api-Key[\"']?\s*[:=]\s*[\"']?)[^\s\"',}]+", re.IGNORECASE), r"\1[REDACTED]"),
    (re.compile(r"(whsec_)[A-Za-z0-9_\-]+"), r"\1[REDACTED]"),
    (re.compile(r"https?://[^\s\"']+/sub/[^\s\"']+"), "[REDACTED_SUB_URL]"),
    (re.compile(r"\b[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\b"), "[REDACTED_UUID]"),
    (re.compile(r"(otp|code|token|password|secret)([\"']?\s*[:=]\s*[\"']?)[^\s\"',}]+", re.IGNORECASE), r"\1\2[REDACTED]"),
]


def redact_sensitive_text(message: str) -> str:
    """Scrub tokens, UUIDs, subscription URLs, OTPs, and secrets from log text."""
    result = message
    for pattern, replacement in _REDACT_PATTERNS:
        result = pattern.sub(replacement, result)
    return result


class SensitiveDataFilter(logging.Filter):
    """
    Logging filter that guarantees secrets and user tokens never reach stdout/stderr,
    including inside formatted exception tracebacks (`exc_info` / `exc_text`), and
    attaches the current request correlation ID.
    """

    def filter(self, record: logging.LogRecord) -> bool:
        record.request_id = request_id_ctx.get()
        if isinstance(record.msg, str):
            record.msg = redact_sensitive_text(record.msg)
        if record.args:
            if isinstance(record.args, dict):
                record.args = {
                    k: redact_sensitive_text(str(v)) if isinstance(v, str) else v
                    for k, v in record.args.items()
                }
            elif isinstance(record.args, tuple):
                record.args = tuple(
                    redact_sensitive_text(a) if isinstance(a, str) else a
                    for a in record.args
                )
        if record.exc_info:
            formatted = "".join(traceback.format_exception(*record.exc_info))
            record.exc_text = redact_sensitive_text(formatted)
            record.exc_info = None
        elif record.exc_text:
            record.exc_text = redact_sensitive_text(record.exc_text)
        return True


def configure_logging(level: str = "INFO") -> None:
    root = logging.getLogger()
    root.setLevel(getattr(logging, level.upper(), logging.INFO))
    formatter = logging.Formatter(
        fmt="%(asctime)s %(levelname)s [%(name)s] [req=%(request_id)s] %(message)s",
        datefmt="%Y-%m-%dT%H:%M:%SZ",
    )
    if not root.handlers:
        handler = logging.StreamHandler()
        handler.setFormatter(formatter)
        handler.addFilter(SensitiveDataFilter())
        root.addHandler(handler)
    else:
        for h in root.handlers:
            h.setFormatter(formatter)
            if not any(isinstance(f, SensitiveDataFilter) for f in h.filters):
                h.addFilter(SensitiveDataFilter())

    # Silence noisy third-party request loggers that may print full URLs/headers
    logging.getLogger("httpx").setLevel(logging.WARNING)
    logging.getLogger("httpcore").setLevel(logging.WARNING)
    logging.getLogger("uvicorn.access").disabled = True


def safe_log_extra(**kwargs: Any) -> dict[str, Any]:
    return {
        k: redact_sensitive_text(str(v)) if isinstance(v, str) else v
        for k, v in kwargs.items()
    }
