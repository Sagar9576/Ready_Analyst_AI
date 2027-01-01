"""Security & RBAC test suite for Private Administrator Authentication & Access Control."""

from datetime import timedelta
import uuid

from fastapi.testclient import TestClient

from app.database import SessionLocal
from app.main import app
from app.models import User
from app.security import create_access_token
from app.services.admin_bootstrap import provision_admin_account

client = TestClient(app)


def _register_user(prefix: str, extra_payload: dict | None = None):
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    password = "Strong@Password1"
    body = {"email": email, "full_name": f"{prefix} User", "password": password}
    if extra_payload:
        body.update(extra_payload)
    res = client.post("/api/auth/register", json=body)
    assert res.status_code == 201, res.text
    data = res.json()
    return {
        "user": data["user"],
        "token": data["access_token"],
        "headers": {"Authorization": f"Bearer {data['access_token']}"},
        "email": email,
        "password": password,
    }


def _create_server_admin(prefix: str = "sec_admin"):
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    password = "Admin@StrongPass1"
    db = SessionLocal()
    try:
        admin_user = provision_admin_account(
            db=db,
            email=email,
            password=password,
            full_name="Security Admin",
        )
        admin_id = admin_user.id
    finally:
        db.close()

    login = client.post("/api/auth/login", json={"email": email, "password": password})
    assert login.status_code == 200, login.text
    data = login.json()
    assert data["user"]["role"] == "admin"
    return {
        "id": admin_id,
        "user": data["user"],
        "token": data["access_token"],
        "headers": {"Authorization": f"Bearer {data['access_token']}"},
        "email": email,
        "password": password,
    }


def test_unauthenticated_and_invalid_tokens_rejected_on_admin_endpoints():
    admin_endpoints = [
        ("GET", "/api/admin/overview"),
        ("GET", "/api/admin/users"),
        ("GET", "/api/admin/feedback"),
        ("GET", "/api/admin/monitoring"),
        ("GET", "/api/feedback/admin/all"),
    ]
    # 1. No Authorization header -> 401
    for method, path in admin_endpoints:
        resp = client.request(method, path)
        assert resp.status_code == 401, f"Expected 401 on {path}, got {resp.status_code}"

    # 2. Malformed/invalid token -> 401
    bad_headers = {"Authorization": "Bearer not-a-valid-jwt-token"}
    for method, path in admin_endpoints:
        resp = client.request(method, path, headers=bad_headers)
        assert resp.status_code == 401, f"Expected 401 for malformed token on {path}"

    # 3. Expired token for an actual admin -> 401
    admin = _create_server_admin("expired_admin")
    expired_token = create_access_token(
        user_id=admin["id"],
        email=admin["email"],
        token_version=1,
        role="admin",
        expires_delta=timedelta(seconds=-10),
    )
    exp_resp = client.get("/api/admin/overview", headers={"Authorization": f"Bearer {expired_token}"})
    assert exp_resp.status_code == 401

    # 4. Revoked token (after logout) -> 401
    logout_resp = client.post("/api/auth/logout", headers=admin["headers"])
    assert logout_resp.status_code == 200
    revoked_resp = client.get("/api/admin/overview", headers=admin["headers"])
    assert revoked_resp.status_code == 401


def test_normal_user_forbidden_from_all_admin_endpoints_and_role_manipulation():
    # Attempt role escalation during public registration
    normal = _register_user("escalate_try", extra_payload={"role": "admin"})
    assert normal["user"]["role"] != "admin"
    assert normal["user"]["role"] == "analyst"

    # Direct calls to admin endpoints must return 403 Forbidden
    for path in (
        "/api/admin/overview",
        "/api/admin/users",
        "/api/admin/feedback",
        "/api/admin/monitoring",
        "/api/feedback/admin/all",
    ):
        resp = client.get(path, headers=normal["headers"])
        assert resp.status_code == 403, f"Expected 403 for normal user on {path}, got {resp.status_code}"

    # Attempt self-promotion via PATCH /api/admin/users/{self_id} -> 403
    self_promote = client.patch(
        f"/api/admin/users/{normal['user']['id']}",
        headers=normal["headers"],
        json={"role": "admin"},
    )
    assert self_promote.status_code == 403

    # Even if a token carries a forged role="admin" claim, backend verifies DB role -> 403
    forged_claim_token = create_access_token(
        user_id=normal["user"]["id"],
        email=normal["email"],
        token_version=1,
        role="admin",
    )
    forged_resp = client.get(
        "/api/admin/overview",
        headers={"Authorization": f"Bearer {forged_claim_token}"},
    )
    assert forged_resp.status_code == 403


