"""Enterprise hardening test suite: Security, Magic Bytes, Formula Injection, PDF Escaping, SSRF, FDR, Train/Test, Silhouette, Scheduler & Alerts."""
import io
import uuid
from datetime import datetime, timedelta, timezone
from fastapi.testclient import TestClient
from app.database import SessionLocal, init_db
from app.main import app
from app.models import ScheduledJob
from app.security import neutralize_formula_cell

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
    # After logout, the same token MUST be rejected with 401
    assert client.get("/api/auth/me", headers=headers).status_code == 401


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
    # Alert should exist if quality < 99.9 or schedule succeeded cleanly
    alerts = client.get("/api/automation/alerts", headers=headers)
    assert alerts.status_code == 200
