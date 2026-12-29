"""Durable panel-side intent: outbox enqueue + retry processor.

The bug class this exists for: an admin mutation (block, plan change, user create)
committed locally, the upstream panel call failed, and the handler still returned a
success payload — or worse, an exception path left no trace of the work that still
had to happen. Every intent is therefore written to ``panel_sync_jobs`` in the same
transaction as the local change and replayed by the background loop with exponential
backoff until it succeeds or exhausts its attempts.

Generation rule: ``PanelAccount.generation`` is bumped for every new intent on a slot.
Enqueuing a job for generation N supersedes pending jobs for the same slot at
generation < N, so a queued ``provision`` can never resurrect a slot that has since
been revoked or blocked.
"""
from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.models import AuditLog, PanelAccount, PanelSyncJob, Subscription
from app.services.panel_client import PanelClient

logger = logging.getLogger(__name__)

PANEL_BACKOFF_BASE_SECONDS = 60
PANEL_BACKOFF_MAX_SECONDS = 3600
PANEL_JOB_MAX_ATTEMPTS = 12
PANEL_JOB_BATCH_SIZE = 25

PROVISION = "provision"
REVOKE = "revoke"
DELETE = "delete"
RESET_USAGE = "reset_usage"


def _now() -> datetime:
    return datetime.now(timezone.utc)


def backoff_seconds(attempts: int) -> int:
    """Exponential backoff, capped: 60s, 120s, 240s ... 3600s."""
    return min(PANEL_BACKOFF_MAX_SECONDS, PANEL_BACKOFF_BASE_SECONDS * (2 ** max(0, attempts)))


def dedup_key(subscription_id: Optional[str], slot_index: Optional[int], operation: str, generation: int) -> str:
    return f"{subscription_id or 'none'}:{slot_index if slot_index is not None else 'none'}:{operation}:{generation}"


async def enqueue_panel_job(
    *,
    db: AsyncSession,
    user_id: str,
    operation: str,
    generation: int,
    subscription_id: Optional[str] = None,
    panel_account_id: Optional[str] = None,
    slot_index: Optional[int] = None,
    panel_username: Optional[str] = None,
    payload: Optional[dict[str, Any]] = None,
    next_attempt_at: Optional[datetime] = None,
    supersede_lower: bool = True,
) -> PanelSyncJob:
    """Insert (or return the existing) outbox row for one panel-side intent.

    Idempotent on ``dedup_key`` so a retried admin action or a replayed webhook cannot
    queue the same work twice. Must be called *before* the caller's ``commit()`` so the
    local state and its pending work land atomically.
    """
    key = dedup_key(subscription_id, slot_index, operation, generation)
    existing = await db.scalar(select(PanelSyncJob).where(PanelSyncJob.dedup_key == key))
    if existing is not None:
        return existing

    if supersede_lower and slot_index is not None:
        await db.execute(
            update(PanelSyncJob)
            .where(
                PanelSyncJob.user_id == user_id,
                PanelSyncJob.slot_index == slot_index,
                PanelSyncJob.status == "pending",
                PanelSyncJob.generation < generation,
            )
            .values(status="superseded", completed_at=_now())
        )

    job = PanelSyncJob(
        user_id=user_id,
        subscription_id=subscription_id,
        panel_account_id=panel_account_id,
        slot_index=slot_index,
        panel_username=panel_username,
        operation=operation,
        generation=generation,
        status="pending",
        payload=dict(payload or {}),
        dedup_key=key,
        next_attempt_at=next_attempt_at or _now(),
    )
    db.add(job)
    await db.flush()
    return job


async def mark_slot_pending(
    *,
    db: AsyncSession,
    account: PanelAccount,
    operation: str,
    payload: dict[str, Any],
    subscription_id: Optional[str] = None,
) -> PanelSyncJob:
    """Bump the slot generation and queue ``operation`` for it in one step."""
    account.generation = int(account.generation or 1) + 1
    return await enqueue_panel_job(
        db=db,
        user_id=account.user_id,
        operation=operation,
        generation=account.generation,
        subscription_id=subscription_id,
        panel_account_id=account.id,
        slot_index=account.slot_index,
        panel_username=account.panel_username,
        payload=payload,
    )


async def pending_job_summary(db: AsyncSession, user_id: str) -> dict[str, int]:
    rows = (
        await db.execute(
            select(PanelSyncJob.operation)
            .where(PanelSyncJob.user_id == user_id, PanelSyncJob.status == "pending")
        )
    ).scalars().all()
    summary: dict[str, int] = {}
    for op in rows:
        summary[op] = summary.get(op, 0) + 1
    return summary


