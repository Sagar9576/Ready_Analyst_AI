"""Production readiness test suite: Refresh rotation/replay, RBAC, security headers, /api/ready, concurrency & 10,000-row benchmark."""
from concurrent.futures import ThreadPoolExecutor
import io
import time
import uuid
from fastapi.testclient import TestClient
from app.database import SessionLocal, init_db
from app.main import app
from app.models import User

init_db()
client = TestClient(app)


def test_security_headers_and_readiness_probe():
    r = client.get("/api/ready")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ready"
    assert body["database"] == "connected"
    assert body["scheduler"] == "active"
    assert r.headers.get("X-Content-Type-Options") == "nosniff"
    assert r.headers.get("X-Frame-Options") == "DENY"
    assert r.headers.get("X-Request-ID")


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
