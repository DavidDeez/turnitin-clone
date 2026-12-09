from __future__ import annotations

from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.models import Source, User
from app.db.session import get_db
from app.schemas.document import CorpusSourceResponse

router = APIRouter(prefix="/corpus", tags=["Reference Corpus"])


@router.get("", response_model=List[CorpusSourceResponse])
def list_corpus_sources(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(Source)
        .filter(Source.owner_user_id == current_user.id)
        .order_by(Source.retrieved_at.desc())
        .limit(100)
        .all()
    )
    return [
        CorpusSourceResponse(
            id=s.id,
            source_scope=s.source_scope,
            title=s.title,
            url=s.url,
            document_id=s.document_id,
            published_at=s.published_at,
            retrieved_at=s.retrieved_at,
            word_count=len((s.content_text or "").split()),
        )
        for s in rows
    ]


@router.delete("/{source_id}", status_code=status.HTTP_200_OK)
def delete_corpus_source(
    source_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = (
        db.query(Source)
        .filter(Source.id == source_id, Source.owner_user_id == current_user.id)
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Corpus source not found.")
    db.delete(row)
    db.commit()
    return {"deleted": True, "source_id": source_id}
