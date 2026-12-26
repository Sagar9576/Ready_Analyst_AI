import io
import time
import uuid
from fastapi.testclient import TestClient
from app.main import app
from app.database import init_db

init_db()
client = TestClient(app)


SAMPLE_SALES_CSV = """order_id,order_date,region,product,revenue,profit,quantity
1001,2025-01-10,North,Widget Pro,1200,340,12
1002,2025-01-15,South,Widget Basic,450,110,5
1003,2025-02-04,East,Analytics Suite,3200,1150,4
1004,2025-02-18,West,Widget Pro,1500,420,15
1005,2025-03-05,North,Analytics Suite,3800,1400,5
1006,2025-03-19,South,Widget Pro,,300,10
1006,2025-03-19,South,Widget Pro,,300,10
1007,2025-04-02,East,Widget Basic,520,130,6
1008,2025-04-21,West,Analytics Suite,4100,1550,6
1009,2025-05-09,North,Widget Pro,1650,480,16
1010,2025-05-25,South,Analytics Suite,3950,1480,5
1011,2025-06-11,East,Widget Pro,1750,510,17
1012,2025-06-28,West,Widget Basic,610,155,7
"""


def _register_user(prefix: str) -> dict:
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    res = client.post(
        "/api/auth/register",
        json={"email": email, "full_name": f"User {prefix}", "password": "Password@123"},
    )
    assert res.status_code == 201, res.text
    token = res.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_health():
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


def test_unauthenticated_access_blocked():
    assert client.get("/api/analyses").status_code == 401
    assert client.get("/api/datasets").status_code == 401


def test_security_rejects_invalid_file_type():
    headers = _register_user("sec")
    res = client.post(
        "/api/datasets/upload",
        headers=headers,
        files={"file": ("malicious.py", b"import os; os.system('echo hi')", "text/x-python")},
    )
    assert res.status_code == 400
    assert "Unsupported file type" in res.json()["detail"]


