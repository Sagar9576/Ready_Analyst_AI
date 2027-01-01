"""Comprehensive end-to-end tests for Advanced Manual & AI-Assisted Data Cleaning Module."""

import io
import uuid
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def _register(prefix: str):
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    res = client.post(
        "/api/auth/register",
        json={"email": email, "full_name": prefix, "password": "Password@123"},
    )
    assert res.status_code in (200, 201), res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def _upload_csv(headers, filename: str, name: str, content: str, auto_analyze: bool = False):
    res = client.post(
        "/api/datasets/upload",
        headers=headers,
        data={"name": name, "auto_analyze": "true" if auto_analyze else "false"},
        files={"file": (filename, io.BytesIO(content.encode("utf-8")), "text/csv")},
    )
    assert res.status_code in (200, 201), res.text
    return res.json()["dataset"]


MESSY_CSV = (
    "emp_id,city,salary,bonus_str,join_date,category\n"
    "1,  New York ,50000,$500,2025-01-15,Electronics\n"
    "2,new york,52000,$600,2025-02-20,electronics\n"
    "3,NEW YORK,,not_a_num,bad-date,ELECTRONICS\n"
    "4,Chicago,54000,$550,2025-03-10,Books\n"
    "5,Chicago,56000,$580,2025-04-12,Books\n"
    "6,Chicago,58000,$610,2025-05-01,Books\n"
    "7,Chicago,60000,$620,2025-06-05,Books\n"
    "8,Boston,999999,$900,2025-07-08,Books\n"
    "4,Chicago,54000,$550,2025-03-10,Books\n"
)


