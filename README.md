# Ready Analyst AI

> **From Raw Data to Real Intelligence**

![Python](https://img.shields.io/badge/Python-3.11+-314C3C?style=flat&logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.115-174B3A?style=flat&logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React-18-2E8060?style=flat&logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-4D8B72?style=flat&logo=typescript&logoColor=white)
![LangGraph](https://img.shields.io/badge/Orchestration-LangGraph-252923?style=flat)
![Tests](https://img.shields.io/badge/Backend%20Tests-19%2F19%20Passing-26845A?style=flat)

**Ready Analyst AI** is an autonomous, multi-agent data analytics and Business Intelligence (BI) platform designed with a **Modern Editorial Intelligence** visual identity (DM Serif Display, Manrope & Inter typography; color contrast programmatically audited with 17/19 foreground/background pairs meeting WCAG 2.2 AA normal-text `≥ 4.5:1` — see [docs/TEST_RESULTS.md](docs/TEST_RESULTS.md) for the exact audit table and 2 borderline pairs). Upload any **CSV, XLSX, XLS, or JSON** dataset (or connect SQLite / REST JSON sources) and the platform automatically understands the schema, cleans and reconciles data non-destructively, runs statistical analysis, generates interactive domain-aware dashboards, answers natural-language questions backed by deterministic Python calculations, and exports validated PDF and Excel reports.

---

## Application Screenshots

Screenshots below were captured directly from the running application using sample demonstration data:
- `landing-page.png`: genuine **`1440 × 900`** capture.
- `overview-dashboard.png`, `dataset-upload.png`, `ai-analyst.png`: **`1024 × 640`** (captured from a `1440 × 900` desktop viewport and downscaled by the screenshot runner).
- `ai-analysis.png`, `dashboard-studio.png`, `bi-mis-studio.png`: **`1024 × 858`** (captured from a `1440 × 900` desktop viewport and downscaled by the screenshot runner).

### 1. Public Cinematic Landing Page
Warm stone, ivory, forest green, and charcoal editorial storytelling with GSAP ScrollTrigger choreography, an animated Canvas Data-Intelligence Centerpiece, 6-domain interactive preview, and live Ready Dash Builder controls.

![Ready Analyst AI Landing Page](docs/screenshots/landing-page.png)

### 2. Executive Overview Dashboard
Compact KPI summary cards, domain detection, executive narrative, prioritized recommendations, and tabbed access to Visualizations, Data Quality Audits, and Data Explorer.

![Overview Dashboard](docs/screenshots/overview-dashboard.png)

### 3. Dataset Upload & Ingestion
Drag-and-drop bounded streaming upload with magic-byte validation for CSV, XLSX, XLS, and JSON files, preserving original raw files untouched.

![Dataset Upload](docs/screenshots/dataset-upload.png)

### 4. 4-Agent Autonomous Pipeline Monitor
Real-time telemetry across the 4 cost-optimized LangGraph agents covering all 7 analytical stages, including actual status, execution duration, output summaries, decision reasoning, and failed-run resume support.

![AI Analysis Pipeline](docs/screenshots/ai-analysis.png)

### 5. AI Analyst Assistant (Non-Overlapping Side-by-Side)
Natural-language Q&A panel docked cleanly beside the desktop workspace (slide-over on tablet, full-screen on mobile) with inline Recharts evidence, expandable methodology notes, and retry support.

![AI Analyst Assistant](docs/screenshots/ai-analyst.png)

### 6. Ready Dash Studio — Visual Dashboard Builder
Auto-generated domain dashboards with a 3-pane Manual Dashboard Editor, drag-and-drop widgets, cross-filtering slicers, drill-down, DAX-style Formula Studio, Data Modelling, and saved dashboard versions.

![Ready Dash Studio](docs/screenshots/dashboard-studio.png)

### 7. BI & MIS Studio
MIS & KPI Incentive Tracker, Excel-style Pivot Table Builder, read-only SQL Query Lab (with timeouts and row caps), multi-table cardinality-validated JOINs, forecasting, and recurring scheduled jobs.

![BI and MIS Studio](docs/screenshots/bi-mis-studio.png)

---

## Key Features

### Implemented & Verified
- **Multi-Format Ingestion**: CSV, XLSX, XLS (`xlrd`), JSON, plus authenticated SQLite and SSRF-guarded REST JSON connectors.
- **Non-Destructive Data Cleaning & Audit**: Separately tracks original nulls, invalid entries, imputed cells, remaining nulls, duplicates removed, and IQR outliers while preserving the raw upload.
- **Deterministic EDA & Statistical Analysis**: Descriptive statistics, quartiles, Pearson & Spearman correlations, ANOVA, Welch's t-tests, chi-square tests, regression diagnostics, clustering, and forecasting in Python.
- **Ready Dash Studio & Manual Dashboard Editor**: Dynamic domain-matched dashboards with edit/preview modes, slicers, drill-down, Formula Studio, and versioned persistence.
- **BI & MIS Studio**: Pivot tables, read-only SQL Lab, cardinality-checked multi-table JOINs, and persistent recurring scheduler (`daily`, `weekly`, `monthly`) with lease heartbeats and dead-letter retry limits.
- **AI Analyst Assistant**: Grounded conversational analytics using deterministic dataset aggregations (works at \$0 without paid LLM APIs; optional local Ollama or Google Gemini enrichment).
- **Validated PDF & Excel Exports**: 10-section ReportLab PDF briefs and OpenPyXL Excel workbooks with CSV/Excel formula-injection neutralization, XML escaping, and independent raw-vs-cleaned reconciliation checks.
- **Enterprise Security & Tenant Isolation**: JWT access + atomic one-time-use refresh-token rotation, persistent DB token revocation, RBAC (`admin`, `analyst`, `viewer`), Redis Lua + atomic SQL UPSERT rate limiting, and strict per-user data isolation.
- **Global SPA Navigation**: React Router DOM v7 (`react-router-dom@^7.18.8`) routes with preserved Browser Back/Forward history, protected-route redirect restoration, and `Ctrl+K` / `Cmd+K` Command Palette.

---

## AI Agent Architecture

Ready Analyst AI executes the complete 7-stage analytics lifecycle across **4 cost-optimized consolidated LangGraph agents** to minimize latency and compute overhead while preserving full stage-level audit logs:

```mermaid
flowchart LR
    U[Raw Dataset Upload] --> A1["Agent 1: DataPrepAgent\n(Understanding + Cleaning)"]
    A1 --> A2["Agent 2: AnalyticsStatsAgent\n(Transform + EDA + Stats)"]
    A2 --> A3["Agent 3: VisualizationAgent\n(Domain Charts + KPIs)"]
    A3 --> A4["Agent 4: InsightReportingAgent\n(Narrative + PDF/Excel)"]
    A4 --> D[Ready Dash & AI Analyst]
```

1. **DataPrepAgent** (Stages 1 & 2 — Data Understanding & Data Cleaning): Profiles schema, detects domain, deduplicates records, imputes missing values, flags outliers, and calculates the documented Data Quality Score.
2. **AnalyticsStatsAgent** (Stages 3, 4 & 5 — Transformation, EDA & Statistical Analysis): Standardizes dates, engineers features, computes distributions/trends, and runs statistical tests with effect sizes.
3. **VisualizationAgent** (Stage 6 — Visualization): Selects meaningful business charts (area, bar, histogram, donut, scatter, quartile summary, correlation heatmap) with explicit record counts.
4. **InsightReportingAgent** (Stage 7 — Insight Reporting): Generates grounded executive summaries, risks, opportunities, prioritized recommendations, and validated PDF/Excel exports.

---

## System Architecture

```mermaid
flowchart TD
    Browser["React 18 + TypeScript + Vite\n(React Router DOM v7 · Recharts · GSAP)"] -->|/api proxy| API["FastAPI Backend\n(JWT · RBAC · Rate Limiter)"]
    API --> LG["LangGraph 4-Agent Pipeline\n(Pandas · NumPy · SciPy · Statsmodels)"]
    API --> DB[(PostgreSQL 16 / SQLite\nSQLAlchemy + Alembic)]
    API --> Redis[(Redis 7\nAtomic Lua Rate Limit)]
    Sched["Standalone Scheduler Worker\n(python -m app.scheduler_worker)"] --> DB
    API --> Files["Isolated Tenant Storage\n(Original + Cleaned Files)"]
```

---

## Technology Stack

Verified directly against `frontend/package.json` and `backend/requirements.txt`:

- **Frontend**: React 18, TypeScript 5.7, Vite 6, Tailwind CSS 3.4, React Router DOM v7 (`^7.18.8`), Recharts, GSAP (`ScrollTrigger`), Lucide React, Vitest + React Testing Library.
- **Backend**: Python 3.11+, FastAPI, Uvicorn, SQLAlchemy 2, Alembic, Pydantic v2.
- **Data & AI**: Pandas, NumPy, SciPy, Scikit-learn, Statsmodels, LangGraph, OpenPyXL, `xlrd`, ReportLab, optional Google Gemini (`google-genai`) / local Ollama.
- **Infrastructure**: PostgreSQL 16, Redis 7, Nginx (reverse proxy + SPA serving), Docker Compose.

---

## Installation & Local Setup

### Prerequisites
- Python 3.11+
- Node.js 18+ and npm
- (Optional) Docker & Docker Compose for containerized production deployment

### 1. Clone the Repository
```bash
git clone https://github.com/Sagar9576/Ready_Analyst_AI.git
cd Ready_Analyst_AI
```

### 2. Configure Environment Variables
```bash
cp .env.example backend/.env
```
| Variable | Required | Description |
| --- | :---: | --- |
| `SECRET_KEY` | Production | 32+ char cryptographic secret for JWT signing |
| `DATABASE_URL` | Yes | SQLite path (local dev) or PostgreSQL URL (production) |
| `REDIS_URL` | Optional | Enables atomic Redis Lua rate limiting (falls back to atomic SQL UPSERT) |
| `GEMINI_API_KEY` | Optional | Enables Gemini narrative enrichment (deterministic analytics work at \$0 without it) |
| `ENABLE_IN_PROCESS_SCHEDULER` | Optional | `true` for local dev; `false` in Docker where the dedicated `scheduler` container runs |

### 3. Run Backend (Windows PowerShell)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
$env:PYTHONPATH="."
.\.venv\Scripts\alembic.exe upgrade head
.\.venv\Scripts\uvicorn.exe app.main:app --reload --host 127.0.0.1 --port 8000
```

### 4. Run Frontend (Separate Terminal)
```powershell
cd frontend
npm install
npm run dev
```
Open **http://localhost:5173/** in your browser (API docs at **http://127.0.0.1:8000/docs**).

### 5. Production Docker Compose Stack
```bash
cp .env.example .env
# Edit .env with strong SECRET_KEY and POSTGRES_PASSWORD
docker compose up -d --build
docker compose run --rm backend alembic upgrade head
```

---

## Usage Guide

1. Open **http://localhost:5173/** and explore the public landing page.
2. Click **Open Workspace** or **Sign in** to create an isolated account.
3. Go to **Upload Dataset** and upload a CSV, XLSX, XLS, or JSON file.
4. Monitor real-time progress in **AI Analysis** across the 4 consolidated agents.
5. Review KPIs, Data Quality reconciliation, and AI insights in **Overview**.
6. Customize visuals, slicers, and DAX-style formulas in **Dashboards (Ready Dash Studio)**.
7. Run Pivot Tables, SQL queries, multi-table JOINs, and recurring schedules in **BI / MIS Studio**.
8. Open **AI Analyst** (`Ctrl+K` or TopNav button) to ask natural-language questions.
9. Export audit-validated PDF and Excel reports from **Reports**.

---

## Testing & Verification

### Backend Tests (19 / 19 Passing)
```powershell
cd backend
$env:PYTHONPATH="."
.\.venv\Scripts\pytest.exe -v -p no:cacheprovider
```
Covers end-to-end 4-agent pipeline, 1,785-row noisy CSV reconciliation against independent Pandas, 10,000-row benchmark (`5.77s`), concurrent atomic refresh-token rotation, concurrent atomic DB rate limiting, RBAC, multi-user isolation, magic-byte upload & SSRF guards, formula-injection neutralization, and multi-table JOIN cardinality guards.

### Frontend Tests, TypeScript & Production Build
```powershell
cd frontend
npm ci
npm test
npm run build
```
Verified with Vitest (`10/10` routing, open-redirect protection, and landing-page interaction tests passing) and `tsc && vite build` (`0` errors, lazy-loaded route chunks).

### Additional Documentation
- [Enterprise Readiness Audit](docs/ENTERPRISE_READINESS_AUDIT.md)
- [Security Audit](docs/SECURITY_AUDIT.md)
- [Test Results](docs/TEST_RESULTS.md)
- [Production Deployment Guide](docs/DEPLOYMENT_GUIDE.md)
- [Known Limitations](docs/KNOWN_LIMITATIONS.md)

---

## Project Roadmap (Planned Enhancements)

- Automated frontend Vitest + Playwright CI workflow on GitHub Actions.
- Live PostgreSQL 16 + Redis 7 container integration tests in CI.
- Additional cloud warehouse connectors (BigQuery, Snowflake, S3) with OAuth.
- Vendor chunk splitting (`manualChunks`) in Vite for smaller initial JS payload.

---

## Contributing & License

- **Contributing**: Fork the repository, create a feature branch, run `pytest` and `npm run build` before opening a pull request, and never commit `.env` files, credentials, or private datasets.
- **License**: No `LICENSE` file is currently configured in this repository; please contact the repository owner before commercial redistribution.
- **Repository**: https://github.com/Sagar9576/Ready_Analyst_AI
