"""End-to-end tests for Data Explorer: Original vs Cleaned tabs, 100+ columns, Excel, pagination, search, sort & recovery."""

import io
from pathlib import Path
import uuid
import pandas as pd
from fastapi.testclient import TestClient

from app.database import SessionLocal
from app.main import app
from app.models import Dataset, DatasetFileBlob
from app.services.file_processor import invalidate_preview_cache

client = TestClient(app)

REAL_XLSX_PATH = Path(r"C:\Users\skku8\Downloads\autoanalyst_ai_test_sales_dataset.xlsx")
REAL_NOISY_100_PATH = Path(r"C:\Users\skku8\Downloads\Ready_Analyst_AI_Extreme_Noisy_Test_Data_100_Columns.csv")


def _register(prefix: str):
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    res = client.post(
        "/api/auth/register",
        json={"email": email, "full_name": prefix, "password": "Password@123"},
    )
    assert res.status_code in (200, 201), res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def _make_sample_xlsx_bytes() -> bytes:
    if REAL_XLSX_PATH.is_file():
        return REAL_XLSX_PATH.read_bytes()
    df = pd.DataFrame(
        [
            {"order_id": f"ORD-{i:03d}", "region": "North" if i % 2 == 0 else "South", "revenue": None if i == 2 else 100 + i * 5}
            for i in range(1, 26)
        ]
        + [
            {"order_id": "ORD-001", "region": "North", "revenue": 105},
            {"order_id": "ORD-001", "region": "North", "revenue": 105},
        ]
    )
    buf = io.BytesIO()
    df.to_excel(buf, index=False, engine="openpyxl")
    return buf.getvalue()


def _make_noisy_100_csv_bytes() -> bytes:
    if REAL_NOISY_100_PATH.is_file():
        return REAL_NOISY_100_PATH.read_bytes()
    cols = [f"col_{i:03d}" for i in range(1, 101)]
    rows = []
    for r in range(40):
        row = {c: (None if (r + idx) % 17 == 0 else f"val_{r}_{idx}" if idx % 3 == 0 else (r * 10 + idx)) for idx, c in enumerate(cols)}
        rows.append(row)
    # Add 5 exact duplicate rows
    rows.extend(rows[:5])
    return pd.DataFrame(rows).to_csv(index=False).encode("utf-8")