def test_all_cleaning_operations_preview_undo_redo_reset_config_and_export():
    headers = _register("clean_ops")
    ds = _upload_csv(headers, "messy.csv", "Messy HR", MESSY_CSV, auto_analyze=False)
    ds_id = ds["id"]

    # 1. Mode switching across all 3 modes
    for mode in ("automatic", "manual", "ai_assisted", "manual"):
        m_res = client.patch(f"/api/cleaning/{ds_id}/mode", headers=headers, json={"mode": mode})
        assert m_res.status_code == 200 and m_res.json()["mode"] == mode

    # 2. Initial state & profiling detects missing values, duplicates, outliers, inconsistent categories, invalid dates
    st0 = client.get(f"/api/cleaning/{ds_id}/state", headers=headers)
    assert st0.status_code == 200, st0.text
    prof = st0.json()["profile"]
    assert prof["row_count"] == 9
    assert prof["duplicate_rows"] == 1
    col_by_name = {c["name"]: c for c in prof["columns"]}
    assert col_by_name["salary"]["missing_count"] == 1
    assert col_by_name["salary"]["iqr_outliers"] >= 1
    assert len(col_by_name["city"]["inconsistent_categories"]) >= 1
    assert col_by_name["join_date"]["invalid_date_count"] == 1

    # 3. Preview is strictly non-destructive (does not mutate working copy)
    prev_dup = client.post(
        f"/api/cleaning/{ds_id}/preview",
        headers=headers,
        json={"op_type": "duplicates_remove", "params": {"columns": ["emp_id"], "keep": "first"}},
    )
    assert prev_dup.status_code == 200, prev_dup.text
    assert prev_dup.json()["affected_rows"] == 1
    assert prev_dup.json()["rows_after"] == 8
    # Confirm working copy still has 9 rows
    assert client.get(f"/api/cleaning/{ds_id}/state", headers=headers).json()["profile"]["row_count"] == 9

    # 4. Inspect duplicates + Apply duplicate removal
    dup_insp = client.post(f"/api/cleaning/{ds_id}/inspect-duplicates", headers=headers, json={"columns": ["emp_id"]})
    assert dup_insp.status_code == 200 and dup_insp.json()["total_duplicate_rows"] == 1

    a1 = client.post(
        f"/api/cleaning/{ds_id}/apply",
        headers=headers,
        json={"op_type": "duplicates_remove", "params": {"columns": ["emp_id"], "keep": "first"}},
    )
    assert a1.status_code == 200 and a1.json()["profile"]["row_count"] == 8

    # 5. Missing values: test all strategies via preview, apply median on salary
    for m_op, extra in [
        ("missing_drop_rows", {}),
        ("missing_fill_mean", {}),
        ("missing_fill_median", {}),
        ("missing_fill_mode", {}),
        ("missing_fill_custom", {"value": "55000"}),
        ("missing_ffill", {}),
        ("missing_bfill", {}),
    ]:
        p = client.post(
            f"/api/cleaning/{ds_id}/preview",
            headers=headers,
            json={"op_type": m_op, "params": {"column": "salary", **extra}},
        )
        assert p.status_code == 200, f"{m_op} failed: {p.text}"
        assert p.json()["affected_rows"] == 1

    a2 = client.post(
        f"/api/cleaning/{ds_id}/apply",
        headers=headers,
        json={"op_type": "missing_fill_median", "params": {"column": "salary"}},
    )
    assert a2.status_code == 200
    assert a2.json()["profile"]["total_missing"] == 0

    # 6. Outliers: inspect both IQR & Z-score, preview remove/retain, apply cap
    out_iqr = client.post(f"/api/cleaning/{ds_id}/inspect-outliers", headers=headers, json={"column": "salary", "method": "iqr"})
    assert out_iqr.status_code == 200 and out_iqr.json()["count"] >= 1
    out_z = client.post(f"/api/cleaning/{ds_id}/inspect-outliers", headers=headers, json={"column": "salary", "method": "zscore", "threshold": 2.0})
    assert out_z.status_code == 200 and out_z.json()["count"] >= 1

    for act in ("remove", "retain", "cap"):
        p_out = client.post(
            f"/api/cleaning/{ds_id}/preview",
            headers=headers,
            json={"op_type": "outliers_handle", "params": {"column": "salary", "method": "iqr", "action": act}},
        )
        assert p_out.status_code == 200

    a3 = client.post(
        f"/api/cleaning/{ds_id}/apply",
        headers=headers,
        json={"op_type": "outliers_handle", "params": {"column": "salary", "method": "iqr", "action": "cap"}},
    )
    assert a3.status_code == 200 and a3.json()["applied"]["affected_rows"] >= 1

    # 7. Text cleaning: trim, case (upper/lower/title), replace, standardize categories
    for op_type, params in [
        ("text_trim", {"column": "city"}),
        ("text_case", {"column": "city", "case": "upper"}),
        ("text_case", {"column": "city", "case": "lower"}),
        ("text_case", {"column": "city", "case": "title"}),
        ("text_replace", {"column": "city", "find": "Boston", "replace": "Boston MA"}),
        ("text_standardize_categories", {"column": "city"}),
    ]:
        pt = client.post(f"/api/cleaning/{ds_id}/preview", headers=headers, json={"op_type": op_type, "params": params})
        assert pt.status_code == 200, f"{op_type}: {pt.text}"

    a4 = client.post(
        f"/api/cleaning/{ds_id}/apply",
        headers=headers,
        json={"op_type": "text_standardize_categories", "params": {"column": "city"}},
    )
    assert a4.status_code == 200

    # 8. Data types: numeric (with failed conversions), date (with failed conversions), text
    p_num = client.post(f"/api/cleaning/{ds_id}/preview", headers=headers, json={"op_type": "type_to_numeric", "params": {"column": "bonus_str"}})
    assert p_num.status_code == 200
    assert p_num.json()["failed_conversions"]["count"] == 1
    assert p_num.json()["failed_conversions"]["samples"][0]["value"] == "not_a_num"

    p_date = client.post(f"/api/cleaning/{ds_id}/preview", headers=headers, json={"op_type": "type_to_datetime", "params": {"column": "join_date"}})
    assert p_date.status_code == 200
    assert p_date.json()["failed_conversions"]["count"] == 1
    assert p_date.json()["failed_conversions"]["samples"][0]["value"] == "bad-date"

    p_txt = client.post(f"/api/cleaning/{ds_id}/preview", headers=headers, json={"op_type": "type_to_text", "params": {"column": "emp_id"}})
    assert p_txt.status_code == 200

    # 9. Column operations: rename, reorder, delete
    p_ren = client.post(f"/api/cleaning/{ds_id}/preview", headers=headers, json={"op_type": "col_rename", "params": {"column": "bonus_str", "new_name": "bonus"}})
    assert p_ren.status_code == 200 and "bonus" in p_ren.json()["preview_columns"]
    p_reo = client.post(f"/api/cleaning/{ds_id}/preview", headers=headers, json={"op_type": "col_reorder", "params": {"order": ["city", "emp_id"]}})
    assert p_reo.status_code == 200 and p_reo.json()["preview_columns"][:2] == ["city", "emp_id"]
    p_del = client.post(f"/api/cleaning/{ds_id}/preview", headers=headers, json={"op_type": "col_delete", "params": {"columns": ["bonus_str"]}})
    assert p_del.status_code == 200 and "bonus_str" not in p_del.json()["preview_columns"]

    # 10. Row operations: conditional filter & explicit row index removal
    p_rf = client.post(
        f"/api/cleaning/{ds_id}/preview",
        headers=headers,
        json={"op_type": "row_filter", "params": {"column": "category", "operator": "equals", "value": "Books", "action": "keep"}},
    )
    assert p_rf.status_code == 200 and p_rf.json()["rows_after"] == 5

    p_ri = client.post(
        f"/api/cleaning/{ds_id}/preview",
        headers=headers,
        json={"op_type": "row_remove_indices", "params": {"row_indices": [0, 1]}},
    )
    assert p_ri.status_code == 200 and p_ri.json()["rows_after"] == 6

    # 11. Save configuration, Undo, Redo, Export CSV/XLSX, Reset to Original, Replay config
    cfg = client.post(f"/api/cleaning/{ds_id}/configs", headers=headers, json={"name": "HR Standard Cleanup"})
    assert cfg.status_code == 201, cfg.text
    cfg_id = cfg.json()["config"]["id"]
    assert cfg.json()["config"]["step_count"] == 4

    # Undo step 4 -> cursor goes 4 -> 3
    u = client.post(f"/api/cleaning/{ds_id}/undo", headers=headers)
    assert u.status_code == 200 and u.json()["history"]["cursor"] == 3 and u.json()["history"]["can_redo"] is True

    # Redo step 4 -> cursor goes 3 -> 4
    r = client.post(f"/api/cleaning/{ds_id}/redo", headers=headers)
    assert r.status_code == 200 and r.json()["history"]["cursor"] == 4

    # Export cleaned CSV & Excel
    exp_csv = client.get(f"/api/cleaning/{ds_id}/export?format=csv", headers=headers)
    assert exp_csv.status_code == 200 and "text/csv" in exp_csv.headers["content-type"]
    assert len(exp_csv.text.strip().splitlines()) == 9  # header + 8 cleaned rows

    exp_xlsx = client.get(f"/api/cleaning/{ds_id}/export?format=xlsx", headers=headers)
    assert exp_xlsx.status_code == 200 and len(exp_xlsx.content) > 100

    # Original dataset MUST remain 100% untouched (9 rows, 1 duplicate, 1 missing)
    orig_view = client.get(f"/api/cleaning/{ds_id}/state?version=original", headers=headers)
    assert orig_view.status_code == 200 and orig_view.json()["table"]["total"] == 9
    assert orig_view.json()["profile"]["comparison"]["original"]["row_count"] == 9
    assert orig_view.json()["profile"]["comparison"]["current"]["row_count"] == 8

    # Reset to Original restores working copy to 9 rows
    rst = client.post(f"/api/cleaning/{ds_id}/reset", headers=headers)
    assert rst.status_code == 200 and rst.json()["profile"]["row_count"] == 9 and rst.json()["history"]["total_steps"] == 0

    # Re-apply saved configuration cleanly
    reapply = client.post(f"/api/cleaning/{ds_id}/configs/{cfg_id}/apply", headers=headers)
    assert reapply.status_code == 200 and reapply.json()["applied_count"] == 4
    assert reapply.json()["profile"]["row_count"] == 8

    # Commit cleaned copy to analytics without forcing pipeline re-run
    commit_res = client.post(f"/api/cleaning/{ds_id}/commit-to-analytics", headers=headers, json={"rerun_pipeline": False})
    assert commit_res.status_code == 200 and commit_res.json()["original_preserved"] is True and commit_res.json()["analysis_id"] is None


