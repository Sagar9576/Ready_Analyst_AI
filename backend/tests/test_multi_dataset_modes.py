"""Comprehensive end-to-end tests for Multi-Dataset Analysis Mode Selection (Option A Separate vs Option B Combined/Union)."""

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
    return res.json()


# =============================================================================
# TEST 1 & 11: Single dataset upload preserves exact existing instant workflow
# =============================================================================
def test_single_dataset_upload_preserves_existing_workflow():
    headers = _register("single_ds")
    csv_data = (
        "order_id,region,revenue,profit\n"
        "1,North,1200,320\n"
        "2,South,850,210\n"
        "3,West,1450,410\n"
    )
    up = _upload_csv(headers, "single_sales.csv", "Single Sales", csv_data, auto_analyze=True)
    assert up["analysis_id"] is not None
    assert up["dataset"]["row_count"] == 3

    # Verify the existing analysis completed cleanly
    run = client.get(f"/api/analyses/{up['analysis_id']}", headers=headers)
    assert run.status_code == 200, run.text
    assert run.json()["status"] == "completed"


# =============================================================================
# TEST 2 & 3: Option A — Separate Dataset Analysis, zero mixing, reuse, cancel/retry
# =============================================================================
def test_option_a_separate_analysis_independent_dashboards_and_reuse():
    headers = _register("sep_user")
    sales_csv = (
        "order_id,customer_id,revenue\n"
        "101,C1,500\n"
        "102,C2,700\n"
        "103,C1,300\n"
    )
    customers_csv = (
        "customer_id,segment,country\n"
        "C1,Enterprise,US\n"
        "C2,SMB,UK\n"
        "C3,MidMarket,CA\n"
    )
    ds_sales = _upload_csv(headers, "Sales_2026.csv", "Sales_2026", sales_csv, auto_analyze=False)["dataset"]
    ds_cust = _upload_csv(headers, "Customers_2026.csv", "Customers_2026", customers_csv, auto_analyze=False)["dataset"]

    # Create workspace (starts in pending mode; nothing combined automatically)
    ws_res = client.post(
        "/api/multi-dataset/workspaces",
        headers=headers,
        json={"dataset_ids": [ds_sales["id"], ds_cust["id"]]},
    )
    assert ws_res.status_code == 201, ws_res.text
    ws = ws_res.json()
    assert ws["mode"] == "pending"
    assert ws["combined_dataset_id"] is None

    # Execute Option A — Separate Analysis
    sep_res = client.post(
        "/api/multi-dataset/execute-separate",
        headers=headers,
        json={"workspace_id": ws["id"], "dataset_ids": [ds_sales["id"], ds_cust["id"]]},
    )
    assert sep_res.status_code == 201, sep_res.text
    sep_ws = sep_res.json()
    assert sep_ws["mode"] == "separate"
    assert len(sep_ws["analyses"]) == 2

    a_sales = next(a for a in sep_ws["analyses"] if a["dataset_id"] == ds_sales["id"])
    a_cust = next(a for a in sep_ws["analyses"] if a["dataset_id"] == ds_cust["id"])
    assert a_sales["analysis_id"] != a_cust["analysis_id"]
    assert a_sales["is_combined"] is False
    assert a_cust["is_combined"] is False

    # Verify both independent analyses completed and NEVER mixed schemas/data
    r_sales = client.get(f"/api/analyses/{a_sales['analysis_id']}", headers=headers)
    r_cust = client.get(f"/api/analyses/{a_cust['analysis_id']}", headers=headers)
    assert r_sales.status_code == 200 and r_cust.status_code == 200
    assert r_sales.json()["status"] == "completed"
    assert r_cust.json()["status"] == "completed"

    sales_cols = {c["name"] for c in r_sales.json()["understanding"]["columns"]}
    cust_cols = {c["name"] for c in r_cust.json()["understanding"]["columns"]}
    assert "revenue" in sales_cols and "country" not in sales_cols
    assert "country" in cust_cols and "revenue" not in cust_cols

    # Re-running Option A without force_rerun reuses existing completed analyses (performance optimization)
    sep_reuse = client.post(
        "/api/multi-dataset/execute-separate",
        headers=headers,
        json={"workspace_id": ws["id"], "dataset_ids": [ds_sales["id"], ds_cust["id"]]},
    )
    assert sep_reuse.status_code == 201, sep_reuse.text
    for item in sep_reuse.json()["analyses"]:
        assert item["reused_existing"] is True

    # Test Retry endpoint works cleanly on an individual item
    retry_res = client.post(
        f"/api/multi-dataset/workspaces/{ws['id']}/retry/{a_sales['analysis_id']}",
        headers=headers,
    )
    assert retry_res.status_code == 200, retry_res.text


