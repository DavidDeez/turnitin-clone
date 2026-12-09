from __future__ import annotations

import io
import ipaddress
import re
import socket
import zipfile
from dataclasses import dataclass, field
from html.parser import HTMLParser
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urlparse

import fitz  # PyMuPDF
import httpx
from docx import Document as DocxDocument
from PIL import Image

from app.core.config import get_settings

ALLOWED_EXTENSIONS = {".pdf", ".docx", ".txt", ".png", ".jpg", ".jpeg", ".webp"}
ALLOWED_MIME_TYPES = {
    "application/pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "text/plain",
    "image/png",
    "image/jpeg",
    "image/webp",
    "application/octet-stream",  # verified via magic bytes & extension
}
IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp"}


class DocumentValidationError(ValueError):
    """Raised when an uploaded file or URL fails security or format validation."""


@dataclass
class ExtractedImageBlob:
    label: str
    data: bytes
    extension: str
    mime_type: str


@dataclass
class ParsedDocument:
    extracted_text: str
    word_count: int
    char_count: int
    page_count: int
    mime_type: str
    embedded_images: List[ExtractedImageBlob] = field(default_factory=list)
    metadata: Dict[str, Any] = field(default_factory=dict)


def _count_words(text: str) -> int:
    return len(re.findall(r"\b\w+\b", text))


def validate_upload(filename: str, content_type: Optional[str], data: bytes) -> Tuple[str, str]:
    """Validate size, extension, MIME type, and file magic bytes. Never executes uploaded content."""
    settings = get_settings()
    if not data:
        raise DocumentValidationError("Uploaded file is empty.")
    if len(data) > settings.max_upload_bytes:
        raise DocumentValidationError(
            f"File exceeds maximum allowed size of {settings.max_upload_size_mb} MB."
        )

    ext = Path(filename or "").suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise DocumentValidationError(
            f"Unsupported file extension '{ext}'. Allowed formats: PDF, DOCX, TXT, PNG, JPG, JPEG, WEBP."
        )

    mime = (content_type or "application/octet-stream").split(";")[0].strip().lower()
    if mime not in ALLOWED_MIME_TYPES:
        raise DocumentValidationError(f"Unsupported MIME type '{mime}'.")

    # Magic-byte verification
    if ext == ".pdf":
        if not data.startswith(b"%PDF-"):
            raise DocumentValidationError("File signature does not match a valid PDF document.")
        return ext, "application/pdf"

    if ext == ".docx":
        if not data.startswith(b"PK\x03\x04"):
            raise DocumentValidationError("File signature does not match a valid DOCX archive.")
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as zf:
                names = set(zf.namelist())
                if "word/document.xml" not in names:
                    raise DocumentValidationError("Archive is not a valid DOCX file.")
        except zipfile.BadZipFile as exc:
            raise DocumentValidationError("Corrupted DOCX archive.") from exc
        return ext, "application/vnd.openxmlformats-officedocument.wordprocessingml.document"

    if ext == ".txt":
        if b"\x00" in data[:4096]:
            raise DocumentValidationError("Binary payload detected in TXT upload.")
        return ext, "text/plain"

    if ext in IMAGE_EXTENSIONS:
        try:
            with Image.open(io.BytesIO(data)) as img:
                img.verify()
            with Image.open(io.BytesIO(data)) as img:
                fmt = (img.format or "").upper()
                if fmt not in {"PNG", "JPEG", "WEBP"}:
                    raise DocumentValidationError(f"Unsupported image encoding '{fmt}'.")
                canonical_mime = f"image/{fmt.lower()}"
                return ext, canonical_mime
        except DocumentValidationError:
            raise
        except Exception as exc:
            raise DocumentValidationError("Uploaded file is not a valid image.") from exc

    raise DocumentValidationError("Unable to validate file type.")


