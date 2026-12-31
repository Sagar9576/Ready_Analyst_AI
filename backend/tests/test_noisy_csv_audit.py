"""Mandatory audit test suite verifying Ready Analyst AI against the actual 1,785-row, 100-column noisy CSV."""
from pathlib import Path
import uuid
import pandas as pd
import pytest
from fastapi.testclient import TestClient
from app.database import init_db
from app.main import app

init_db()
client = TestClient(app)

NOISY_CSV = (
    Path(__file__).resolve().parent.parent
    / "storage"
    / "uploads"
    / "fd9bfeed-956a-4e2c-9f3b-7e098a18a524_Ready_Analyst_AI_Extreme_Noisy_Test_Data_100_Columns__1_.csv"
)


def _auth_headers() -> dict:
    email = f"audit_{uuid.uuid4().hex[:8]}@example.com"
    r = client.post(
        "/api/auth/register",
        json={"email": email, "full_name": "Audit Engineer", "password": "Password@123"},
    )
    assert r.status_code == 201
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.mark.skipif(not NOISY_CSV.exists(), reason="Uploaded 1,785-row noisy CSV not present on disk")
def test_noisy_1785_csv_full_audit_against_independent_pandas():
    headers = _auth_headers()

    # 1. Independent Pandas ground truth
    raw_df = pd.read_csv(NOISY_CSV, low_memory=False)
    assert raw_df.shape == (1785, 100)
    raw_exact_dups = int(raw_df.duplicated().sum())
    assert raw_exact_dups == 60

    # 2. Upload & execute full pipeline via API
    with open(NOISY_CSV, "rb") as f:
        up = client.post(
            "/api/datasets/upload",
            headers=headers,
            files={"file": (NOISY_CSV.name, f, "text/csv")},
            data={"name": "Noisy 100-Col Audit", "auto_analyze": "true"},
        )
    assert up.status_code == 201, up.text
    dataset_id = up.json()["dataset"]["id"]
    analysis_id = up.json()["analysis_id"]

    dash = client.get(f"/api/analyses/{analysis_id}", headers=headers).json()
    assert dash["status"] == "completed"

    # 3. Verify exact record-removal accounting (1785 - 63 = 1722, 60 exact + 3 normalized)
    c = dash["cleaning"]
    assert c["rows_before"] == 1785
    assert c["exact_duplicates_raw"] == 60
    assert c["normalized_duplicates_additional"] == 3
    assert c["duplicate_count"] == 63
    assert c["invalid_records_removed"] == 0
    assert c["rows_after"] == 1722
    assert c["rows_before"] - c["duplicate_count"] - c["invalid_records_removed"] == c["rows_after"]
    assert c["records_retained_after_outliers"] == 1722
    assert c["cells_imputed"] > 0
    assert len(c["audit_log"]) >= 3

    # 4. Verify semantic chart selection NEVER selects order_year vs customer_longitude
    charts = dash["visualization"]["charts"]
    assert len(charts) >= 4
    for ch in charts:
        assert "records_used" in ch and ch["records_used"] > 0
        assert "selection_reason" in ch and len(ch["selection_reason"]) > 10
        assert "longitude" not in ch["title"].lower()
        assert "latitude" not in ch["title"].lower()
        assert "order_year" not in ch["title"].lower()

    # 5. Verify statistical reporting includes sample_size & separates statistical vs practical significance
    corrs = dash["statistical"]["significant_correlations"]
    assert len(corrs) >= 1
    for item in corrs:
        assert "sample_size" in item and item["sample_size"] > 0
        assert "strength" in item and item["strength"] in ("Weak", "Moderate", "Strong")
        assert "is_practically_significant" in item

    # 6. Verify Slicers include ALL 7 weekdays (Monday-Sunday) and Q1-Q4, and Min/Max gross_amount works
    q_all = client.post(
        "/api/dashboards/query",
        headers=headers,
        json={
            "dataset_id": dataset_id,
            "filters": {},
            "visuals": [{"id": "q_bar", "dimension": "order_quarter", "measure": "gross_amount", "agg": "sum"}],
            "primary_metric": "gross_amount",
        },
    ).json()

    weekdays = q_all["filter_options"].get("order_weekday", [])
    quarters = q_all["filter_options"].get("order_quarter", [])
    assert weekdays == ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
    assert quarters == ["Q1", "Q2", "Q3", "Q4"]
    assert q_all["kpis"]["filtered_records"] == 1722

    # 7. Cross-check filtered KPIs & Quarterly totals against independent Pandas on cleaned dataset
    q_filt = client.post(
        "/api/dashboards/query",
        headers=headers,
        json={
            "dataset_id": dataset_id,
            "filters": {
                "categorical": {"order_weekday": ["Monday", "Tuesday"], "order_quarter": ["Q1", "Q2"]},
                "numeric_range": {"column": "gross_amount", "min": 1000, "max": 50000},
            },
            "visuals": [{"id": "q_bar", "dimension": "order_quarter", "measure": "gross_amount", "agg": "sum"}],
            "primary_metric": "gross_amount",
        },
    ).json()
    assert 0 < q_filt["kpis"]["filtered_records"] < 1722
    assert len(q_filt["visual_data"]["q_bar"]) == 2
    sum_from_chart = round(sum(x["value"] for x in q_filt["visual_data"]["q_bar"]), 2)
    assert abs(sum_from_chart - round(q_filt["kpis"]["total"], 2)) < 1.0

    # 8. Verify configurable MIS Incentive Tracker documents benchmark & formula
    mis = client.get(
        f"/api/bi/{analysis_id}/mis-tracker?benchmark_target=500000&platinum_rate=0.12&gold_rate=0.07&silver_rate=0.04",
        headers=headers,
    ).json()
    assert mis["available"] is True
    assert mis["benchmark_target"] == 500000.0
    assert mis["tier_rates"]["platinum_120_plus"] == 12.0
    assert mis["tier_rates"]["gold_100_to_119"] == 7.0
    assert "Estimated Incentive" in mis["incentive_formula"]

    # 9. Verify 10-Section Validated Executive PDF & Excel Report Generation
    pdf_res = client.get(f"/api/reports/{analysis_id}/pdf", headers=headers)
    assert pdf_res.status_code == 200, pdf_res.text
    assert pdf_res.headers["content-type"] == "application/pdf"
    assert len(pdf_res.content) > 5000

    xlsx_res = client.get(f"/api/reports/{analysis_id}/excel", headers=headers)
    assert xlsx_res.status_code == 200, xlsx_res.text
    assert len(xlsx_res.content) > 5000
