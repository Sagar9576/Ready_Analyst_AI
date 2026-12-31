"""Tests for the Feedback & Feature Request Centre API (security, RBAC, isolation, attachments)."""

import io
import uuid
from fastapi.testclient import TestClient

from app.database import SessionLocal
from app.main import app
from app.models import User

client = TestClient(app)

VALID_PNG_BYTES = (
    b"\x89PNG\r\n\x1a\n"
    b"\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde"
    b"\x00\x00\x00\x0cIDATx\x9cc```\x00\x00\x00\x04\x00\x01\xf6\x178U\x00\x00\x00\x00IEND\xaeB`\x82"
)


def _register_and_login(prefix: str, make_admin: bool = False):
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    password = "Password@123"
    reg = client.post(
        "/api/auth/register",
        json={"email": email, "full_name": f"{prefix} User", "password": password},
    )
    assert reg.status_code in (200, 201), reg.text
    if make_admin:
        db = SessionLocal()
        try:
            u = db.query(User).filter(User.email == email).first()
            u.role = "admin"
            db.commit()
        finally:
            db.close()
    login = client.post("/api/auth/login", json={"email": email, "password": password})
    assert login.status_code == 200, login.text
    token = login.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}, email


def test_feedback_submission_validation_and_screenshot_security():
    # Unauthenticated blocked
    unauth = client.post(
        "/api/feedback",
        data={"category": "feature_request", "title": "Need dark mode", "description": "Please add dark mode support."},
    )
    assert unauth.status_code == 401

    headers_a, _ = _register_and_login("fb_user_a")

    # Invalid category rejected
    bad_cat = client.post(
        "/api/feedback",
        headers=headers_a,
        data={"category": "invalid_cat", "title": "Valid Title", "description": "Valid detailed description here."},
    )
    assert bad_cat.status_code == 400

    # Short title rejected
    short_title = client.post(
        "/api/feedback",
        headers=headers_a,
        data={"category": "bug_report", "title": "Hi", "description": "Valid detailed description here."},
    )
    assert short_title.status_code == 400

    # Fake PNG magic bytes rejected
    bad_png = client.post(
        "/api/feedback",
        headers=headers_a,
        data={
            "category": "ui_ux",
            "title": "Fake image upload test",
            "description": "Trying to upload a text payload renamed to png.",
        },
        files={"screenshot": ("fake.png", io.BytesIO(b"not a real png file"), "image/png")},
    )
    assert bad_png.status_code == 400

    # Oversized screenshot (>5MB) rejected with 413
    oversized = b"\x89PNG\r\n\x1a\n" + (b"0" * (5 * 1024 * 1024 + 100))
    big_resp = client.post(
        "/api/feedback",
        headers=headers_a,
        data={
            "category": "performance",
            "title": "Large screenshot rejection",
            "description": "Testing the 5 MB attachment size cap on feedback.",
        },
        files={"screenshot": ("big.png", io.BytesIO(oversized), "image/png")},
    )
    assert big_resp.status_code == 413

    # Valid submission with real PNG screenshot succeeds
    ok = client.post(
        "/api/feedback",
        headers=headers_a,
        data={
            "category": "feature_request",
            "title": "Improve Multi-Viewport Responsiveness",
            "description": "Ensure zero horizontal overflow across 1920x1080 down to 360x800 viewports.",
            "page_reference": "Overview Dashboard",
        },
        files={"screenshot": ("screen.png", io.BytesIO(VALID_PNG_BYTES), "image/png")},
    )
    assert ok.status_code == 201, ok.text
    created = ok.json()
    assert created["status"] == "submitted"
    assert created["has_screenshot"] is True
    assert "internal_notes" not in created

    # Owner can fetch detail and screenshot
    detail = client.get(f"/api/feedback/{created['id']}", headers=headers_a)
    assert detail.status_code == 200
    assert "internal_notes" not in detail.json()

    shot = client.get(f"/api/feedback/{created['id']}/screenshot", headers=headers_a)
    assert shot.status_code == 200
    assert shot.content.startswith(b"\x89PNG")


def test_feedback_user_isolation_admin_rbac_and_internal_notes():
    headers_a, email_a = _register_and_login("fb_iso_a")
    headers_b, _ = _register_and_login("fb_iso_b")
    headers_admin, _ = _register_and_login("fb_admin", make_admin=True)

    # User A creates feedback
    res = client.post(
        "/api/feedback",
        headers=headers_a,
        data={
            "category": "bug_report",
            "title": "Header breadcrumb truncation",
            "description": "Long dataset names truncate tightly at 1024px width.",
            "page_reference": "Navigation & Sidebar",
        },
        files={"screenshot": ("bug.png", io.BytesIO(VALID_PNG_BYTES), "image/png")},
    )
    assert res.status_code == 201
    fid = res.json()["id"]

    # User B cannot see User A's item in list, detail, or screenshot
    list_b = client.get("/api/feedback", headers=headers_b)
    assert list_b.status_code == 200
    assert all(item["id"] != fid for item in list_b.json())

    assert client.get(f"/api/feedback/{fid}", headers=headers_b).status_code == 404
    assert client.get(f"/api/feedback/{fid}/screenshot", headers=headers_b).status_code == 404

    # Regular users blocked from admin endpoints (403)
    assert client.get("/api/feedback/admin/all", headers=headers_a).status_code == 403
    assert (
        client.patch(
            f"/api/feedback/admin/{fid}",
            headers=headers_a,
            json={"status": "planned", "internal_notes": "Should fail"},
        ).status_code
        == 403
    )

    # Admin can view all, update status, and store private internal_notes
    admin_list = client.get("/api/feedback/admin/all", headers=headers_admin)
    assert admin_list.status_code == 200
    matched = [x for x in admin_list.json() if x["id"] == fid]
    assert len(matched) == 1
    assert matched[0]["user_email"] == email_a

    upd = client.patch(
        f"/api/feedback/admin/{fid}",
        headers=headers_admin,
        json={"status": "in_progress", "internal_notes": "Assigned to UI sprint; do not expose externally."},
    )
    assert upd.status_code == 200
    assert upd.json()["status"] == "in_progress"
    assert upd.json()["internal_notes"] == "Assigned to UI sprint; do not expose externally."

    # Invalid status rejected
    bad_status = client.patch(
        f"/api/feedback/admin/{fid}",
        headers=headers_admin,
        json={"status": "not_a_status"},
    )
    assert bad_status.status_code == 400

    # User A sees updated status ("in_progress") but NEVER sees internal_notes
    user_view = client.get(f"/api/feedback/{fid}", headers=headers_a)
    assert user_view.status_code == 200
    body = user_view.json()
    assert body["status"] == "in_progress"
    assert "internal_notes" not in body