def test_ai_assisted_cleaning_never_mutates_without_approval():
    headers = _register("ai_clean")
    ds = _upload_csv(headers, "ai_messy.csv", "AI Messy", MESSY_CSV, auto_analyze=False)
    ds_id = ds["id"]

    for prompt, expected_op in [
        ("Clean inconsistent city names", "text_standardize_categories"),
        ("Handle missing values in the salary column", "missing_fill_median"),
        ("Identify invalid dates", "type_to_datetime"),
        ("Standardize product categories", "text_standardize_categories"),
    ]:
        res = client.post(f"/api/cleaning/{ds_id}/ai-suggest", headers=headers, json={"prompt": prompt})
        assert res.status_code == 200, res.text
        body = res.json()
        assert body["approval_required"] is True
        assert any(p["op_type"] == expected_op for p in body["proposals"]), f"Prompt '{prompt}' proposals: {body['proposals']}"

    # Confirm AI suggestions NEVER modified the dataset silently (history still 0 steps, 9 rows)
    st = client.get(f"/api/cleaning/{ds_id}/state", headers=headers).json()
    assert st["history"]["total_steps"] == 0
    assert st["profile"]["row_count"] == 9


def test_multi_dataset_separate_histories_combined_lineage_and_user_isolation():
    headers_a = _register("clean_multi_a")
    headers_b = _register("clean_multi_b")

    d1 = _upload_csv(headers_a, "d1.csv", "Orders_DS", "id,city,amount\n1,delhi,100\n2,DELHI,200\n", auto_analyze=False)
    d2 = _upload_csv(headers_a, "d2.csv", "Users_DS", "id,tier\n1,Gold\n2,Silver\n", auto_analyze=False)

    # Create combined dataset via multi-dataset endpoint
    comb = client.post(
        "/api/multi-dataset/execute-combined",
        headers=headers_a,
        json={
            "dataset_ids": [d1["id"], d2["id"]],
            "combined_name": "Orders + Users Combined",
            "operation": "join",
            "join_steps": [
                {
                    "left_dataset_id": d1["id"],
                    "right_dataset_id": d2["id"],
                    "left_key": "id",
                    "right_key": "id",
                    "join_type": "inner",
                }
            ],
        },
    )
    assert comb.status_code == 201, comb.text
    comb_id = comb.json()["combined_dataset"]["id"]

    # Apply a step ONLY on d1 -> d2 and combined dataset must have independent 0-step histories
    client.post(f"/api/cleaning/{d1['id']}/apply", headers=headers_a, json={"op_type": "text_case", "params": {"column": "city", "case": "title"}})
    st_d1 = client.get(f"/api/cleaning/{d1['id']}/state", headers=headers_a).json()
    st_d2 = client.get(f"/api/cleaning/{d2['id']}/state", headers=headers_a).json()
    st_comb = client.get(f"/api/cleaning/{comb_id}/state", headers=headers_a).json()

    assert st_d1["history"]["total_steps"] == 1
    assert st_d2["history"]["total_steps"] == 0
    assert st_comb["history"]["total_steps"] == 0
    assert st_comb["lineage"]["is_combined"] is True
    assert len(st_comb["lineage"]["source_datasets"]) == 2

    # Strict user isolation: User B gets 404 on every cleaning endpoint for User A's dataset
    assert client.get(f"/api/cleaning/{d1['id']}/state", headers=headers_b).status_code == 404
    assert client.post(f"/api/cleaning/{d1['id']}/preview", headers=headers_b, json={"op_type": "text_trim", "params": {"column": "city"}}).status_code == 404
    assert client.post(f"/api/cleaning/{d1['id']}/apply", headers=headers_b, json={"op_type": "text_trim", "params": {"column": "city"}}).status_code == 404
    assert client.post(f"/api/cleaning/{d1['id']}/undo", headers=headers_b).status_code == 404
    assert client.post(f"/api/cleaning/{d1['id']}/reset", headers=headers_b).status_code == 404
    assert client.post(f"/api/cleaning/{d1['id']}/ai-suggest", headers=headers_b, json={"prompt": "clean city"}).status_code == 404
    assert client.get(f"/api/cleaning/{d1['id']}/export?format=csv", headers=headers_b).status_code == 404
