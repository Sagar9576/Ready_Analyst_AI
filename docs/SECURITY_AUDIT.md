# Ready Analyst AI — Security Audit (Version 6)

## Implemented & Verified Security Controls

1. **Mandatory Production Secrets (`backend/app/config.py`, `docker-compose.yml`)**
   - `APP_ENV=production` refuses startup if `SECRET_KEY` is missing, default, or `< 32` characters.
   - `docker-compose.yml` uses `${SECRET_KEY:?...}` and `${POSTGRES_PASSWORD:?...}` with no hardcoded fallback passwords.

2. **Atomic Refresh-Token Rotation & Persistent Revocation (`backend/app/security.py`, `backend/app/routers/auth.py`)**
   - Access tokens (`15m`) + refresh tokens (`7d`) carry unique `jti` claims.
   - `POST /api/auth/refresh` atomically consumes the refresh token via primary-key `INSERT` into `revoked_tokens` (`IntegrityError` rejects concurrent replays).
   - Logout revokes active tokens persistently in DB; password changes advance `users.tokens_valid_after`, invalidating all previously issued tokens.
   - **Verified**: `test_concurrent_refresh_token_rotation_atomic` (5 concurrent threads -> 1 `200`, 4 `401`), `test_logout_revokes_jwt_token`, `test_password_change_invalidates_old_tokens_and_sqlite_connector`.

3. **Concurrency-Safe Multi-Worker Rate Limiting (`backend/app/security.py`)**
   - Primary: Redis atomic Lua script (`INCR` + `EXPIRE` in a single atomic evaluation).
   - Fallback: Atomic SQL fixed-window UPSERT (`auth_rate_limit_windows` table with `ON CONFLICT(bucket_key) DO UPDATE SET count = count + 1 RETURNING count`).
   - Fail-closed behavior: Returns `HTTP 503` if both Redis and the database are unavailable (never silently disables rate limiting).
   - **Verified**: `test_concurrent_atomic_db_rate_limiting` (10 concurrent threads vs `limit=5` -> 5 `200`, 5 `429`).

4. **Role-Based Access Control (RBAC) & Tenant Isolation**
   - Roles: `admin`, `analyst`, `viewer`.
   - Backend enforces `require_roles("admin", "analyst")` on all mutating endpoints and `user_id == current_user.id` ownership checks on every resource query.
   - **Verified**: `test_rbac_viewer_blocked_from_write_but_allowed_read`, `test_cross_user_resource_isolation`.

5. **File Upload, Export, SSRF & SQL Lab Hardening**
   - Bounded streaming upload (50 MB cap) + magic-byte validation (`test_file_content_magic_bytes_and_ssrf_blocking`).
   - CSV/Excel formula injection neutralization for `=`, `+`, `-`, `@`, and leading whitespace/control characters (`test_formula_injection_pdf_escaping_analytics_and_scheduler_alerts`).
   - XML/HTML escaping of untrusted content in ReportLab PDF paragraphs.
   - SSRF protection blocking private/loopback/link-local IPs, DNS rebinding targets, and unsafe redirects.
   - SQL Lab restricted to read-only `SELECT` statements with execution timeouts and row limits.
   - Security headers middleware: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `X-Request-ID`.

6. **Container Hardening (`docker-compose.yml`, `backend/Dockerfile`, `frontend/Dockerfile`)**
   - Non-root user (`appuser`) in backend & scheduler containers.
   - `security_opt: ["no-new-privileges:true"]` on all containers.
   - PostgreSQL and Redis have no public host port bindings.
