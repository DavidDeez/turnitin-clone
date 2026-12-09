from __future__ import annotations

import hashlib
import os
import re
import uuid
from pathlib import Path
from typing import Tuple

from app.core.config import get_settings

SAFE_FILENAME_RE = re.compile(r"[^A-Za-z0-9._-]+")


def sanitize_filename(filename: str) -> str:
    base = os.path.basename(filename or "document")
    cleaned = SAFE_FILENAME_RE.sub("_", base).strip("._")
    return cleaned[:120] or "document"


def compute_sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def save_uploaded_bytes(user_id: str, original_filename: str, data: bytes) -> Tuple[str, str]:
    """Persist uploaded bytes outside web root with a non-executable random name."""
    settings = get_settings()
    user_dir = Path(settings.upload_dir) / user_id
    user_dir.mkdir(parents=True, exist_ok=True)
    safe_name = sanitize_filename(original_filename)
    ext = Path(safe_name).suffix.lower()
    stored_name = f"{uuid.uuid4().hex}{ext}.bin"
    full_path = user_dir / stored_name
    full_path.write_bytes(data)
    return str(full_path), compute_sha256(data)


def save_artifact_bytes(analysis_id: str, filename: str, data: bytes) -> str:
    settings = get_settings()
    art_dir = Path(settings.artifact_dir) / analysis_id
    art_dir.mkdir(parents=True, exist_ok=True)
    safe_name = sanitize_filename(filename)
    full_path = art_dir / safe_name
    full_path.write_bytes(data)
    return str(full_path)


def delete_file_safely(path: str | None) -> None:
    if not path:
        return
    try:
        p = Path(path)
        if p.exists() and p.is_file():
            p.unlink()
    except OSError:
        pass
