# Ready Analyst AI — Verification & Test Results

> This document strictly separates **independently executed tests from the latest verification run** (Part A) from **previously documented backend & migration results** (Part B), and explicitly lists **untested environments and remaining known problems** (Part C).

---

## Part A — Independently Executed Verification Run (2026-12-31)

**Environment:** Windows 11, Node.js `v24.12.0`, npm `11.6.2`, Vite `6.4.6`, Vitest `5.1.2`, Python `3.11.6`, Google Chrome Headless.

### A1. Clean Dependency Reinstall (`npm ci` on existing `frontend/package-lock.json`)
```text
> cd frontend; npm ci
added 178 packages, and audited 179 packages in 13s
found 0 vulnerabilities
```
- **Status:** **PASS** (after stopping a lingering Vite `node.exe` process holding a Windows lock on `rollup.win32-x64-msvc.node`).

### A2. Automated Frontend Test Suite (`npm test` — Vitest + React Testing Library)
Added `frontend/vitest.config.ts`, `frontend/src/__tests__/setup.ts`, and `frontend/src/__tests__/appRoutingAndLanding.test.tsx`.

```text
> Ready Analyst-frontend@1.0.0 test
> vitest run

 RUN  v5.1.2 C:/Users/skku8/OneDrive/Desktop/mini/OCR1/OCR/intelligent-doc-pipeline/frontend

 ✓ src/__tests__/appRoutingAndLanding.test.tsx (10 tests) 2056ms

 Test Files  1 passed (1)
      Tests  10 passed (10)
   Duration  4.62s
```

| Test Group | Test Case | Status |
| --- | --- | :---: |
| Navigation & Redirect Security | Maps workspace routes (`/app/overview`, `/app/ai-analyst`, `/app/dashboards`, `/app/bi`, `/app/agents`) to tabs and back | **PASS** |
| Navigation & Redirect Security | Blocks open redirects (`https://evil.example`, `//evil.example`) and `/login` / `/register` redirect loops | **PASS** |
| Official `LandingPage` | Renders official branding, 4 autonomous AI agents (`DataPrepAgent`, `TransformEDAAgent`, `StatsVizAgent`, `InsightReportAgent`), and fires all CTA callbacks | **PASS** |
| Official `LandingPage` | Updates transformation table & Quality Score (`96.4 / 100` ↔ `71.4 / 100` + `NULL`) on Before/After toggle | **PASS** |
| Official `LandingPage` | Dynamically recalculates Ready Dash KPIs (`$3,157K` → `$734K`, `$222K`, `1,602` orders) on `North` + `Q2` filter selection | **PASS** |
| Official `LandingPage` | Switches across all 6 industry tabs (`E-Commerce`, `HR Analytics`, `Railway`, `Healthcare`, `Entertainment` `482K`, `Cricket` `14,820`) | **PASS** |
| Official `LandingPage` | Handles interactive AI Analyst conversation turns with grounded responses | **PASS** |
| `App` Routing & Guards | Renders official `LandingPage` at `/` and navigates to `/login` via `"Try AI Analyst on Your Data"` | **PASS** |
| `App` Routing & Guards | Redirects unauthenticated `/app/overview` to `/login` and returns to `/` via `"Back to website"` | **PASS** |
| `App` Routing & Guards | Redirects unknown/legacy routes (`/preview/cinematic`) to `/` when unauthenticated | **PASS** |

### A3. Frontend TypeScript & Production Build (`npm run build`)
```text
> Ready Analyst-frontend@1.0.0 build
> tsc && vite build

vite v6.4.6 building for production...
✓ 2036 modules transformed.
dist/index.html                              0.87 kB │ gzip:   0.48 kB
dist/assets/index--OE_ALhD.css              62.39 kB │ gzip:  11.56 kB
dist/assets/ReportsPage-DGBBg5pZ.js          2.14 kB │ gzip:   0.87 kB
dist/assets/HistoryPage-DnyZxEfy.js          2.55 kB │ gzip:   0.89 kB
dist/assets/UploadPage-DijEH7Ye.js           3.76 kB │ gzip:   1.59 kB
dist/assets/DemoStudioPage-DKiFkGJr.js       3.85 kB │ gzip:   1.63 kB
dist/assets/SettingsPage-CBCx9rvw.js         5.52 kB │ gzip:   2.00 kB
dist/assets/AgentsPage-CnNyXHq_.js           6.88 kB │ gzip:   2.34 kB
dist/assets/BiStudioPage-k7hxdQJU.js        17.32 kB │ gzip:   4.76 kB
dist/assets/OverviewPage-Bi-fBU4U.js        20.34 kB │ gzip:   5.59 kB
dist/assets/DynamicChart-BtURgJe8.js        41.44 kB │ gzip:  10.27 kB
dist/assets/PowerBiStudioPage-42iffEoS.js   75.77 kB │ gzip:  18.73 kB
dist/assets/index-BtdxmVBW.js              853.29 kB │ gzip: 255.95 kB
✓ built in 9.05s
```
- **Status:** **PASS** (`0` TypeScript errors; note Vite `> 500 kB` chunk size advisory on `index.js`).