def parse_uploaded_file(filename: str, content_type: Optional[str], data: bytes) -> ParsedDocument:
    ext, canonical_mime = validate_upload(filename, content_type, data)

    if ext == ".txt":
        try:
            text = data.decode("utf-8")
        except UnicodeDecodeError:
            text = data.decode("latin-1", errors="replace")
        text = text.replace("\r\n", "\n").strip()
        return ParsedDocument(
            extracted_text=text,
            word_count=_count_words(text),
            char_count=len(text),
            page_count=1,
            mime_type=canonical_mime,
            metadata={"encoding": "utf-8"},
        )

    if ext == ".pdf":
        return _parse_pdf(data, canonical_mime)

    if ext == ".docx":
        return _parse_docx(data, canonical_mime)

    if ext in IMAGE_EXTENSIONS:
        blob = ExtractedImageBlob(
            label=Path(filename).name,
            data=data,
            extension=ext,
            mime_type=canonical_mime,
        )
        return ParsedDocument(
            extracted_text="",
            word_count=0,
            char_count=0,
            page_count=1,
            mime_type=canonical_mime,
            embedded_images=[blob],
            metadata={"image_only": True},
        )

    raise DocumentValidationError("Unsupported document type.")


def _parse_pdf(data: bytes, canonical_mime: str) -> ParsedDocument:
    try:
        doc = fitz.open(stream=data, filetype="pdf")
    except Exception as exc:
        raise DocumentValidationError("Failed to parse PDF document.") from exc

    pages_text: List[str] = []
    embedded_images: List[ExtractedImageBlob] = []
    max_images = 8

    try:
        page_count = len(doc)
        pdf_meta = dict(doc.metadata or {})
        for page_idx, page in enumerate(doc):
            pages_text.append(page.get_text("text"))
            if len(embedded_images) < max_images:
                for img_idx, img_info in enumerate(page.get_images(full=True)):
                    if len(embedded_images) >= max_images:
                        break
                    xref = img_info[0]
                    try:
                        base_img = doc.extract_image(xref)
                        img_bytes = base_img.get("image")
                        img_ext = (base_img.get("ext") or "png").lower()
                        if img_bytes and len(img_bytes) >= 1024:
                            mime = "image/jpeg" if img_ext in {"jpg", "jpeg"} else f"image/{img_ext}"
                            embedded_images.append(
                                ExtractedImageBlob(
                                    label=f"pdf_page_{page_idx + 1}_img_{img_idx + 1}.{img_ext}",
                                    data=img_bytes,
                                    extension=f".{img_ext}",
                                    mime_type=mime,
                                )
                            )
                    except Exception:
                        continue
    finally:
        doc.close()

    full_text = "\n\n".join(p.strip() for p in pages_text if p.strip()).strip()
    return ParsedDocument(
        extracted_text=full_text,
        word_count=_count_words(full_text),
        char_count=len(full_text),
        page_count=max(page_count, 1),
        mime_type=canonical_mime,
        embedded_images=embedded_images,
        metadata={"pdf_metadata": {k: str(v) for k, v in pdf_meta.items() if v}},
    )