def test_full_7_agent_pipeline_and_user_isolation():
    headers_a = _register_user("alice")
    headers_b = _register_user("bob")

    # 1. Alice uploads dataset
    res = client.post(
        "/api/datasets/upload",
        headers=headers_a,
        files={"file": ("sales_2025.csv", io.BytesIO(SAMPLE_SALES_CSV.encode("utf-8")), "text/csv")},
        data={"name": "Sales 2025", "auto_analyze": "true"},
    )
    assert res.status_code == 201, res.text
    payload = res.json()
    dataset_id = payload["dataset"]["id"]
    analysis_id = payload["analysis_id"]

    # 2. Verify Bob CANNOT see Alice's dataset, analysis, BI, or reports
    assert client.get("/api/analyses", headers=headers_b).json() == []
    assert client.get(f"/api/analyses/{analysis_id}", headers=headers_b).status_code == 404
    assert client.get(f"/api/datasets/{dataset_id}/preview", headers=headers_b).status_code == 404
    assert client.get(f"/api/reports/{analysis_id}/pdf", headers=headers_b).status_code == 404

    # 3. Alice polls until completed
    dashboard = None
    for _ in range(10):
        r = client.get(f"/api/analyses/{analysis_id}", headers=headers_a)
        assert r.status_code == 200
        dashboard = r.json()
        if dashboard["status"] == "completed":
            break
        time.sleep(0.3)

    assert dashboard is not None
    assert dashboard["status"] == "completed"
    assert dashboard["detected_domain"] == "Sales & E-Commerce"
    assert len(dashboard["agents"]) == 7
    assert all(a["status"] == "completed" for a in dashboard["agents"])

    # 4. Authenticated PDF, Excel, Chat (max profit + typo + strategy), and BI Studio checks for Alice
    assert client.post(f"/api/chat/{analysis_id}", headers=headers_a, json={"question": "What are the major data quality problems?"}).status_code == 200
    max_p = client.post(f"/api/chat/{analysis_id}", headers=headers_a, json={"question": "max profir"})
    assert max_p.status_code == 200 and "maximum" in max_p.json()["content"].lower()
    strat = client.post(f"/api/chat/{analysis_id}", headers=headers_a, json={"question": "how to increase sales and make maximum profit"})
    assert strat.status_code == 200 and "focus on your winner" in strat.json()["content"].lower()
    assert client.get(f"/api/reports/{analysis_id}/pdf", headers=headers_a).status_code == 200
    assert client.get(f"/api/reports/{analysis_id}/excel", headers=headers_a).status_code == 200
    assert client.post(
        f"/api/bi/{analysis_id}/sql",
        headers=headers_a,
        json={"query": "SELECT region, SUM(revenue) AS total_rev FROM data GROUP BY region"},
    ).status_code == 200

    # 5. Power BI Studio: Dashboard CRUD, Filtered Query, Drill-Down, Filtered CSV, Isolation
    dash_res = client.post(
        "/api/dashboards",
        headers=headers_a,
        json={
            "dataset_id": dataset_id,
            "analysis_id": analysis_id,
            "name": "Executive Sales BI",
            "visuals": [{"id": "v1", "title": "Revenue by Region", "type": "bar", "dimension": "region", "measure": "revenue", "agg": "sum", "span": 1}],
        },
    )
    assert dash_res.status_code == 201, dash_res.text
    dash_id = dash_res.json()["id"]
    assert client.get("/api/dashboards", headers=headers_b).json() == []
    assert client.put(f"/api/dashboards/{dash_id}", headers=headers_a, json={"name": "Executive Sales BI v2"}).status_code == 200

    # Duplicate & Version History + Restore
    dup_res = client.post(f"/api/dashboards/{dash_id}/duplicate", headers=headers_a)
    assert dup_res.status_code == 201, dup_res.text
    vers_res = client.get(f"/api/dashboards/{dash_id}/versions", headers=headers_a)
    assert vers_res.status_code == 200
    assert len(vers_res.json()) >= 2
    orig_ver_id = vers_res.json()[-1]["id"]
    restore_res = client.post(f"/api/dashboards/{dash_id}/restore/{orig_ver_id}", headers=headers_a)
    assert restore_res.status_code == 200

    q_res = client.post(
        "/api/dashboards/query",
        headers=headers_a,
        json={
            "dataset_id": dataset_id,
            "filters": {"categorical": {"region": ["North"]}},
            "visuals": [{"id": "v1", "dimension": "product", "measure": "revenue", "agg": "sum"}],
            "primary_metric": "revenue",
        },
    )
    assert q_res.status_code == 200, q_res.text
    assert q_res.json()["kpis"]["filtered_records"] < q_res.json()["kpis"]["total_records"]

    csv_res = client.post(
        "/api/dashboards/export-csv",
        headers=headers_a,
        json={"dataset_id": dataset_id, "filters": {"categorical": {"region": ["North"]}}, "visuals": []},
    )
    assert csv_res.status_code == 200
    assert b"North" in csv_res.content

    # 6. Formula Studio: Safe DAX-like measure evaluation & injection rejection
    m_res = client.post(
        f"/api/measures/{dataset_id}",
        headers=headers_a,
        json={"name": "Profit Margin", "expression": "DIVIDE(SUM(profit), SUM(revenue))", "format_type": "percent"},
    )
    assert m_res.status_code == 201, m_res.text
    assert 0 < m_res.json()["value"] < 1
    assert client.post(
        f"/api/measures/{dataset_id}",
        headers=headers_a,
        json={"name": "Bad", "expression": "__import__('os').system('echo pwned')", "format_type": "number"},
    ).status_code == 400

    # 7. Data Modelling Studio: Schema & Relationship
    schema_res = client.get("/api/models/schema", headers=headers_a)
    assert schema_res.status_code == 200
    assert len(schema_res.json()["tables"]) >= 1

    # 8. Change Password flow (strong policy enforced)
    weak_pw = client.post(
        "/api/auth/change-password",
        headers=headers_a,
        json={"current_password": "Password@123", "new_password": "weakpassword"},
    )
    assert weak_pw.status_code == 400
    bad_pw = client.post(
        "/api/auth/change-password",
        headers=headers_a,
        json={"current_password": "wrongpassword", "new_password": "NewPassword@456"},
    )
    assert bad_pw.status_code == 400
    ok_pw = client.post(
        "/api/auth/change-password",
        headers=headers_a,
        json={"current_password": "Password@123", "new_password": "NewPassword@456"},
    )
    assert ok_pw.status_code == 200
