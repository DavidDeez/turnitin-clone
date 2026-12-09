from __future__ import annotations

from typing import List

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.rate_limit import rate_limit_dependency
from app.db.models import AnalysisJob, Document, User
from app.db.session import get_db
from app.schemas.analysis import AnalysisJobCreateRequest, AnalysisJobResponse
from app.services.pipeline import execute_analysis_job

router = APIRouter(prefix="/analyses", tags=["Analyses"])


def _serialize_job(job: AnalysisJob) -> AnalysisJobResponse:
    return AnalysisJobResponse(
        id=job.id,
        document_id=job.document_id,
        document_title=job.document.title if job.document else "",
        status=job.status,
        progress=job.progress,
        current_stage=job.current_stage,
        cancel_requested=job.cancel_requested,
        config_json=job.config_json or {},
        engine_versions_json=job.engine_versions_json or {},
        error_message=job.error_message,
        report_id=job.report.id if job.report else None,
        started_at=job.started_at,
        completed_at=job.completed_at,
        created_at=job.created_at,
    )


@router.post("", response_model=AnalysisJobResponse, status_code=status.HTTP_202_ACCEPTED)
def create_analysis_job(
    payload: AnalysisJobCreateRequest,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _: None = Depends(rate_limit_dependency),
):
    doc = (
        db.query(Document)
        .filter(Document.id == payload.document_id, Document.user_id == current_user.id)
        .first()
    )
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")

    job = AnalysisJob(
        document_id=doc.id,
        user_id=current_user.id,
        status="queued",
        progress=5,
        current_stage="Queued for multi-engine analysis",
        config_json=payload.config.model_dump(),
    )
    db.add(job)
    db.commit()
    db.refresh(job)

    background_tasks.add_task(execute_analysis_job, job.id)
    return _serialize_job(job)


@router.get("", response_model=List[AnalysisJobResponse])
def list_analysis_jobs(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    jobs = (
        db.query(AnalysisJob)
        .filter(AnalysisJob.user_id == current_user.id)
        .order_by(AnalysisJob.created_at.desc())
        .limit(50)
        .all()
    )
    return [_serialize_job(j) for j in jobs]


@router.get("/{job_id}", response_model=AnalysisJobResponse)
def get_analysis_job(
    job_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    job = (
        db.query(AnalysisJob)
        .filter(AnalysisJob.id == job_id, AnalysisJob.user_id == current_user.id)
        .first()
    )
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Analysis job not found.")
    return _serialize_job(job)


@router.post("/{job_id}/cancel", response_model=AnalysisJobResponse)
def cancel_analysis_job(
    job_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    job = (
        db.query(AnalysisJob)
        .filter(AnalysisJob.id == job_id, AnalysisJob.user_id == current_user.id)
        .first()
    )
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Analysis job not found.")
    if job.status in {"completed", "failed", "cancelled"}:
        return _serialize_job(job)

    job.cancel_requested = True
    if job.status == "queued":
        job.status = "cancelled"
        job.current_stage = "Cancelled by user"
    db.commit()
    db.refresh(job)
    return _serialize_job(job)
