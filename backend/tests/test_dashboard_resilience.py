"""Backend reliability, bounded LRU cache, 100+ column performance & ephemeral-restart tests for Dashboards."""

import io
import time
import uuid
from pathlib import Path
from fastapi.testclient import TestClient

from app.database import SessionLocal
from app.main import app
from app.models import Dataset, DatasetFileBlob
from app.services.dashboard_engine import clear_dataset_cache, get_dataset_cache_stats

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
    clear_dataset_cache()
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
    assert live_body["dataset_id"] == ds_id
    assert live_body["kpis"]["total"] == 4100
    assert live_body["kpis"]["filtered_records"] == 4
    assert len(live_body["visual_data"]["v_bar_primary"]) == 4

    # Verify full dynamic enterprise executive payload (5 KPIs, Row 2, Row 3, Key Trends, Business Insights)
    exec_live = live_body["executive"]
    assert len(exec_live["kpi_cards"]) == 5
    assert exec_live["row2"]["performance_chart"]["available"] is True
    assert exec_live["row2"]["distribution_chart"]["available"] is True
    assert exec_live["row3"]["comparison_panel"]["available"] is True
    assert exec_live["row3"]["performance_table"]["available"] is True
    assert exec_live["row3"]["top_performers"]["available"] is True
    assert len(exec_live["key_trends"]) >= 2
    assert len(exec_live["business_insights"]) >= 3

    # 2a. Simulate Render disk wipe WITH DB blobs intact -> live hydration succeeds automatically!
    clear_dataset_cache()
    db = SessionLocal()
    try:
        ds = db.query(Dataset).filter(Dataset.id == ds_id).first()
        for p in (ds.original_path, ds.cleaned_path, ds.transformed_path):
            if p:
                Path(p).unlink(missing_ok=True)
    finally:
        db.close()

    q_hydrated = client.post("/api/dashboards/query", headers=headers, json=payload)
    assert q_hydrated.status_code == 200, q_hydrated.text
    assert q_hydrated.json()["kpis"]["total"] == 4100
    assert len(q_hydrated.json()["executive"]["kpi_cards"]) == 5

    # 2b. Simulate legacy dataset with BOTH disk files AND DB blobs absent -> falls back to persisted AnalysisRun!
    clear_dataset_cache()
    db = SessionLocal()
    try:
        ds = db.query(Dataset).filter(Dataset.id == ds_id).first()
        for p in (ds.original_path, ds.cleaned_path, ds.transformed_path):
            if p:
                Path(p).unlink(missing_ok=True)
        db.query(DatasetFileBlob).filter(DatasetFileBlob.dataset_id == ds_id).delete()
        db.commit()
    finally:
        db.close()

    # Dashboard query & measures list MUST still return HTTP 200 with real KPIs, slicers & chart data!
    q_cached = client.post("/api/dashboards/query", headers=headers, json=payload)
    assert q_cached.status_code == 200, q_cached.text
    cached_body = q_cached.json()
    assert cached_body["dataset_id"] == ds_id
    assert cached_body["source_mode"] == "cached_analysis"
    assert cached_body["kpis"]["filtered_records"] == 4
    assert cached_body["kpis"]["total"] == 4100
    assert len(cached_body["visual_data"]["v_bar_primary"]) > 0
    assert len(cached_body["filter_options"]) > 0
    assert len(cached_body["executive"]["kpi_cards"]) == 5

    m_res = client.get(f"/api/measures/{ds_id}", headers=headers)
    assert m_res.status_code == 200, m_res.text


def test_large_105_col_dataset_caching_invalidation_lazy_schema_and_isolation():
    """Verify 105-column × 2,500-row dataset loads fast via bounded LRU cache, invalidates on delete, and stays user-isolated."""
    clear_dataset_cache()
    headers_a = _register("perf_user_a")
    headers_b = _register("perf_user_b")

    # Build a 105-column × 2,500-row dataset
    extra_cols = [f"metric_{i}" for i in range(1, 102)]
    header_line = ",".join(["region", "category", "revenue", "profit"] + extra_cols)
    regions = ["North", "South", "East", "West"]
    cats = ["Electronics", "Furniture", "Apparel", "Books"]
    lines = [header_line]
    extra_zeros = ",".join(["10"] * 101)
    for idx in range(2500):
        lines.append(f"{regions[idx % 4]},{cats[idx % 4]},{100 + (idx % 50) * 10},{25 + (idx % 20) * 2},{extra_zeros}")
    big_csv = "\n".join(lines).encode("utf-8")

    # Upload without running slow full 7-agent pipeline so we test dashboard engine directly at scale
    up = client.post(
        "/api/datasets/upload",
        headers=headers_a,
        data={"name": "Wide 105-Col Dataset", "auto_analyze": "false"},
        files={"file": ("wide_105.csv", io.BytesIO(big_csv), "text/csv")},
    )
    assert up.status_code in (200, 201), up.text
    ds_id = up.json()["dataset"]["id"]

    query_payload = {
        "dataset_id": ds_id,
        "filters": {},
        "primary_metric": "revenue",
        "visuals": [
            {"id": "v1", "type": "bar", "dimension": "region", "measure": "revenue", "agg": "sum"},
            {"id": "v2", "type": "donut", "dimension": "category", "measure": "profit", "agg": "mean"},
            {"id": "v3", "type": "table", "dimension": "region", "measure": "metric_50", "agg": "sum"},
        ],
    }

    # First query -> cache miss (loads & caches DataFrame + metadata)
    r1 = client.post("/api/dashboards/query", headers=headers_a, json=query_payload)
    assert r1.status_code == 200, r1.text
    assert r1.json()["kpis"]["total_records"] == 2500
    assert r1.json()["kpis"]["filtered_records"] == 2500
    s1 = get_dataset_cache_stats()
    assert s1["entries"] == 1 and s1["misses"] == 1

    # Rapid filtered queries -> cache hits (zero disk reads!)
    t0 = time.perf_counter()
    for reg in ("North", "South", "West"):
        r_f = client.post(
            "/api/dashboards/query",
            headers=headers_a,
            json={**query_payload, "filters": {"categorical": {"region": [reg]}}},
        )
        assert r_f.status_code == 200
        assert r_f.json()["kpis"]["filtered_records"] == 625
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    s2 = get_dataset_cache_stats()
    assert s2["hits"] >= 3
    assert elapsed_ms < 3000.0, f"3 cached filter queries took unexpectedly long: {elapsed_ms:.1f}ms"

    # Single-dataset scoped schema query works cleanly
    schema_res = client.get(f"/api/models/schema?dataset_id={ds_id}", headers=headers_a)
    assert schema_res.status_code == 200, schema_res.text
    assert len(schema_res.json()["tables"]) == 1
    assert len(schema_res.json()["tables"][0]["columns"]) == 105

    # Strict multi-user isolation: User B cannot query User A's cached dataset
    r_b = client.post("/api/dashboards/query", headers=headers_b, json=query_payload)
    assert r_b.status_code == 404

    # Deleting the dataset invalidates its cache entry cleanly
    del_res = client.delete(f"/api/datasets/{ds_id}", headers=headers_a)
    assert del_res.status_code == 204
    assert get_dataset_cache_stats()["entries"] == 0