# =============================================================================
# TEST 4, 5, 6: Option B — Combined Analysis (INNER, LEFT, RIGHT, OUTER + UNION)
# =============================================================================
def test_option_b_all_join_types_exact_counts_and_preserve_originals():
    headers = _register("join_user")
    # Orders: customer_id = 1, 2, 4 (4 has no match in Customers)
    orders_csv = (
        "order_id,customer_id,amount\n"
        "O1,1,100\n"
        "O2,2,200\n"
        "O3,4,400\n"
    )
    # Customers: customer_id = 1, 2, 3 (3 has no match in Orders)
    customers_csv = (
        "customer_id,customer_name\n"
        "1,Alice\n"
        "2,Bob\n"
        "3,Charlie\n"
    )
    ds_ord = _upload_csv(headers, "orders.csv", "Orders", orders_csv, auto_analyze=False)["dataset"]
    ds_cus = _upload_csv(headers, "customers.csv", "Customers", customers_csv, auto_analyze=False)["dataset"]
    ds_ids = [ds_ord["id"], ds_cus["id"]]

    # 1. Inspect detects customer_id as candidate join key with one_to_one cardinality
    insp = client.post("/api/multi-dataset/inspect", headers=headers, json={"dataset_ids": ds_ids})
    assert insp.status_code == 200, insp.text
    insp_body = insp.json()
    assert insp_body["has_matching_columns"] is True
    assert any(k["left_column"] == "customer_id" for k in insp_body["pairs"][0]["candidate_join_keys"])

    # 2. Verify exact row counts for all 4 SQL join types via /preview
    expected_counts = {"inner": 2, "left": 3, "right": 3, "outer": 4}
    for jtype, expected_rows in expected_counts.items():
        prev = client.post(
            "/api/multi-dataset/preview",
            headers=headers,
            json={
                "dataset_ids": ds_ids,
                "operation": "join",
                "join_steps": [
                    {
                        "left_dataset_id": ds_ord["id"],
                        "right_dataset_id": ds_cus["id"],
                        "left_key": "customer_id",
                        "right_key": "customer_id",
                        "join_type": jtype,
                    }
                ],
            },
        )
        assert prev.status_code == 200, f"{jtype} failed: {prev.text}"
        body = prev.json()
        assert body["result_rows"] == expected_rows, f"{jtype} expected {expected_rows}, got {body['result_rows']}"

    # 3. Execute Combined Analysis (LEFT JOIN) -> creates new combined dataset, preserves originals
    exec_res = client.post(
        "/api/multi-dataset/execute-combined",
        headers=headers,
        json={
            "dataset_ids": ds_ids,
            "combined_name": "Orders + Customers Left Join",
            "operation": "join",
            "join_steps": [
                {
                    "left_dataset_id": ds_ord["id"],
                    "right_dataset_id": ds_cus["id"],
                    "left_key": "customer_id",
                    "right_key": "customer_id",
                    "join_type": "left",
                }
            ],
        },
    )
    assert exec_res.status_code == 201, exec_res.text
    exec_body = exec_res.json()
    combined_ds = exec_body["combined_dataset"]
    assert combined_ds["row_count"] == 3
    assert combined_ds["id"] not in ds_ids
    assert exec_body["workspace"]["mode"] == "combined"
    assert exec_body["workspace"]["combined_dataset_id"] == combined_ds["id"]

    # Confirm original datasets are still intact & untouched
    all_ds = client.get("/api/datasets", headers=headers).json()
    by_id = {d["id"]: d for d in all_ds}
    assert ds_ord["id"] in by_id and by_id[ds_ord["id"]]["row_count"] == 3
    assert ds_cus["id"] in by_id and by_id[ds_cus["id"]]["row_count"] == 3
    assert combined_ds["id"] in by_id

    # Confirm combined analysis completed with both schemas integrated
    run_res = client.get(f"/api/analyses/{exec_body['analysis_id']}", headers=headers)
    assert run_res.status_code == 200
    assert run_res.json()["status"] == "completed"
    combined_cols = {c["name"] for c in run_res.json()["understanding"]["columns"]}
    assert "amount" in combined_cols and "customer_name" in combined_cols

    # Confirm deleting the combined dataset cleans up workspace FK without error
    del_res = client.delete(f"/api/datasets/{combined_ds['id']}", headers=headers)
    assert del_res.status_code == 204, del_res.text
    ws_after = client.get(f"/api/multi-dataset/workspaces/{exec_body['workspace']['id']}", headers=headers)
    assert ws_after.status_code == 200
    assert ws_after.json()["combined_dataset_id"] is None


