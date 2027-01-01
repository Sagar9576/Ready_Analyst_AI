import uuid
from datetime import datetime, timezone
from sqlalchemy import (
    Column,
    String,
    Integer,
    Float,
    DateTime,
    Text,
    ForeignKey,
    JSON,
    Boolean,
)
from sqlalchemy.orm import relationship
from app.database import Base


def utcnow():
    return datetime.now(timezone.utc)


def new_uuid():
    return str(uuid.uuid4())


class User(Base):
    __tablename__ = "users"

    id = Column(String(36), primary_key=True, default=new_uuid)
    email = Column(String(255), unique=True, index=True, nullable=False)
    full_name = Column(String(255), nullable=False)
    hashed_password = Column(String(255), nullable=False)
    role = Column(String(32), default="analyst", nullable=False)  # admin, analyst, viewer
    token_version = Column(Integer, default=1, nullable=False)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    projects = relationship("Project", back_populates="owner", cascade="all, delete-orphan")
    datasets = relationship("Dataset", back_populates="owner", cascade="all, delete-orphan")


class Project(Base):
    __tablename__ = "projects"

    id = Column(String(36), primary_key=True, default=new_uuid)
    user_id = Column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    name = Column(String(255), nullable=False)
    description = Column(Text, default="")
    created_at = Column(DateTime(timezone=True), default=utcnow)

    owner = relationship("User", back_populates="projects")
    datasets = relationship("Dataset", back_populates="project")


class Dataset(Base):
    __tablename__ = "datasets"

    id = Column(String(36), primary_key=True, default=new_uuid)
    user_id = Column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    project_id = Column(String(36), ForeignKey("projects.id"), nullable=True, index=True)
    name = Column(String(255), nullable=False)
    original_filename = Column(String(255), nullable=False)
    file_type = Column(String(32), nullable=False)
    file_size_bytes = Column(Integer, default=0)
    original_path = Column(String(512), nullable=False)
    cleaned_path = Column(String(512), nullable=True)
    transformed_path = Column(String(512), nullable=True)
    row_count = Column(Integer, default=0)
    column_count = Column(Integer, default=0)
    detected_domain = Column(String(128), default="General")
    created_at = Column(DateTime(timezone=True), default=utcnow)

    owner = relationship("User", back_populates="datasets")
    project = relationship("Project", back_populates="datasets")
    analyses = relationship("AnalysisRun", back_populates="dataset", cascade="all, delete-orphan")


