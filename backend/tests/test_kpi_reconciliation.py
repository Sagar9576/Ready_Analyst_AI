"""Strict mathematical audit & reconciliation tests for all 5 executive KPI cards."""

import io
from pathlib import Path
import uuid
import numpy as np
import pandas as pd
from fastapi.testclient import TestClient

from app.main import app
from app.services.dashboard_engine import _compute_dataset_metadata, apply_filters, build_executive_dashboard_payload
from app.services.dataset_metrics import run_canonical_cleaning
from app.services.file_processor import load_dataset

client = TestClient(app)

REAL_NOISY_100 = Path(r"C:\Users\skku8\Downloads\Ready_Analyst_AI_Extreme_Noisy_Test_Data_100_Columns.csv")
REAL_SALES_XLSX = Path(r"C:\Users\skku8\Downloads\autoanalyst_ai_test_sales_dataset.xlsx")


def _register(prefix: str):
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    res = client.post(
        "/api/auth/register",
        json={"email": email, "full_name": prefix, "password": "Password@123"},
    )
    assert res.status_code in (200, 201), res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_five_kpis_reconcile_on_cleaned_100col_and_excel_datasets():
    """Verify all 5 KPIs reconcile identically to pandas calculations on the real cleaned datasets (full & filtered)."""
    if REAL_NOISY_100.is_file():
        raw = load_dataset(str(REAL_NOISY_100), "csv")
        cleaned, _ = run_canonical_cleaning(raw)
        meta = _compute_dataset_metadata(cleaned)
        ex = build_executive_dashboard_payload(cleaned, cleaned, meta, None)
        cards = {c["id"]: c for c in ex["kpi_cards"]}

        expected_gross_sum = round(float(cleaned["gross_amount"].dropna().sum()), 2)
        expected_orders = int(cleaned["order_id"].dropna().astype(str).str.strip().nunique())
        expected_gross_avg = round(expected_gross_sum / len(cleaned["gross_amount"].dropna()), 2)
        expected_customers = int(cleaned["customer_id"].dropna().astype(str).str.strip().nunique())
        expected_margin = round((float(cleaned["profit"].sum()) / float(cleaned["net_revenue"].sum())) * 100.0, 2)

        assert cards["kpi_primary_total"]["title"] == "Total Gross Amount"
        assert round(cards["kpi_primary_total"]["value"], 2) == expected_gross_sum
        assert cards["kpi_record_volume"]["title"] == "Total Orders"
        assert cards["kpi_record_volume"]["value"] == expected_orders
        assert cards["kpi_primary_avg"]["title"] == "Average Gross Amount"
        assert round(cards["kpi_primary_avg"]["value"], 2) == expected_gross_avg
        assert cards["kpi_unique_entities"]["title"] == "Unique Customers"
        assert cards["kpi_unique_entities"]["value"] == expected_customers
        assert cards["kpi_profit_margin"]["title"] == "Profit Margin"
        assert cards["kpi_profit_margin"]["value"] == expected_margin
        assert cards["kpi_profit_margin"]["formatted_value"] == f"{expected_margin:.2f}%"
        # Must NEVER equal the broken sum of profit_margin_pct (~56,220%)
        assert cards["kpi_profit_margin"]["value"] < 100.0

        # Filtered check: North region
        north_df = apply_filters(cleaned, {"categorical": {"sales_region": ["North"]}})
        ex_north = build_executive_dashboard_payload(cleaned, north_df, meta, None)
        n_cards = {c["id"]: c for c in ex_north["kpi_cards"]}
        assert round(n_cards["kpi_primary_total"]["value"], 2) == round(float(north_df["gross_amount"].sum()), 2)
        assert n_cards["kpi_record_volume"]["value"] == int(north_df["order_id"].nunique())
        assert n_cards["kpi_unique_entities"]["value"] == int(north_df["customer_id"].nunique())
        assert n_cards["kpi_profit_margin"]["value"] == round((float(north_df["profit"].sum()) / float(north_df["net_revenue"].sum())) * 100.0, 2)

    if REAL_SALES_XLSX.is_file():
        raw_x = load_dataset(str(REAL_SALES_XLSX), "xlsx")
        cleaned_x, _ = run_canonical_cleaning(raw_x)
        meta_x = _compute_dataset_metadata(cleaned_x)
        ex_x = build_executive_dashboard_payload(cleaned_x, cleaned_x, meta_x, None)
        xc = {c["id"]: c for c in ex_x["kpi_cards"]}

        exp_rev = round(float(cleaned_x["revenue_inr"].sum()), 2)
        exp_ord = int(cleaned_x["order_id"].dropna().nunique())
        exp_cust = int(cleaned_x["customer_id"].dropna().astype(str).str.strip().nunique())
        exp_pm = round((float(cleaned_x["profit_inr"].sum()) / float(cleaned_x["revenue_inr"].sum())) * 100.0, 2)

        assert xc["kpi_primary_total"]["formatted_value"].startswith("₹")
        assert round(xc["kpi_primary_total"]["value"], 2) == exp_rev
        assert xc["kpi_record_volume"]["value"] == exp_ord
        assert xc["kpi_unique_entities"]["value"] == exp_cust
        assert xc["kpi_profit_margin"]["value"] == exp_pm
        assert xc["kpi_profit_margin"]["formatted_value"] == f"{exp_pm:.2f}%"


