# Ready Analyst AI — Security Audit (`SECURITY_AUDIT.md`)

## Hardened Controls (Verified by Automated Tests)
1. **JWT Secret Enforcement (`backend/app/config.py`)**: Refuses to boot when `APP_ENV=production` if `SECRET_KEY` is missing, shorter than 32 characters, or contains placeholder text (`dev`/`change`).
2. **Authentication Rate Limiting & Token Revocation (`backend/app/security.py`, `backend/app/routers/auth.py`)**:
   - Sliding-window per-IP rate limiter (`30 req / 60s`) on `/api/auth/register` and `/api/auth/login`.
   - Every JWT carries a unique `jti`; `POST /api/auth/logout` revokes the token immediately (verified `401` on reuse).
   - Strong password policy enforced on registration & password change (min 8 chars, uppercase, lowercase, number, special symbol; PBKDF2-HMAC-SHA256 with 390,000 iterations).
3. **Bounded Streaming Uploads & Magic-Byte Content Validation (`backend/app/routers/datasets.py`, `backend/app/security.py`)**:
   - Streams uploads in 1 MB chunks up to `MAX_UPLOAD_SIZE_MB` (50 MB) before rejecting with `HTTP 413`.
   - Validates actual file signatures (`PK\x03\x04` for XLSX, `\xd0\xcf\x11\xe0` for XLS, `{`/`[` for JSON, non-binary check for CSV).
4. **CSV / Excel Formula Injection Protection**: `neutralize_formula_cell` prefixes untrusted strings starting with `=`, `+`, `-`, `@`, `\t`, `\r` with `'` in filtered CSV and Excel exports.
5. **PDF XML/HTML Escaping**: `_safe_p` escapes untrusted strings via `xml.sax.saxutils.escape` before inserting into ReportLab `Paragraph` objects.
6. **SSRF Protection (`backend/app/services/connectors.py`)**: Resolves all IPv4/IPv6 addresses via `socket.getaddrinfo`, blocks private/loopback/link-local/multicast/reserved/metadata IPs, caps responses at 10 MB, and validates every HTTP redirect hop manually.
7. **Read-Only SQL Lab with Execution Timeout (`backend/app/services/bi_engine.py`)**: Blocks all DDL/DML keywords (`DROP`, `DELETE`, `UPDATE`, `INSERT`, `ALTER`, `CREATE`, `ATTACH`, `PRAGMA`) and aborts runaway queries after 5 seconds via `sqlite3.Connection.set_progress_handler`.
8. **Strict Per-User Data Isolation**: Every dataset, analysis, dashboard, version, measure, relationship, schedule, alert, chat, and report query filters by `user_id == current_user.id`.
