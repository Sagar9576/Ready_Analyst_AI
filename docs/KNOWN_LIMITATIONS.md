# Ready Analyst AI — Known Limitations (`KNOWN_LIMITATIONS.md`)

1. **In-Memory Auth Rate Limiter & Token Blocklist**: Currently stored in Python process memory (`REVOKED_JTIS`, `_AUTH_ATTEMPTS`). For multi-worker horizontal production deployments, move both to Redis (included in `docker-compose.yml`).
2. **External Background Cron Daemon**: `POST /api/automation/run-due` recovers and executes missed/due schedules persistently from the database; in production, trigger it via a system cron / Celery Beat / APScheduler worker every minute.
3. **Multi-Table Relationships**: Table schema discovery, Fact/Dimension classification, and dtype-validated relationship management are implemented; automatic cross-table JOIN SQL generation across multiple datasets is not yet wired into the visual chart builder.
4. **Frontend Bundle Chunk Size**: Vite outputs a single ~764 KB JS bundle (203 KB gzip) due to Recharts; route-level `React.lazy()` code-splitting is recommended for further initial load optimization.
5. **External Database Connectors**: CSV, XLSX, XLS (`xlrd`), JSON, SSRF-hardened REST JSON API (`POST /api/datasets/import-url`), and read-only SQLite table extraction are implemented. Live external MySQL/PostgreSQL/Google Sheets OAuth credential connectors are not yet exposed in the UI.