### A4. Programmatic WCAG 2.2 Color Contrast Audit (19 Actual Color Pairs)
Executed directly in Python against the hex tokens used in `LandingPage.tsx`, `Hero3DDataStage.tsx`, and `index.css` (WCAG 2.2 AA normal-text threshold: `>= 4.5:1`):

| Pair | Measured Ratio | Normal Text (`≥ 4.5:1`) |
| --- | :---: | :---: |
| Primary text on Warm Ivory (`#25352D` / `#F5F2EA`) | `11.55:1` | **PASS** |
| Secondary text on Warm Ivory (`#48574E` / `#F5F2EA`) | `6.83:1` | **PASS** |
| Muted text on Warm Ivory (`#5B6A62` / `#F5F2EA`) | `5.10:1` | **PASS** |
| Primary text on Warm Canvas (`#25352D` / `#EDEBE9`) | `10.86:1` | **PASS** |
| Muted text on Warm Canvas (`#5B6A62` / `#EDEBE9`) | `4.80:1` | **PASS** |
| White text on Forest Green (`#FFFFFF` / `#174B3A`) | `9.98:1` | **PASS** |
| Soft Mint on Forest Green (`#C7D8C5` / `#174B3A`) | `6.68:1` | **PASS** |
| Warm Amber on Forest Green (`#D8A76A` / `#174B3A`) | `4.59:1` | **PASS** |
| Warm Ivory on Charcoal (`#F5F2EA` / `#252923`) | `13.22:1` | **PASS** |
| Soft Mint on Charcoal (`#C7D8C5` / `#252923`) | `9.90:1` | **PASS** |
| Warm Amber on Charcoal (`#D8A76A` / `#252923`) | `6.80:1` | **PASS** |
| Charcoal on Warm Amber CTA (`#252923` / `#D8A76A`) | `6.80:1` | **PASS** |
| Sage text on Dark Footer (`#A6B49B` / `#1C211D`) | `7.49:1` | **PASS** |
| Footer copyright muted (`#87938A` / `#1C211D`) | `5.11:1` | **PASS** |
| Emerald delta on White (`#2E8060` / `#FFFFFF`) | `4.80:1` | **PASS** |
| Emerald delta on Warm Ivory (`#2E8060` / `#F5F2EA`) | `4.29:1` | **FAIL** (borderline) |
| Input placeholder on Warm Ivory (`#65736B` / `#F5F2EA`) | `4.45:1` | **FAIL** (borderline) |
| Amber badge text on Soft Amber (`#7A5218` / `#F0E3CC`) | `5.44:1` | **PASS** |
| Error text on Soft Red (`#8C2F2A` / `#F2DFDC`) | `6.40:1` | **PASS** |

- **Result:** **17 / 19** normal-text pairs pass `≥ 4.5:1`. Full assistive-technology/screen-reader WCAG 2.2 AA compliance has **not** been formally audited; blanket WCAG claims were removed from `README.md`.

### A5. Live Browser End-to-End Verification (`http://127.0.0.1:5173/`, `1440 × 900`)
- **Minimal Header & Hero:** PASS (brand logo + `Sign in` + `Get Started`, no center nav links; 3D Data Stage switches cleanly across `01 Raw Stream`, `02 AI Lattice`, `03 Intelligence`).
- **Interactive Landing Sections (01–06 + Footer):** PASS (Transformation scrubber `71.4 → 96.4`, strictly 4 agent cards, Ready Dash `North + Q2` → `$734K`, 6 industry tabs including `Entertainment 482K`, AI Analyst live prompt reply, Brand Reveal & Enterprise Footer).
- **Registration (`/register`):** PASS (weak passwords rejected inline with complexity error; `"Back to website"` returns to `/`).
- **Login (`/login`) & Authenticated Workspace:** PASS (`visual_emerald_test@example.com` signed in → `/app/overview`, `/app/agents` 4-agent pipeline, `/app/dashboards` Ready Dash studio with 9 visuals, Sign Out → `/`; `0` console errors, `0` HTTP `>= 400` responses).

