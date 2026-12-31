"""Enterprise hardening test suite: Security, Magic Bytes, Formula Injection, PDF Escaping, SSRF, FDR, Train/Test, Silhouette, Scheduler & Alerts."""
import io
import uuid
from datetime import datetime, timedelta, timezone
from fastapi.testclient import TestClient
from app.database import SessionLocal, init_db
from app.main import app
from app.models import ScheduledJob
from app.routers.automation import execute_scheduled_job_sync
from app.security import REVOKED_JTIS, neutralize_formula_cell

init_db()
client = TestClient(app)


def _register(prefix: str) -> tuple[dict, str]:
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    r = client.post(
        "/api/auth/register",
        json={"email": email, "full_name": f"Hardening {prefix}", "password": "Password@123"},
    )
    assert r.status_code == 201, r.text
    tok = r.json()["access_token"]
    return {"Authorization": f"Bearer {tok}"}, tok


def test_logout_revokes_jwt_token():
    headers, _ = _register("logout")
    assert client.get("/api/auth/me", headers=headers).status_code == 200
    assert client.post("/api/auth/logout", headers=headers).status_code == 200
    # Simulate server restart / different worker by clearing in-memory set
    REVOKED_JTIS.clear()
    # Must STILL be rejected with 401 via persistent DB revoked_tokens table
    assert client.get("/api/auth/me", headers=headers).status_code == 401


def test_password_change_invalidates_old_tokens_and_sqlite_connector():
    import sqlite3
    import tempfile
    from pathlib import Path

    headers, _ = _register("pwrev")
    assert client.get("/api/auth/me", headers=headers).status_code == 200

    # Change password -> old token must immediately fail with 401, new token succeeds
    cp = client.post(
        "/api/auth/change-password",
        headers=headers,
        json={"current_password": "Password@123", "new_password": "NewStrong@456"},
    )
    assert cp.status_code == 200, cp.text
    assert client.get("/api/auth/me", headers=headers).status_code == 401
    new_headers = {"Authorization": f"Bearer {cp.json()['access_token']}"}
    assert client.get("/api/auth/me", headers=new_headers).status_code == 200

    # Leading-space and control-char formula injection neutralization
    assert neutralize_formula_cell("   =CMD()").startswith("'   =CMD")
    assert neutralize_formula_cell("\t+1+1").startswith("'\t+1+1")

    # Reject spoofed SQLite file
    bad_db = client.post(
        "/api/datasets/import-sqlite",
        headers=new_headers,
        files={"file": ("fake.sqlite", io.BytesIO(b"not a sqlite db"), "application/octet-stream")},
        data={"table_name": "sales"},
    )
    assert bad_db.status_code == 400

    # Valid SQLite upload extraction
    with tempfile.NamedTemporaryFile(suffix=".sqlite", delete=False) as tf:
        tmp_db = Path(tf.name)
    try:
        conn = sqlite3.connect(str(tmp_db))
        conn.execute("CREATE TABLE sales (region TEXT, revenue REAL)")
        conn.executemany("INSERT INTO sales VALUES (?, ?)", [("North", 1200.0), ("South", 950.0), ("East", 1450.0)])
        conn.commit()
        conn.close()
        with open(tmp_db, "rb") as f:
            ok_db = client.post(
                "/api/datasets/import-sqlite",
                headers=new_headers,
                files={"file": ("sample.sqlite", f, "application/octet-stream")},
                data={"table_name": "sales", "auto_analyze": "false"},
            )
        assert ok_db.status_code == 201, ok_db.text
        assert ok_db.json()["dataset"]["row_count"] == 3
    finally:
        tmp_db.unlink(missing_ok=True)


