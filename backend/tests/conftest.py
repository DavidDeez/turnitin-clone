from __future__ import annotations

import os
import tempfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

# Configure isolated test environment BEFORE importing app modules
_TEST_DIR = Path(tempfile.mkdtemp(prefix="veritasai_test_"))
os.environ["DATABASE_URL"] = f"sqlite:///{_TEST_DIR / 'test.db'}"
os.environ["UPLOAD_DIR"] = str(_TEST_DIR / "uploads")
os.environ["ARTIFACT_DIR"] = str(_TEST_DIR / "artifacts")
os.environ["ENABLE_EXTERNAL_SEARCH"] = "false"
os.environ["ENABLE_HF_MODELS"] = "false"
os.environ["APP_ENV"] = "development"

from app.core.config import get_settings  # noqa: E402
from app.db.base import Base  # noqa: E402
from app.db.session import engine  # noqa: E402
from app.main import app  # noqa: E402

get_settings.cache_clear()


@pytest.fixture(scope="session", autouse=True)
def setup_database():
    Base.metadata.create_all(bind=engine)
    yield
    Base.metadata.drop_all(bind=engine)


@pytest.fixture()
def client():
    with TestClient(app) as c:
        yield c


def register_and_login(client: TestClient, email: str, password: str = "SecurePass123!", name: str = "Test Researcher") -> dict:
    resp = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": password, "full_name": name, "organization": "Veritas Lab"},
    )
    if resp.status_code == 409:
        resp = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert resp.status_code in (200, 201), resp.text
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}
