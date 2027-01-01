# Ready Analyst AI — Free-Tier Cloud Deployment Guide

This guide deploys **Ready Analyst AI** at **₹0 / \$0 initial operating cost** using a single clean relational database architecture (SQLAlchemy + Alembic for PostgreSQL / SQLite).

---

## 1. Selected Free-Tier Architecture

| Layer | Provider | Free Tier Plan | Credit Card Required? | Key Limitations |
| --- | --- | --- | :---: | --- |
| **Frontend** | **Vercel** | Hobby Free Tier | No | 100 GB bandwidth/mo; non-commercial personal/demo use; automatic HTTPS & SPA rewrites via `frontend/vercel.json`. |
| **Backend (FastAPI)** | **Render** | Free Web Service | No | 512 MB RAM, 0.1 CPU; spins down after **15 min** of inactivity (~30–50s cold start); ephemeral local filesystem; 750 free instance-hours/mo. |
| **Relational DB** | **Neon / Supabase** *(recommended)* or SQLite | Free PostgreSQL Tier | No | Neon Free: 0.5 GB storage, auto-suspends after 5 min idle. *(SQLite on Render Free is ephemeral across redeploys/restarts; use Neon Free PostgreSQL for persistent user accounts and data!)* |

> **Important:** Free-tier quotas and policies are controlled by each provider and are not guaranteed permanent. Neither Vercel Hobby, Render Free, nor Neon Free automatically charges a card unless you explicitly upgrade.

---

## 2. Deployment Order (Step-by-Step)

### Step 1 — Set Up Free PostgreSQL (Recommended for Persistent Users & Datasets)
1. Create a free project on **https://neon.tech** (or Supabase Free Tier).
2. Copy the PostgreSQL connection string (`postgresql+psycopg2://user:pass@host/neondb?sslmode=require`).
3. *(Optional for quick ephemeral demo only)*: Leave `DATABASE_URL=sqlite:///./storage/ready_analyst.db` from `render.yaml`, noting Render's free disk resets on restart.

### Step 2 — Deploy Backend on Render Free Web Service
1. Go to **https://render.com** → **New + → Blueprint** (or **Web Service**).
2. Connect GitHub repo `https://github.com/Sagar9576/Ready_Analyst_AI` (branch `main`).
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
   - `LLM_PROVIDER=none` *(runs all deterministic analytics & AI Analyst at ₹0; optionally set `LLM_PROVIDER=gemini` + `GEMINI_API_KEY`)*
   - `FRONTEND_URL=https://<your-project>.vercel.app`
5. Verify backend health at `https://<your-render-service>.onrender.com/api/health` (`"status": "ok"`).

### Step 3 — Deploy Frontend on Vercel Hobby Free Tier
1. Go to **https://vercel.com** → **Add New Project** → Import `Sagar9576/Ready_Analyst_AI`.
2. Set **Root Directory** to `frontend` (Vite preset auto-detected; `frontend/vercel.json` handles SPA routing so page refreshes on `/app/*` never 404).
3. Add **Environment Variable**:
   - `VITE_API_BASE_URL=https://<your-render-service>.onrender.com/api`
4. Click **Deploy** and verify your live Vercel URL (`https://<your-project>.vercel.app`).

---

## 3. Troubleshooting

| Issue | Likely Cause | Fix |
| --- | --- | --- |
| First API request takes 30–50s | Render Free 15-min inactivity spin-down | Wait for wake-up; frontend automatically pre-warms `/api/health` on load. |
| Registered accounts reset after redeploy | Using default ephemeral SQLite on Render Free | Set `DATABASE_URL` in Render to a free Neon/Supabase PostgreSQL URI. |
| CORS error in browser console | `FRONTEND_URL` missing or trailing slash mismatch | Set `FRONTEND_URL=https://<your-app>.vercel.app` in Render and redeploy. |
| `404 Not Found` on page refresh (`/app/overview`) | Missing SPA rewrite | Ensure Vercel Root Directory is `frontend` so `frontend/vercel.json` is active. |
| Startup error: `Production requires a strong SECRET_KEY` | `JWT_SECRET_KEY` < 32 chars or contains `dev`/`change` | Generate a 64-char hex secret (`python -c "import secrets; print(secrets.token_hex(32))"`). |