async def resolve_provisioning_status(db: AsyncSession, user_id: str) -> str:
    """``provisioned`` | ``pending`` | ``degraded`` | ``none`` for a user's slots.

    ``degraded`` means work permanently failed (attempts exhausted or explicitly
    ``failed``) and needs an operator, not just time.
    """
    rows = (
        await db.execute(
            select(PanelSyncJob.status).where(PanelSyncJob.user_id == user_id)
        )
    ).scalars().all()
    if not rows:
        return "none"
    if "failed" in rows:
        return "degraded"
    if "pending" in rows:
        return "pending"
    return "provisioned"


async def _run_job(db: AsyncSession, job: PanelSyncJob, panel_client: PanelClient, settings: Settings) -> None:
    payload = dict(job.payload or {})
    username = job.panel_username or ""
    if not username:
        raise RuntimeError("panel sync job has no panel_username")

    if job.operation == REVOKE:
        await panel_client.revoke_user_subscription(username)
        account = await db.get(PanelAccount, job.panel_account_id) if job.panel_account_id else None
        if account is not None and int(account.generation or 1) == int(job.generation):
            account.encrypted_sub_url = None
            account.status = "disabled"
            account.needs_revoke_retry = False
            account.revoke_retry_operation = None
            account.revoke_retry_after = None
        return

    if job.operation == DELETE:
        await panel_client.delete_user(username)
        account = await db.get(PanelAccount, job.panel_account_id) if job.panel_account_id else None
        if account is not None and int(account.generation or 1) == int(job.generation):
            account.encrypted_sub_url = None
            account.status = "deleted"
        return

    if job.operation == RESET_USAGE:
        reset = getattr(panel_client, "reset_user_usage", None)
        if reset is None:
            raise RuntimeError("panel provider does not support per-user usage reset")
        await reset(username)
        return

    if job.operation == PROVISION:
        expires_at = payload.get("expires_at")
        expire = datetime.fromisoformat(str(expires_at)) if expires_at else _now() + timedelta(days=1)
        if expire.tzinfo is None:
            expire = expire.replace(tzinfo=timezone.utc)
        group_ids = [int(g) for g in (payload.get("group_ids") or [])]
        raw_limit = payload.get("data_limit_bytes")
        data_limit = int(raw_limit) if raw_limit else None
        reset_daily = bool(payload.get("reset_daily", False))
        # create-first is the idempotent order: both adapters reconcile an existing
        # upstream user inside create_user, and if that still fails we fall back to an
        # explicit modify. No get_user probe, so any provider double works here.
        try:
            resp = await panel_client.create_user(
                username=username,
                data_limit_bytes=data_limit,
                expire=expire,
                group_ids=group_ids,
                reset_daily=reset_daily,
            )
        except Exception:  # noqa: BLE001 - retry the entitlement update instead
            resp = await panel_client.modify_user(
                username=username,
                data_limit_bytes=data_limit,
                expire=expire,
                group_ids=group_ids,
                status="active",
                reset_daily=reset_daily,
            )
        sub_url = str(resp.get("subscription_url", ""))
        account = await db.get(PanelAccount, job.panel_account_id) if job.panel_account_id else None
        if account is not None and int(account.generation or 1) == int(job.generation):
            from app.services.auth_service import FieldEncryptor

            encryptor = FieldEncryptor(settings.FIELD_ENCRYPTION_KEY)
            if sub_url:
                account.encrypted_sub_url = encryptor.encrypt(sub_url)
            account.group_ids = group_ids or list(account.group_ids or [])
            account.data_limit_bytes = int(data_limit) if data_limit else account.data_limit_bytes
            account.expires_at = expire
            account.status = "active"
            account.needs_revoke_retry = False
            account.revoke_retry_operation = None
            account.revoke_retry_after = None
        return

    raise RuntimeError(f"unknown panel sync operation: {job.operation}")


