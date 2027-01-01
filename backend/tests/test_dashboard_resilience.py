"""Tests verifying Dashboards load reliably both with disk files and after ephemeral container restarts."""

import io
import uuid
from pathlib import Path
from fastapi.testclient import TestClient

from app.database import SessionLocal
from app.main import app
from app.models import Dataset

client = TestClient(app)


def _register(prefix: str):
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    res = client.post(
        "/api/auth/register",
        json={"email": email, "full_name": prefix, "password": "Password@123"},
    )
    assert res.status_code in (200, 201), res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_dashboard_query_works_with_disk_and_survives_ephemeral_disk_wipe():
    headers = _register("dash_resil")
    csv_bytes = (
        b"region,category,revenue,profit\n"
        b"North,Electronics,1200,320\n"
        b"South,Furniture,800,190\n"
        b"West,Electronics,1500,450\n"
        b"East,Apparel,600,140\n"
    )
    up = client.post(
        "/api/datasets/upload",
        headers=headers,
        data={"name": "Dash Test Sales", "auto_analyze": "true"},
        files={"file": ("dash_sales.csv", io.BytesIO(csv_bytes), "text/csv")},
    )
    assert up.status_code in (200, 201), up.text
    ds_id = up.json()["dataset"]["id"]

    payload = {
        "dataset_id": ds_id,
        "filters": {},
        "primary_metric": "revenue",
        "visuals": [
            {"id": "v_bar_primary", "title": "Revenue by Region", "type": "bar", "dimension": "region", "measure": "revenue", "agg": "sum"},
            {"id": "v_donut_share", "title": "Share by Category", "type": "donut", "dimension": "category", "measure": "revenue", "agg": "sum"},
        ],
    }

    # 1. Normal mode (CSV files present on disk)
    q_live = client.post("/api/dashboards/query", headers=headers, json=payload)
    assert q_live.status_code == 200, q_live.text
    live_body = q_live.json()
    assert live_body["kpis"]["total"] == 4100
    assert live_body["kpis"]["filtered_records"] == 4
    assert len(live_body["visual_data"]["v_bar_primary"]) == 4

    # 2. Simulate Render free-tier ephemeral disk wipe (delete raw + cleaned CSVs while DB record persists)
    db = SessionLocal()
    try:
        ds = db.query(Dataset).filter(Dataset.id == ds_id).first()
        for p in (ds.original_path, ds.cleaned_path, ds.transformed_path):
            if p:
                Path(p).unlink(missing_ok=True)
    finally:
        db.close()

    # Dashboard query & measures list MUST still return HTTP 200 with real KPIs, slicers & chart data!
    q_cached = client.post("/api/dashboards/query", headers=headers, json=payload)
    assert q_cached.status_code == 200, q_cached.text
    cached_body = q_cached.json()
    assert cached_body["source_mode"] == "cached_analysis"
    assert cached_body["kpis"]["filtered_records"] == 4
    assert cached_body["kpis"]["total"] > 0
    assert len(cached_body["visual_data"]["v_bar_primary"]) > 0
    assert len(cached_body["filter_options"]) > 0

    m_res = client.get(f"/api/measures/{ds_id}", headers=headers)
    assert m_res.status_code == 200, m_res.text
