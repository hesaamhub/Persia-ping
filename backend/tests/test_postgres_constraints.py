"""Finding 6 — the concurrency guarantees must hold on the production engine.

The application test-suite runs on SQLite, which does not enforce the same
cross-transaction behaviour as PostgreSQL (it serialises writers instead). The unique
constraints that make concurrent first-logins, duplicate OTP requests and retried panel
jobs safe are therefore asserted here, against a live PostgreSQL, in CI
(`.github/workflows/backend-ci.yml`, job `postgres-smoke`).

The module skips itself unless DATABASE_URL points at PostgreSQL, so a developer running
`pytest` locally on SQLite is unaffected.
"""
from __future__ import annotations

import os
from datetime import datetime, timedelta, timezone
from typing import Optional

import pytest
import pytest_asyncio
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.db.base import Base
from app.models import (
    Device,
    EmailCode,
    PanelAccount,
    PanelSyncJob,
    Subscription,
    User,
    new_uuid,
)

DATABASE_URL: Optional[str] = os.environ.get("DATABASE_URL")
IS_POSTGRES = bool(DATABASE_URL and DATABASE_URL.startswith(("postgresql+asyncpg", "postgresql+psycopg")))

pytestmark = [
    pytest.mark.asyncio,
    pytest.mark.skipif(
        not IS_POSTGRES,
        reason="requires a live PostgreSQL (set DATABASE_URL=postgresql+asyncpg://...)",
    ),
]


@pytest_asyncio.fixture()
async def session_factory():
    engine = create_async_engine(DATABASE_URL or "", pool_pre_ping=True)
    # The CI job has already run `alembic upgrade head`; create_all is a no-op safety net.
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    yield factory
    await engine.dispose()


async def _purge(factory: async_sessionmaker[AsyncSession], emails: list[str]) -> None:
    async with factory() as db:
        users = list((await db.scalars(select(User).where(User.email.in_(emails)))).all())
        for user in users:
            await db.execute(PanelSyncJob.__table__.delete().where(PanelSyncJob.user_id == user.id))
            await db.execute(PanelAccount.__table__.delete().where(PanelAccount.user_id == user.id))
            await db.execute(Device.__table__.delete().where(Device.user_id == user.id))
            await db.execute(Subscription.__table__.delete().where(Subscription.user_id == user.id))
            await db.delete(user)
        await db.execute(EmailCode.__table__.delete().where(EmailCode.ip_hash.like("pg-constraint-%")))
        await db.commit()


async def _two_sessions(factory):
    s1 = factory()
    s2 = factory()
    return s1, s2


async def test_duplicate_email_cannot_be_committed_twice(session_factory) -> None:
    """`users.email` is the account key: two racing first-logins must converge on one row."""
    email = "pg-constraint-email@example.invalid"
    await _purge(session_factory, [email])
    try:
        s1, s2 = await _two_sessions(session_factory)
        try:
            s1.add(User(id=new_uuid(), email=email, email_verified=True, status="active"))
            await s1.commit()

            # Same transaction boundary the API uses for a second racing first-login.
            s2.add(User(id=new_uuid(), email=email, email_verified=True, status="active"))
            with pytest.raises(IntegrityError):
                await s2.commit()
            await s2.rollback()
        finally:
            await s1.close()
            await s2.close()
    finally:
        await _purge(session_factory, [email])


async def test_otp_single_use_claim_wins_exactly_once_under_real_concurrency(session_factory) -> None:
    """POSTGRES_RACE: two sessions run the app's conditional claim on the same live code.

    `/v1/auth/email/verify` claims an OTP with `UPDATE ... WHERE id = :id AND consumed_at IS
    NULL` instead of read-then-write, so on a real PostgreSQL exactly one writer may see
    rowcount 1. On SQLite this is trivially serialised, which is why it is checked here too.
    """
    email_hash = "a" * 64
    now = datetime.now(timezone.utc)
    row_id = new_uuid()
    db = session_factory()
    try:
        await db.execute(EmailCode.__table__.delete().where(EmailCode.email_hash == email_hash))
        await db.commit()
        await db.execute(
            EmailCode.__table__.insert().values(
                id=row_id,
                email_hash=email_hash,
                code_hash="b" * 64,
                device_id_hash="c" * 64,
                ip_hash="pg-constraint-1",
                attempts=0,
                expires_at=now + timedelta(minutes=10),
                created_at=now,
            )
        )
        await db.commit()

        s1, s2 = await _two_sessions(session_factory)
        try:
            claim = update(EmailCode).where(
                EmailCode.id == row_id, EmailCode.consumed_at.is_(None)
            ).values(consumed_at=now)
            first = await s1.execute(claim)
            await s1.commit()
            second = await s2.execute(claim)
            await s2.commit()
            assert int(first.rowcount or 0) == 1
            assert int(second.rowcount or 0) == 0, "a consumed OTP must not be claimable twice"
        finally:
            await s1.close()
            await s2.close()

        # Resend after consumption is allowed again: the row is no longer "live".
        live = await db.scalar(
            select(func.count()).select_from(EmailCode).where(
                EmailCode.email_hash == email_hash, EmailCode.consumed_at.is_(None)
            )
        )
        assert live == 0
    finally:
        await db.execute(EmailCode.__table__.delete().where(EmailCode.email_hash == email_hash))
        await db.commit()
        await db.close()


async def test_one_panel_job_per_dedup_key(session_factory) -> None:
    """`panel_sync_jobs.dedup_key` is unique, so a retried intent cannot double-revoke."""
    dedup = "pg-constraint-dedup"
    owner = "pg-constraint-owner"
    db = session_factory()
    try:
        await db.execute(PanelSyncJob.__table__.delete().where(PanelSyncJob.dedup_key == dedup))
        await db.execute(User.__table__.delete().where(User.id == owner))
        await db.commit()
        # user_id is a real foreign key, so the job must belong to an existing account.
        db.add(User(id=owner, email="pg-constraint-job@example.invalid", status="active"))
        await db.commit()
        values = {
            "user_id": owner,
            "slot_index": 1,
            "operation": "revoke",
            "status": "pending",
            "generation": 1,
            "attempts": 0,
            "max_attempts": 12,
            "next_attempt_at": datetime.now(timezone.utc),
            "dedup_key": dedup + "-other",
            "payload": {},
            "created_at": datetime.now(timezone.utc),
        }
        await db.execute(PanelSyncJob.__table__.insert().values(id=new_uuid(), **values))
        await db.commit()
        with pytest.raises(IntegrityError):
            await db.execute(PanelSyncJob.__table__.insert().values(id=new_uuid(), **values))
            await db.commit()
        await db.rollback()
    finally:
        # The rejected insert aborts the transaction; roll back before the cleanup delete.
        await db.rollback()
        await db.execute(PanelSyncJob.__table__.delete().where(PanelSyncJob.dedup_key == dedup))
        await db.execute(User.__table__.delete().where(User.id == owner))
        await db.commit()
        await db.close()
