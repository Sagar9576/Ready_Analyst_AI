# Ready Analyst AI — Test Results (Version 6)

> Every result below reflects **actual command execution** on this workstation (Windows 11, Python 3.11.6, Node.js / Vite 6.4.6). Tests that could not be executed due to missing local services (Docker Engine, PostgreSQL server, Redis server) are explicitly listed under **Not Run**.

---

## 1. Summary Matrix

| Category | Passed | Failed | Skipped | Not Run | Notes |
| --- | :---: | :---: | :---: | :---: | --- |
| Backend Pytest Suite (`backend/tests/`) | **19** | 0 | 0 | 0 | Executed with `pytest -v -s -p no:cacheprovider` |
| Alembic Migration (Fresh DB & Existing DB) | **2** | 0 | 0 | 0 | `alembic upgrade head` -> `0001_initial_schema (head)` |
| Frontend TypeScript + Vite Production Build | **1** | 0 | 0 | 0 | `tsc && vite build` (`2,010 modules`, `0` errors) |
| Docker Compose YAML Structural Validation | **1** | 0 | 0 | 0 | Validated 5 services (`postgres`, `redis`, `backend`, `scheduler`, `frontend`) |
| Docker Container Startup & Live Compose Test | 0 | 0 | 0 | **1** | `docker` CLI / Docker Desktop not installed on host |
| Live PostgreSQL Integration Test | 0 | 0 | 0 | **1** | No PostgreSQL daemon running on host |
| Live Redis Integration Test | 0 | 0 | 0 | **1** | No Redis daemon running on host (DB atomic fallback tested) |

---

## 2. Backend Pytest Suite (19 / 19 Passed)

| Test File | Test Function | Status | Verified Behavior |
| --- | --- | :---: | --- |
| `tests/test_enterprise_domains.py` | `test_all_8_domains_and_requirement_driven_dashboards` | **PASS** | 8 industry domains + requirement-driven KPI/chart generation |
| `tests/test_enterprise_domains.py` | `test_advanced_analytics_automation_and_empty_dataset_rejection` | **PASS** | Regression, clustering, forecasting, automation schedules, empty file rejection |
| `tests/test_enterprise_hardening.py` | `test_logout_revokes_jwt_token` | **PASS** | Persistent DB JWT revocation across logout |
| `tests/test_enterprise_hardening.py` | `test_password_change_invalidates_old_tokens_and_sqlite_connector` | **PASS** | Password change invalidates prior tokens (`tokens_valid_after`), SQLite connector |
| `tests/test_enterprise_hardening.py` | `test_file_content_magic_bytes_and_ssrf_blocking` | **PASS** | Magic-byte file validation + DNS/redirect SSRF blocking |
| `tests/test_enterprise_hardening.py` | `test_formula_injection_pdf_escaping_analytics_and_scheduler_alerts` | **PASS** | CSV/Excel formula neutralization, PDF escaping, scheduler lease & alerts |
| `tests/test_enterprise_hardening.py` | `test_multi_table_joins_cardinality_and_row_multiplication_guard` | **PASS** | 1:1, 1:N, N:M join cardinality validation & row explosion guard |
| `tests/test_noisy_csv_audit.py` | `test_noisy_1785_csv_full_audit_against_independent_pandas` | **PASS** | 1,785-row 100-col noisy CSV reconciled against independent Pandas calculations |
| `tests/test_pipeline.py` | `test_health` | **PASS** | `GET /api/health` returns 200 |
| `tests/test_pipeline.py` | `test_unauthenticated_access_blocked` | **PASS** | Protected endpoints reject missing/invalid JWT with 401 |
| `tests/test_pipeline.py` | `test_security_rejects_invalid_file_type` | **PASS** | Unsupported file extensions rejected with 400 |
| `tests/test_pipeline.py` | `test_full_7_agent_pipeline_and_user_isolation` | **PASS** | End-to-end 4-consolidated/7-stage pipeline, PDF/Excel export, user isolation |
| `tests/test_production_readiness.py` | `test_security_headers_and_readiness_probe` | **PASS** | `GET /api/live`, `GET /api/ready` with real DB scheduler heartbeat, security headers |
| `tests/test_production_readiness.py` | `test_concurrent_refresh_token_rotation_atomic` | **PASS** | 5 concurrent refresh requests -> strictly 1 `200`, 4 `401` (atomic PK insert) |
| `tests/test_production_readiness.py` | `test_concurrent_atomic_db_rate_limiting` | **PASS** | 10 concurrent threads against `limit=5` -> strictly 5 allowed, 5 `429` |
| `tests/test_production_readiness.py` | `test_cross_user_resource_isolation` | **PASS** | Cross-user dataset, analysis, schedule run, schedule delete all return `404` |
| `tests/test_production_readiness.py` | `test_refresh_token_rotation_and_replay_protection` | **PASS** | Sequential rotation + replay rejection |
| `tests/test_production_readiness.py` | `test_rbac_viewer_blocked_from_write_but_allowed_read` | **PASS** | `viewer` allowed `GET /api/datasets` (`200`), blocked on upload (`403`) |
| `tests/test_production_readiness.py` | `test_concurrent_logins_and_10000_row_performance` | **PASS** | 5 concurrent logins + 10,000-row CSV upload & full pipeline in `5.77s` |

---

## 3. Alembic Migration Verification

- **Fresh SQLite database**: `alembic upgrade head` -> `0001_initial_schema (head)` — **PASS**
- **Existing SQLite database**: `alembic upgrade head` -> `0001_initial_schema (head)` (non-destructive, preserves existing records) — **PASS**

---

## 4. Frontend Build Verification

```text
> Ready Analyst-frontend@1.0.0 build
> tsc && vite build
✓ 2010 modules transformed.
dist/index.html                   0.74 kB │ gzip:   0.42 kB
dist/assets/index-Cw4l7bLF.css   27.82 kB │ gzip:   5.56 kB
dist/assets/index-BnvEF9JK.js   766.62 kB │ gzip: 203.22 kB
✓ built in 10.74s
```

---

## 5. Not Run on This Workstation

1. **Docker Compose Container Startup (`docker compose up -d`)**: `docker` is not installed on this Windows host. Must be executed in CI/CD or a Docker-enabled staging server before production cutover.
2. **PostgreSQL 16 Live Integration**: SQL UPSERT (`INSERT ... ON CONFLICT`) and Alembic schema DDL are PostgreSQL-compatible, but live PostgreSQL execution was not run on this host.
3. **Redis 7 Live Lua Rate Limiting**: Lua script (`INCR` + `EXPIRE`) is implemented in `backend/app/security.py`, but live Redis execution was not run on this host (tested fallback path to atomic SQL UPSERT).