def test_distinct_orders_distinct_customers_nulls_invalid_numbers_and_margin_fallback():
    """Verify distinct order_id counting, non-null customer_id counting, invalid numeric exclusion & Profit Margin rules."""
    # Case 1: Multi-line orders (6 rows, only 3 distinct valid order_id), null/placeholder customer_ids, invalid gross_amount
    df_multi = pd.DataFrame([
        {"order_id": "ORD-1", "customer_id": "C-01", "region": "North", "gross_amount": "1000", "net_revenue": 900.0, "profit": 270.0, "profit_margin_pct": 30.0},
        {"order_id": "ORD-1", "customer_id": "C-01", "region": "North", "gross_amount": "500", "net_revenue": 450.0, "profit": 90.0, "profit_margin_pct": 20.0},
        {"order_id": "ORD-2", "customer_id": "C-02", "region": "South", "gross_amount": "2000", "net_revenue": 1800.0, "profit": 540.0, "profit_margin_pct": 30.0},
        {"order_id": "ORD-3", "customer_id": None, "region": "South", "gross_amount": "invalid", "net_revenue": 100.0, "profit": 10.0, "profit_margin_pct": 10.0},
        {"order_id": " ", "customer_id": "N/A", "region": "North", "gross_amount": np.nan, "net_revenue": 50.0, "profit": 5.0, "profit_margin_pct": 10.0},
        {"order_id": "ORD-3", "customer_id": "  C-02 ", "region": "North", "gross_amount": "500", "net_revenue": 700.0, "profit": 285.0, "profit_margin_pct": 40.71},
    ])
    meta = _compute_dataset_metadata(df_multi)
    # Force gross_amount into num_cols check via cleaned numeric parsing
    df_multi["gross_amount"] = pd.to_numeric(df_multi["gross_amount"], errors="coerce")
    meta = _compute_dataset_metadata(df_multi)
    ex = build_executive_dashboard_payload(df_multi, df_multi, meta, "gross_amount")
    cards = {c["id"]: c for c in ex["kpi_cards"]}

    # 4 valid numeric gross_amount values: 1000 + 500 + 2000 + 500 = 4000; avg = 4000 / 4 = 1000 (NOT 4000 / 6!)
    assert cards["kpi_primary_total"]["value"] == 4000.0
    assert cards["kpi_primary_avg"]["value"] == 1000.0
    # 3 distinct non-null/non-blank order_id values (ORD-1, ORD-2, ORD-3), NOT 6 rows!
    assert cards["kpi_record_volume"]["value"] == 3
    # 2 distinct non-null/non-placeholder customer_id values (C-01, C-02; trimmed & excluding None and "N/A")
    assert cards["kpi_unique_entities"]["value"] == 2
    # Weighted Profit Margin = (270+90+540+10+5+285) / (900+450+1800+100+50+700) * 100 = 1200 / 4000 * 100 = 30.00%
    # (Whereas unweighted average of profit_margin_pct would be 23.45% and sum would be 140.71%!)
    assert cards["kpi_profit_margin"]["value"] == 30.0
    assert cards["kpi_profit_margin"]["formatted_value"] == "30.00%"

    # Case 2: Dataset with ONLY profit_margin_pct (no profit or net_revenue columns) -> validated average, NEVER sum!
    df_pct_only = pd.DataFrame([
        {"order_id": "A1", "customer_id": "U1", "gross_amount": 1000.0, "profit_margin_pct": 20.0},
        {"order_id": "A2", "customer_id": "U2", "gross_amount": 2000.0, "profit_margin_pct": 30.0},
        {"order_id": "A3", "customer_id": "U3", "gross_amount": 3000.0, "profit_margin_pct": np.nan},
    ])
    meta_pct = _compute_dataset_metadata(df_pct_only)
    ex_pct = build_executive_dashboard_payload(df_pct_only, df_pct_only, meta_pct, "gross_amount")
    c_pct = {c["id"]: c for c in ex_pct["kpi_cards"]}
    assert c_pct["kpi_profit_margin"]["value"] == 25.0
    assert c_pct["kpi_profit_margin"]["formatted_value"] == "25.00%"

    # Case 3: Incompatible currency units (profit_inr + net_revenue_usd) -> falls back to validated avg(profit_margin_pct)
    df_incompat = pd.DataFrame([
        {"order_id": "B1", "customer_id": "U1", "gross_amount": 1000.0, "profit_inr": 80000.0, "net_revenue_usd": 1000.0, "profit_margin_pct": 18.5},
        {"order_id": "B2", "customer_id": "U2", "gross_amount": 2000.0, "profit_inr": 160000.0, "net_revenue_usd": 2000.0, "profit_margin_pct": 21.5},
    ])
    meta_inc = _compute_dataset_metadata(df_incompat)
    ex_inc = build_executive_dashboard_payload(df_incompat, df_incompat, meta_inc, "gross_amount")
    c_inc = {c["id"]: c for c in ex_inc["kpi_cards"]}
    assert c_inc["kpi_profit_margin"]["value"] == 20.0
    assert c_inc["kpi_profit_margin"]["formatted_value"] == "20.00%"


