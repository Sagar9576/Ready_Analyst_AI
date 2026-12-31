# Ready Analyst AI — Production Deployment Guide (Version 6)

## Architecture Overview

The production stack consists of 5 containerized services orchestrated by `docker-compose.yml`:

| Service | Image / Entrypoint | Purpose | Exposed Port |
| --- | --- | --- | --- |
| `postgres` | `postgres:16-alpine` | Primary relational database (`ready_analyst`) | Internal only (`5432`) |
| `redis` | `redis:7-alpine` | Atomic Lua rate limiting & shared coordination | Internal only (`6379`) |
| `backend` | `backend/Dockerfile` (`uvicorn`) | FastAPI REST API (`ENABLE_IN_PROCESS_SCHEDULER=false`) | Internal only (`8000`) |
| `scheduler` | `backend/Dockerfile` (`python -m app.scheduler_worker`) | Dedicated distributed job scheduler with DB heartbeats | None |
| `frontend` | `frontend/Dockerfile` (`nginx:1.27-alpine`) | React SPA + `/api/` reverse proxy to `backend:8000` | Host `${FRONTEND_PORT:-8080}:80` |

---

## 1. Required Environment Variables

Create a `.env` file alongside `docker-compose.yml` (never commit `.env` to git):

```env
POSTGRES_USER=ready_analyst
POSTGRES_PASSWORD=<strong-32-char-password>
POSTGRES_DB=ready_analyst
SECRET_KEY=<strong-64-char-random-hex-secret>
CORS_ORIGINS=https://analytics.yourdomain.com
FRONTEND_PORT=8080
```

Generate a cryptographically secure `SECRET_KEY`:
```bash
python -c "import secrets; print(secrets.token_hex(32))"
```

---

## 2. Database Migrations (Alembic)

Before starting or upgrading application traffic, run Alembic migrations:

```bash
docker compose run --rm backend alembic upgrade head
```

For local development (Windows PowerShell):
```powershell
cd backend
$env:PYTHONPATH="."
.\.venv\Scripts\alembic.exe upgrade head
```

---

## 3. Production Startup & Staging Verification

```bash
# 1. Validate compose file
docker compose config

# 2. Build and start stack
docker compose up -d --build

# 3. Apply schema migrations
docker compose run --rm backend alembic upgrade head

# 4. Verify liveness & readiness probes
curl -f http://localhost:8080/api/live
curl -f http://localhost:8080/api/ready
```

`/api/ready` verifies live PostgreSQL connectivity, Redis status, and a recent `scheduler_heartbeats` record from the standalone `scheduler` container.

---

## 4. HTTPS & Reverse Proxy Guidance

In production, place a TLS-terminating reverse proxy (Nginx, Caddy, Cloudflare Tunnel, or AWS ALB) in front of the `frontend` container (`127.0.0.1:8080`):

- Enforce HTTPS with HSTS (`Strict-Transport-Security: max-age=31536000; includeSubDomains`).
- Set `X-Forwarded-For` and `X-Forwarded-Proto` headers so rate limiting sees real client IPs.
- Restrict `CORS_ORIGINS` strictly to your HTTPS domain.

---

## 5. Backup & Restore Strategy

**PostgreSQL Daily Backup:**
```bash
docker compose exec -T postgres pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB" | gzip > backup_$(date +%F).sql.gz
```

**Restore:**
```bash
gunzip -c backup_YYYY-MM-DD.sql.gz | docker compose exec -T postgres psql -U "$POSTGRES_USER" "$POSTGRES_DB"
```

Back up the `appstorage` Docker volume alongside PostgreSQL to preserve uploaded raw and cleaned datasets.
