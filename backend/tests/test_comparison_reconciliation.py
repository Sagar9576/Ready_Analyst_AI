"""Final automated accuracy & reconciliation test suite for the Dataset Comparison Report."""

import io
import uuid
from pathlib import Path
import pytest
from fastapi.testclient import TestClient

from app.database import SessionLocal
from app.main import app
from app.models import Dataset
from app.services.dataset_metrics import (
    QUALITY_FORMULA_TEXT,
    _validate_comparison_report,
    compute_quality_score,
    normalize_missing_and_whitespace,
    run_canonical_cleaning,
)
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


def test_exact_vs_normalized_vs_partial_duplicates_60_plus_3_equals_63():
    """Verify 60 exact raw duplicates + 3 normalized duplicates = 63 removed + partial duplicates retained."""
    headers = _register("cmp_63_dups")

    # Build Dataset A:
    # - 100 unique base rows (ORD-1 .. ORD-100)
    # - 60 EXACT raw duplicate copies of ORD-1 .. ORD-60
    # - 3 ADDITIONAL duplicates that differ ONLY by whitespace or null-like placeholders:
    #     1) ORD-61 with " Delhi " instead of "Delhi"
    #     2) ORD-62 with "N/A" instead of "" (both normalize to NaN)
    #     3) ORD-63 with " - " instead of "null" (both normalize to NaN)
    # - 2 PARTIAL duplicates (same order_id ORD-1 and ORD-2, but DIFFERENT amount -> must NOT be deleted!)
    rows_a = ["order_id,city,amount,rate,notes"]
    for i in range(1, 101):
        if i == 62:
            rows_a.append(f"ORD-{i},,{100 + i},0.00014,ok")
        elif i == 63:
            rows_a.append(f"ORD-{i},null,{100 + i},0.00014,ok")
        else:
            rows_a.append(f"ORD-{i},Delhi,{100 + i},0.00014,ok")

    # 60 exact raw duplicates
    for i in range(1, 61):
        rows_a.append(f"ORD-{i},Delhi,{100 + i},0.00014,ok")

    # 3 normalized-only duplicates (NOT exact raw duplicates in CSV, BECOME exact duplicates after normalization)
    rows_a.append("ORD-61, Delhi ,161,0.00014,ok")
    rows_a.append("ORD-62,missing,162,0.00014,ok")
    rows_a.append("ORD-63, - ,163,0.00014,ok")

    # 2 partial duplicates (same order_id, different amount -> retained)
    rows_a.append("ORD-1,Mumbai,999,0.00014,revised")
    rows_a.append("ORD-2,Pune,888,0.00014,revised")

    # Dataset B (40 unique rows, rate = 0.00026 for unrounded mean-shift verification, 0 duplicates, 2 missing notes)
    rows_b = ["order_id,city,amount,rate,notes"]
    for i in range(1, 41):
        note = "?" if i <= 2 else "verified"
        rows_b.append(f"ORD-{i},Bengaluru,{200 + i},0.00026,{note}")

    up_a = _upload_bytes(headers, "sixty_three_a.csv", "Dataset 63-Dups", "\n".join(rows_a).encode("utf-8"))
    up_b = _upload_bytes(headers, "clean_b.csv", "Dataset Clean B", "\n".join(rows_b).encode("utf-8"))

    res = client.get(
        f"/api/analyses/compare/sessions?left_id={up_a['analysis_id']}&right_id={up_b['analysis_id']}",
        headers=headers,
    )
    assert res.status_code == 200, res.text
    body = res.json()
    L, R, D = body["left"], body["right"], body["deltas"]

    # 1 & 2. Exact vs Normalized vs Partial duplicates
    assert L["original_records"] == 165  # 100 + 60 + 3 + 2
    assert L["exact_duplicates_raw"] == 60
    assert L["normalized_duplicates_additional"] == 3
    assert L["duplicates_detected"] == 63
    assert L["duplicates_removed"] == 63
    assert L["partial_duplicates_detected"] == 2
    assert L["partial_duplicate_key_column"] == "order_id"
    assert L["cleaned_records"] == 102  # 165 - 63 (the 2 partial duplicates are preserved!)
    assert "60 exact raw duplicate" in L["duplicate_explanation"]
    assert "3 additional duplicate" in L["duplicate_explanation"]
    assert "63" in L["duplicate_explanation"]

    # 3 & 4. Missing values detected & remaining after cleaning match actual cleaned CSV on disk
    assert L["missing_values_detected"] == 4  # ORD-62 orig+dup (2) + ORD-63 orig+dup (2)
    assert R["missing_values_detected"] == 2  # 2 '?' null-like tokens
    assert L["cleaned_file_matches_disk"] is True
    assert R["cleaned_file_matches_disk"] is True

    db = SessionLocal()
    try:
        ds_a = db.query(Dataset).filter(Dataset.id == up_a["dataset"]["id"]).first()
        ds_b = db.query(Dataset).filter(Dataset.id == up_b["dataset"]["id"]).first()
        clean_a_df = load_dataset(ds_a.cleaned_path, "csv")
        clean_b_df = load_dataset(ds_b.cleaned_path, "csv")
        norm_clean_a, _ = normalize_missing_and_whitespace(clean_a_df)
        norm_clean_b, _ = normalize_missing_and_whitespace(clean_b_df)
        assert len(clean_a_df) == L["cleaned_records"] == 102
        assert int(norm_clean_a.isna().sum().sum()) == L["missing_after"]
        assert len(clean_b_df) == R["cleaned_records"] == 40
        assert int(norm_clean_b.isna().sum().sum()) == R["missing_after"]
    finally:
        db.close()

    # 5. Quality score matches exact documented formula
    assert L["quality_formula"] == QUALITY_FORMULA_TEXT
    assert L["quality_score"] == compute_quality_score(L["missing_percent"], L["duplicate_percent"], L["outlier_percent"])
    assert R["quality_score"] == compute_quality_score(R["missing_percent"], R["duplicate_percent"], R["outlier_percent"])

    # 6. Unrounded mean shift verification (0.00014 -> 0.00026 = +85.71%, NOT +200.0% from pre-rounded 4-decimal means!)
    rate_drift = next(item for item in body["numeric_drift"] if item["column"] == "rate")
    assert abs(rate_drift["left_mean_exact"] - 0.00014) < 1e-12
    assert abs(rate_drift["right_mean_exact"] - 0.00026) < 1e-12
    assert rate_drift["mean_pct_change"] == 85.71

    # 7. Identical numbers across KPIs, table, chart_series, and summary_insights
    rec_chart = {item["metric"]: item for item in body["chart_series"]["records"]}
    assert rec_chart["Original"]["Baseline"] == L["original_records"] == 165
    assert rec_chart["Duplicates"]["Baseline"] == L["duplicates_removed"] == 63
    assert rec_chart["Cleaned"]["Baseline"] == L["cleaned_records"] == 102
    assert rec_chart["Original"]["Comparison"] == R["original_records"] == 40
    assert rec_chart["Duplicates"]["Comparison"] == R["duplicates_removed"] == 0
    assert rec_chart["Cleaned"]["Comparison"] == R["cleaned_records"] == 40
    assert "63 (60 exact + 3 normalized)" in body["summary_insights"][0]

    # 8. All automated reconciliation checks passed
    assert body["validation"]["passed"] is True
    assert body["validation"]["source_of_truth_verified"] is True
    assert all(c["passed"] for c in body["validation"]["checks"])