### A6. Measured Screenshot Pixel Dimensions (`docs/screenshots/`)
| File | Measured Dimensions | Notes |
| --- | :---: | --- |
| `landing-page.png` | **`1440 × 900`** | Captured natively via headless Chrome (`--window-size=1440,900`) |
| `overview-dashboard.png` | `1024 × 640` | Downscaled from `1440 × 900` by browser runner |
| `dataset-upload.png` | `1024 × 640` | Downscaled from `1440 × 900` by browser runner |
| `ai-analyst.png` | `1024 × 640` | Downscaled from `1440 × 900` by browser runner |
| `ai-analysis.png` | `1024 × 858` | Downscaled from `1440 × 900` by browser runner |
| `dashboard-studio.png` | `1024 × 858` | Downscaled from `1440 × 900` by browser runner |
| `bi-mis-studio.png` | `1024 × 858` | Downscaled from `1440 × 900` by browser runner |

---

## Part B — Previously Executed & Documented Backend Results

### B1. Backend Pytest Suite (`backend\.venv\Scripts\python.exe -m pytest -q`)
- **Result:** **19 passed, 5 warnings in 125.90s** (re-executed on 2026-12-31 in this session prior to the final copy edits).
- Covers: 8 industry domains, 1,785-row noisy CSV reconciliation against independent Pandas, 10,000-row upload benchmark (`5.77s`), atomic concurrent refresh-token rotation, atomic concurrent DB rate limiting, JWT revocation on logout & password change, RBAC (`viewer` blocked on writes), cross-user isolation (`404`), magic-byte upload & SSRF guards, CSV/Excel formula neutralization, PDF escaping, and multi-table JOIN cardinality validation.

### B2. Alembic Migrations & Docker YAML Structural Validation (Version 6 Run)
- **Alembic Migrations:** `alembic upgrade head` -> `0001_initial_schema (head)` verified on both fresh and existing SQLite databases — **PASS**.
- **Docker Compose YAML Validation:** 5 services (`postgres`, `redis`, `backend`, `scheduler`, `frontend`) structurally validated — **PASS**.

---

## Part C — Not Run & Remaining Known Problems

1. **Docker / PostgreSQL 16 / Redis 7 Live Runtime Tests (Not Run):** `docker`, PostgreSQL, and Redis daemons are not installed on this Windows workstation; live container startup and Redis Lua execution must be verified in CI or staging.
2. **Two Borderline Color Contrast Pairs:** `#2E8060` on `#F5F2EA` (`4.29:1`) and `#65736B` input placeholder on `#F5F2EA` (`4.45:1`) fall slightly below the `4.5:1` WCAG 2.2 AA normal-text threshold (left unchanged per visual-preservation rule; full screen-reader/keyboard WCAG audit still pending).
3. **Six Workspace Screenshots Still at `1024 × 640` / `1024 × 858`:** Only `landing-page.png` has been recaptured at native `1440 × 900`; the 6 authenticated workspace PNGs remain at their browser-runner-scaled resolutions (accurately documented in `README.md`).
4. **Minor UI Polish Observations from Live QA:**
   - On `/app/agents`, a brief `"No Active AI Analysis"` state flashes momentarily while dataset state hydrates.
   - Under `1440 × 900` with OS display scaling, the header dataset breadcrumb pill can slightly truncate long filenames.
   - When the AI Analyst drawer is open on `/app/ai-analyst`, KPI card icons sit tightly against labels in the narrowed Overview pane.
5. **Recharts JSDOM Warnings in Vitest:** Recharts `ResponsiveContainer` logs `width(0) and height(0)` warnings to stderr in JSDOM (all 10 assertions pass).
6. **Vite Bundle Size Advisory:** `dist/assets/index-*.js` is `853.29 kB` (`255.95 kB` gzipped); adding `rollupOptions.output.manualChunks` for `recharts` and `gsap` is recommended in a future optimization pass.
