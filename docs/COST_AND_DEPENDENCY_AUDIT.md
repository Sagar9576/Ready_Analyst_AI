# Ready Analyst AI — Cost & Dependency Audit (`COST_AND_DEPENDENCY_AUDIT.md`)

**Policy:** 100% Zero-Cost, Free & Open-Source Local Operation. Zero mandatory paid APIs, subscriptions, or cloud services.

## 1. Backend Dependencies (Python)

| Package | License | Commercial Use | Free / Paid | API Key Needed? | Usage Charges |
|---|---|---|---|---|---|
| `fastapi` | MIT | Yes | 100% Free | No | None |
| `uvicorn` | BSD-3-Clause | Yes | 100% Free | No | None |
| `sqlalchemy` | MIT | Yes | 100% Free | No | None |
| `alembic` | MIT | Yes | 100% Free | No | None |
| `pydantic` / `pydantic-settings` | MIT | Yes | 100% Free | No | None |
| `python-jose` | MIT | Yes | 100% Free | No | None |
| `pandas` | BSD-3-Clause | Yes | 100% Free | No | None |
| `numpy` | BSD-3-Clause | Yes | 100% Free | No | None |
| `scipy` | BSD-3-Clause | Yes | 100% Free | No | None |
| `scikit-learn` | BSD-3-Clause | Yes | 100% Free | No | None |
| `statsmodels` | BSD-3-Clause | Yes | 100% Free | No | None |
| `openpyxl` | MIT | Yes | 100% Free | No | None |
| `pyarrow` | Apache-2.0 | Yes | 100% Free | No | None |
| `reportlab` | BSD-3-Clause | Yes | 100% Free | No | None |
| `langgraph` | MIT | Yes | 100% Free | No | None |
| `httpx` | BSD-3-Clause | Yes | 100% Free | No | None |
| `pytest` | MIT | Yes | 100% Free | No | None |
| **Ollama (Local LLM Runtime)** | MIT | Yes | 100% Free | No (local HTTP) | None |
| `google-genai` *(Optional)* | Apache-2.0 | Yes | Optional Cloud | Optional `GEMINI_API_KEY` | Only if user opts into paid cloud tier |

## 2. Frontend Dependencies (Node / React)

| Package | License | Commercial Use | Free / Paid | API Key Needed? | Usage Charges |
|---|---|---|---|---|---|
| `react` / `react-dom` | MIT | Yes | 100% Free | No | None |
| `typescript` | Apache-2.0 | Yes | 100% Free | No | None |
| `tailwindcss` | MIT | Yes | 100% Free | No | None |
| `recharts` | MIT | Yes | 100% Free | No | None |
| `lucide-react` | ISC | Yes | 100% Free | No | None |
| `vite` | MIT | Yes | 100% Free | No | None |

## 3. Infrastructure & Databases

| Component | License | Free / Paid | Local Deployment |
|---|---|---|---|
| SQLite (built into Python) | Public Domain | 100% Free | Zero-config default (`storage/ready_analyst.db`) |
| PostgreSQL 16 (Docker) | PostgreSQL License | 100% Free | Optional via `docker-compose.yml` |
| Redis 7 (Docker) | RSALv2 / SSPLv1 (or Valkey BSD-3) | Free for self-hosted local dev | Optional via `docker-compose.yml` |

## 4. Zero-Cost Guarantee
- **Without any LLM installed**: All data cleaning, transformation, EDA, statistical hypothesis testing, regression, clustering, anomaly detection, dynamic dashboard generation, SQL lab, Pivot tables, forecasting, Ask AI Analyst, and PDF/Excel reporting work 100% deterministically in Python.
- **With Ollama (Free Local LLM)**: Install [Ollama](https://ollama.com) locally, run `ollama pull llama3.2` (or `mistral` / `qwen2.5`), and Ready Analyst AI automatically connects to `http://localhost:11434` for local AI narrative enrichment with **\$0 API cost**.
