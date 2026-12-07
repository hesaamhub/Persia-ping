from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Any, Optional

import httpx

from app.core.config import Settings


class PaymentProviderError(RuntimeError):
    """Raised when the payment gateway rejects or fails a request."""

    def __init__(self, message: str, code: str = "GATEWAY_ERROR", status_code: int = 502) -> None:
        super().__init__(message)
        self.code = code
        self.status_code = status_code


@dataclass
class CreatedGatewayPayment:
    token: str
    payment_url: str
    amount_rial: int
    payable_amount_rial: Optional[int]
    net_amount_rial: Optional[int]
    fee_total_rial: Optional[int]
    expires_at: Optional[str]


class PaymentProvider(ABC):
    """Abstract adapter for payment gateways (currently backed by Tetra98 v1)."""

    @abstractmethod
    async def create_payment(
        self,
        *,
        order_code: str,
        amount_rial: int,
        callback_url: str,
        description: str,
        customer_email: Optional[str] = None,
        webhook_url: Optional[str] = None,
    ) -> CreatedGatewayPayment:
        raise NotImplementedError

    @abstractmethod
    async def inquire_payment(self, token: str) -> dict[str, Any]:
        raise NotImplementedError

    @abstractmethod
    async def verify_payment(self, token: str) -> dict[str, Any]:
        raise NotImplementedError


class Tetra98PaymentProvider(PaymentProvider):
    """
    Official Tetra98 (TetraPay) API v1 adapter.
    Docs: https://tetra98.com/docs
    - Production base: https://api.tetra98.com/api/v1
    - Sandbox base:    https://api.sandbox.tetra98.com/api/v1
    - Auth:            Authorization: Bearer <TETRA98_API_KEY>
    - Currency:        IRR (Rials) encoded as numeric strings
    """

    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._client = httpx.AsyncClient(
            base_url=settings.active_tetra98_base_url,
            timeout=httpx.Timeout(connect=5.0, read=12.0, write=10.0, pool=5.0),
        )

    async def close(self) -> None:
        await self._client.aclose()

    def _headers(self) -> dict[str, str]:
        if not self._settings.TETRA98_API_KEY:
            raise PaymentProviderError("TETRA98_API_KEY is not configured", code="CONFIG_ERROR", status_code=503)
        return {
            "Authorization": f"Bearer {self._settings.TETRA98_API_KEY}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        }

    def _raise_for_gateway_error(self, resp: httpx.Response) -> None:
        if resp.status_code in (200, 201):
            return
        code = "GATEWAY_ERROR"
        message = f"Payment gateway returned HTTP {resp.status_code}"
        try:
            body = resp.json()
            err = body.get("error", {})
            if isinstance(err, dict):
                code = str(err.get("code", code))
                message = str(err.get("message", message))
        except Exception:
            pass
        raise PaymentProviderError(message=message, code=code, status_code=resp.status_code)

    async def create_payment(
        self,
        *,
        order_code: str,
        amount_rial: int,
        callback_url: str,
        description: str,
        customer_email: Optional[str] = None,
        webhook_url: Optional[str] = None,
    ) -> CreatedGatewayPayment:
        payload: dict[str, Any] = {
            "amount": str(int(amount_rial)),
            "order_id": order_code,
            "callback_url": callback_url,
            "description": description[:255],
            "allow_partial": False,
            "notify_underpaid": False,
        }
        if customer_email:
            payload["customer_email"] = customer_email[:254]
        if webhook_url and self._settings.TETRA98_WEBHOOK_SECRET:
            payload["webhook_url"] = webhook_url

        resp = await self._client.post("/payments", headers=self._headers(), json=payload)
        self._raise_for_gateway_error(resp)
        data = resp.json()

        return CreatedGatewayPayment(
            token=str(data["token"]),
            payment_url=str(data["payment_url"]),
            amount_rial=int(str(data["amount"])),
            payable_amount_rial=int(str(data["payable_amount"])) if data.get("payable_amount") else None,
            net_amount_rial=int(str(data["net_amount"])) if data.get("net_amount") else None,
            fee_total_rial=int(str(data["fee_total"])) if data.get("fee_total") else None,
            expires_at=data.get("expires_at"),
        )

    async def inquire_payment(self, token: str) -> dict[str, Any]:
        resp = await self._client.get(f"/payments/{token}", headers=self._headers())
        self._raise_for_gateway_error(resp)
        return resp.json()

    async def verify_payment(self, token: str) -> dict[str, Any]:
        resp = await self._client.post(f"/payments/{token}/verify", headers=self._headers())
        self._raise_for_gateway_error(resp)
        return resp.json()
