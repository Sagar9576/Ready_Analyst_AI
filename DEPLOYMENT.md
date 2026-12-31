# Ready Analyst AI — Free-Tier Cloud Deployment Guide

This guide deploys **Ready Analyst AI** at **₹0 / \$0 initial operating cost** using free-tier cloud services, without requiring paid plans or auto-billing.

---

## 1. Selected Free-Tier Architecture

| Layer | Provider | Free Tier Plan | Credit Card Required? | Key Limitations |
| --- | --- | --- | :---: | --- |
| **Frontend** | **Vercel** | Hobby Free Tier | No | 100 GB bandwidth/mo; non-commercial personal/demo use; automatic HTTPS & SPA rewrites via `frontend/vercel.json`. |
| **Backend (FastAPI)** | **Render** | Free Web Service | No | 512 MB RAM, 0.1 CPU; spins down after **15 min** of inactivity (~30–50s cold start); ephemeral local filesystem; 750 free instance-hours/mo. |
| **Document DB** | **MongoDB Atlas** | M0 Free Tier | No | 512 MB storage, shared RAM/vCPU, max 500 connections, no automated backups. |
| **Relational DB** | **Neon / Supabase** *(recommended)* or SQLite | Free PostgreSQL Tier | No | Neon Free: 0.5 GB storage, auto-suspends after 5 min idle. *(SQLite on Render Free is ephemeral across redeploys/restarts; use Neon Free PostgreSQL for persistent user accounts!)* |

> **Important:** Free-tier quotas and policies are controlled by each provider and are not guaranteed permanent. Neither Vercel Hobby, Render Free, MongoDB Atlas M0, nor Neon Free automatically charges a card unless you explicitly upgrade.

---

## 2. Deployment Order (Step-by-Step)

### Step 1 — Set Up MongoDB Atlas M0
Follow [MONGODB_SETUP.md](MONGODB_SETUP.md) to create your free M0 cluster and obtain `MONGODB_URI`.

### Step 2 — Set Up Free PostgreSQL (Recommended for Persistent Users & Datasets)
1. Create a free project on **https://neon.tech** (or Supabase Free Tier).
2. Copy the PostgreSQL connection string (`postgresql+psycopg2://user:pass@host/neondb?sslmode=require`).
3. *(Optional for quick ephemeral demo only)*: Leave `DATABASE_URL=sqlite:///./storage/ready_analyst.db` from `render.yaml`, noting Render's free disk resets on restart.

### Step 3 — Deploy Backend on Render Free Web Service
1. Go to **https://render.com** → **New + → Blueprint** (or **Web Service**).
2. Connect GitHub repo `https://github.com/Sagar9576/Ready_Analyst_AI` (select your target branch).
3. Render automatically reads [render.yaml](render.yaml):
   - **Root Directory:** `backend`
   - **Build Command:** `pip install --upgrade pip && pip install -r requirements.txt`
   - **Start Command:** `alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port $PORT`
   - **Health Check Path:** `/api/health`
4. Set these **Environment Variables** in Render Dashboard:
   - `ENVIRONMENT=production`
   - `APP_ENV=production`
   - `JWT_SECRET_KEY=<generate-64-char-random-hex>`
   - `DATABASE_URL=<your-neon-postgres-url>` *(or SQLite fallback)*
   - `MONGODB_URI=<your-atlas-srv-uri>`
   - `MONGODB_DATABASE=ready_analyst_ai`
   - `LLM_PROVIDER=none` *(runs all deterministic analytics & AI Analyst at ₹0; optionally set `LLM_PROVIDER=gemini` + `GEMINI_API_KEY`)*
   - `FRONTEND_URL=https://<your-project>.vercel.app` *(update right after Step 4)*
5. Verify backend health by opening `https://<your-render-service>.onrender.com/api/health`. Confirm `"status": "ok"` and `"mongodb": { "connected": true }`.

### Step 4 — Deploy Frontend on Vercel Hobby Free Tier
1. Go to **https://vercel.com** → **Add New Project** → Import `Sagar9576/Ready_Analyst_AI`.
2. Set **Root Directory** to `frontend` (Vite preset auto-detected; `frontend/vercel.json` handles SPA routing so page refreshes on `/app/*` never 404).
3. Add **Environment Variable**:
   - `VITE_API_BASE_URL=https://<your-render-service>.onrender.com/api`
4. Click **Deploy** and copy your live Vercel URL (`https://<your-project>.vercel.app`).

### Step 5 — Connect CORS & Verify End-to-End
1. In Render Dashboard, set `FRONTEND_URL=https://<your-project>.vercel.app` and redeploy.
2. Open your Vercel URL and verify:
   - Landing page renders and interactive controls work.
   - Registration (`/register`) and Login (`/login`) succeed.
   - Upload a CSV/XLSX dataset and confirm the 4-agent pipeline completes.
   - Ask a question in **AI Analyst** and confirm `GET /api/activity` logs it to MongoDB.
   - Submit an item in **Feedback Centre** (`/app/feedback`) and export PDF / Excel reports.

---

## 3. Troubleshooting

| Issue | Likely Cause | Fix |
| --- | --- | --- |
| First API request takes 30–50s | Render Free 15-min inactivity spin-down | Wait for wake-up; normal on Render Free Tier. |
| CORS error in browser console | `FRONTEND_URL` missing or has trailing slash mismatch | Set `FRONTEND_URL=https://<your-app>.vercel.app` in Render and redeploy. |
| `404 Not Found` on page refresh (`/app/overview`) | Missing SPA rewrite | Ensure Vercel Root Directory is `frontend` so `frontend/vercel.json` is active. |
| `mongodb.connected: false` in `/api/health` | Atlas Network Access or wrong URI password | Verify `0.0.0.0/0` in Atlas Network Access and URL-encode special characters in password. |
| Startup error: `Production requires a strong SECRET_KEY` | `JWT_SECRET_KEY` < 32 chars or contains `dev`/`change` | Generate a 64-char hex secret (`python -c "import secrets; print(secrets.token_hex(32))"`). |

---

## 4. Potential Future Upgrade Costs (Only If Traffic Outgrows Free Tiers)
- **Render Starter Web Service:** ~\$7/month (eliminates 15-min spin-down + adds optional persistent disk).
- **MongoDB Atlas M2 / Flex:** Pay-as-you-go / ~\$9/month when exceeding 512 MB.
- **Vercel Pro:** \$20/seat/month (required only if used for commercial team deployments).