# =============================================================================
# TEST 6 & 7: UNION / CONCATENATION (matching & mismatched schemas)
# =============================================================================
def test_union_matching_and_mismatched_schemas():
    headers = _register("union_user")
    q1_csv = "date,region,sales,channel\n2026-01-01,North,100,Web\n2026-01-02,South,150,Store\n"
    q2_csv = "date,region,sales,discount\n2026-04-01,East,200,10\n2026-04-02,West,250,15\n"

    d1 = _upload_csv(headers, "q1.csv", "Q1_Sales", q1_csv, auto_analyze=False)["dataset"]
    d2 = _upload_csv(headers, "q2.csv", "Q2_Sales", q2_csv, auto_analyze=False)["dataset"]

    # Union with all columns + _source_dataset lineage
    prev_all = client.post(
        "/api/multi-dataset/preview",
        headers=headers,
        json={
            "dataset_ids": [d1["id"], d2["id"]],
            "operation": "union",
            "union_common_only": False,
            "add_source_column": True,
        },
    )
    assert prev_all.status_code == 200, prev_all.text
    body_all = prev_all.json()
    assert body_all["result_rows"] == 4
    assert "_source_dataset" in body_all["result_columns"]
    assert "channel" in body_all["result_columns"] and "discount" in body_all["result_columns"]
    assert any("differ" in w.lower() for w in body_all["warnings"])

    # Union keeping common columns only
    prev_common = client.post(
        "/api/multi-dataset/preview",
        headers=headers,
        json={
            "dataset_ids": [d1["id"], d2["id"]],
            "operation": "union",
            "union_common_only": True,
            "add_source_column": False,
        },
    )
    assert prev_common.status_code == 200, prev_common.text
    body_common = prev_common.json()
    assert body_common["result_rows"] == 4
    assert set(body_common["result_columns"]) == {"date", "region", "sales"}


# =============================================================================
# TEST 8: Duplicate join keys (M:N row multiplication warning) & Null key safety
# =============================================================================
def test_duplicate_join_keys_warning_and_null_keys_never_match():
    headers = _register("dup_user")
    # Both sides have duplicate key 'K1' (2 x 2 = 4 rows) and NULL keys that must NOT match each other!
    left_csv = "key_id,left_val\nK1,10\nK1,20\n,30\n"
    right_csv = "key_id,right_val\nK1,100\nK1,200\n,300\n"

    d_left = _upload_csv(headers, "left.csv", "LeftDup", left_csv, auto_analyze=False)["dataset"]
    d_right = _upload_csv(headers, "right.csv", "RightDup", right_csv, auto_analyze=False)["dataset"]

    insp = client.post(
        "/api/multi-dataset/inspect",
        headers=headers,
        json={"dataset_ids": [d_left["id"], d_right["id"]]},
    )
    assert insp.status_code == 200, insp.text
    cand = insp.json()["pairs"][0]["candidate_join_keys"][0]
    assert cand["cardinality"] == "many_to_many"
    assert cand["left_duplicates"] > 0 and cand["right_duplicates"] > 0
    assert cand["left_missing"] == 1 and cand["right_missing"] == 1
    assert any("many-to-many" in w.lower() for w in cand["warnings"])
    assert any("missing" in w.lower() for w in cand["warnings"])

    # INNER JOIN must produce exactly 4 rows (2x2 for K1), NOT 5 (NULL != NULL)
    prev_inner = client.post(
        "/api/multi-dataset/preview",
        headers=headers,
        json={
            "dataset_ids": [d_left["id"], d_right["id"]],
            "operation": "join",
            "join_steps": [
                {
                    "left_dataset_id": d_left["id"],
                    "right_dataset_id": d_right["id"],
                    "left_key": "key_id",
                    "right_key": "key_id",
                    "join_type": "inner",
                }
            ],
        },
    )
    assert prev_inner.status_code == 200, prev_inner.text
    inner_body = prev_inner.json()
    assert inner_body["result_rows"] == 4
    assert any("many-to-many" in w.lower() for w in inner_body["warnings"])

    # LEFT JOIN must produce 5 rows (4 matched K1 + 1 unmatched left NULL row)
    prev_left = client.post(
        "/api/multi-dataset/preview",
        headers=headers,
        json={
            "dataset_ids": [d_left["id"], d_right["id"]],
            "operation": "join",
            "join_steps": [
                {
                    "left_dataset_id": d_left["id"],
                    "right_dataset_id": d_right["id"],
                    "left_key": "key_id",
                    "right_key": "key_id",
                    "join_type": "left",
                }
            ],
        },
    )
    assert prev_left.status_code == 200, prev_left.text
    assert prev_left.json()["result_rows"] == 5