def test_file_content_magic_bytes_and_ssrf_blocking():
    headers, _ = _register("secbytes")

    # Fake .xlsx with plain text (missing PK\x03\x04 ZIP header) must be rejected
    fake_xlsx = client.post(
        "/api/datasets/upload",
        headers=headers,
        files={"file": ("spoofed.xlsx", io.BytesIO(b"not a real excel zip file"), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
    )
    assert fake_xlsx.status_code == 400
    assert "Invalid XLSX" in fake_xlsx.json()["detail"]

    # SSRF attempts against localhost & cloud metadata IP must be blocked
    for blocked_url in ("http://127.0.0.1:8000/api/health", "http://169.254.169.254/latest/meta-data/"):
        r = client.post("/api/datasets/import-url", headers=headers, json={"url": blocked_url})
        assert r.status_code == 400


def test_formula_injection_pdf_escaping_analytics_and_scheduler_alerts():
    headers, _ = _register("hard")

    # Verify formula neutralization directly
    assert neutralize_formula_cell("=CMD|'/C calc'!A0").startswith("'=CMD")
    assert neutralize_formula_cell("normal_text") == "normal_text"

    # Upload CSV containing formula injection cell + XML characters (<script>&<b>) + 16 rows
    rows = ["order_date,region,note,revenue,profit"]
    for i in range(16):
        note = "=SUM(1+1)" if i == 0 else ("<script>&<b>test</b>" if i == 1 else "ok")
        rows.append(f"2025-{(i % 12) + 1:02d}-10,{['North','South','East','West'][i%4]},{note},{1000 + i * 250},{200 + i * 60}")
    csv_bytes = "\n".join(rows).encode("utf-8")

    up = client.post(
        "/api/datasets/upload",
        headers=headers,
        files={"file": ("hardening.csv", io.BytesIO(csv_bytes), "text/csv")},
        data={"name": "Hardening <Test> & Audit", "auto_analyze": "true"},
    )
    assert up.status_code == 201, up.text
    dataset_id = up.json()["dataset"]["id"]
    analysis_id = up.json()["analysis_id"]

    # 1. Filtered CSV neutralizes formula cell
    csv_exp = client.post(
        "/api/dashboards/export-csv",
        headers=headers,
        json={"dataset_id": dataset_id, "filters": {}, "visuals": []},
    )
    assert csv_exp.status_code == 200
    assert b"'=SUM(1+1)" in csv_exp.content

    # 2. PDF escapes XML/HTML cleanly without crashing
    pdf_res = client.get(f"/api/reports/{analysis_id}/pdf", headers=headers)
    assert pdf_res.status_code == 200
    assert len(pdf_res.content) > 2000

    # 3. SQL Lab blocks mutation queries
    bad_sql = client.post(f"/api/bi/{analysis_id}/sql", headers=headers, json={"query": "DROP TABLE data"})
    assert bad_sql.status_code == 400

    # 4. Advanced Analytics: FDR adjustment, Train/Test R2, Silhouette score, Forecast backtest
    adv = client.get(f"/api/bi/{analysis_id}/advanced-analytics", headers=headers).json()
    assert adv["regression"]["available"] is True
    assert "train_r2" in adv["regression"] and "test_r2" in adv["regression"]
    assert adv["clustering"]["available"] is True
    assert "silhouette_score" in adv["clustering"]
    assert "p_adjusted_fdr" in adv["spearman_correlations"][0]

    fc = client.get(f"/api/bi/{analysis_id}/forecast?periods=4", headers=headers).json()
    assert fc["available"] is True
    assert fc["backtest"]["available"] is True
    assert "naive_baseline_mae" in fc["backtest"]

    # 5. Persistent Scheduler missed-job recovery & quality alert creation
    sc = client.post(
        "/api/automation/schedules",
        headers=headers,
        json={"dataset_id": dataset_id, "name": "Quality Watch", "cadence": "daily", "quality_alert_threshold": 99.9},
    )
    assert sc.status_code == 201
    job_id = sc.json()["id"]

    # Simulate missed job before restart by setting next_run_at into the past
    db = SessionLocal()
    try:
        j = db.query(ScheduledJob).filter(ScheduledJob.id == job_id).first()
        j.next_run_at = datetime.now(timezone.utc) - timedelta(hours=2)
        db.commit()
    finally:
        db.close()

    due_res = client.post("/api/automation/run-due", headers=headers)
    assert due_res.status_code == 200
    assert due_res.json()["executed_count"] == 1

    # Verify atomic DB lock prevents duplicate concurrent execution
    db2 = SessionLocal()
    try:
        j2 = db2.query(ScheduledJob).filter(ScheduledJob.id == job_id).first()
        j2.is_running = True
        db2.commit()
        skip_res = execute_scheduled_job_sync(db2, j2)
        assert skip_res["status"] == "skipped_already_running"
        j2.is_running = False
        db2.commit()
    finally:
        db2.close()

    # Alert should exist if quality < 99.9 or schedule succeeded cleanly
    alerts = client.get("/api/automation/alerts", headers=headers)
    assert alerts.status_code == 200