def test_comparison_with_real_uploaded_datasets_from_storage():
    """End-to-end reconciliation on real uploaded datasets verifying raw & cleaned disk files."""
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

    # Independently recompute from disk
    df_l_raw = load_dataset(str(sales_file), "csv")
    df_r_raw = load_dataset(str(hr_file), "csv")
    _, m_l = run_canonical_cleaning(df_l_raw)
    _, m_r = run_canonical_cleaning(df_r_raw)

    assert report["left"]["original_records"] == m_l["original_records"]
    assert report["left"]["exact_duplicates_raw"] + report["left"]["normalized_duplicates_additional"] == m_l["duplicates_removed"]
    assert report["left"]["cleaned_records"] == m_l["cleaned_records"]
    assert report["left"]["missing_values_detected"] == m_l["missing_values_detected"]
    assert report["left"]["cleaned_file_matches_disk"] is True

    assert report["right"]["original_records"] == m_r["original_records"]
    assert report["right"]["exact_duplicates_raw"] + report["right"]["normalized_duplicates_additional"] == m_r["duplicates_removed"]
    assert report["right"]["cleaned_records"] == m_r["cleaned_records"]
    assert report["right"]["missing_values_detected"] == m_r["missing_values_detected"]
    assert report["right"]["cleaned_file_matches_disk"] is True

    assert report["deltas"]["rows_delta"] == m_r["cleaned_records"] - m_l["cleaned_records"]
    assert report["deltas"]["missing_delta"] == m_r["missing_values_detected"] - m_l["missing_values_detected"]
    assert report["deltas"]["duplicates_delta"] == m_r["duplicates_removed"] - m_l["duplicates_removed"]
    assert report["validation"]["passed"] is True
    assert report["validation"]["source_of_truth_verified"] is True


def test_validation_guard_catches_inconsistent_report():
    """Automated consistency checks must reject any report with broken reconciliation or quality formula."""
    bad_report = {
        "left": {
            "source_verified_from_disk": True,
            "original_records": 100,
            "exact_duplicates_raw": 4,
            "normalized_duplicates_additional": 1,
            "duplicates_detected": 5,
            "duplicates_removed": 5,
            "cleaned_records": 99,  # WRONG! Should be 95
            "columns": 3,
            "native_missing_cells": 2,
            "null_like_tokens_converted": 1,
            "missing_values_detected": 3,
            "missing_percent": 1.0,
            "duplicate_percent": 5.0,
            "outlier_percent": 0.0,
            "hygiene_issues": 8,
            "quality_score": 90.7,
        },
        "right": {
            "source_verified_from_disk": True,
            "original_records": 100,
            "exact_duplicates_raw": 0,
            "normalized_duplicates_additional": 0,
            "duplicates_detected": 0,
            "duplicates_removed": 0,
            "cleaned_records": 100,
            "columns": 3,
            "native_missing_cells": 0,
            "null_like_tokens_converted": 0,
            "missing_values_detected": 0,
            "missing_percent": 0.0,
            "duplicate_percent": 0.0,
            "outlier_percent": 0.0,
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
            "quality_score_delta": 9.3,
        },
        "schema_diff": {"common_columns": ["a", "b", "c"], "added_in_right": [], "removed_from_left": []},
    }
    with pytest.raises(ValueError, match="left_record_reconciliation"):
        _validate_comparison_report(bad_report)
