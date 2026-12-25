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
