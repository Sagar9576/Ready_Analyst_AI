from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import AnalysisRun, Dataset, User
from app.security import get_current_user
from app.services.advanced_analytics import run_advanced_analytics
from app.services.bi_engine import (
    build_pivot_table,
    compute_forecast,
    compute_mis_kpi_tracker,
    run_safe_sql,
)
from app.services.dashboard_engine import load_active_dataframe

router = APIRouter(prefix="/api/bi", tags=["BI, SQL & MIS Studio"])


class SqlQueryRequest(BaseModel):
    query: str = Field(min_length=6, max_length=4000)


class PivotRequest(BaseModel):
    index_col: str
    value_col: str
    aggfunc: str = "sum"
    columns_col: Optional[str] = None


def _get_analysis_and_dataset(analysis_id: str, db: Session, current_user: User):
    run = db.query(AnalysisRun).filter(AnalysisRun.id == analysis_id, AnalysisRun.user_id == current_user.id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Analysis not found.")
    dataset = db.query(Dataset).filter(Dataset.id == run.dataset_id).first()
    if not dataset:
        raise HTTPException(status_code=404, detail="Dataset not found.")
    return run, dataset


@router.post("/{analysis_id}/sql")
def execute_sql_query(
    analysis_id: str,
    payload: SqlQueryRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _, dataset = _get_analysis_and_dataset(analysis_id, db, current_user)
    try:
        return run_safe_sql(dataset, payload.query)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/{analysis_id}/pivot")
def generate_pivot(
    analysis_id: str,
    payload: PivotRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _, dataset = _get_analysis_and_dataset(analysis_id, db, current_user)
    try:
        return build_pivot_table(
            dataset,
            index_col=payload.index_col,
            value_col=payload.value_col,
            aggfunc=payload.aggfunc,
            columns_col=payload.columns_col,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.get("/{analysis_id}/forecast")
def get_forecast(
    analysis_id: str,
    periods: int = Query(default=6, ge=1, le=24),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    run, dataset = _get_analysis_and_dataset(analysis_id, db, current_user)
    return compute_forecast(dataset, run, periods=periods)


@router.get("/{analysis_id}/mis-tracker")
def get_mis_tracker(
    analysis_id: str,
    benchmark_target: Optional[float] = Query(default=None, gt=0),
    platinum_rate: float = Query(default=0.10, ge=0.0, le=1.0),
    gold_rate: float = Query(default=0.06, ge=0.0, le=1.0),
    silver_rate: float = Query(default=0.03, ge=0.0, le=1.0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    run, dataset = _get_analysis_and_dataset(analysis_id, db, current_user)
    return compute_mis_kpi_tracker(
        dataset,
        run,
        custom_benchmark=benchmark_target,
        platinum_rate=platinum_rate,
        gold_rate=gold_rate,
        silver_rate=silver_rate,
    )


@router.get("/{analysis_id}/advanced-analytics")
def get_advanced_analytics(
    analysis_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    run, dataset = _get_analysis_and_dataset(analysis_id, db, current_user)
    df = load_active_dataframe(dataset)
    return run_advanced_analytics(df, run.understanding_output or {})
