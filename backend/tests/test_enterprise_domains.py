"""Multi-domain verification tests across 8 industries, requirement-driven dashboards, advanced analytics & automation."""
import io
import uuid
import pandas as pd
from fastapi.testclient import TestClient
from app.agents.data_understanding import DataUnderstandingAgent
from app.database import init_db
from app.main import app
from app.services.dynamic_dashboard_generator import generate_dynamic_dashboard

init_db()
client = TestClient(app)


def _auth_headers(prefix: str) -> dict:
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    res = client.post(
        "/api/auth/register",
        json={"email": email, "full_name": f"User {prefix}", "password": "Password@123"},
    )
    assert res.status_code == 201, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


DOMAIN_DATASETS = [
    (
        "HR Analytics",
        pd.DataFrame({
            "employee_id": [f"E{i}" for i in range(12)],
            "department": ["IT", "HR", "Finance", "Sales"] * 3,
            "attrition": ["No", "Yes", "No", "No"] * 3,
            "salary": [60000 + i * 2500 for i in range(12)],
            "satisfaction": [3.5 + (i % 4) * 0.4 for i in range(12)],
        }),
    ),
    (
        "Sales Analytics",
        pd.DataFrame({
            "order_date": [f"2025-0{(i % 9) + 1}-15" for i in range(12)],
            "region": ["North", "South", "East", "West"] * 3,
            "product": ["Laptop", "Phone", "Monitor"] * 4,
            "revenue": [1000 + i * 300 for i in range(12)],
            "profit": [300 + i * 90 for i in range(12)],
        }),
    ),
    (
        "E-Commerce Analytics",
        pd.DataFrame({
            "brand": ["Nykaa", "Lakme", "Maybelline"] * 4,
            "city_tier": ["Tier 1", "Tier 2", "Tier 3"] * 4,
            "acquisition": ["Referral", "Organic", "Ads"] * 4,
            "repeat_rate": [30.5 + i for i in range(12)],
            "cac": [200 + i * 15 for i in range(12)],
        }),
    ),
    (
        "Railway & Transportation",
        pd.DataFrame({
            "route": ["Delhi-Mumbai", "Mumbai-Pune", "Lucknow-Delhi"] * 4,
            "train": ["Vande Bharat", "Rajdhani", "Shatabdi"] * 4,
            "booking": [1200 + i * 100 for i in range(12)],
            "occupancy": [75.0 + i for i in range(12)],
            "fare": [1500 + i * 50 for i in range(12)],
        }),
    ),
    (
        "Healthcare Analytics",
        pd.DataFrame({
            "hospital": ["City Care", "Apollo", "Max"] * 4,
            "patient_id": [f"P{i}" for i in range(12)],
            "confirmed": [100 + i * 20 for i in range(12)],
            "recovered": [85 + i * 18 for i in range(12)],
            "waiting_time": [15 + i * 2 for i in range(12)],
        }),
    ),
    (
        "Entertainment & Media",
        pd.DataFrame({
            "title": [f"Show {i}" for i in range(12)],
            "genre": ["Drama", "Action", "Comedy"] * 4,
            "release_year": [2020 + (i % 5) for i in range(12)],
            "rating": [7.1 + (i % 3) * 0.6 for i in range(12)],
            "duration": [90 + i * 5 for i in range(12)],
        }),
    ),
    (
        "Sports & Cricket",
        pd.DataFrame({
            "venue": ["Wankhede", "Eden Gardens", "Chinnaswamy"] * 4,
            "batsman": ["Kohli", "Maxwell", "Iyer", "Gill"] * 3,
            "runs": [45 + i * 12 for i in range(12)],
            "wickets": [1 + (i % 4) for i in range(12)],
            "sixes": [2 + (i % 5) for i in range(12)],
        }),
    ),
    (
        "General Analytics",
        pd.DataFrame({
            "widget_code": [f"W{i}" for i in range(12)],
            "zone": ["Alpha", "Beta", "Gamma"] * 4,
            "metric_x": [10 + i * 3 for i in range(12)],
            "metric_y": [50 + i * 7 for i in range(12)],
        }),
    ),
]


def test_all_8_domains_and_requirement_driven_dashboards():
    agent = DataUnderstandingAgent()
    for expected_domain, df in DOMAIN_DATASETS:
        out = agent.run({"original_df": df})
        assert out.data["detected_domain"] == expected_domain, f"Expected {expected_domain}, got {out.data['detected_domain']}"
        dash_a = generate_dynamic_dashboard(df, out.data, requirement="Show monthly revenue and profit trend")
        dash_b = generate_dynamic_dashboard(df, out.data, requirement="Identify top performing segments and regions")
        assert len(dash_a["visuals"]) >= 1
        assert len(dash_b["visuals"]) >= 1
        assert dash_a["dashboard_name"] != dash_b["dashboard_name"]


def test_advanced_analytics_automation_and_empty_dataset_rejection():
    headers = _auth_headers("ent")

    # 1. Reject empty CSV
    empty_res = client.post(
        "/api/datasets/upload",
        headers=headers,
        files={"file": ("empty.csv", io.BytesIO(b""), "text/csv")},
    )
    assert empty_res.status_code == 400

    # 2. Upload HR dataset and verify Advanced Analytics + Requirement Generator + Automation
    hr_csv = "\n".join(
        ["employee_id,department,attrition,salary,satisfaction,tenure_years"]
        + [f"E{i},{['IT','HR','Finance','Sales'][i%4]},{['No','Yes','No','No'][i%4]},{50000+i*3500},{3.2+(i%4)*0.5},{1+i%7}" for i in range(16)]
    )
    up = client.post(
        "/api/datasets/upload",
        headers=headers,
        files={"file": ("hr_attrition.csv", io.BytesIO(hr_csv.encode("utf-8")), "text/csv")},
        data={"name": "HR Attrition 2025", "auto_analyze": "true"},
    )
    assert up.status_code == 201, up.text
    dataset_id = up.json()["dataset"]["id"]
    analysis_id = up.json()["analysis_id"]

    # Advanced Analytics
    adv = client.get(f"/api/bi/{analysis_id}/advanced-analytics", headers=headers)
    assert adv.status_code == 200, adv.text
    adv_data = adv.json()
    assert adv_data["regression"]["available"] is True
    assert adv_data["clustering"]["available"] is True
    assert adv_data["anomalies"]["available"] is True

    # Requirement-driven Dashboard Generator
    gen = client.post(
        "/api/dashboards/generate",
        headers=headers,
        json={"analysis_id": analysis_id, "requirement": "Analyze employee attrition by department and salary"},
    )
    assert gen.status_code == 200, gen.text
    assert gen.json()["detected_domain"] == "HR Analytics"

    # Automation Schedule CRUD + Trigger
    sc = client.post(
        "/api/automation/schedules",
        headers=headers,
        json={"dataset_id": dataset_id, "name": "Weekly HR Audit", "cadence": "weekly", "quality_alert_threshold": 85.0},
    )
    assert sc.status_code == 201, sc.text
    job_id = sc.json()["id"]
    assert client.post(f"/api/automation/schedules/{job_id}/run", headers=headers).status_code == 200
    assert len(client.get("/api/automation/schedules", headers=headers).json()) == 1
