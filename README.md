# AutoAnalyst AI — Autonomous 7-Agent AI Data Analyst Platform

**AutoAnalyst AI** is a production-ready, multi-agent AI data analytics, Business Intelligence (BI), and MIS reporting platform. Upload any **CSV, XLSX, XLS, or JSON** dataset and seven specialized AI agents automatically execute the complete data analysis lifecycle—from schema profiling and non-destructive cleaning to statistical hypothesis testing, dynamic visualization, executive insights, natural language Q&A, Power BI-style branded dashboards, SQL querying, and downloadable PDF/Excel reports.

---

## Key Features

### 1. Seven-Step Autonomous AI Workflow (LangGraph Orchestrated)
1. **DataUnderstandingAgent**: Profiles schema, semantic types (numerical, categorical, datetime, text, identifiers), target candidates, and automatically detects the business domain.
2. **DataCleaningAgent**: Non-destructive cleaning (preserves original file), whitespace/null normalization, deduplication, median/mode imputation, IQR outlier flagging, and transparent **Data Quality Score (0–100)**.
3. **DataTransformationAgent**: Datetime parsing & calendar feature extraction, domain feature engineering, encoding validation, and Z-score standardization.
4. **EDAAgent**: Descriptive statistics, histogram distributions, Pearson correlation matrix, categorical breakdowns, and period-over-period time trends.
5. **StatisticalAnalysisAgent**: Correlation significance testing, Welch's t-test / One-way ANOVA hypothesis tests, Shapiro-Wilk normality tests, and transparent statistical limitations.
6. **VisualizationAgent**: Dynamically selects optimal charts (area trends, ranked bar charts, histograms, donut charts, scatter plots, quartile summaries, and correlation heatmaps).
7. **InsightReportingAgent**: Synthesizes executive summaries, key findings, risks, opportunities, and prioritized recommendations (enriched with **Google Gemini API** when configured).

### 2. Power BI / Tableau Branded Dashboard Studio
- Enter any **Company Name** and upload a **Company Logo**.
- Automatically extracts the dominant brand color palette from the logo and dynamically themes the entire executive dashboard (header gradient, KPI cards, slicers, and charts).
- Interactive cross-filtering **Slicers**, dynamic dimension/metric switchers, and one-click **Print / Export View**.

### 3. BI & MIS Studio
- **MIS & Incentive Tracker**: Tracks department/counselor/rep KPI attainment against targets with conditional formatting tiers (`Platinum`, `Gold`, `Silver`, `Needs Focus`) and incentive calculations.
- **Excel-Grade Pivot Table Builder**: Group by Rows, optional Columns, and Values (`SUM`, `AVG`, `COUNT`, `MIN`, `MAX`) with Grand Totals.
- **SQL Query Lab**: Execute safe read-only SQL (`SELECT`, `WITH` CTEs, Subqueries, `GROUP BY`, Window Functions like `RANK() OVER (...)`) directly against the uploaded dataset (`data`).
- **Time-Series Forecasting**: 6-period trend projection with slope and 95% confidence bounds.

### 4. Enterprise Security & Per-User Isolation
- Strict **JWT Authentication** (`Sign In` / `Create Account`) with PBKDF2-HMAC-SHA256 password hashing.
- Complete **per-user data isolation**: every user only sees their own private datasets, analyses, chats, BI queries, and downloadable PDF/Excel reports.
- Strict file-type and size validation; original uploaded files are never overwritten.

---

## Screenshots

> Add your screenshots to `docs/screenshots/` to display them automatically below:

| Dashboard Overview | Power BI Branded Studio |
|---|---|
| ![Overview Dashboard](docs/screenshots/overview.png) | ![Power BI Studio](docs/screenshots/powerbi_studio.png) |

| BI & MIS Studio (SQL / Pivot / Tracker) | 7-Agent Activity Monitor |
|---|---|
| ![BI & MIS Studio](docs/screenshots/bi_studio.png) | ![AI Agents](docs/screenshots/ai_agents.png) |

---

## Tech Stack

- **Frontend**: React 18, TypeScript, Tailwind CSS, Recharts, Lucide React, Vite
- **Backend**: Python 3.11+, FastAPI, SQLAlchemy (PostgreSQL / SQLite), Pandas, NumPy, SciPy, Scikit-learn, Statsmodels, OpenPyXL, ReportLab
- **AI & Orchestration**: LangGraph, Google Gemini API (`google-genai`)
- **Infrastructure**: Docker Compose (PostgreSQL + Redis + Backend + Frontend)

---

## Quick Start (Local Development)

### 1. Environment Setup
```bash
cp .env.example backend/.env
# Optional: set GEMINI_API_KEY in backend/.env for LLM-enriched narratives
```

### 2. Backend (PowerShell)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```

### 3. Frontend (PowerShell)
```powershell
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173` in your browser.

### 4. Seed 5 Demo Accounts & 5 Domain Datasets (Optional)
```powershell
cd backend
$env:PYTHONPATH="."
.\.venv\Scripts\python.exe seed_demo.py
```

| User Email | Password | Domain Dataset |
|---|---|---|
| `sales@autoanalyst.ai` | `Sales@2026` | Regional Sales & Revenue 2025 |
| `education@autoanalyst.ai` | `Edu@2026` | Student Performance & Attendance |
| `finance@autoanalyst.ai` | `Finance@2026` | Corporate P&L & Cash Flow 2025 |
| `hr@autoanalyst.ai` | `Hr@2026` | Workforce & Counselor MIS Tracker |
| `marketing@autoanalyst.ai` | `Market@2026` | Digital Campaign & Funnel ROI |

### 5. Run Integration & Security Tests
```powershell
cd backend
$env:PYTHONPATH="."
.\.venv\Scripts\pytest.exe -v -p no:cacheprovider
```

---

## Docker Deployment (PostgreSQL + Redis)
```bash
docker compose up --build
```
