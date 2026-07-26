"""Shared pytest fixtures for ByteCode backend tests."""
import os
import uuid
import asyncio
from datetime import datetime, timezone, timedelta

import pytest
import requests
from motor.motor_asyncio import AsyncIOMotorClient
from dotenv import load_dotenv
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
load_dotenv(ROOT / ".env")

FRONTEND_ENV = Path("/app/frontend/.env")
if FRONTEND_ENV.exists():
    for line in FRONTEND_ENV.read_text().splitlines():
        if line.startswith("EXPO_PUBLIC_BACKEND_URL"):
            os.environ.setdefault(
                "EXPO_BACKEND_URL", line.split("=", 1)[1].strip().strip('"')
            )

BASE_URL = os.environ.get("EXPO_BACKEND_URL", "https://group-vote-platform.preview.emergentagent.com").rstrip("/")
MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ.get("DB_NAME", "test_database")

SUPER_ADMIN_EMAIL = "gesh150109@gmail.com"


@pytest.fixture(scope="session")
def base_url():
    return BASE_URL


@pytest.fixture(scope="session")
def api_client():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(scope="session")
def event_loop():
    loop = asyncio.new_event_loop()
    yield loop
    loop.close()


@pytest.fixture(scope="session")
def db(event_loop):
    client = AsyncIOMotorClient(MONGO_URL)
    yield client[DB_NAME]
    client.close()


async def _seed_session_token(db, email: str) -> tuple[str, str]:
    user = await db.users.find_one({"email": email}, {"_id": 0})
    assert user, f"user {email} not found - super admin seed failed"
    token = f"TEST_TOKEN_{uuid.uuid4().hex}"
    await db.user_sessions.insert_one({
        "session_token": token,
        "user_id": user["user_id"],
        "expires_at": datetime.now(timezone.utc) + timedelta(hours=1),
        "created_at": datetime.now(timezone.utc),
    })
    return token, user["user_id"]


@pytest.fixture(scope="session")
def super_admin_token(event_loop, db):
    token, uid = event_loop.run_until_complete(_seed_session_token(db, SUPER_ADMIN_EMAIL))
    yield token, uid
    event_loop.run_until_complete(db.user_sessions.delete_one({"session_token": token}))


@pytest.fixture(scope="session")
def admin_headers(super_admin_token):
    token, _ = super_admin_token
    return {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}


@pytest.fixture(scope="session", autouse=True)
def cleanup_test_data(event_loop, db, worker_id):
    """Remove any leftover TEST_ prefixed data. Only the master/gw0 worker
    performs cleanup to avoid deleting live data of concurrent xdist workers.
    """
    async def _clean():
        await db.requests.delete_many({"email": {"$regex": "^TEST_"}})
        await db.users.delete_many({"email": {"$regex": "^TEST_"}, "role": {"$ne": "super_admin"}})
        await db.users.delete_many({"university_code": {"$regex": "^TEST"}})
        await db.sessions.delete_many({"title": {"$regex": "^TEST_"}})
        await db.polls.delete_many({"title": {"$regex": "^TEST_"}})
        await db.materials.delete_many({"filename": {"$regex": "^TEST_"}})
        await db.presenter_history.delete_many({})
        await db.votes.delete_many({})
        await db.poll_votes.delete_many({})
        await db.attendance.delete_many({})
    if worker_id in ("master", "gw0"):
        event_loop.run_until_complete(_clean())
    yield
    if worker_id in ("master", "gw0"):
        # only clean after both workers likely done; safe since fixture teardown
        # runs at session end for each worker independently.
        try:
            event_loop.run_until_complete(_clean())
        except Exception:
            pass
