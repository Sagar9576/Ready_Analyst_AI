from pathlib import Path
from sqlalchemy import create_engine, event
from sqlalchemy.orm import declarative_base, sessionmaker
from app.config import get_settings

settings = get_settings()
db_url = settings.normalized_database_url

# Ensure storage dir exists for SQLite
if db_url.startswith("sqlite"):
    db_path = db_url.replace("sqlite:///", "")
    if db_path and db_path != ":memory:":
        Path(db_path).parent.mkdir(parents=True, exist_ok=True)
    engine = create_engine(
        db_url,
        connect_args={"check_same_thread": False},
    )

    @event.listens_for(engine, "connect")
    def _set_sqlite_pragmas(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        try:
            cursor.execute("PRAGMA journal_mode=WAL")
            cursor.execute("PRAGMA synchronous=NORMAL")
        except Exception:
            pass
        finally:
            cursor.close()
else:
    engine = create_engine(
        db_url,
        pool_pre_ping=True,
        pool_recycle=300,
    )

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db():
    import app.models  # noqa: F401
    from sqlalchemy import inspect, text

    Base.metadata.create_all(bind=engine)
    # Non-destructive additive column migrations for existing SQLite databases
    inspector = inspect(engine)
    if "users" in inspector.get_table_names():
        user_cols = {c["name"] for c in inspector.get_columns("users")}
        with engine.begin() as conn:
            if "role" not in user_cols:
                conn.execute(text("ALTER TABLE users ADD COLUMN role VARCHAR(32) DEFAULT 'analyst' NOT NULL"))
            if "token_version" not in user_cols:
                conn.execute(text("ALTER TABLE users ADD COLUMN token_version INTEGER DEFAULT 1 NOT NULL"))
    if "scheduled_jobs" in inspector.get_table_names():
        existing_cols = {c["name"] for c in inspector.get_columns("scheduled_jobs")}
        with engine.begin() as conn:
            if "is_running" not in existing_cols:
                conn.execute(text("ALTER TABLE scheduled_jobs ADD COLUMN is_running BOOLEAN DEFAULT 0"))
            if "lock_owner" not in existing_cols:
                conn.execute(text("ALTER TABLE scheduled_jobs ADD COLUMN lock_owner VARCHAR(64)"))
            if "locked_until" not in existing_cols:
                conn.execute(text("ALTER TABLE scheduled_jobs ADD COLUMN locked_until DATETIME"))
            if "retry_count" not in existing_cols:
                conn.execute(text("ALTER TABLE scheduled_jobs ADD COLUMN retry_count INTEGER DEFAULT 0"))
            if "max_retries" not in existing_cols:
                conn.execute(text("ALTER TABLE scheduled_jobs ADD COLUMN max_retries INTEGER DEFAULT 3"))
            if "last_error" not in existing_cols:
                conn.execute(text("ALTER TABLE scheduled_jobs ADD COLUMN last_error TEXT"))
            if "next_run_at" not in existing_cols:
                conn.execute(text("ALTER TABLE scheduled_jobs ADD COLUMN next_run_at DATETIME"))
    if "revoked_tokens" in inspector.get_table_names():
        rt_cols = {c["name"] for c in inspector.get_columns("revoked_tokens")}
        with engine.begin() as conn:
            if "expires_at" not in rt_cols:
                conn.execute(text("ALTER TABLE revoked_tokens ADD COLUMN expires_at DATETIME"))
    if "feedback_items" in inspector.get_table_names():
        fb_cols = {c["name"] for c in inspector.get_columns("feedback_items")}
        with engine.begin() as conn:
            if "priority" not in fb_cols:
                conn.execute(text("ALTER TABLE feedback_items ADD COLUMN priority VARCHAR(16) DEFAULT 'medium' NOT NULL"))
