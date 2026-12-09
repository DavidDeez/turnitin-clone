from __future__ import annotations

from datetime import datetime, timezone
from typing import List

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.rate_limit import rate_limit_dependency
from app.core.storage import compute_sha256, delete_file_safely, save_uploaded_bytes
from app.db.models import Document, DocumentVersion, Source, UsageRecord, User
from app.db.session import get_db
from app.schemas.document import DocumentResponse, TextSubmissionRequest, UrlSubmissionRequest
from app.services.parser import (
    DocumentValidationError,
    fetch_and_parse_url,
    parse_uploaded_file,
)

router = APIRouter(prefix="/documents", tags=["Documents"])


def _check_monthly_quota(db: Session, user: User) -> None:
    now = datetime.now(timezone.utc)
    month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    used = (
        db.query(UsageRecord)
        .filter(
            UsageRecord.user_id == user.id,
            UsageRecord.action == "document_upload",
            UsageRecord.created_at >= month_start,
        )
        .count()
    )
    if used >= user.monthly_document_limit:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Monthly document limit ({user.monthly_document_limit}) reached.",
        )


def _index_document_into_user_corpus(db: Session, user: User, doc: Document) -> None:
    if not user.allow_corpus_indexing and not doc.is_reference_corpus:
        return
    if not doc.extracted_text or len(doc.extracted_text.strip()) < 40:
        return
    scope = "local_reference" if doc.is_reference_corpus else "user_document"
    db.add(
        Source(
            owner_user_id=user.id,
            source_scope=scope,
            title=doc.title,
            url=doc.source_url,
            document_id=doc.id,
            content_text=doc.extracted_text,
            sha256_hash=doc.sha256_hash,
        )
    )


@router.post("/upload", response_model=DocumentResponse, status_code=status.HTTP_201_CREATED)
async def upload_document(
    file: UploadFile = File(...),
    title: str | None = Form(default=None),
    is_reference_corpus: bool = Form(default=False),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _: None = Depends(rate_limit_dependency),
):
    _check_monthly_quota(db, current_user)
    raw_bytes = await file.read()
    try:
        parsed = parse_uploaded_file(file.filename or "upload.txt", file.content_type, raw_bytes)
    except DocumentValidationError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    storage_path, digest = save_uploaded_bytes(current_user.id, file.filename or "upload", raw_bytes)
    doc_title = (title or file.filename or "Untitled Document").strip()[:250]
    source_type = "image" if parsed.mime_type.startswith("image/") else "upload"

    doc = Document(
        user_id=current_user.id,
        title=doc_title,
        original_filename=file.filename,
        source_type=source_type,
        mime_type=parsed.mime_type,
        file_size_bytes=len(raw_bytes),
        sha256_hash=digest,
        storage_path=storage_path,
        extracted_text=parsed.extracted_text,
        word_count=parsed.word_count,
        char_count=parsed.char_count,
        page_count=parsed.page_count,
        embedded_image_count=len(parsed.embedded_images),
        metadata_json=parsed.metadata,
        is_reference_corpus=is_reference_corpus,
    )
    db.add(doc)
    db.flush()
    db.add(
        DocumentVersion(
            document_id=doc.id,
            version_number=1,
            sha256_hash=digest,
            extracted_text=parsed.extracted_text,
            word_count=parsed.word_count,
        )
    )
    db.add(
        UsageRecord(
            user_id=current_user.id,
            action="document_upload",
            document_id=doc.id,
            words_processed=parsed.word_count,
            images_processed=len(parsed.embedded_images),
        )
    )
    _index_document_into_user_corpus(db, current_user, doc)
    db.commit()
    db.refresh(doc)
    return DocumentResponse.model_validate(doc)


@router.post("/text", response_model=DocumentResponse, status_code=status.HTTP_201_CREATED)
def submit_text_document(
    payload: TextSubmissionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _: None = Depends(rate_limit_dependency),
):
    _check_monthly_quota(db, current_user)
    clean_text = payload.text.replace("\r\n", "\n").strip()
    raw_bytes = clean_text.encode("utf-8")
    digest = compute_sha256(raw_bytes)
    words = len(clean_text.split())

    doc = Document(
        user_id=current_user.id,
        title=payload.title.strip(),
        original_filename=None,
        source_type="text",
        mime_type="text/plain",
        file_size_bytes=len(raw_bytes),
        sha256_hash=digest,
        storage_path=None,
        extracted_text=clean_text,
        word_count=words,
        char_count=len(clean_text),
        page_count=max(1, len(clean_text) // 2500 + 1),
        embedded_image_count=0,
        metadata_json={"submitted_via": "direct_text"},
        is_reference_corpus=payload.is_reference_corpus,
    )
    db.add(doc)
    db.flush()
    db.add(
        DocumentVersion(
            document_id=doc.id,
            version_number=1,
            sha256_hash=digest,
            extracted_text=clean_text,
            word_count=words,
        )
    )
    db.add(
        UsageRecord(
            user_id=current_user.id,
            action="document_upload",
            document_id=doc.id,
            words_processed=words,
        )
    )
    _index_document_into_user_corpus(db, current_user, doc)
    db.commit()
    db.refresh(doc)
    return DocumentResponse.model_validate(doc)


@router.post("/url", response_model=DocumentResponse, status_code=status.HTTP_201_CREATED)
def submit_url_document(
    payload: UrlSubmissionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _: None = Depends(rate_limit_dependency),
):
    _check_monthly_quota(db, current_user)
    url_str = str(payload.url)
    try:
        fetched_title, parsed = fetch_and_parse_url(url_str)
    except DocumentValidationError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    raw_bytes = parsed.extracted_text.encode("utf-8")
    digest = compute_sha256(raw_bytes)
    doc = Document(
        user_id=current_user.id,
        title=(payload.title or fetched_title).strip()[:250],
        original_filename=None,
        source_type="url",
        mime_type=parsed.mime_type,
        file_size_bytes=len(raw_bytes),
        sha256_hash=digest,
        storage_path=None,
        source_url=url_str,
        extracted_text=parsed.extracted_text,
        word_count=parsed.word_count,
        char_count=parsed.char_count,
        page_count=parsed.page_count,
        embedded_image_count=0,
        metadata_json=parsed.metadata,
        is_reference_corpus=payload.is_reference_corpus,
    )
    db.add(doc)
    db.flush()
    db.add(
        DocumentVersion(
            document_id=doc.id,
            version_number=1,
            sha256_hash=digest,
            extracted_text=parsed.extracted_text,
            word_count=parsed.word_count,
        )
    )
    db.add(
        UsageRecord(
            user_id=current_user.id,
            action="document_upload",
            document_id=doc.id,
            words_processed=parsed.word_count,
        )
    )
    _index_document_into_user_corpus(db, current_user, doc)
    db.commit()
    db.refresh(doc)
    return DocumentResponse.model_validate(doc)


@router.get("", response_model=List[DocumentResponse])
def list_documents(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    docs = (
        db.query(Document)
        .filter(Document.user_id == current_user.id)
        .order_by(Document.created_at.desc())
        .limit(100)
        .all()
    )
    return [DocumentResponse.model_validate(d) for d in docs]


@router.delete("/{document_id}", status_code=status.HTTP_200_OK)
def delete_document(
    document_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = (
        db.query(Document)
        .filter(Document.id == document_id, Document.user_id == current_user.id)
        .first()
    )
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found.")
    delete_file_safely(doc.storage_path)
    db.delete(doc)
    db.commit()
    return {"deleted": True, "document_id": document_id}