def test_admin_access_user_management_and_session_invalidation():
    admin = _create_server_admin("boss_admin")
    target = _register_user("managed_member")

    # Admin can access overview, monitoring, and user directory
    ov = client.get("/api/admin/overview", headers=admin["headers"])
    assert ov.status_code == 200
    assert ov.json()["users"]["admins"] >= 1

    mon = client.get("/api/admin/monitoring", headers=admin["headers"])
    assert mon.status_code == 200
    assert "recent_analyses" in mon.json()

    users_resp = client.get("/api/admin/users", headers=admin["headers"], params={"search": target["email"]})
    assert users_resp.status_code == 200
    rows = users_resp.json()
    assert len(rows) == 1
    assert rows[0]["email"] == target["email"]
    assert "hashed_password" not in rows[0]

    # Admin cannot demote or deactivate themselves
    self_demote = client.patch(
        f"/api/admin/users/{admin['id']}",
        headers=admin["headers"],
        json={"role": "user"},
    )
    assert self_demote.status_code == 400
    self_suspend = client.patch(
        f"/api/admin/users/{admin['id']}",
        headers=admin["headers"],
        json={"is_active": False},
    )
    assert self_suspend.status_code == 400

    # Admin changes target role to 'viewer' -> target's old token is immediately invalidated!
    role_patch = client.patch(
        f"/api/admin/users/{target['user']['id']}",
        headers=admin["headers"],
        json={"role": "viewer"},
    )
    assert role_patch.status_code == 200
    assert role_patch.json()["role"] == "viewer"

    old_session = client.get("/api/auth/me", headers=target["headers"])
    assert old_session.status_code == 401


def test_feedback_privacy_isolation_priority_and_admin_triage():
    user_a = _register_user("fb_owner_a")
    user_b = _register_user("fb_other_b")
    admin = _create_server_admin("fb_triage_admin")

    # User A submits feedback
    create_resp = client.post(
        "/api/feedback",
        headers=user_a["headers"],
        data={
            "category": "bug_report",
            "title": "Chart export alignment",
            "description": "Legend overlaps slightly on narrow mobile screens.",
            "page_reference": "Dashboards Studio (Ready Dash)",
        },
    )
    assert create_resp.status_code == 201, create_resp.text
    fb = create_resp.json()
    assert fb["priority"] == "medium"
    assert "internal_notes" not in fb

    # User B cannot view User A's feedback (IDOR prevention)
    idor_detail = client.get(f"/api/feedback/{fb['id']}", headers=user_b["headers"])
    assert idor_detail.status_code == 404
    user_b_list = client.get("/api/feedback", headers=user_b["headers"]).json()
    assert all(item["id"] != fb["id"] for item in user_b_list)

    # Normal users cannot change status, priority, or internal notes -> 403
    user_a_triage = client.patch(
        f"/api/admin/feedback/{fb['id']}",
        headers=user_a["headers"],
        json={"status": "completed", "priority": "critical", "internal_notes": "hacked"},
    )
    assert user_a_triage.status_code == 403

    # Admin updates status, priority, and private internal notes
    admin_triage = client.patch(
        f"/api/admin/feedback/{fb['id']}",
        headers=admin["headers"],
        json={
            "status": "in_progress",
            "priority": "high",
            "internal_notes": "CONFIDENTIAL: Scheduled for sprint 14 fix.",
        },
    )
    assert admin_triage.status_code == 200
    triage_data = admin_triage.json()
    assert triage_data["status"] == "in_progress"
    assert triage_data["priority"] == "high"
    assert triage_data["internal_notes"] == "CONFIDENTIAL: Scheduled for sprint 14 fix."

    # User A sees updated status & priority, NEVER internal_notes
    owner_view = client.get(f"/api/feedback/{fb['id']}", headers=user_a["headers"])
    assert owner_view.status_code == 200
    owner_json = owner_view.json()
    assert owner_json["status"] == "in_progress"
    assert owner_json["priority"] == "high"
    assert "internal_notes" not in owner_json
    assert "CONFIDENTIAL" not in owner_view.text


def test_admin_delete_user_and_purge_non_admins_preserves_admins():
    admin = _create_server_admin("purge_boss")
    u1 = _register_user("purge_u1")
    u2 = _register_user("purge_u2")

    # Normal user forbidden from deleting or purging -> 403
    assert client.delete(f"/api/admin/users/{u2['user']['id']}", headers=u1["headers"]).status_code == 403
    assert client.post("/api/admin/users/purge-non-admins", headers=u1["headers"]).status_code == 403

    # Admin cannot delete themselves -> 400
    assert client.delete(f"/api/admin/users/{admin['id']}", headers=admin["headers"]).status_code == 400

    # Admin deletes single non-admin u1 -> 200 and u1 token is rejected
    del_resp = client.delete(f"/api/admin/users/{u1['user']['id']}", headers=admin["headers"])
    assert del_resp.status_code == 200
    assert client.get("/api/auth/me", headers=u1["headers"]).status_code == 401

    # Admin purges all remaining non-admins -> u2 deleted, admin preserved!
    purge_resp = client.post("/api/admin/users/purge-non-admins", headers=admin["headers"])
    assert purge_resp.status_code == 200
    body = purge_resp.json()
    assert body["deleted_users"] >= 1
    assert body["preserved_admins"] >= 1
    assert client.get("/api/auth/me", headers=u2["headers"]).status_code == 401
    assert client.get("/api/auth/me", headers=admin["headers"]).status_code == 200
