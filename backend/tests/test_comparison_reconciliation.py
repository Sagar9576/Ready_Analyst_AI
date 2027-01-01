"""Strict mathematical verification tests for the Dataset Comparison Report calculation engine."""

import io
import uuid
from pathlib import Path
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services.dataset_metrics import _validate_comparison_report, run_canonical_cleaning
from app.services.file_processor import load_dataset

client = TestClient(app)


def _register(prefix: str):
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    res = client.post(
        "/api/auth/register",
        json={"email": email, "full_name": prefix, "password": "Password@123"},
    )
    assert res.status_code in (200, 201), res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def _upload_bytes(headers, filename: str, name: str, raw: bytes, content_type: str = "text/csv"):
    res = client.post(
        "/api/datasets/upload",
        headers=headers,
        data={"name": name, "auto_analyze": "true"},
        files={"file": (filename, io.BytesIO(raw), content_type)},
    )
    assert res.status_code in (200, 201), res.text
    return res.json()


def test_comparison_exact_ground_truth_missing_null_like_duplicates_and_deltas():
    headers = _register("cmp_exact")

    # Dataset A (6 original rows, 3 cols = 18 cells):
    # Row 0: A1, Delhi, 100
    # Row 1: A1, " Delhi ", 100   -> duplicate of Row 0 after whitespace strip!
    # Row 2: A2, "", 200          -> 1 missing (empty string)
    # Row 3: A2, "N/A", 200       -> 1 missing ("N/A") AND duplicate of Row 2 after null normalization!
    # Row 4: A3, "nan", 300       -> 1 missing (literal "nan" string — previously skipped by .astype(str) bug!)
    # Row 5: A4, " - ",           -> 2 missing ("-" token + native NaN)
    # Ground truth for A:
    #   original_records = 6
    #   missing_values_detected = 5 (Row2 city, Row3 city, Row4 city, Row5 city, Row5 amount)
    #   duplicates_detected == duplicates_removed = 2 (Row1 == Row0, Row3 == Row2)
    #   cleaned_records = 6 - 2 = 4
    csv_a = (
        "id,city,amount\n"
        "A1,Delhi,100\n"
        "A1, Delhi ,100\n"
        "A2,,200\n"
        "A2,N/A,200\n"
        "A3,nan,300\n"
        "A4, - ,\n"
    ).encode("utf-8")

    # Dataset B (5 original rows, 4 cols = 20 cells):
    # Row 0: B1, Mumbai, 500, Retail
    # Row 1: B1, Mumbai, 500, Retail  -> exact duplicate #1
    # Row 2: B2, "none", 600, Online  -> 1 missing ("none")
    # Row 3: B3, Pune, 700, "?"       -> 1 missing ("?")
    # Row 4: B4, Goa, 800, "   "      -> 1 missing (whitespace-only)
    # Ground truth for B:
    #   original_records = 5
    #   missing_values_detected = 3
    #   duplicates_detected == duplicates_removed = 1
    #   cleaned_records = 5 - 1 = 4
    csv_b = (
        "id,city,amount,channel\n"
        "B1,Mumbai,500,Retail\n"
        "B1,Mumbai,500,Retail\n"
        "B2,none,600,Online\n"
        "B3,Pune,700,?\n"
        "B4,Goa,800,   \n"
    ).encode("utf-8")

    up_a = _upload_bytes(headers, "ds_a.csv", "Dataset A", csv_a)
    up_b = _upload_bytes(headers, "ds_b.csv", "Dataset B", csv_b)

    res = client.get(
        f"/api/analyses/compare/sessions?left_id={up_a['analysis_id']}&right_id={up_b['analysis_id']}",
        headers=headers,
    )
    assert res.status_code == 200, res.text
    body = res.json()

    L = body["left"]
    R = body["right"]
    D = body["deltas"]

    # Exact Dataset A verification
    assert L["original_records"] == 6
    assert L["duplicates_detected"] == 2
    assert L["duplicates_removed"] == 2
    assert L["cleaned_records"] == 4
    assert L["original_records"] - L["duplicates_removed"] == L["cleaned_records"]
    assert L["missing_values_detected"] == 5
    assert L["native_missing_cells"] + L["null_like_tokens_converted"] == 5
    assert L["hygiene_issues"] == 7  # 5 missing + 2 duplicates

    # Exact Dataset B verification
    assert R["original_records"] == 5
    assert R["duplicates_detected"] == 1
    assert R["duplicates_removed"] == 1
    assert R["cleaned_records"] == 4
    assert R["original_records"] - R["duplicates_removed"] == R["cleaned_records"]
    assert R["missing_values_detected"] == 3
    assert R["native_missing_cells"] + R["null_like_tokens_converted"] == 3
    assert R["hygiene_issues"] == 4  # 3 missing + 1 duplicate

    # Exact Deltas & % Changes verification
    assert D["original_records_delta"] == -1
    assert D["cleaned_records_delta"] == 0 and D["rows_delta"] == 0
    assert D["rows_pct_change"] == 0.0
    assert D["duplicates_delta"] == -1
    assert D["duplicates_pct_change"] == -50.0
    assert D["missing_delta"] == -2
    assert D["missing_pct_change"] == -40.0
    assert D["hygiene_issues_delta"] == -3
    assert D["columns_delta"] == 1

    # Chart series match KPI/Table numbers identically
    rec_chart = {item["metric"]: item for item in body["chart_series"]["records"]}
    assert rec_chart["Original"] == {"metric": "Original", "Baseline": 6, "Comparison": 5}
    assert rec_chart["Duplicates"] == {"metric": "Duplicates", "Baseline": 2, "Comparison": 1}
    assert rec_chart["Cleaned"] == {"metric": "Cleaned", "Baseline": 4, "Comparison": 4}

    # Automated validation checks passed & verified from disk
    assert body["validation"]["passed"] is True
    assert body["validation"]["source_of_truth_verified"] is True
    assert all(c["passed"] for c in body["validation"]["checks"])


