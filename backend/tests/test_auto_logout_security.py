"""Backend security tests for HttpOnly session cookies, refresh revocation, and no-store headers."""

import uuid
from fastapi.testclient import TestClient

from app.main import app
from app.security import ACCESS_COOKIE_NAME, REFRESH_COOKIE_NAME


def test_httponly_session_cookies_no_store_headers_and_full_logout_revocation():
    client = TestClient(app)
    email = f"autologout_{uuid.uuid4().hex[:8]}@example.com"
    password = "AutoLogout@Pass1"

    # 1. Register sets HttpOnly session cookies (no Max-Age/Expires -> cleared on browser close)
    reg = client.post("/api/auth/register", json={"email": email, "full_name": "Session User", "password": password})
    assert reg.status_code == 201, reg.text
    set_cookie_headers = reg.headers.get_list("set-cookie")
    joined_cookies = "\n".join(set_cookie_headers)
    assert ACCESS_COOKIE_NAME in joined_cookies
    assert REFRESH_COOKIE_NAME in joined_cookies
    assert "httponly" in joined_cookies.lower()
    # Session cookies must NOT persist with Max-Age across browser restart
    for header in set_cookie_headers:
        if ACCESS_COOKIE_NAME in header or REFRESH_COOKIE_NAME in header:
            assert "max-age=" not in header.lower(), f"Expected session-only cookie without Max-Age: {header}"

    # Protected API responses must disable caching
    assert "no-store" in (reg.headers.get("cache-control") or "").lower()

    # 2. Cookie-only authentication works without Authorization header
    me_cookie = client.get("/api/auth/me")
    assert me_cookie.status_code == 200
    assert me_cookie.json()["email"] == email
    assert "no-store" in (me_cookie.headers.get("cache-control") or "").lower()

    # Capture tokens to verify server-side revocation after logout
    access_tok = reg.json()["access_token"]
    refresh_tok = reg.json()["refresh_token"]

    # 3. Logout revokes BOTH access token AND refresh token and clears cookies
    out = client.post("/api/auth/logout")
    assert out.status_code == 200

    # 4. Protected API access after logout fails with 401 (both cookie and Bearer header)
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {access_tok}"}).status_code == 401
    assert client.get("/api/analyses", headers={"Authorization": f"Bearer {access_tok}"}).status_code == 401

    # 5. Refresh token is also permanently revoked after logout -> 401
    ref_after = client.post("/api/auth/refresh", json={"refresh_token": refresh_tok})
    assert ref_after.status_code == 401

    # 6. Fresh login still works cleanly with the same credentials
    login_again = client.post("/api/auth/login", json={"email": email, "password": password})
    assert login_again.status_code == 200
    assert client.get("/api/auth/me").status_code == 200
