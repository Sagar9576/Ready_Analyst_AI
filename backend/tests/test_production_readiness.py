"""Production readiness test suite: Refresh rotation/replay, atomic concurrency, RBAC, security headers, /api/live & /api/ready, cross-user isolation & 10,000-row benchmark."""
from concurrent.futures import ThreadPoolExecutor
import io
import time
import uuid
from types import SimpleNamespace
from fastapi import HTTPException
from fastapi.testclient import TestClient
from app.database import SessionLocal, init_db
from app.main import app
from app.models import User
from app.routers.automation import record_scheduler_heartbeat
from app.security import enforce_auth_rate_limit

init_db()
client = TestClient(app)


def test_security_headers_and_readiness_probe():
    # Liveness probe
    live = client.get("/api/live")
    assert live.status_code == 200
    assert live.json()["status"] == "alive"

    # Record a real scheduler heartbeat so /api/ready verifies live DB heartbeat
    record_scheduler_heartbeat("pytest-scheduler-worker")
    r = client.get("/api/ready")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ready"
    assert body["database"] == "connected"
    assert body["scheduler"] == "active"
    assert r.headers.get("X-Content-Type-Options") == "nosniff"
    assert r.headers.get("X-Frame-Options") == "DENY"
    assert r.headers.get("X-Request-ID")


def test_concurrent_refresh_token_rotation_atomic():
    email = f"concref_{uuid.uuid4().hex[:8]}@example.com"
    reg = client.post(
        "/api/auth/register",
        json={"email": email, "full_name": "Concurrent Refresh User", "password": "Password@123"},
    )
    assert reg.status_code == 201
    refresh_token = reg.json()["refresh_token"]

    def _try_refresh(_):
        return client.post("/api/auth/refresh", json={"refresh_token": refresh_token}).status_code

    with ThreadPoolExecutor(max_workers=5) as pool:
        codes = list(pool.map(_try_refresh, range(5)))

    assert codes.count(200) == 1, f"Expected strictly 1 winner, got {codes}"
    assert codes.count(401) == 4, f"Expected 4 rejected replays, got {codes}"


def test_concurrent_atomic_db_rate_limiting():
    unique_ip = f"198.51.100.{uuid.uuid4().int % 250}"
    fake_req = SimpleNamespace(client=SimpleNamespace(host=unique_ip))

    def _hit(_):
        try:
            enforce_auth_rate_limit(fake_req, limit=5)
            return 200
        except HTTPException as exc:
            return exc.status_code

    with ThreadPoolExecutor(max_workers=10) as pool:
        results = list(pool.map(_hit, range(10)))

    assert results.count(200) == 5, f"Expected strictly 5 allowed, got {results}"
    assert results.count(429) == 5, f"Expected strictly 5 rate-limited, got {results}"


def test_cross_user_resource_isolation():
    u1 = client.post(
        "/api/auth/register",
        json={"email": f"iso1_{uuid.uuid4().hex[:8]}@example.com", "full_name": "Owner A", "password": "Password@123"},
    ).json()
    u2 = client.post(
        "/api/auth/register",
        json={"email": f"iso2_{uuid.uuid4().hex[:8]}@example.com", "full_name": "Other B", "password": "Password@123"},
    ).json()
    h1 = {"Authorization": f"Bearer {u1['access_token']}"}
    h2 = {"Authorization": f"Bearer {u2['access_token']}"}

    up = client.post(
        "/api/datasets/upload",
        headers=h1,
        files={"file": ("iso.csv", io.BytesIO(b"cat,val\nA,10\nB,20\n"), "text/csv")},
        data={"name": "Private Dataset", "auto_analyze": "true"},
    )
    assert up.status_code == 201
    ds_id = up.json()["dataset"]["id"]
    an_id = up.json()["analysis_id"]

    # Create a schedule for User A
    sched = client.post(
        "/api/automation/schedules",
        headers=h1,
        json={"dataset_id": ds_id, "name": "Private Daily Job", "cadence": "daily", "quality_threshold": 80.0},
    )
    assert sched.status_code == 201
    sched_id = sched.json()["id"]

    # User B must NOT be able to view User A's dataset, analysis, or delete/run User A's schedule
    assert client.get(f"/api/datasets/{ds_id}/preview", headers=h2).status_code == 404
    assert client.get(f"/api/analyses/{an_id}", headers=h2).status_code == 404
    assert client.post(f"/api/automation/schedules/{sched_id}/run", headers=h2).status_code == 404
    assert client.delete(f"/api/automation/schedules/{sched_id}", headers=h2).status_code == 404


