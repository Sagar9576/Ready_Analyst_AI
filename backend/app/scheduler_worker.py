"""Dedicated standalone scheduler process for production multi-worker deployments."""
import logging
import signal
import time
import uuid
from app.database import init_db
from app.routers.automation import record_scheduler_heartbeat, run_all_due_jobs_global

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")
logger = logging.getLogger("ready_analyst.scheduler")

_STOP = False


def _handle_signal(signum, _frame):
    global _STOP
    logger.info("Scheduler received signal %s; shutting down gracefully...", signum)
    _STOP = True


def main():
    signal.signal(signal.SIGINT, _handle_signal)
    signal.signal(signal.SIGTERM, _handle_signal)
    init_db()
    worker_id = f"scheduler-{uuid.uuid4().hex[:8]}"
    logger.info("Standalone scheduler started (worker_id=%s)", worker_id)
    while not _STOP:
        try:
            record_scheduler_heartbeat(worker_id)
            executed = run_all_due_jobs_global()
            if executed:
                logger.info("Scheduler sweep executed %d due job(s)", executed)
        except Exception as exc:
            logger.exception("Scheduler sweep failed: %s", exc)
        for _ in range(60):
            if _STOP:
                break
            time.sleep(1)
    logger.info("Standalone scheduler stopped cleanly.")


if __name__ == "__main__":
    main()
