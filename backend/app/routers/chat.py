from typing import List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import AnalysisRun, ChatMessage, Dataset, User
from app.schemas import ChatMessageOut, ChatRequest
from app.security import get_current_user
from app.services.chat_analyst import answer_analyst_question
from app.services.mongo_service import mongo_service

router = APIRouter(prefix="/api/chat", tags=["Natural Language Analyst"])


@router.get("/{analysis_id}", response_model=List[ChatMessageOut])
def get_chat_history(
    analysis_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    run = db.query(AnalysisRun).filter(AnalysisRun.id == analysis_id, AnalysisRun.user_id == current_user.id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Analysis not found.")
    msgs = (
        db.query(ChatMessage)
        .filter(ChatMessage.analysis_id == analysis_id)
        .order_by(ChatMessage.created_at.asc())
        .all()
    )
    return [ChatMessageOut.model_validate(m) for m in msgs]


@router.post("/{analysis_id}", response_model=ChatMessageOut)
def ask_analyst(
    analysis_id: str,
    payload: ChatRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    run = db.query(AnalysisRun).filter(AnalysisRun.id == analysis_id, AnalysisRun.user_id == current_user.id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Analysis not found.")
    if run.status != "completed":
        raise HTTPException(status_code=400, detail="Please wait until the 7-step analysis completes before chatting.")
    dataset = db.query(Dataset).filter(Dataset.id == run.dataset_id).first()
    if not dataset:
        raise HTTPException(status_code=404, detail="Dataset not found.")

    user_msg = ChatMessage(analysis_id=analysis_id, role="user", content=payload.question.strip())
    db.add(user_msg)
    db.flush()

    answer, evidence = answer_analyst_question(run, dataset, payload.question.strip())
    assistant_msg = ChatMessage(
        analysis_id=analysis_id,
        role="assistant",
        content=answer,
        evidence=evidence,
    )
    db.add(assistant_msg)
    db.commit()
    db.refresh(assistant_msg)

    # Mirror AI Analyst conversation turns & activity to MongoDB Atlas when configured
    mongo_service.save_conversation_turn(current_user.id, analysis_id, "user", payload.question.strip())
    mongo_service.save_conversation_turn(current_user.id, analysis_id, "assistant", answer, evidence=evidence)
    mongo_service.log_activity(
        current_user.id,
        "ai_analyst_query",
        {"analysis_id": analysis_id, "dataset_id": dataset.id},
    )

    return ChatMessageOut.model_validate(assistant_msg)


@router.delete("/{analysis_id}")
def clear_chat_history(
    analysis_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Clear AI Analyst conversation history for a user-owned analysis run."""
    run = db.query(AnalysisRun).filter(AnalysisRun.id == analysis_id, AnalysisRun.user_id == current_user.id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Analysis not found.")
    deleted = db.query(ChatMessage).filter(ChatMessage.analysis_id == analysis_id).delete()
    db.commit()
    mongo_service.log_activity(current_user.id, "chat_cleared", {"analysis_id": analysis_id, "deleted": deleted})
    return {"status": "cleared", "deleted": deleted}
