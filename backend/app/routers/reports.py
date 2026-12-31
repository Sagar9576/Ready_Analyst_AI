from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import AnalysisRun, Dataset, User
from app.security import get_current_user
from app.services.report_generator import generate_excel_report, generate_pdf_report

router = APIRouter(prefix="/api/reports", tags=["Reports"])


@router.get("/{analysis_id}/pdf")
def download_pdf_report(
    analysis_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    run = db.query(AnalysisRun).filter(AnalysisRun.id == analysis_id, AnalysisRun.user_id == current_user.id).first()
    if not run or run.status != "completed":
        raise HTTPException(status_code=404, detail="Completed analysis not found.")
    dataset = db.query(Dataset).filter(Dataset.id == run.dataset_id).first()
    if not dataset:
        raise HTTPException(status_code=404, detail="Dataset not found.")

    try:
        run.pdf_report_path = generate_pdf_report(run, dataset)
        db.commit()
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))

    return FileResponse(
        path=run.pdf_report_path,
        media_type="application/pdf",
        filename=f"{dataset.name}_Ready Analyst_Report.pdf",
    )


@router.get("/{analysis_id}/excel")
def download_excel_report(
    analysis_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    run = db.query(AnalysisRun).filter(AnalysisRun.id == analysis_id, AnalysisRun.user_id == current_user.id).first()
    if not run or run.status != "completed":
        raise HTTPException(status_code=404, detail="Completed analysis not found.")
    dataset = db.query(Dataset).filter(Dataset.id == run.dataset_id).first()
    if not dataset:
        raise HTTPException(status_code=404, detail="Dataset not found.")

    try:
        run.excel_report_path = generate_excel_report(run, dataset)
        db.commit()
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))

    return FileResponse(
        path=run.excel_report_path,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        filename=f"{dataset.name}_Ready Analyst_Report.xlsx",
    )