def test_data_explorer_excel_original_and_cleaned_tabs():
    headers = _register("exp_xlsx")
    xlsx_bytes = _make_sample_xlsx_bytes()
    expected_orig_df = pd.read_excel(io.BytesIO(xlsx_bytes), engine="openpyxl")

    up = client.post(
        "/api/datasets/upload",
        headers=headers,
        data={"name": "autoanalyst_ai_test_sales_dataset", "auto_analyze": "true"},
        files={
            "file": (
                "autoanalyst_ai_test_sales_dataset.xlsx",
                io.BytesIO(xlsx_bytes),
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
    )
    assert up.status_code in (200, 201), up.text
    ds_id = up.json()["dataset"]["id"]

    # 1. Original Data tab: exact row count, columns, 15 records per page
    orig_p1 = client.get(f"/api/datasets/{ds_id}/preview?version=original&page=1&page_size=15", headers=headers)
    assert orig_p1.status_code == 200, orig_p1.text
    o1 = orig_p1.json()
    assert o1["dataset_id"] == ds_id
    assert o1["version"] == "original"
    assert o1["total"] == len(expected_orig_df)
    assert o1["total_records"] == len(expected_orig_df)
    assert len(o1["columns"]) == len(expected_orig_df.columns)
    assert len(o1["rows"]) == 15
    assert o1["page"] == 1
    assert o1["total_pages"] >= 2

    # Page 2 returns distinct records
    orig_p2 = client.get(f"/api/datasets/{ds_id}/preview?version=original&page=2&page_size=15", headers=headers)
    assert orig_p2.status_code == 200, orig_p2.text
    o2 = orig_p2.json()
    assert o2["page"] == 2
    assert len(o2["rows"]) > 0
    assert o2["rows"][0] != o1["rows"][0]

    # 2. Cleaned Data tab: strictly distinct cleaned dataset (duplicates removed!)
    clean_p1 = client.get(f"/api/datasets/{ds_id}/preview?version=cleaned&page=1&page_size=15", headers=headers)
    assert clean_p1.status_code == 200, clean_p1.text
    c1 = clean_p1.json()
    assert c1["dataset_id"] == ds_id
    assert c1["version"] == "cleaned"
    assert c1["total"] < o1["total"], f"Expected cleaned ({c1['total']}) < original ({o1['total']})"
    assert len(c1["rows"]) == 15

    # 3. Search + sort + pagination on both tabs
    first_col = o1["columns"][0]
    first_val = str(o1["rows"][0][first_col])
    searched = client.get(
        f"/api/datasets/{ds_id}/preview?version=original&page=1&page_size=15&search={first_val}&sort_by={first_col}&sort_dir=desc",
        headers=headers,
    )
    assert searched.status_code == 200, searched.text
    sb = searched.json()
    assert sb["total"] >= 1
    assert len(sb["rows"]) >= 1
    assert any(first_val.lower() in str(r.get(first_col, "")).lower() for r in sb["rows"])

    # 4. Ephemeral disk wipe: DB blobs automatically hydrate BOTH original and cleaned files!
    invalidate_preview_cache(ds_id)
    db = SessionLocal()
    try:
        ds = db.query(Dataset).filter(Dataset.id == ds_id).first()
        Path(ds.original_path).unlink(missing_ok=True)
        Path(ds.cleaned_path).unlink(missing_ok=True)
    finally:
        db.close()

    orig_after_wipe = client.get(f"/api/datasets/{ds_id}/preview?version=original&page=1&page_size=15", headers=headers)
    assert orig_after_wipe.status_code == 200, orig_after_wipe.text
    assert orig_after_wipe.json()["total"] == len(expected_orig_df)

    clean_after_wipe = client.get(f"/api/datasets/{ds_id}/preview?version=cleaned&page=1&page_size=15", headers=headers)
    assert clean_after_wipe.status_code == 200, clean_after_wipe.text
    assert clean_after_wipe.json()["total"] == c1["total"]


def test_data_explorer_100_columns_noisy_csv():
    headers = _register("exp_100col")
    csv_bytes = _make_noisy_100_csv_bytes()
    expected_orig_df = pd.read_csv(io.BytesIO(csv_bytes), low_memory=False)

    up = client.post(
        "/api/datasets/upload",
        headers=headers,
        data={"name": "Ready_Analyst_AI_Extreme_Noisy_Test_Data_100_Columns", "auto_analyze": "true"},
        files={
            "file": (
                "Ready_Analyst_AI_Extreme_Noisy_Test_Data_100_Columns.csv",
                io.BytesIO(csv_bytes),
                "text/csv",
            )
        },
    )
    assert up.status_code in (200, 201), up.text
    ds_id = up.json()["dataset"]["id"]

    orig = client.get(f"/api/datasets/{ds_id}/preview?version=original&page=1&page_size=15", headers=headers)
    assert orig.status_code == 200, orig.text
    ob = orig.json()
    assert ob["version"] == "original"
    assert len(ob["columns"]) == 100
    assert ob["total"] == len(expected_orig_df)
    assert len(ob["rows"]) == 15

    clean = client.get(f"/api/datasets/{ds_id}/preview?version=cleaned&page=1&page_size=15", headers=headers)
    assert clean.status_code == 200, clean.text
    cb = clean.json()
    assert cb["version"] == "cleaned"
    assert len(cb["columns"]) == 100
    assert cb["total"] < ob["total"]
    assert len(cb["rows"]) == 15

    # Sorting & searching on 100-column dataset
    sort_col = cb["columns"][50]
    sorted_res = client.get(
        f"/api/datasets/{ds_id}/preview?version=cleaned&page=2&page_size=15&sort_by={sort_col}&sort_dir=desc",
        headers=headers,
    )
    assert sorted_res.status_code == 200, sorted_res.text
    assert len(sorted_res.json()["rows"]) == 15


def test_cleaned_tab_never_falls_back_to_original_and_supports_recovery():
    headers_a = _register("exp_guard_a")
    headers_b = _register("exp_guard_b")
    csv_bytes = (
        b"id,city,amount, amount \n"
        b"1,Delhi,100,10\n"
        b"2,Mumbai,,20\n"
        b"1,Delhi,100,10\n"
        b"3,Pune,N/A,30\n"
    )

    # 1. Upload with auto_analyze=false -> cleaning NOT completed yet
    up = client.post(
        "/api/datasets/upload",
        headers=headers_a,
        data={"name": "Pending Cleaning Dataset", "auto_analyze": "false"},
        files={"file": ("pending.csv", io.BytesIO(csv_bytes), "text/csv")},
    )
    assert up.status_code in (200, 201), up.text
    ds_id = up.json()["dataset"]["id"]

    # Original tab works (and deduplicates whitespace-colliding "amount" header cleanly!)
    orig = client.get(f"/api/datasets/{ds_id}/preview?version=original&page=1&page_size=15", headers=headers_a)
    assert orig.status_code == 200, orig.text
    assert orig.json()["total"] == 4
    assert orig.json()["columns"] == ["id", "city", "amount", "amount_2"]

    # Cleaned tab MUST return 409 "Cleaning is not completed yet." (NEVER original data!)
    clean_pending = client.get(f"/api/datasets/{ds_id}/preview?version=cleaned&page=1&page_size=15", headers=headers_a)
    assert clean_pending.status_code == 409, clean_pending.text
    detail = clean_pending.json()["detail"]
    assert detail["code"] == "cleaning_not_completed"
    assert detail["message"] == "Cleaning is not completed yet."
    assert detail["can_recover"] is True

    # 2. Recovery endpoint rebuilds cleaned file from original
    rebuilt = client.post(f"/api/datasets/{ds_id}/rebuild-cleaned", headers=headers_a)
    assert rebuilt.status_code == 200, rebuilt.text
    assert rebuilt.json()["status"] == "rebuilt"
    assert rebuilt.json()["cleaned_records"] == 3  # 1 exact duplicate removed

    clean_now = client.get(f"/api/datasets/{ds_id}/preview?version=cleaned&page=1&page_size=15", headers=headers_a)
    assert clean_now.status_code == 200, clean_now.text
    assert clean_now.json()["version"] == "cleaned"
    assert clean_now.json()["total"] == 3

    # 3. Missing cleaned file (both disk & cleaned blob deleted, original still intact) -> 404 with can_recover=True
    invalidate_preview_cache(ds_id)
    db = SessionLocal()
    try:
        ds = db.query(Dataset).filter(Dataset.id == ds_id).first()
        Path(ds.cleaned_path).unlink(missing_ok=True)
        db.query(DatasetFileBlob).filter(
            DatasetFileBlob.dataset_id == ds_id, DatasetFileBlob.version == "cleaned"
        ).delete()
        db.commit()
    finally:
        db.close()

    clean_missing = client.get(f"/api/datasets/{ds_id}/preview?version=cleaned&page=1&page_size=15", headers=headers_a)
    assert clean_missing.status_code == 404, clean_missing.text
    md = clean_missing.json()["detail"]
    assert md["code"] == "cleaned_file_missing"
    assert md["can_recover"] is True

    # 4. Missing BOTH original and cleaned files (and blobs) -> clean 404 (NEVER 500)
    db = SessionLocal()
    try:
        ds = db.query(Dataset).filter(Dataset.id == ds_id).first()
        Path(ds.original_path).unlink(missing_ok=True)
        db.query(DatasetFileBlob).filter(DatasetFileBlob.dataset_id == ds_id).delete()
        db.commit()
    finally:
        db.close()

    orig_missing = client.get(f"/api/datasets/{ds_id}/preview?version=original&page=1&page_size=15", headers=headers_a)
    assert orig_missing.status_code == 404, orig_missing.text
    assert orig_missing.json()["detail"]["code"] == "original_file_missing"

    clean_unrecoverable = client.get(f"/api/datasets/{ds_id}/preview?version=cleaned&page=1&page_size=15", headers=headers_a)
    assert clean_unrecoverable.status_code == 404, clean_unrecoverable.text
    assert clean_unrecoverable.json()["detail"]["code"] == "cleaned_file_missing"
    assert clean_unrecoverable.json()["detail"]["can_recover"] is False

    # 5. User isolation: User B cannot preview, rebuild, or restore User A's dataset
    assert client.get(f"/api/datasets/{ds_id}/preview?version=original", headers=headers_b).status_code == 404
    assert client.post(f"/api/datasets/{ds_id}/rebuild-cleaned", headers=headers_b).status_code == 404
    assert (
        client.post(
            f"/api/datasets/{ds_id}/restore-original",
            headers=headers_b,
            files={"file": ("hack.csv", io.BytesIO(csv_bytes), "text/csv")},
        ).status_code
        == 404
    )

    # 6. Owner can restore missing legacy original file in-place & rebuild cleaned data
    restored = client.post(
        f"/api/datasets/{ds_id}/restore-original",
        headers=headers_a,
        files={"file": ("restored.csv", io.BytesIO(csv_bytes), "text/csv")},
    )
    assert restored.status_code == 200, restored.text
    assert restored.json()["status"] == "restored"
    assert restored.json()["row_count"] == 4

    orig_restored = client.get(f"/api/datasets/{ds_id}/preview?version=original&page=1&page_size=15", headers=headers_a)
    assert orig_restored.status_code == 200, orig_restored.text
    assert orig_restored.json()["total"] == 4


def test_csv_and_excel_original_preserved_across_cleaning_and_container_restart():
    """Verify separate storage paths, original preservation after cleaning, stale-path container restart recovery & multi-dataset switching."""
    headers = _register("exp_restart")

    csv_bytes = (
        b"order_id,region,revenue\n"
        b"CSV-1,North,500\n"
        b"CSV-2,South,\n"
        b"CSV-1,North,500\n"
    )
    xlsx_bytes = _make_sample_xlsx_bytes()

    up_csv = client.post(
        "/api/datasets/upload",
        headers=headers,
        data={"name": "Restart CSV", "auto_analyze": "true"},
        files={"file": ("restart_test.csv", io.BytesIO(csv_bytes), "text/csv")},
    )
    assert up_csv.status_code in (200, 201), up_csv.text
    csv_id = up_csv.json()["dataset"]["id"]

    up_xlsx = client.post(
        "/api/datasets/upload",
        headers=headers,
        data={"name": "Restart Excel", "auto_analyze": "true"},
        files={
            "file": (
                "restart_sales.xlsx",
                io.BytesIO(xlsx_bytes),
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
    )
    assert up_xlsx.status_code in (200, 201), up_xlsx.text
    xlsx_id = up_xlsx.json()["dataset"]["id"]

    # Verify separate storage directories & original untouched after cleaning
    db = SessionLocal()
    try:
        ds_csv = db.query(Dataset).filter(Dataset.id == csv_id).first()
        ds_xlsx = db.query(Dataset).filter(Dataset.id == xlsx_id).first()
        assert ds_csv.original_path != ds_csv.cleaned_path
        assert "uploads" in ds_csv.original_path and "cleaned" in ds_csv.cleaned_path
        assert ds_xlsx.original_path != ds_xlsx.cleaned_path
        assert "uploads" in ds_xlsx.original_path and "cleaned" in ds_xlsx.cleaned_path
        assert Path(ds_csv.original_path).read_bytes() == csv_bytes
        assert Path(ds_xlsx.original_path).read_bytes() == xlsx_bytes

        # Simulate backend container restart on a brand-new filesystem path (wipe local files + set stale absolute paths)
        for ds in (ds_csv, ds_xlsx):
            Path(ds.original_path).unlink(missing_ok=True)
            Path(ds.cleaned_path).unlink(missing_ok=True)
            ds.original_path = f"/stale/old-container/uploads/{ds.id}_moved.{ds.file_type}"
            ds.cleaned_path = f"/stale/old-container/cleaned/{ds.id}_cleaned.csv"
        db.commit()
    finally:
        db.close()

    invalidate_preview_cache(csv_id)
    invalidate_preview_cache(xlsx_id)

    # Both Original Data and Cleaned Data MUST auto-hydrate into live storage and remain accessible for BOTH datasets!
    r_csv_orig = client.get(f"/api/datasets/{csv_id}/preview?version=original&page=1&page_size=15", headers=headers)
    r_csv_clean = client.get(f"/api/datasets/{csv_id}/preview?version=cleaned&page=1&page_size=15", headers=headers)
    r_xlsx_orig = client.get(f"/api/datasets/{xlsx_id}/preview?version=original&page=1&page_size=15", headers=headers)
    r_xlsx_clean = client.get(f"/api/datasets/{xlsx_id}/preview?version=cleaned&page=1&page_size=15", headers=headers)

    assert r_csv_orig.status_code == 200 and r_csv_orig.json()["total"] == 3
    assert r_csv_clean.status_code == 200 and r_csv_clean.json()["total"] == 2
    assert r_xlsx_orig.status_code == 200 and r_xlsx_orig.json()["total"] > r_xlsx_clean.json()["total"]
    assert r_xlsx_clean.status_code == 200 and r_xlsx_clean.json()["version"] == "cleaned"
    assert r_csv_orig.json()["rows"][0]["order_id"] == "CSV-1"
    assert r_xlsx_orig.json()["dataset_id"] == xlsx_id

