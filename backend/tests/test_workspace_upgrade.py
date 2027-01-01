"""Tests for Advanced Workspace Upgrade endpoints (rename, duplicate, compare, clear chat, isolation)."""

import io
import uuid
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def _register(prefix: str):
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    res = client.post("/api/auth/register", json={"email": email, "full_name": prefix, "password": "Password@123"})
    assert res.status_code in (200, 201), res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_workspace_rename_duplicate_compare_clear_chat_and_isolation():
    headers_a = _register("ws_user_a")
    headers_b = _register("ws_user_b")

    csv_bytes = b"order_date,product,revenue,profit\n2025-01-01,Laptop,1000,300\n2025-02-01,Phone,800,240\n2025-03-01,Monitor,600,180\n"
    up = client.post(
        "/api/datasets/upload",
        headers=headers_a,
        data={"name": "Q1 Sales", "auto_analyze": "true"},
        files={"file": ("q1_sales.csv", io.BytesIO(csv_bytes), "text/csv")},
    )
    assert up.status_code in (200, 201), up.text
    analysis_id = up.json()["analysis_id"]

    # 1. Rename project (owner succeeds; cross-user gets 404)
    ren_ok = client.patch(f"/api/analyses/{analysis_id}/rename", headers=headers_a, json={"name": "Q1 Sales Renamed"})
    assert ren_ok.status_code == 200, ren_ok.text
    assert ren_ok.json()["dataset_name"] == "Q1 Sales Renamed"

    ren_b = client.patch(f"/api/analyses/{analysis_id}/rename", headers=headers_b, json={"name": "Hijack"})
    assert ren_b.status_code == 404

    # 2. Duplicate session without re-running AI agents (owner succeeds; cross-user gets 404)
    dup_ok = client.post(f"/api/analyses/{analysis_id}/duplicate", headers=headers_a)
    assert dup_ok.status_code == 200, dup_ok.text
    clone_id = dup_ok.json()["id"]
    assert clone_id != analysis_id

    dup_b = client.post(f"/api/analyses/{analysis_id}/duplicate", headers=headers_b)
    assert dup_b.status_code == 404

    # 3. Compare two sessions (owner succeeds; cross-user gets 404)
    cmp_ok = client.get(
        f"/api/analyses/compare/sessions?left_id={analysis_id}&right_id={clone_id}",
        headers=headers_a,
    )
    assert cmp_ok.status_code == 200, cmp_ok.text
    body = cmp_ok.json()
    assert body["deltas"]["rows_delta"] == 0
    assert body["deltas"]["quality_score_delta"] == 0.0

    cmp_b = client.get(
        f"/api/analyses/compare/sessions?left_id={analysis_id}&right_id={clone_id}",
        headers=headers_b,
    )
    assert cmp_b.status_code == 404

    # 4. Clear chat history (owner succeeds; cross-user gets 404)
    clr_ok = client.delete(f"/api/chat/{analysis_id}", headers=headers_a)
    assert clr_ok.status_code == 200
    assert clr_ok.json()["status"] == "cleared"

    clr_b = client.delete(f"/api/chat/{analysis_id}", headers=headers_b)
    assert clr_b.status_code == 404
