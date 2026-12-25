import logging
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, TypedDict
from sqlalchemy.orm import Session

from app.agents.base import BaseAgent
from app.agents.data_cleaning import DataCleaningAgent
from app.agents.data_transformation import DataTransformationAgent
from app.agents.data_understanding import DataUnderstandingAgent
from app.agents.eda_agent import EDAAgent
from app.agents.insight_reporting import InsightReportingAgent
from app.agents.statistical_analysis import StatisticalAnalysisAgent
from app.agents.visualization_agent import VisualizationAgent
from app.config import get_settings
from app.database import SessionLocal
from app.models import AgentExecutionLog, AnalysisRun, Dataset
from app.services.file_processor import load_dataset, save_dataframe

logger = logging.getLogger(__name__)

AGENTS: List[BaseAgent] = [
    DataUnderstandingAgent(),
    DataCleaningAgent(),
    DataTransformationAgent(),
    EDAAgent(),
    StatisticalAnalysisAgent(),
    VisualizationAgent(),
    InsightReportingAgent(),
]

STEP_FIELD_MAP = {
    1: "understanding_output",
    2: "cleaning_output",
    3: "transformation_output",
    4: "eda_output",
    5: "statistical_output",
    6: "visualization_output",
    7: "insights_output",
}


class PipelineState(TypedDict, total=False):
    analysis_id: str
    context: Dict[str, Any]
    failed: bool
    error: str


class AgentOrchestrator:
    """Controls the 7-step autonomous workflow using LangGraph when available."""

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

    def _execute_single_agent(self, db: Session, analysis: AnalysisRun, dataset: Dataset, agent: BaseAgent, context: Dict[str, Any]) -> None:
        log = (
            db.query(AgentExecutionLog)
            .filter(
                AgentExecutionLog.analysis_id == analysis.id,
                AgentExecutionLog.step_number == agent.step_number,
            )
            .first()
        )
        # Skip already-completed steps when resuming a workflow
        field_name = STEP_FIELD_MAP[agent.step_number]
        if log and log.status == "completed" and getattr(analysis, field_name) is not None:
            context[field_name] = getattr(analysis, field_name)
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

        # Retry up to 2 times for resilience
        last_exc = None
        for attempt in range(2):
            try:
                output = agent.run(context)
                duration = round(time.perf_counter() - start_ts, 3)
                context[field_name] = output.data
                setattr(analysis, field_name, output.data)

                # Persist cleaned & transformed datasets without touching original file
                if agent.step_number == 1:
                    domain = output.data.get("detected_domain", "General Analytics")
                    analysis.detected_domain = domain
                    dataset.detected_domain = domain
                elif agent.step_number == 2 and "cleaned_df" in context:
                    cleaned_path = self.settings.storage_path / "cleaned" / f"{dataset.id}_cleaned.csv"
                    dataset.cleaned_path = save_dataframe(context["cleaned_df"], cleaned_path)
                    analysis.data_quality_score = float(output.data.get("data_quality_score", 0.0))
                elif agent.step_number == 3 and "transformed_df" in context:
                    transformed_path = self.settings.storage_path / "transformed" / f"{dataset.id}_transformed.csv"
                    dataset.transformed_path = save_dataframe(context["transformed_df"], transformed_path)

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
        """Execute (or resume) the full 7-step autonomous workflow in a fresh DB session."""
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

            original_df = load_dataset(dataset.original_path, dataset.file_type)
            context: Dict[str, Any] = {
                "original_df": original_df,
                "cleaned_df": load_dataset(dataset.cleaned_path, "csv") if dataset.cleaned_path and Path(dataset.cleaned_path).exists() else original_df.copy(),
                "transformed_df": load_dataset(dataset.transformed_path, "csv") if dataset.transformed_path and Path(dataset.transformed_path).exists() else original_df.copy(),
            }

            # Build and execute LangGraph StateGraph if installed, else sequential fallback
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
