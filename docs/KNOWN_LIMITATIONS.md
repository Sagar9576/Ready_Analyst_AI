# Ready Analyst AI — Known Limitations (`KNOWN_LIMITATIONS.md`)

**Updated:** 2026-12-31 (Reflects verified implementation — stale items removed)

1. **External Database & Cloud SaaS Connectors**: CSV, XLSX, XLS (`xlrd`), JSON, SSRF-hardened streaming REST JSON API (`POST /api/datasets/import-url`), and authenticated SQLite file upload (`POST /api/datasets/import-sqlite`) are implemented and tested. Live external MySQL/PostgreSQL/Google Sheets OAuth credential connectors are not yet exposed in the UI.
2. **Large-Scale Benchmarking (>100K Rows)**: End-to-end tests verified 1,785 rows × 100 columns and **10,000 rows × 5 columns (`5.67s`)**. Datasets exceeding 100,000 rows have not yet been formally load-tested and should be benchmarked on target PostgreSQL production hardware.
3. **Frontend Bundle Code-Splitting**: Vite builds cleanly (`0` errors) into a single `766.62 kB` JS bundle (`203.22 kB` gzip) due to Recharts; route-level `React.lazy()` code-splitting is recommended for further initial load reduction.
4. **Live Redis & PostgreSQL Integration**: The Redis Lua rate limiter (`redis==5.2.1`) and PostgreSQL connection pooling are implemented in code and configured in `docker-compose.yml`; local CI tests ran against SQLite with automatic DB rate-limit fallback (`AuthRateLimitEvent`) because no local Redis/PostgreSQL daemon was running on the test host.
5. **Frontend Component Unit Tests**: Frontend TypeScript type-checking (`tsc`) and production Vite bundling (`vite build`) pass with 0 errors; dedicated Vitest/Playwright UI unit suites are recommended before enterprise GA.
