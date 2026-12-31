# Ready Analyst AI — Automated Test Results (`TEST_RESULTS.md`)

**Execution Date:** 2026-12-31

## 1. Backend Test Suite (`pytest -v -s -p no:cacheprovider`)
**Result:** **16 PASSED, 0 FAILED, 0 SKIPPED** (`106.21s`)

| Test Case | Module | Status |
|---|---|---|
| `test_all_8_domains_and_requirement_driven_dashboards` | `tests/test_enterprise_domains.py` | **PASS** |
| `test_advanced_analytics_automation_and_empty_dataset_rejection` | `tests/test_enterprise_domains.py` | **PASS** |
| `test_logout_revokes_jwt_token` | `tests/test_enterprise_hardening.py` | **PASS** |
| `test_password_change_invalidates_old_tokens_and_sqlite_connector` | `tests/test_enterprise_hardening.py` | **PASS** |
| `test_file_content_magic_bytes_and_ssrf_blocking` | `tests/test_enterprise_hardening.py` | **PASS** |
| `test_formula_injection_pdf_escaping_analytics_and_scheduler_alerts` | `tests/test_enterprise_hardening.py` | **PASS** |
| `test_multi_table_joins_cardinality_and_row_multiplication_guard` | `tests/test_enterprise_hardening.py` | **PASS** |
| `test_noisy_1785_csv_full_audit_against_independent_pandas` | `tests/test_noisy_csv_audit.py` | **PASS** |
| `test_health` | `tests/test_pipeline.py` | **PASS** |
| `test_unauthenticated_access_blocked` | `tests/test_pipeline.py` | **PASS** |
| `test_security_rejects_invalid_file_type` | `tests/test_pipeline.py` | **PASS** |
| `test_full_7_agent_pipeline_and_user_isolation` | `tests/test_pipeline.py` | **PASS** |
| `test_security_headers_and_readiness_probe` | `tests/test_production_readiness.py` | **PASS** |
| `test_refresh_token_rotation_and_replay_protection` | `tests/test_production_readiness.py` | **PASS** |
| `test_rbac_viewer_blocked_from_write_but_allowed_read` | `tests/test_production_readiness.py` | **PASS** |
| `test_concurrent_logins_and_10000_row_performance` *(10,000 rows in `5.67s`)* | `tests/test_production_readiness.py` | **PASS** |

## 2. Frontend TypeScript & Production Build (`tsc && vite build`)
**Result:** **PASSED (0 TypeScript errors, 2,010 modules transformed, `dist/` built cleanly in 7.11s)**
