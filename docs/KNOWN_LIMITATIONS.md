# Ready Analyst AI — Known Limitations (Version 6)

1. **Docker / PostgreSQL / Redis Runtime Verification Pending Staging Host**
   - This workstation does not have Docker Desktop, PostgreSQL 16, or Redis 7 installed locally.
   - All 19 backend tests, Alembic migrations, and frontend builds passed locally against SQLite + atomic SQL UPSERT fallback.
   - Running `docker compose up -d --build`, `alembic upgrade head` against PostgreSQL 16, and live Redis Lua rate-limit tests in a Docker-enabled staging environment is required before production go-live.

2. **Frontend Bundle Size**
   - `dist/assets/index-*.js` is `766.62 kB` minified (`203.22 kB` gzipped) because Recharts and the Manual Dashboard Editor are bundled in the main chunk. Route-based `React.lazy()` code-splitting is recommended as a future optimization.

3. **LLM Insights Optionality**
   - By design (zero-cost requirement), the platform runs deterministically with Python analytics and optional local Ollama or Gemini API enrichment. When no LLM API key or Ollama server is configured, natural-language explanations use grounded deterministic templates.

4. **SQLite Concurrency vs. PostgreSQL**
   - Local development defaults to SQLite (`sqlite:///./storage/Ready Analyst.db`), which serializes concurrent writes at the file level. Production deployments **must** use PostgreSQL 16 as configured in `docker-compose.yml`.

5. **Real-Time Client IP Behind Proxies**
   - `enforce_auth_rate_limit` reads `request.client.host`. When deployed behind a reverse proxy or load balancer, run Uvicorn with `--proxy-headers --forwarded-allow-ips=<trusted-proxy-ip>` so per-client IP rate limiting reflects real end-user IPs.
