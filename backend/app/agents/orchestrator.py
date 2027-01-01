import logging
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, TypedDict
from sqlalchemy.orm import Session

from app.agents.base import BaseAgent
from app.agents.consolidated_agents import AnalyticsStatsAgent, DataPrepAgent
from app.agents.insight_reporting import InsightReportingAgent
from app.agents.visualization_agent import VisualizationAgent
from app.config import get_settings
from app.database import SessionLocal
from app.models import AgentExecutionLog, AnalysisRun, Dataset
from app.services.dashboard_engine import invalidate_dataset_cache
from app.services.file_processor import (
    invalidate_preview_cache,
    load_dataset,
    persist_dataset_file_blob,
    restore_dataset_file_from_blob,
    save_dataframe,
)

logger = logging.getLogger(__name__)


def _make_viz_agent() -> BaseAgent:
    a = VisualizationAgent()
    a.step_number = 3
    return a


def _make_insight_agent() -> BaseAgent:
    a = InsightReportingAgent()
    a.step_number = 4
    return a


# 4 Cost-Optimized Consolidated Agents covering the full 7-stage analytics lifecycle
AGENTS: List[BaseAgent] = [
    DataPrepAgent(),        # Step 1: Understanding + Cleaning + Transformation
    AnalyticsStatsAgent(),  # Step 2: EDA + Statistical Hypothesis Testing
    _make_viz_agent(),      # Step 3: Dynamic Visualization Selection
    _make_insight_agent(),  # Step 4: Executive Insights & Reporting
]


class PipelineState(TypedDict, total=False):
    analysis_id: str
    context: Dict[str, Any]
    failed: bool
    error: str