def test_comparison_with_real_uploaded_datasets_from_storage():
    """Verify every comparison report metric against independent pandas calculation on real uploaded datasets."""
    uploads = Path(__file__).resolve().parent.parent / "storage" / "uploads"
    sales_file = uploads / "955b9172-eebe-42ba-b188-449d506820b7_autoanalyst_ai_test_sales_dataset.csv"
    hr_file = uploads / "e1d213a9-618f-4928-b2d4-7812ec8c74b5_hr_dataset.csv"

    if not sales_file.exists() or not hr_file.exists():
        pytest.skip("Sample uploaded datasets not present in local storage/uploads.")

    headers = _register("cmp_real_ds")
    up_left = _upload_bytes(headers, sales_file.name, "Real Sales Dataset", sales_file.read_bytes())
    up_right = _upload_bytes(headers, hr_file.name, "Real HR Dataset", hr_file.read_bytes())

    res = client.get(
        f"/api/analyses/compare/sessions?left_id={up_left['analysis_id']}&right_id={up_right['analysis_id']}",
        headers=headers,
    )
    assert res.status_code == 200, res.text
    report = res.json()

    # Independently recompute from the actual files on disk
    df_l_raw = load_dataset(str(sales_file), "csv")
    df_r_raw = load_dataset(str(hr_file), "csv")
    _, m_l = run_canonical_cleaning(df_l_raw)
    _, m_r = run_canonical_cleaning(df_r_raw)

    assert report["left"]["original_records"] == m_l["original_records"]
    assert report["left"]["duplicates_detected"] == m_l["duplicates_detected"]
    assert report["left"]["duplicates_removed"] == m_l["duplicates_removed"]
    assert report["left"]["cleaned_records"] == m_l["cleaned_records"]
    assert report["left"]["missing_values_detected"] == m_l["missing_values_detected"]

    assert report["right"]["original_records"] == m_r["original_records"]
    assert report["right"]["duplicates_detected"] == m_r["duplicates_detected"]
    assert report["right"]["duplicates_removed"] == m_r["duplicates_removed"]
    assert report["right"]["cleaned_records"] == m_r["cleaned_records"]
    assert report["right"]["missing_values_detected"] == m_r["missing_values_detected"]

    assert report["deltas"]["rows_delta"] == m_r["cleaned_records"] - m_l["cleaned_records"]
    assert report["deltas"]["missing_delta"] == m_r["missing_values_detected"] - m_l["missing_values_detected"]
    assert report["deltas"]["duplicates_delta"] == m_r["duplicates_removed"] - m_l["duplicates_removed"]
    assert report["validation"]["passed"] is True
    assert report["validation"]["source_of_truth_verified"] is True


def test_validation_guard_catches_inconsistent_report():
    """Automated consistency checks must reject any report where cleaned != original - duplicates."""
    bad_report = {
        "left": {
            "source_verified_from_disk": True,
            "original_records": 100,
            "duplicates_detected": 5,
            "duplicates_removed": 5,
            "cleaned_records": 99,  # WRONG! Should be 95
            "columns": 3,
            "native_missing_cells": 2,
            "null_like_tokens_converted": 1,
            "missing_values_detected": 3,
            "hygiene_issues": 8,
            "quality_score": 90.0,
        },
        "right": {
            "source_verified_from_disk": True,
            "original_records": 100,
            "duplicates_detected": 0,
            "duplicates_removed": 0,
            "cleaned_records": 100,
            "columns": 3,
            "native_missing_cells": 0,
            "null_like_tokens_converted": 0,
            "missing_values_detected": 0,
            "hygiene_issues": 0,
            "quality_score": 100.0,
        },
        "deltas": {
            "original_records_delta": 0,
            "rows_delta": 1,
            "cleaned_records_delta": 1,
            "columns_delta": 0,
            "missing_delta": -3,
            "duplicates_delta": -5,
            "hygiene_issues_delta": -8,
            "quality_score_delta": 10.0,
        },
        "schema_diff": {"common_columns": ["a", "b", "c"], "added_in_right": [], "removed_from_left": []},
    }
    with pytest.raises(ValueError, match="left_record_reconciliation"):
        _validate_comparison_report(bad_report)
