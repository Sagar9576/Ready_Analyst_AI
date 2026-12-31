# Ready Analyst AI — Deployment Guide (`DEPLOYMENT_GUIDE.md`)

## 1. Local Zero-Cost Development (Windows PowerShell)

### Backend
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```

### Frontend
```powershell
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173` (API docs: `http://localhost:8000/docs`).

## 2. Optional Free Local LLM (Ollama)
Install [Ollama](https://ollama.com) and run:
```bash
ollama run llama3.2
```
Ready Analyst AI automatically connects to `http://localhost:11434` at \$0 API cost. Without Ollama, all cleaning, EDA, statistics, regression, clustering, anomaly detection, dynamic dashboards, SQL Lab, Pivot tables, forecasting, Ask AI Analyst, and PDF/Excel exports run deterministically in Python.

## 3. Production Docker Deployment (PostgreSQL + Redis)
Set a strong 32+ character `SECRET_KEY` and `APP_ENV=production` in `.env`, then run:
```bash
docker compose up --build -d
```

## 4. Running Automated Tests
```powershell
cd backend
$env:PYTHONPATH="."
.\.venv\Scripts\pytest.exe -v -p no:cacheprovider
```