async def process_panel_sync_jobs(
    *,
    db: AsyncSession,
    panel_client: PanelClient,
    settings: Settings,
    limit: int = PANEL_JOB_BATCH_SIZE,
    now: Optional[datetime] = None,
    force_due: bool = False,
) -> dict[str, int]:
    """Claim and execute due outbox rows. Returns counts for logging/metrics.

    ``force_due`` skips the backoff window — that is what the admin "retry now" action
    means — but still never touches a row another worker has already settled.
    """
    ts = now or _now()
    stmt = select(PanelSyncJob).where(PanelSyncJob.status == "pending")
    if not force_due:
        stmt = stmt.where(PanelSyncJob.next_attempt_at <= ts)
    due = list(
        (
            await db.scalars(
                stmt.order_by(PanelSyncJob.next_attempt_at.asc()).limit(max(1, int(limit)))
            )
        ).all()
    )
    stats = {"total": len(due), "succeeded": 0, "failed": 0, "exhausted": 0}
    for job in due:
        job.attempts = int(job.attempts or 0) + 1
        try:
            await _run_job(db, job, panel_client, settings)
        except Exception as exc:  # noqa: BLE001 - upstream failures are the whole point
            stats["failed"] += 1
            job.last_error = str(exc)[:512]
            exhausted = job.attempts >= int(job.max_attempts or PANEL_JOB_MAX_ATTEMPTS)
            account = await db.get(PanelAccount, job.panel_account_id) if job.panel_account_id else None
            if exhausted:
                job.status = "failed"
                job.completed_at = _now()
                stats["exhausted"] += 1
            if account is not None:
                # Keep the indexed PanelAccount columns truthful mirrors of the job, so
                # operators (and the admin overview metric) can see a stuck slot without
                # joining the outbox.
                # Stays True even when exhausted: the slot is still owed work, and an
                # operator must act on it. The job's 'failed' status says which kind.
                account.needs_revoke_retry = True
                account.revoke_retry_count = job.attempts
                account.revoke_retry_operation = job.operation
                account.revoke_retry_after = (
                    _now() + timedelta(seconds=PANEL_BACKOFF_MAX_SECONDS)
                    if exhausted
                    else _now() + timedelta(seconds=backoff_seconds(job.attempts))
                )
                if job.operation == PROVISION and not account.encrypted_sub_url:
                    account.status = "pending"
            if exhausted:
                db.add(
                    AuditLog(
                        actor_type="system",
                        actor_id="panel_sync_worker",
                        action="panel_sync.job_exhausted",
                        target_type="panel_account",
                        target_id=job.panel_account_id or job.user_id,
                        metadata_json={
                            "job_id": job.id,
                            "operation": job.operation,
                            "generation": job.generation,
                            "attempts": job.attempts,
                            "user_id": job.user_id,
                            "error": job.last_error,
                        },
                    )
                )
            else:
                job.next_attempt_at = _now() + timedelta(seconds=backoff_seconds(job.attempts))
            await db.commit()
            continue

        job.status = "succeeded"
        job.completed_at = _now()
        job.last_error = None
        stats["succeeded"] += 1
        settled = await db.get(PanelAccount, job.panel_account_id) if job.panel_account_id else None
        if settled is not None and int(settled.generation or 1) == int(job.generation):
            settled.needs_revoke_retry = False
            settled.revoke_retry_operation = None
            settled.revoke_retry_after = None
        await db.commit()
    return stats


async def account_provisioning_payload(
    db: AsyncSession, user_id: str, subscription: Optional[Subscription]
) -> dict[str, Any]:
    """Shape returned by admin endpoints so the UI can show the truth, not a guess."""
    status_value = await resolve_provisioning_status(db, user_id)
    pending = await pending_job_summary(db, user_id)
    slots = (
        await db.scalars(
            select(PanelAccount).where(
                PanelAccount.user_id == user_id, PanelAccount.status != "deleted"
            )
        )
    ).all()
    return {
        "provisioning_status": status_value,
        "panel_sync_pending": pending,
        "slots": [
            {
                "slot_index": acc.slot_index,
                "status": acc.status,
                "generation": int(acc.generation or 1),
                "has_subscription_url": bool(acc.encrypted_sub_url),
            }
            for acc in slots
        ],
        "subscription_id": getattr(subscription, "id", None),
    }


__all__ = [
    "DELETE",
    "PANEL_BACKOFF_BASE_SECONDS",
    "PANEL_BACKOFF_MAX_SECONDS",
    "PANEL_JOB_MAX_ATTEMPTS",
    "PROVISION",
    "RESET_USAGE",
    "REVOKE",
    "account_provisioning_payload",
    "backoff_seconds",
    "dedup_key",
    "enqueue_panel_job",
    "mark_slot_pending",
    "pending_job_summary",
    "process_panel_sync_jobs",
    "resolve_provisioning_status",
]