class AgentOrchestrator:
    """Controls the 4-agent autonomous workflow using LangGraph when available."""

    def __init__(self):
        self.settings = get_settings()

    def initialize_logs(self, db: Session, analysis: AnalysisRun) -> None:
        existing = db.query(AgentExecutionLog).filter(AgentExecutionLog.analysis_id == analysis.id).all()
        if existing:
            return
        for agent in AGENTS:
            db.add(
                AgentExecutionLog(
                    analysis_id=analysis.id,
                    step_number=agent.step_number,
                    agent_name=agent.agent_name,
                    status="pending",
                    current_task=agent.task_description,
                    progress_percent=0,
                )
            )
        db.commit()

    def _is_step_cached(self, analysis: AnalysisRun, step_number: int) -> bool:
        if step_number == 1:
            return analysis.understanding_output is not None and analysis.cleaning_output is not None and analysis.transformation_output is not None
        if step_number == 2:
            return analysis.eda_output is not None and analysis.statistical_output is not None
        if step_number == 3:
            return analysis.visualization_output is not None
        if step_number == 4:
            return analysis.insights_output is not None
        return False

    def _hydrate_context_from_db(self, analysis: AnalysisRun, step_number: int, context: Dict[str, Any]) -> None:
        if step_number == 1:
            context["understanding_output"] = analysis.understanding_output
            context["cleaning_output"] = analysis.cleaning_output
            context["transformation_output"] = analysis.transformation_output
        elif step_number == 2:
            context["eda_output"] = analysis.eda_output
            context["statistical_output"] = analysis.statistical_output
        elif step_number == 3:
            context["visualization_output"] = analysis.visualization_output
        elif step_number == 4:
            context["insights_output"] = analysis.insights_output

    def _execute_single_agent(self, db: Session, analysis: AnalysisRun, dataset: Dataset, agent: BaseAgent, context: Dict[str, Any]) -> None:
        log = (
            db.query(AgentExecutionLog)
            .filter(
                AgentExecutionLog.analysis_id == analysis.id,
                AgentExecutionLog.step_number == agent.step_number,
            )
            .first()
        )
        if log and log.status == "completed" and self._is_step_cached(analysis, agent.step_number):
            self._hydrate_context_from_db(analysis, agent.step_number, context)
            return

        start_ts = time.perf_counter()
        if log:
            log.status = "running"
            log.current_task = agent.task_description
            log.progress_percent = 25
            log.started_at = datetime.now(timezone.utc)
            log.error_message = None
            db.commit()

        analysis.current_step = agent.step_number
        analysis.progress_percent = int(((agent.step_number - 1) / len(AGENTS)) * 100) + 5
        db.commit()

        last_exc = None
        for attempt in range(2):
            try:
                output = agent.run(context)
                duration = round(time.perf_counter() - start_ts, 3)

                if agent.step_number == 1:
                    analysis.understanding_output = output.data["understanding_output"]
                    analysis.cleaning_output = output.data["cleaning_output"]
                    analysis.transformation_output = output.data["transformation_output"]
                    domain = analysis.understanding_output.get("detected_domain", "General Analytics")
                    analysis.detected_domain = domain
                    dataset.detected_domain = domain
                    if "cleaned_df" in context:
                        cleaned_path = self.settings.storage_path / "cleaned" / f"{dataset.id}_cleaned.csv"
                        saved_cleaned = save_dataframe(context["cleaned_df"], cleaned_path)
                        if not Path(saved_cleaned).is_file() or Path(saved_cleaned).stat().st_size == 0:
                            raise RuntimeError(f"Cleaned dataset file could not be verified at {saved_cleaned}")
                        dataset.cleaned_path = saved_cleaned
                        persist_dataset_file_blob(db, dataset.id, "cleaned", cleaned_path, "csv")
                        invalidate_dataset_cache(dataset.id)
                        invalidate_preview_cache(dataset.id)
                        analysis.data_quality_score = float(analysis.cleaning_output.get("data_quality_score", 0.0))
                    if "transformed_df" in context:
                        transformed_path = self.settings.storage_path / "transformed" / f"{dataset.id}_transformed.csv"
                        dataset.transformed_path = save_dataframe(context["transformed_df"], transformed_path)
                elif agent.step_number == 2:
                    analysis.eda_output = output.data["eda_output"]
                    analysis.statistical_output = output.data["statistical_output"]
                elif agent.step_number == 3:
                    context["visualization_output"] = output.data
                    analysis.visualization_output = output.data
                elif agent.step_number == 4:
                    context["insights_output"] = output.data
                    analysis.insights_output = output.data

                if log:
                    log.status = "completed"
                    log.progress_percent = 100
                    log.duration_seconds = duration
                    log.summary = output.summary
                    log.reasoning = output.reasoning
                    log.details = {"keys": list(output.data.keys())}
                    log.completed_at = datetime.now(timezone.utc)

                analysis.progress_percent = int((agent.step_number / len(AGENTS)) * 100)
                db.commit()
                return
            except Exception as exc:
                last_exc = exc
                logger.warning("Agent %s failed on attempt %d: %s", agent.agent_name, attempt + 1, exc)

        duration = round(time.perf_counter() - start_ts, 3)
        if log:
            log.status = "failed"
            log.duration_seconds = duration
            log.error_message = str(last_exc)
            log.completed_at = datetime.now(timezone.utc)
        analysis.status = "failed"
        analysis.error_message = f"{agent.agent_name} failed: {last_exc}"
        db.commit()
        raise RuntimeError(analysis.error_message)

    def run_workflow(self, analysis_id: str) -> None:
        """Execute (or resume) the 4-agent autonomous workflow in a fresh DB session."""
        db = SessionLocal()
        try:
            analysis = db.query(AnalysisRun).filter(AnalysisRun.id == analysis_id).first()
            if not analysis:
                return
            dataset = db.query(Dataset).filter(Dataset.id == analysis.dataset_id).first()
            if not dataset:
                analysis.status = "failed"
                analysis.error_message = "Associated dataset not found."
                db.commit()
                return

            self.initialize_logs(db, analysis)
            analysis.status = "running"
            analysis.error_message = None
            if not analysis.started_at:
                analysis.started_at = datetime.now(timezone.utc)
            db.commit()

            orig_path = Path(dataset.original_path) if dataset.original_path else None
            if orig_path and not orig_path.is_file():
                restore_dataset_file_from_blob(db, dataset.id, "original", orig_path)
            original_df = load_dataset(dataset.original_path, dataset.file_type)
            cleaned_exists = bool(dataset.cleaned_path and Path(dataset.cleaned_path).is_file())
            if not cleaned_exists and dataset.cleaned_path:
                cleaned_exists = restore_dataset_file_from_blob(db, dataset.id, "cleaned", Path(dataset.cleaned_path))
            context: Dict[str, Any] = {
                "original_df": original_df,
                "cleaned_df": load_dataset(dataset.cleaned_path, "csv") if cleaned_exists else original_df.copy(),
                "transformed_df": load_dataset(dataset.transformed_path, "csv") if dataset.transformed_path and Path(dataset.transformed_path).exists() else original_df.copy(),
            }

            try:
                from langgraph.graph import END, StateGraph

                graph = StateGraph(PipelineState)

                for agent in AGENTS:
                    def make_node(curr_agent: BaseAgent):
                        def node_fn(state: PipelineState) -> PipelineState:
                            self._execute_single_agent(db, analysis, dataset, curr_agent, state["context"])
                            return state
                        return node_fn

                    graph.add_node(agent.agent_name, make_node(agent))

                graph.set_entry_point(AGENTS[0].agent_name)
                for idx in range(len(AGENTS) - 1):
                    graph.add_edge(AGENTS[idx].agent_name, AGENTS[idx + 1].agent_name)
                graph.add_edge(AGENTS[-1].agent_name, END)

                compiled = graph.compile()
                compiled.invoke({"analysis_id": analysis_id, "context": context})
            except ImportError:
                for agent in AGENTS:
                    self._execute_single_agent(db, analysis, dataset, agent, context)

            # Strict validation gate: never mark completed/100% unless all required outputs & row accounting pass
            cleaning = analysis.cleaning_output or {}
            rows_ok = (
                cleaning.get("rows_before", 0)
                - cleaning.get("duplicate_count", 0)
                - cleaning.get("invalid_records_removed", 0)
                == cleaning.get("rows_after", -1)
            )
            outputs_ok = all([
                analysis.understanding_output,
                analysis.cleaning_output,
                analysis.transformation_output,
                analysis.eda_output,
                analysis.statistical_output,
                analysis.visualization_output,
                analysis.insights_output,
            ])
            if not (rows_ok and outputs_ok):
                analysis.status = "failed"
                analysis.error_message = "Validation gate failed: incomplete stage outputs or record accounting mismatch."
                db.commit()
                return

            analysis.status = "completed"
            analysis.progress_percent = 100
            analysis.completed_at = datetime.now(timezone.utc)
            db.commit()
        except Exception as exc:
            logger.exception("Workflow %s terminated with error: %s", analysis_id, exc)
            analysis = db.query(AnalysisRun).filter(AnalysisRun.id == analysis_id).first()
            if analysis and analysis.status != "failed":
                analysis.status = "failed"
                analysis.error_message = str(exc)
                db.commit()
        finally:
            db.close()


orchestrator = AgentOrchestrator()
