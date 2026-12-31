import asyncio
import logging
from contextlib import asynccontextmanager, suppress
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.database import init_db
from app.routers import analyses, auth, automation, bi, chat, dashboards, datasets, reports
from app.services.llm_service import llm_service

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)
settings = get_settings()


async def _recurring_scheduler_loop():
    """Persistent recurring scheduler loop: automatically executes due/missed jobs every 60s."""
    while True:
        try:
            await asyncio.to_thread(automation.run_all_due_jobs_global)
        except Exception as exc:
            logger.warning("Recurring scheduler sweep error: %s", exc)
        await asyncio.sleep(60)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    scheduler_task = asyncio.create_task(_recurring_scheduler_loop())
    try:
        yield
    finally:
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

app.include_router(auth.router)
app.include_router(datasets.router)
app.include_router(analyses.router)
app.include_router(chat.router)
app.include_router(reports.router)
app.include_router(bi.router)
app.include_router(dashboards.router)
app.include_router(automation.router)


@app.get("/api/health")
def health_check():
    return {
        "status": "ok",
        "app": settings.app_name,
        "llm_connected": llm_service.is_available,
        "llm_provider": llm_service.active_provider,
        "llm_model": llm_service.active_model,
        "gemini_model": settings.gemini_model,
    }