class AnalysisRun(Base):
    __tablename__ = "analysis_runs"

    id = Column(String(36), primary_key=True, default=new_uuid)
    dataset_id = Column(String(36), ForeignKey("datasets.id"), nullable=False, index=True)
    user_id = Column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    status = Column(String(32), default="pending")  # pending, running, completed, failed
    current_step = Column(Integer, default=0)
    progress_percent = Column(Integer, default=0)
    data_quality_score = Column(Float, default=0.0)
    detected_domain = Column(String(128), default="General")
    error_message = Column(Text, nullable=True)

    # Structured outputs from the 7 agents
    understanding_output = Column(JSON, nullable=True)
    cleaning_output = Column(JSON, nullable=True)
    transformation_output = Column(JSON, nullable=True)
    eda_output = Column(JSON, nullable=True)
    statistical_output = Column(JSON, nullable=True)
    visualization_output = Column(JSON, nullable=True)
    insights_output = Column(JSON, nullable=True)

    pdf_report_path = Column(String(512), nullable=True)
    excel_report_path = Column(String(512), nullable=True)

    started_at = Column(DateTime(timezone=True), nullable=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    dataset = relationship("Dataset", back_populates="analyses")
    agent_logs = relationship("AgentExecutionLog", back_populates="analysis", cascade="all, delete-orphan")
    chat_messages = relationship("ChatMessage", back_populates="analysis", cascade="all, delete-orphan")


class AgentExecutionLog(Base):
    __tablename__ = "agent_execution_logs"

    id = Column(String(36), primary_key=True, default=new_uuid)
    analysis_id = Column(String(36), ForeignKey("analysis_runs.id"), nullable=False, index=True)
    step_number = Column(Integer, nullable=False)
    agent_name = Column(String(128), nullable=False)
    status = Column(String(32), default="pending")  # pending, running, completed, failed
    current_task = Column(String(512), default="Waiting to start")
    progress_percent = Column(Integer, default=0)
    duration_seconds = Column(Float, default=0.0)
    summary = Column(Text, default="")
    reasoning = Column(Text, default="")
    details = Column(JSON, nullable=True)
    error_message = Column(Text, nullable=True)
    started_at = Column(DateTime(timezone=True), nullable=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)

    analysis = relationship("AnalysisRun", back_populates="agent_logs")


class ChatMessage(Base):
    __tablename__ = "chat_messages"

    id = Column(String(36), primary_key=True, default=new_uuid)
    analysis_id = Column(String(36), ForeignKey("analysis_runs.id"), nullable=False, index=True)
    role = Column(String(32), nullable=False)  # user, assistant
    content = Column(Text, nullable=False)
    evidence = Column(JSON, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    analysis = relationship("AnalysisRun", back_populates="chat_messages")


class Dashboard(Base):
    """Persisted Power BI-style customizable dashboard layout, visuals, filters, and theme."""
    __tablename__ = "dashboards"

    id = Column(String(36), primary_key=True, default=new_uuid)
    user_id = Column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    dataset_id = Column(String(36), ForeignKey("datasets.id"), nullable=False, index=True)
    analysis_id = Column(String(36), ForeignKey("analysis_runs.id"), nullable=True, index=True)
    name = Column(String(255), nullable=False)
    description = Column(Text, default="")
    template_domain = Column(String(128), default="General")
    theme_config = Column(JSON, nullable=True)     # companyName, mode (light/dark), primary, accent, secondary, palette
    filter_config = Column(JSON, nullable=True)    # active slicers (categorical, date range, numeric range)
    visuals = Column(JSON, nullable=False, default=list)  # list of chart configs + layout span/order
    version = Column(Integer, default=1)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class DashboardVersion(Base):
    """Immutable version snapshots for undo/restore and preserving original AI-generated dashboards."""
    __tablename__ = "dashboard_versions"

    id = Column(String(36), primary_key=True, default=new_uuid)
    dashboard_id = Column(String(36), ForeignKey("dashboards.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    version_number = Column(Integer, nullable=False)
    label = Column(String(128), default="Saved Version")
    is_ai_original = Column(Boolean, default=False)
    theme_config = Column(JSON, nullable=True)
    filter_config = Column(JSON, nullable=True)
    visuals = Column(JSON, nullable=False, default=list)
    created_at = Column(DateTime(timezone=True), default=utcnow)


class SavedMeasure(Base):
    """Reusable calculated business metrics (DAX-like safe Python metric expressions)."""
    __tablename__ = "saved_measures"

    id = Column(String(36), primary_key=True, default=new_uuid)
    user_id = Column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    dataset_id = Column(String(36), ForeignKey("datasets.id"), nullable=False, index=True)
    name = Column(String(128), nullable=False)
    expression = Column(String(512), nullable=False)   # e.g. DIVIDE(SUM(profit), SUM(revenue))
    description = Column(Text, default="")
    format_type = Column(String(32), default="number")  # number, currency, percent
    last_value = Column(Float, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class DataRelationship(Base):
    """Validated relationships between multiple uploaded tables (Data Modelling Studio)."""
    __tablename__ = "data_relationships"

    id = Column(String(36), primary_key=True, default=new_uuid)
    user_id = Column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    source_dataset_id = Column(String(36), ForeignKey("datasets.id"), nullable=False, index=True)
    source_column = Column(String(255), nullable=False)
    target_dataset_id = Column(String(36), ForeignKey("datasets.id"), nullable=False, index=True)
    target_column = Column(String(255), nullable=False)
    cardinality = Column(String(32), default="many_to_one")  # one_to_one, one_to_many, many_to_one, many_to_many
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class ScheduledJob(Base):
    """Zero-cost self-hosted scheduled analysis & data quality monitoring jobs."""
    __tablename__ = "scheduled_jobs"

    id = Column(String(36), primary_key=True, default=new_uuid)
    user_id = Column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    dataset_id = Column(String(36), ForeignKey("datasets.id"), nullable=False, index=True)
    name = Column(String(200), nullable=False)
    cadence = Column(String(32), default="daily")  # daily, weekly, monthly
    quality_alert_threshold = Column(Float, default=80.0)
    is_active = Column(Boolean, default=True)
    is_running = Column(Boolean, default=False)
    lock_owner = Column(String(64), nullable=True)
    locked_until = Column(DateTime(timezone=True), nullable=True)
    retry_count = Column(Integer, default=0)
    max_retries = Column(Integer, default=3)
    last_status = Column(String(32), default="idle")
    last_error = Column(Text, nullable=True)
    last_run_at = Column(DateTime(timezone=True), nullable=True)
    next_run_at = Column(DateTime(timezone=True), nullable=True)
    run_count = Column(Integer, default=0)
    created_at = Column(DateTime(timezone=True), default=utcnow)


class AlertRecord(Base):
    """Persistent data quality and pipeline failure alerts."""
    __tablename__ = "alert_records"

    id = Column(String(36), primary_key=True, default=new_uuid)
    user_id = Column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    job_id = Column(String(36), ForeignKey("scheduled_jobs.id", ondelete="CASCADE"), nullable=True, index=True)
    analysis_id = Column(String(36), ForeignKey("analysis_runs.id"), nullable=True, index=True)
    severity = Column(String(16), default="warning")  # info, warning, critical
    message = Column(Text, nullable=False)
    is_acknowledged = Column(Boolean, default=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)


class RevokedToken(Base):
    """Persistent JWT revocation blocklist surviving restarts and multi-worker deployments."""
    __tablename__ = "revoked_tokens"

    jti = Column(String(64), primary_key=True)
    user_id = Column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    expires_at = Column(DateTime(timezone=True), nullable=True, index=True)
    revoked_at = Column(DateTime(timezone=True), default=utcnow)


class AuthRateLimitEvent(Base):
    """Atomic fixed-window DB rate-limit counter (shared across workers when Redis is unavailable)."""
    __tablename__ = "auth_rate_limit_windows"

    bucket_key = Column(String(128), primary_key=True)  # "{client_ip}:{window_epoch}"
    count = Column(Integer, default=0, nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False, index=True)


class SchedulerHeartbeat(Base):
    """Live heartbeat emitted by active scheduler process(es) for honest /api/ready reporting."""
    __tablename__ = "scheduler_heartbeats"

    worker_id = Column(String(64), primary_key=True)
    last_beat_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    status = Column(String(32), default="active", nullable=False)


class FeedbackItem(Base):
    """User-submitted feedback, feature requests, bug reports, and admin triage workflow."""
    __tablename__ = "feedback_items"

    id = Column(String(36), primary_key=True, default=new_uuid)
    user_id = Column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    category = Column(String(32), nullable=False, index=True)  # feature_request, bug_report, ui_ux, performance, general
    title = Column(String(200), nullable=False)
    description = Column(Text, nullable=False)
    page_reference = Column(String(128), nullable=True)
    status = Column(String(32), default="submitted", nullable=False, index=True)  # submitted, under_review, planned, in_progress, completed, declined
    priority = Column(String(16), default="medium", nullable=False, index=True)  # low, medium, high, critical
    screenshot_path = Column(String(1024), nullable=True)
    screenshot_filename = Column(String(255), nullable=True)
    internal_notes = Column(Text, default="", nullable=False)  # Admin-only; never exposed to regular users
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    user = relationship("User")


class MultiDatasetWorkspace(Base):
    """Persists multi-dataset upload batches, chosen analysis mode (separate/combined/union), join config & outputs."""
    __tablename__ = "multi_dataset_workspaces"

    id = Column(String(36), primary_key=True, default=new_uuid)
    user_id = Column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    name = Column(String(255), nullable=False)
    mode = Column(String(32), default="pending", nullable=False)  # pending, separate, combined, union
    source_dataset_ids = Column(JSON, nullable=False, default=list)
    combined_dataset_id = Column(String(36), ForeignKey("datasets.id", ondelete="SET NULL"), nullable=True, index=True)
    join_config = Column(JSON, nullable=True)
    analysis_links = Column(JSON, nullable=False, default=list)  # [{dataset_id, dataset_name, analysis_id, is_combined}]
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    owner = relationship("User")


class CleaningSession(Base):
    """Persists per-dataset manual & AI-assisted cleaning mode, undo/redo history, and saved configurations."""
    __tablename__ = "cleaning_sessions"

    id = Column(String(36), primary_key=True, default=new_uuid)
    user_id = Column(String(36), ForeignKey("users.id"), nullable=False, index=True)
    dataset_id = Column(String(36), ForeignKey("datasets.id", ondelete="CASCADE"), nullable=False, index=True)
    mode = Column(String(32), default="automatic", nullable=False)  # automatic, manual, ai_assisted
    working_path = Column(String(1024), nullable=True)
    operations = Column(JSON, nullable=False, default=list)  # Ordered applied steps + snapshot paths
    cursor = Column(Integer, default=0, nullable=False)  # Current index in operations (supports undo/redo)
    saved_configs = Column(JSON, nullable=False, default=list)  # Named reusable cleaning recipes
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    owner = relationship("User")
    dataset = relationship("Dataset")