def test_refresh_token_rotation_and_replay_protection():
    email = f"ref_{uuid.uuid4().hex[:8]}@example.com"
    reg = client.post(
        "/api/auth/register",
        json={"email": email, "full_name": "Refresh User", "password": "Password@123"},
    )
    assert reg.status_code == 201
    refresh_1 = reg.json()["refresh_token"]
    assert refresh_1

    # Rotate once -> succeeds and returns new access + refresh tokens
    rot = client.post("/api/auth/refresh", json={"refresh_token": refresh_1})
    assert rot.status_code == 200, rot.text
    refresh_2 = rot.json()["refresh_token"]
    assert refresh_2 and refresh_2 != refresh_1

    # Replaying refresh_1 MUST fail with 401
    replay = client.post("/api/auth/refresh", json={"refresh_token": refresh_1})
    assert replay.status_code == 401


def test_rbac_viewer_blocked_from_write_but_allowed_read():
    email = f"viewer_{uuid.uuid4().hex[:8]}@example.com"
    reg = client.post(
        "/api/auth/register",
        json={"email": email, "full_name": "Read Only Viewer", "password": "Password@123"},
    )
    assert reg.status_code == 201
    token = reg.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Demote user to viewer in DB
    db = SessionLocal()
    try:
        u = db.query(User).filter(User.email == email).first()
        u.role = "viewer"
        db.commit()
    finally:
        db.close()

    # Viewer CAN list datasets (200)
    assert client.get("/api/datasets", headers=headers).status_code == 200
    # Viewer CANNOT upload datasets (403 Forbidden)
    up = client.post(
        "/api/datasets/upload",
        headers=headers,
        files={"file": ("test.csv", io.BytesIO(b"a,b\n1,2\n"), "text/csv")},
    )
    assert up.status_code == 403


def test_concurrent_logins_and_10000_row_performance():
    email = f"perf_{uuid.uuid4().hex[:8]}@example.com"
    reg = client.post(
        "/api/auth/register",
        json={"email": email, "full_name": "Perf Analyst", "password": "Password@123"},
    )
    assert reg.status_code == 201
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    # 5 concurrent login requests
    def _do_login(_):
        return client.post("/api/auth/login", json={"email": email, "password": "Password@123"}).status_code

    with ThreadPoolExecutor(max_workers=5) as pool:
        codes = list(pool.map(_do_login, range(5)))
    assert all(c == 200 for c in codes)

    # Real 10,000-row CSV upload + full 4-agent analytics execution
    lines = ["order_date,region,product,revenue,profit"]
    regions = ["North", "South", "East", "West"]
    products = ["Laptop", "Monitor", "Phone", "Tablet"]
    for i in range(10000):
        lines.append(f"2025-{(i % 12) + 1:02d}-{(i % 28) + 1:02d},{regions[i % 4]},{products[i % 4]},{1000 + (i % 500) * 10},{250 + (i % 200) * 3}")
    csv_payload = "\n".join(lines).encode("utf-8")

    t0 = time.perf_counter()
    up = client.post(
        "/api/datasets/upload",
        headers=headers,
        files={"file": ("sales_10k.csv", io.BytesIO(csv_payload), "text/csv")},
        data={"name": "10K Benchmark", "auto_analyze": "true"},
    )
    elapsed = round(time.perf_counter() - t0, 2)
    assert up.status_code == 201, up.text
    analysis_id = up.json()["analysis_id"]
    dash = client.get(f"/api/analyses/{analysis_id}", headers=headers).json()
    assert dash["status"] == "completed"
    assert dash["kpis"]["total_records"] == 10000
    print(f"[BENCHMARK] 10,000-row CSV upload + full 4-agent pipeline completed in {elapsed}s")
