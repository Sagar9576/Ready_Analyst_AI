# Ready Analyst AI — MongoDB Atlas M0 Free Tier Setup Guide

This guide explains how to connect **Ready Analyst AI** to a **MongoDB Atlas M0 Free Tier** cluster (₹0 / \$0) while preserving the existing relational database (SQLite / PostgreSQL) for authentication, RBAC, datasets, dashboards, and schedules.

---

## 1. Hybrid Database Architecture

| Store | Purpose | Collections / Tables |
| --- | --- | --- |
| **SQLAlchemy (PostgreSQL / SQLite)** | Transactional relational integrity | `users`, `datasets`, `analysis_runs`, `dashboards`, `dashboard_versions`, `saved_measures`, `data_relationships`, `scheduled_jobs`, `revoked_tokens`, `auth_rate_limit_windows`, `feedback_items` |
| **MongoDB Atlas (M0 Free Tier)** | Flexible document history & audit trails | `ai_conversations` (90-day TTL), `feedback_records`, `agent_execution_history` (180-day TTL), `activity_logs` (90-day TTL) |

> **Graceful Degradation:** If `MONGODB_URI` is unset or Atlas is temporarily unreachable, the backend logs a sanitized warning (without credentials) and continues operating normally on the relational database.

---

## 2. Create a MongoDB Atlas M0 Free Tier Cluster

1. Visit **https://www.mongodb.com/atlas** and sign up / log in (no credit card required for M0 Free Tier).
2. Click **Create** → choose **M0 (Free)** shared cluster.
3. Select a cloud provider & region closest to your Render backend (e.g., **AWS Singapore `ap-southeast-1`** or **AWS US-East `us-east-1`**).
4. Name the cluster (e.g., `ReadyAnalystAI`) and click **Create Deployment**.
5. Under **Database Access**, create a dedicated database user with **Read and write to any database** (avoid using personal passwords; generate a strong alphanumeric password without special URI-breaking characters, or URL-encode it).
6. Under **Network Access**, add your backend egress IPs. For Render Free Web Services (which use dynamic outbound IPs), allow `0.0.0.0/0` **only** in combination with a strong database user password and TLS (`mongodb+srv://`).
7. Click **Connect → Drivers → Python (3.11+)** and copy your `mongodb+srv://` connection string.

---

## 3. Configure Backend Environment Variables

Set these variables in `backend/.env` (local dev) or your **Render Dashboard → Environment**:

```env
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority&appName=ReadyAnalystAI
MONGODB_DATABASE=ready_analyst_ai
```

> **Security Rule:** Never place `MONGODB_URI` in `frontend/` or any `VITE_*` variable. All MongoDB access stays strictly server-side in `backend/app/services/mongo_service.py`.

---

## 4. Automatic Indexes & Retention Policies

On FastAPI startup (`lifespan`), `mongo_service.connect()` automatically pings Atlas and creates:
- `ai_conversations`: `(user_id, analysis_id, created_at)` + **90-day TTL**
- `feedback_records`: `(user_id, created_at)`, `(status, created_at)`, unique `feedback_id`
- `agent_execution_history`: `(user_id, analysis_id, created_at)` + **180-day TTL**
- `activity_logs`: `(user_id, event_type, created_at)` + **90-day TTL**

---

## 5. Verify Connection Without Exposing Credentials

Call `GET /api/health` or `GET /api/ready` on your backend:

```json
{
  "status": "ok",
  "mongodb": {
    "configured": true,
    "connected": true,
    "database": "ready_analyst_ai",
    "latency_ms": 42.1
  }
}
```

And query your authenticated, user-isolated activity stream via `GET /api/activity?limit=25` with a Bearer JWT token.

---

## 6. M0 Free Tier Limitations (Subject to Change by MongoDB)
- **Storage:** 512 MB max (TTL indexes above prevent unbounded log growth).
- **Connections:** Up to 500 concurrent connections (`maxPoolSize=20` keeps usage well below cap).
- **Backups:** Automated point-in-time cloud backups are not included on M0.
- **No Auto-Billing:** M0 Free Tier does not automatically charge or upgrade without explicit user action.