def test_api_dashboard_kpis_reconcile_with_data_explorer_and_dataset_switching():
    """End-to-end API check: uploaded dataset KPIs reconcile with Cleaned Data Explorer and recalculate on dataset switch."""
    headers = _register("kpi_reconcile")
    csv_a = (
        b"order_id,customer_id,region,currency,gross_amount,net_revenue,profit,profit_margin_pct\n"
        b"O-1,C-1,North,USD,1000,800,200,25.0\n"
        b"O-1,C-1,North,USD,500,400,100,25.0\n"
        b"O-2,C-2,South,USD,2500,2000,600,30.0\n"
        b"O-3,,South,USD,1000,800,300,37.5\n"
    )
    csv_b = (
        b"order_id,customer_id,region,revenue_inr,profit_inr\n"
        b"X-1,K-1,West,10000,2000\n"
        b"X-2,K-2,East,30000,9000\n"
    )

    up_a = client.post(
        "/api/datasets/upload",
        headers=headers,
        data={"name": "Dataset A", "auto_analyze": "true"},
        files={"file": ("ds_a.csv", io.BytesIO(csv_a), "text/csv")},
    )
    assert up_a.status_code in (200, 201), up_a.text
    id_a = up_a.json()["dataset"]["id"]

    up_b = client.post(
        "/api/datasets/upload",
        headers=headers,
        data={"name": "Dataset B", "auto_analyze": "true"},
        files={"file": ("ds_b.csv", io.BytesIO(csv_b), "text/csv")},
    )
    assert up_b.status_code in (200, 201), up_b.text
    id_b = up_b.json()["dataset"]["id"]

    # Query Dataset A (unfiltered) & reconcile with Cleaned Data Explorer
    qa = client.post("/api/dashboards/query", headers=headers, json={"dataset_id": id_a, "visuals": []}).json()
    exp_a = client.get(f"/api/datasets/{id_a}/preview?version=cleaned&page=1&page_size=15", headers=headers).json()
    assert qa["kpis"]["total_records"] == exp_a["total_records"] == 4

    ca = {c["id"]: c for c in qa["executive"]["kpi_cards"]}
    assert ca["kpi_primary_total"]["value"] == 5000.0
    assert ca["kpi_primary_total"]["formatted_value"] == "$5,000.00"
    assert ca["kpi_record_volume"]["value"] == 3  # 3 distinct order_ids across 4 rows!
    assert ca["kpi_primary_avg"]["value"] == 1250.0  # 5000 / 4
    assert ca["kpi_primary_avg"]["formatted_value"] == "$1,250.00"
    assert ca["kpi_profit_margin"]["value"] == 30.0  # (200+100+600+300)/(800+400+2000+800)*100 = 1200/4000*100 = 30.00%
    assert ca["kpi_profit_margin"]["formatted_value"] == "30.00%"

    # Filter Dataset A to South -> KPIs recalculate cleanly
    qa_south = client.post(
        "/api/dashboards/query",
        headers=headers,
        json={"dataset_id": id_a, "filters": {"categorical": {"region": ["South"]}}, "visuals": []},
    ).json()
    cas = {c["id"]: c for c in qa_south["executive"]["kpi_cards"]}
    assert cas["kpi_primary_total"]["value"] == 3500.0
    assert cas["kpi_record_volume"]["value"] == 2
    assert cas["kpi_profit_margin"]["value"] == 32.14  # (600+300)/(2000+800)*100 = 900/2800*100 = 32.14%

    # Switch to Dataset B -> every KPI recalculates with INR formatting
    qb = client.post("/api/dashboards/query", headers=headers, json={"dataset_id": id_b, "visuals": []}).json()
    cb = {c["id"]: c for c in qb["executive"]["kpi_cards"]}
    assert cb["kpi_primary_total"]["value"] == 40000.0
    assert cb["kpi_primary_total"]["formatted_value"] == "₹40,000.00"
    assert cb["kpi_record_volume"]["value"] == 2
    assert cb["kpi_unique_entities"]["value"] == 2
    assert cb["kpi_profit_margin"]["value"] == 27.5  # 11000/40000*100
    assert cb["kpi_profit_margin"]["formatted_value"] == "27.50%"
