"""End-to-end registration, login, session restore, and restart persistence tests (isolated DB)."""

import os
import subprocess
import sys
import tempfile
from pathlib import Path

from fastapi.testclient import TestClient

from app.config import Settings
from app.database import SessionLocal
from app.main import app
from app.models import User

BACKEND_DIR = Path(__file__).resolve().parents[1]


def test_e2e_registration_login_logout_refresh_isolation_and_restart_persistence():
    """Runs TESTS 1-10 in an isolated temporary database + fresh subprocess restart."""
    with tempfile.TemporaryDirectory() as tmpdir:
        db_file = Path(tmpdir) / "isolated_auth_test.db"
        db_url = f"sqlite:///{db_file.as_posix()}"

        # Run Alembic migrations against the isolated DB first (TEST 9 migration check)
        env = os.environ.copy()
        env["DATABASE_URL"] = db_url
        env["ENABLE_IN_PROCESS_SCHEDULER"] = "false"
        env["APP_ENV"] = "development"
        env["ENVIRONMENT"] = "development"
        env["SECRET_KEY"] = "test-isolated-secret-key-at-least-32-chars-long"

        mig = subprocess.run(
            [sys.executable, "-m", "alembic", "upgrade", "head"],
            cwd=str(BACKEND_DIR),
            env=env,
            capture_output=True,
            text=True,
        )
        assert mig.returncode == 0, f"Alembic migration failed:\n{mig.stdout}\n{mig.stderr}"

        # Phase A subprocess: Register, verify DB hash, login, bad password, duplicate, logout, re-login, refresh, isolation
        phase_a_script = r"""
import json, sys
from fastapi.testclient import TestClient
from app.main import app
from app.database import SessionLocal
from app.models import User

client = TestClient(app)

email_raw = "Alice.Persist@Example.COM"
email_norm = email_raw.strip().lower()
password = "Persist@Password1"

# TEST 1: Register new user
r1 = client.post("/api/auth/register", json={"email": email_raw, "full_name": "Alice Persist", "password": password})
assert r1.status_code == 201, r1.text
reg_data = r1.json()
assert "hashed_password" not in json.dumps(reg_data)
assert reg_data["user"]["email"] == email_norm
assert reg_data["access_token"] and reg_data["refresh_token"]

# TEST 2: Verify DB record has hash, never plaintext
db = SessionLocal()
try:
    u = db.query(User).filter(User.email == email_norm).first()
    assert u is not None, "User not committed to database!"
    assert u.hashed_password.startswith("pbkdf2_sha256$")
    assert password not in u.hashed_password
finally:
    db.close()

# TEST 3: Login with correct credentials (mixed case)
r3 = client.post("/api/auth/login", json={"email": "ALICE.PERSIST@example.com", "password": password})
assert r3.status_code == 200, r3.text
login_data = r3.json()
access = login_data["access_token"]
refresh = login_data["refresh_token"]

# TEST 4: Login with incorrect password & non-existent account rejected
r4a = client.post("/api/auth/login", json={"email": email_norm, "password": "Wrong@Password9"})
assert r4a.status_code == 401
r4b = client.post("/api/auth/login", json={"email": "nobody@example.com", "password": password})
assert r4b.status_code == 401

# TEST 5: Duplicate registration rejected
r5 = client.post("/api/auth/register", json={"email": email_norm.upper(), "full_name": "Dup", "password": password})
assert r5.status_code == 400

# TEST 6: Logout revokes token, then login again works
r6_out = client.post("/api/auth/logout", headers={"Authorization": f"Bearer {access}"})
assert r6_out.status_code == 200
assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {access}"}).status_code == 401
r6_in = client.post("/api/auth/login", json={"email": email_norm, "password": password})
assert r6_in.status_code == 200

# TEST 7: Session restore (/me) + refresh rotation
r7_me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {r6_in.json()['access_token']}"})
assert r7_me.status_code == 200 and r7_me.json()["email"] == email_norm
r7_ref = client.post("/api/auth/refresh", json={"refresh_token": r6_in.json()["refresh_token"]})
assert r7_ref.status_code == 200 and r7_ref.json()["user"]["email"] == email_norm

# TEST 10: Second user remains completely isolated
r10 = client.post("/api/auth/register", json={"email": "bob.persist@example.com", "full_name": "Bob", "password": "Bob@Password2"})
assert r10.status_code == 201
bob_me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {r10.json()['access_token']}"})
assert bob_me.status_code == 200 and bob_me.json()["email"] == "bob.persist@example.com"
assert bob_me.json()["id"] != reg_data["user"]["id"]
print("PHASE_A_OK")
"""
        proc_a = subprocess.run(
            [sys.executable, "-c", phase_a_script],
            cwd=str(BACKEND_DIR),
            env=env,
            capture_output=True,
            text=True,
        )
        assert proc_a.returncode == 0 and "PHASE_A_OK" in proc_a.stdout, (
            f"Phase A failed:\nSTDOUT:\n{proc_a.stdout}\nSTDERR:\n{proc_a.stderr}"
        )

        # TEST 8 & 9: Simulate backend restart + re-running migrations on new deploy against the SAME persistent DB
        mig2 = subprocess.run(
            [sys.executable, "-m", "alembic", "upgrade", "head"],
            cwd=str(BACKEND_DIR),
            env=env,
            capture_output=True,
            text=True,
        )
        assert mig2.returncode == 0, f"Second deploy migration failed:\n{mig2.stderr}"

        phase_b_script = r"""
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)

# Fresh backend process after restart/redeploy: both users must still log in!
r_alice = client.post("/api/auth/login", json={"email": "alice.persist@example.com", "password": "Persist@Password1"})
assert r_alice.status_code == 200, r_alice.text
assert r_alice.json()["user"]["email"] == "alice.persist@example.com"

r_bob = client.post("/api/auth/login", json={"email": "bob.persist@example.com", "password": "Bob@Password2"})
assert r_bob.status_code == 200, r_bob.text
assert r_bob.json()["user"]["email"] == "bob.persist@example.com"
print("PHASE_B_RESTART_PERSISTENCE_OK")
"""
        proc_b = subprocess.run(
            [sys.executable, "-c", phase_b_script],
            cwd=str(BACKEND_DIR),
            env=env,
            capture_output=True,
            text=True,
        )
        assert proc_b.returncode == 0 and "PHASE_B_RESTART_PERSISTENCE_OK" in proc_b.stdout, (
            f"Phase B (restart persistence) failed:\nSTDOUT:\n{proc_b.stdout}\nSTDERR:\n{proc_b.stderr}"
        )


def test_postgres_url_normalization_and_persistence_flag():
    """Verify postgres:// and postgresql:// normalize cleanly for SQLAlchemy 2.x + psycopg2."""
    s1 = Settings(database_url="postgres://user:pass@ep-cool.neon.tech/neondb?sslmode=require")
    assert s1.normalized_database_url == "postgresql+psycopg2://user:pass@ep-cool.neon.tech/neondb?sslmode=require"
    assert s1.database_backend == "postgresql"
    assert s1.is_sqlite is False

    s2 = Settings(database_url="postgresql://user:pass@ep-cool.neon.tech/neondb?sslmode=require")
    assert s2.normalized_database_url == "postgresql+psycopg2://user:pass@ep-cool.neon.tech/neondb?sslmode=require"

    s3 = Settings(database_url="sqlite:///./storage/ready_analyst.db")
    assert s3.database_backend == "sqlite"
    assert s3.is_sqlite is True
