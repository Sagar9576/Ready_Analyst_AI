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
        json={"email": email, "full_name": f"User {prefix}", "password": "password123"},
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

    # 4. Authenticated PDF, Excel, Chat, and BI Studio checks for Alice
    assert client.post(f"/api/chat/{analysis_id}", headers=headers_a, json={"question": "What are the major data quality problems?"}).status_code == 200
    assert client.get(f"/api/reports/{analysis_id}/pdf", headers=headers_a).status_code == 200
    assert client.get(f"/api/reports/{analysis_id}/excel", headers=headers_a).status_code == 200
    assert client.post(
        f"/api/bi/{analysis_id}/sql",
        headers=headers_a,
        json={"query": "SELECT region, SUM(revenue) AS total_rev FROM data GROUP BY region"},
    ).status_code == 200