# =============================================================================
# TEST 9: Datasets with NO matching columns — never auto-joins blindly
# =============================================================================
def test_no_matching_columns_never_auto_joins():
    headers = _register("nomatch_user")
    ds1 = _upload_csv(headers, "weather.csv", "Weather", "city,temp_c\nDelhi,34\nMumbai,31\n", auto_analyze=False)["dataset"]
    ds2 = _upload_csv(headers, "stocks.csv", "Stocks", "ticker,price\nAAPL,195\nMSFT,420\n", auto_analyze=False)["dataset"]

    insp = client.post(
        "/api/multi-dataset/inspect",
        headers=headers,
        json={"dataset_ids": [ds1["id"], ds2["id"]]},
    )
    assert insp.status_code == 200, insp.text
    body = insp.json()
    assert body["has_matching_columns"] is False
    assert body["pairs"][0]["candidate_join_keys"] == []

    # Attempting JOIN without explicit join_steps must fail cleanly with 400
    bad_prev = client.post(
        "/api/multi-dataset/preview",
        headers=headers,
        json={"dataset_ids": [ds1["id"], ds2["id"]], "operation": "join"},
    )
    assert bad_prev.status_code == 400


# =============================================================================
# TEST 10: Multi-user data isolation (strict ownership enforcement)
# =============================================================================
def test_multi_dataset_strict_user_isolation():
    headers_a = _register("iso_a")
    headers_b = _register("iso_b")

    d1 = _upload_csv(headers_a, "a1.csv", "A1", "id,val\n1,10\n2,20\n", auto_analyze=False)["dataset"]
    d2 = _upload_csv(headers_a, "a2.csv", "A2", "id,score\n1,99\n2,88\n", auto_analyze=False)["dataset"]
    ws_a = client.post(
        "/api/multi-dataset/workspaces",
        headers=headers_a,
        json={"dataset_ids": [d1["id"], d2["id"]]},
    ).json()

    # User B cannot inspect, preview, execute, or read User A's datasets or workspace
    assert client.post("/api/multi-dataset/inspect", headers=headers_b, json={"dataset_ids": [d1["id"], d2["id"]]}).status_code == 404
    assert client.post(
        "/api/multi-dataset/preview",
        headers=headers_b,
        json={"dataset_ids": [d1["id"], d2["id"]], "operation": "union"},
    ).status_code == 404
    assert client.post(
        "/api/multi-dataset/execute-separate",
        headers=headers_b,
        json={"workspace_id": ws_a["id"], "dataset_ids": [d1["id"], d2["id"]]},
    ).status_code == 404
    assert client.get(f"/api/multi-dataset/workspaces/{ws_a['id']}", headers=headers_b).status_code == 404
    assert all(w["id"] != ws_a["id"] for w in client.get("/api/multi-dataset/workspaces", headers=headers_b).json())