def _parse_docx(data: bytes, canonical_mime: str) -> ParsedDocument:
    try:
        doc = DocxDocument(io.BytesIO(data))
    except Exception as exc:
        raise DocumentValidationError("Failed to parse DOCX document.") from exc

    paragraphs = [p.text.strip() for p in doc.paragraphs if p.text and p.text.strip()]
    for table in doc.tables:
        for row in table.rows:
            row_vals = [cell.text.strip() for cell in row.cells if cell.text.strip()]
            if row_vals:
                paragraphs.append(" | ".join(row_vals))

    embedded_images: List[ExtractedImageBlob] = []
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as zf:
            media_files = [
                n for n in zf.namelist()
                if n.startswith("word/media/") and Path(n).suffix.lower() in IMAGE_EXTENSIONS
            ]
            for idx, media_name in enumerate(media_files[:8]):
                img_bytes = zf.read(media_name)
                ext = Path(media_name).suffix.lower()
                mime = "image/jpeg" if ext in {".jpg", ".jpeg"} else f"image/{ext.lstrip('.')}"
                embedded_images.append(
                    ExtractedImageBlob(
                        label=f"docx_media_{idx + 1}{ext}",
                        data=img_bytes,
                        extension=ext,
                        mime_type=mime,
                    )
                )
    except Exception:
        pass

    full_text = "\n\n".join(paragraphs).strip()
    props = doc.core_properties
    docx_meta = {
        "author": props.author or "",
        "title": props.title or "",
        "created": props.created.isoformat() if props.created else "",
    }
    return ParsedDocument(
        extracted_text=full_text,
        word_count=_count_words(full_text),
        char_count=len(full_text),
        page_count=max(1, len(full_text) // 2500 + 1),
        mime_type=canonical_mime,
        embedded_images=embedded_images,
        metadata={"docx_metadata": {k: v for k, v in docx_meta.items() if v}},
    )


class _VisibleTextExtractor(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self._skip_depth = 0
        self._chunks: List[str] = []
        self.page_title: str = ""
        self._in_title = False

    def handle_starttag(self, tag: str, attrs: List[Tuple[str, Optional[str]]]) -> None:
        t = tag.lower()
        if t in {"script", "style", "noscript", "svg", "nav", "footer"}:
            self._skip_depth += 1
        elif t == "title":
            self._in_title = True
        elif t in {"p", "div", "br", "li", "h1", "h2", "h3", "h4", "article", "section"}:
            self._chunks.append("\n")

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t in {"script", "style", "noscript", "svg", "nav", "footer"} and self._skip_depth > 0:
            self._skip_depth -= 1
        elif t == "title":
            self._in_title = False

    def handle_data(self, data: str) -> None:
        if self._in_title:
            self.page_title += data.strip()
        elif self._skip_depth == 0:
            cleaned = re.sub(r"\s+", " ", data).strip()
            if cleaned:
                self._chunks.append(cleaned + " ")


def _validate_public_url(url: str) -> None:
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"}:
        raise DocumentValidationError("Only http and https URLs are supported.")
    hostname = parsed.hostname
    if not hostname:
        raise DocumentValidationError("Invalid URL hostname.")
    try:
        infos = socket.getaddrinfo(hostname, None)
        for info in infos:
            ip_str = info[4][0]
            ip_obj = ipaddress.ip_address(ip_str)
            if (
                ip_obj.is_private
                or ip_obj.is_loopback
                or ip_obj.is_link_local
                or ip_obj.is_reserved
                or ip_obj.is_multicast
            ):
                raise DocumentValidationError(
                    "Access to private, loopback, or internal network URLs is prohibited."
                )
    except DocumentValidationError:
        raise
    except Exception as exc:
        raise DocumentValidationError(f"Could not resolve hostname '{hostname}'.") from exc


def fetch_and_parse_url(url: str) -> Tuple[str, ParsedDocument]:
    """Fetch a public web page safely and extract visible text."""
    _validate_public_url(url)
    settings = get_settings()
    try:
        with httpx.Client(
            timeout=12.0,
            follow_redirects=True,
            headers={"User-Agent": settings.wikipedia_user_agent},
        ) as client:
            resp = client.get(url)
            resp.raise_for_status()
            ctype = resp.headers.get("content-type", "text/html").split(";")[0].strip().lower()
            raw = resp.content[: 3 * 1024 * 1024]
    except Exception as exc:
        raise DocumentValidationError(f"Unable to retrieve URL content: {exc}") from exc

    if ctype == "text/plain":
        text = raw.decode("utf-8", errors="replace").strip()
        title = urlparse(url).netloc
    elif "html" in ctype:
        parser = _VisibleTextExtractor()
        parser.feed(raw.decode("utf-8", errors="replace"))
        raw_text = "".join(parser._chunks)
        text = re.sub(r"\n{3,}", "\n\n", raw_text).strip()
        title = parser.page_title[:240] or urlparse(url).netloc
    else:
        raise DocumentValidationError(f"Unsupported URL content type '{ctype}'.")

    if len(text) < 20:
        raise DocumentValidationError("Could not extract sufficient readable text from the URL.")

    parsed_doc = ParsedDocument(
        extracted_text=text,
        word_count=_count_words(text),
        char_count=len(text),
        page_count=max(1, len(text) // 2500 + 1),
        mime_type=ctype,
        metadata={"source_url": url, "fetched_content_type": ctype},
    )
    return title, parsed_doc
