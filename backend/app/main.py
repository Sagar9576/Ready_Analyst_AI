import asyncio
import logging
import uuid
from contextlib import asynccontextmanager, suppress
from fastapi import Depends, FastAPI, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from sqlalchemy import text

from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import SessionLocal, get_db, init_db
from app.models import AnalysisRun, FeedbackItem, User
from app.routers import admin, analyses, auth, automation, bi, chat, cleaning, dashboards, datasets, feedback, multi_dataset, reports
from app.security import get_current_user, get_redis_client
from app.services.admin_bootstrap import bootstrap_admin_from_env
from app.services.llm_service import llm_service

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)
settings = get_settings()


async def _recurring_scheduler_loop(worker_id: str):
    """Persistent recurring scheduler loop (dev/single-node mode); records real DB heartbeats."""
    while True:
        try:
            await asyncio.to_thread(automation.record_scheduler_heartbeat, worker_id)
            await asyncio.to_thread(automation.run_all_due_jobs_global)
        except Exception as exc:
            logger.warning("Recurring scheduler sweep error: %s", exc)
        await asyncio.sleep(60)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    bootstrap_admin_from_env()
    scheduler_task = None
    if settings.enable_in_process_scheduler:
        worker_id = f"inproc-{uuid.uuid4().hex[:8]}"
        automation.record_scheduler_heartbeat(worker_id)
        scheduler_task = asyncio.create_task(_recurring_scheduler_loop(worker_id))
    try:
        yield
    finally:
        if scheduler_task is not None:
            scheduler_task.cancel()
            with suppress(asyncio.CancelledError):
                await scheduler_task


app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    description="Autonomous 7-Agent AI Data Analysis Platform",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(GZipMiddleware, minimum_size=1000)


@app.middleware("http")
async def security_headers_and_request_id(request: Request, call_next):
    req_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
    response = await call_next(request)
    response.headers["X-Request-ID"] = req_id
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "geolocation=(), camera=(), microphone=()"
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, private"
        response.headers["Pragma"] = "no-cache"
    return response

app.include_router(auth.router)
app.include_router(datasets.router)
app.include_router(analyses.router)
app.include_router(chat.router)
app.include_router(reports.router)
app.include_router(bi.router)
app.include_router(dashboards.router)
app.include_router(automation.router)
app.include_router(feedback.router)
app.include_router(admin.router)
app.include_router(multi_dataset.router)
app.include_router(cleaning.router)


@app.get("/api/health")
def health_check():
    return {
        "status": "ok",
        "app": settings.app_name,
        "environment": settings.effective_env,
        "llm_connected": llm_service.is_available,
        "llm_provider": llm_service.active_provider,
        "llm_model": llm_service.active_model,
        "gemini_model": settings.gemini_model,
    }


@app.get("/api/live")
def liveness_check():
    """Lightweight liveness probe: verifies the FastAPI process is responsive."""
    return {"status": "alive", "app": settings.app_name}


@app.get("/api/ready")
def readiness_check():
    """Production readiness probe verifying live database, Redis, and actual scheduler heartbeat."""
    db_ok = False
    sched_ok = False
    db = SessionLocal()
    try:
        db.execute(text("SELECT 1"))
        db_ok = True
        sched_ok = automation.is_scheduler_healthy(db)
    except Exception:
        db_ok = False
    finally:
        db.close()

    redis_ok = False
    r_client = get_redis_client()
    if r_client is not None:
        try:
            redis_ok = bool(r_client.ping())
        except Exception:
            redis_ok = False

    is_persistent = not (settings.effective_env == "production" and settings.is_sqlite)
    return {
        "status": "ready" if db_ok else "degraded",
        "database": "connected" if db_ok else "unavailable",
        "database_backend": settings.database_backend,
        "database_persistent": is_persistent,
        "redis": "connected" if redis_ok else "fallback_db",
        "scheduler": "active" if sched_ok else "no_recent_heartbeat",
    }


@app.get("/api/activity")
def get_user_activity(
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=25, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return authenticated user's recent relational activity (analyses & feedback)."""
    recent_runs = (
        db.query(AnalysisRun.id, AnalysisRun.status, AnalysisRun.created_at)
        .filter(AnalysisRun.user_id == current_user.id)
        .order_by(AnalysisRun.created_at.desc())
        .limit(limit)
        .all()
    )
    recent_feedback = (
        db.query(FeedbackItem.id, FeedbackItem.status, FeedbackItem.created_at)
        .filter(FeedbackItem.user_id == current_user.id)
        .order_by(FeedbackItem.created_at.desc())
        .limit(limit)
        .all()
    )
    items = [
        {
            "id": r.id,
            "event_type": "analysis_run",
            "status": r.status,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in recent_runs
    ] + [
        {
            "id": f.id,
            "event_type": "feedback_submitted",
            "status": f.status,
            "created_at": f.created_at.isoformat() if f.created_at else None,
        }
        for f in recent_feedback
    ]
    items.sort(key=lambda x: x["created_at"] or "", reverse=True)
    return {"items": items[skip : skip + limit], "skip": skip, "limit": limit}
