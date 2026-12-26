# Ready Analyst AI

![Python](https://img.shields.io/badge/Python-3.11+-3776AB?style=flat&logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.115-009688?style=flat&logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?style=flat&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat&logo=typescript&logoColor=white)
![LangGraph](https://img.shields.io/badge/Orchestration-LangGraph-1C3C3C?style=flat)
![Gemini](https://img.shields.io/badge/AI-Google%20Gemini-4285F4?style=flat&logo=google&logoColor=white)

**Ready Analyst AI** is an autonomous multi-agent data analysis, Business Intelligence (BI), and MIS reporting platform. Upload any **CSV, XLSX, XLS, or JSON** dataset and seven specialized AI agents automatically execute the complete analytics lifecycle—from schema profiling and non-destructive data cleaning to statistical hypothesis testing, dynamic visualization, SQL/Pivot analysis, forecasting, and executive PDF/Excel reporting.

---

## Application Preview

### 1. Executive Overview & Automated Insights
KPI summary cards, domain detection, executive summary, key findings, prioritized recommendations, and tabbed access to visualizations, data quality audits, and the interactive data explorer.

![Executive Overview Dashboard](docs/screenshots/overview.png)

### 2. Ready Dash Studio — Branded Executive Dashboard Builder
Upload a company name and logo to automatically extract the brand color palette and dynamically theme an interactive executive dashboard with a 3-pane Manual Dashboard Editor, custom visuals, cross-filtering slicers, drill-down, Formula Studio, Data Modelling, and print-ready export.

![Ready Dash Studio](docs/screenshots/powerbi_studio.png)

### 3. BI & MIS Studio (SQL Lab, Pivot Tables, Forecasting & KPI Tracker)
Built-in MIS & Incentive Tracker with conditional attainment tiers, Excel-grade Pivot Table builder, read-only SQL Query Lab (CTEs, Subqueries, Window Functions), and 6-period trend forecasting.

![BI and MIS Studio](docs/screenshots/bi_studio.png)

### 4. Multi-Agent Pipeline Monitor
Real-time visibility into all 7 LangGraph-orchestrated agents, including execution status, duration, output summaries, decision reasoning, and workflow resume support.

![AI Agent Activity Monitor](docs/screenshots/ai_agents.png)

---

## Core Capabilities

- **7-Stage Autonomous Pipeline**:
  1. `DataUnderstandingAgent` — Schema profiling, semantic type inference, domain detection, and target identification.
  2. `DataCleaningAgent` — Non-destructive cleaning (original file preserved), deduplication, median/mode imputation, IQR outlier flagging, and transparent Data Quality Score.
  3. `DataTransformationAgent` — Datetime decomposition, domain feature engineering, encoding validation, and Z-score standardization.
  4. `EDAAgent` — Descriptive statistics, histogram distributions, correlation matrices, categorical breakdowns, and time-series trends.
  5. `StatisticalAnalysisAgent` — Pearson correlation significance, Welch's t-test / One-way ANOVA, Shapiro-Wilk normality tests, and statistical limitations.
  6. `VisualizationAgent` — Dynamic chart selection (area, bar, histogram, donut, scatter, quartile summary, and correlation heatmap).
  7. `InsightReportingAgent` — Executive summary, risks, opportunities, recommendations, and downloadable PDF & Excel reports.
- **Natural Language Data Analyst**: Grounded Q&A chat backed by deterministic dataset calculations (no fabricated metrics).
- **Enterprise Authentication & Isolation**: Strict JWT authentication with PBKDF2-HMAC-SHA256 hashing and complete per-user data isolation.

---

## Project Structure

```text
├── backend/
│   ├── app/
│   │   ├── agents/          # 7 specialized agents + LangGraph orchestrator
│   │   ├── routers/         # Auth, Datasets, Analyses, BI/MIS, Chat, Reports
│   │   ├── services/        # File processor, BI/SQL engine, LLM, Report generator
│   │   ├── config.py        # Environment configuration
│   │   ├── database.py      # SQLAlchemy engine & session management
│   │   ├── models.py        # Relational schema
│   │   └── security.py      # JWT auth, password hashing, upload validation
│   ├── tests/               # Integration, pipeline & isolation tests
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── components/      # Sidebar, KPI cards, Dynamic charts, Heatmap, Explorer, Chat
│   │   ├── pages/           # Overview, Upload, Ready Dash, BI Studio, Agents, Reports
│   │   └── lib/api.ts       # Typed authenticated API client
│   └── package.json
├── docs/screenshots/        # Application preview images
├── docker-compose.yml       # PostgreSQL, Redis, Backend & Frontend stack
└── .env.example             # Environment variable template
```

---

## Getting Started

### 1. Configure Environment
```bash
cp .env.example backend/.env
```
Optionally set `GEMINI_API_KEY` in `backend/.env` to enable LLM-enriched executive narratives.

### 2. Run Backend
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```

### 3. Run Frontend
```powershell
cd frontend
npm install
npm run dev
```
Access the application at `http://localhost:5173` and API documentation at `http://localhost:8000/docs`.

### 4. Run Tests
```powershell
cd backend
$env:PYTHONPATH="."
.\.venv\Scripts\pytest.exe -v -p no:cacheprovider
```

### 5. Docker Deployment
```bash
docker compose up --build
```
