from __future__ import annotations

import hashlib
import io
from collections import defaultdict
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from PIL import ExifTags, Image, ImageChops, ImageEnhance

from app.core.config import get_settings
from app.core.storage import save_artifact_bytes

ENGINE_VERSION = "checker-imgforensics-1.0.0"

_HF_IMG_CLASSIFIER = None
_HF_IMG_ATTEMPTED = False
_OCR_ENGINE = None
_OCR_ATTEMPTED = False


def _get_hf_image_classifier():
    global _HF_IMG_CLASSIFIER, _HF_IMG_ATTEMPTED
    settings = get_settings()
    if not settings.enable_hf_models:
        return None
    if _HF_IMG_ATTEMPTED:
        return _HF_IMG_CLASSIFIER
    _HF_IMG_ATTEMPTED = True
    try:
        from transformers import pipeline

        _HF_IMG_CLASSIFIER = pipeline("image-classification", model=settings.hf_image_auth_model)
    except Exception:
        _HF_IMG_CLASSIFIER = None
    return _HF_IMG_CLASSIFIER


def _get_ocr_engine():
    global _OCR_ENGINE, _OCR_ATTEMPTED
    if _OCR_ATTEMPTED:
        return _OCR_ENGINE
    _OCR_ATTEMPTED = True
    try:
        from rapidocr_onnxruntime import RapidOCR

        _OCR_ENGINE = ("rapidocr", RapidOCR())
        return _OCR_ENGINE
    except Exception:
        pass
    try:
        import pytesseract

        _OCR_ENGINE = ("pytesseract", pytesseract)
        return _OCR_ENGINE
    except Exception:
        _OCR_ENGINE = None
    return None


def compute_dhash(img: Image.Image, hash_size: int = 8) -> str:
    """Compute a 64-bit difference perceptual hash (dHash) for local corpus image similarity."""
    gray = img.convert("L").resize((hash_size + 1, hash_size), Image.Resampling.LANCZOS)
    pixels = np.asarray(gray, dtype=np.int16)
    diff = pixels[:, 1:] > pixels[:, :-1]
    bits = "".join("1" if b else "0" for b in diff.flatten())
    return f"{int(bits, 2):0{hash_size * hash_size // 4}x}"


def hamming_distance_hex(h1: str, h2: str) -> int:
    try:
        xor = int(h1, 16) ^ int(h2, 16)
        return bin(xor).count("1")
    except Exception:
        return 64


def extract_image_metadata(img: Image.Image) -> Dict[str, Any]:
    meta: Dict[str, Any] = {
        "width": img.width,
        "height": img.height,
        "format": img.format or "UNKNOWN",
        "mode": img.mode,
        "has_exif": False,
        "camera_make": None,
        "camera_model": None,
        "software": None,
        "datetime_original": None,
        "exif_tags": {},
        "png_info": {},
        "note": "Absence of EXIF metadata is common on web-exported or messenger-compressed images and does not prove manipulation.",
    }

    try:
        exif = img.getexif()
        if exif:
            meta["has_exif"] = True
            tag_map = ExifTags.TAGS
            parsed_tags: Dict[str, str] = {}
            for tag_id, value in exif.items():
                name = str(tag_map.get(tag_id, tag_id))
                val_str = str(value).strip()[:200]
                if val_str:
                    parsed_tags[name] = val_str
            meta["exif_tags"] = parsed_tags
            meta["camera_make"] = parsed_tags.get("Make")
            meta["camera_model"] = parsed_tags.get("Model")
            meta["software"] = parsed_tags.get("Software")
            meta["datetime_original"] = (
                parsed_tags.get("DateTimeOriginal") or parsed_tags.get("DateTime")
            )
    except Exception:
        pass

    if img.info:
        png_clean = {}
        for k, v in img.info.items():
            if isinstance(v, (str, int, float)) and len(str(v)) < 300:
                png_clean[str(k)] = str(v)
        meta["png_info"] = png_clean
        if not meta["software"] and "Software" in png_clean:
            meta["software"] = png_clean["Software"]

    return meta


def compute_ela_and_regions(
    img: Image.Image, analysis_id: str, label: str
) -> Tuple[Optional[str], Dict[str, Any], List[Dict[str, Any]]]:
    """Compute Error Level Analysis (ELA) heatmap and spatial noise/copy-move indicators."""
    rgb = img.convert("RGB")
    buf = io.BytesIO()
    rgb.save(buf, format="JPEG", quality=90)
    buf.seek(0)
    recompressed = Image.open(buf).convert("RGB")

    diff_img = ImageChops.difference(rgb, recompressed)
    diff_arr = np.asarray(diff_img, dtype=np.float32)
    mean_diff = float(np.mean(diff_arr))
    std_diff = float(np.std(diff_arr))
    max_diff = float(np.max(diff_arr)) if diff_arr.size else 0.0

    # Amplify ELA for visual inspection
    scale = 255.0 / max(max_diff, 1.0)
    ela_visual = ImageEnhance.Brightness(diff_img).enhance(min(scale, 18.0))
    ela_bytes = io.BytesIO()
    ela_visual.save(ela_bytes, format="PNG")
    ela_path = save_artifact_bytes(analysis_id, f"ela_{label}.png", ela_bytes.getvalue())

    # Grid-based spatial inconsistency (splicing indicator)
    suspicious_regions: List[Dict[str, Any]] = []
    h, w, _ = diff_arr.shape
    grid_rows, grid_cols = 8, 8
    cell_h = max(1, h // grid_rows)
    cell_w = max(1, w // grid_cols)
    cell_means = []
    coords = []
    for r in range(grid_rows):
        for c in range(grid_cols):
            y0, y1 = r * cell_h, min(h, (r + 1) * cell_h)
            x0, x1 = c * cell_w, min(w, (c + 1) * cell_w)
            patch = diff_arr[y0:y1, x0:x1]
            if patch.size == 0:
                continue
            m = float(np.mean(patch))
            cell_means.append(m)
            coords.append((x0, y0, x1 - x0, y1 - y0, m))

    if cell_means:
        g_mean = float(np.mean(cell_means))
        g_std = float(np.std(cell_means))
        threshold = g_mean + 2.3 * g_std
        for x0, y0, bw, bh, cm in coords:
            if g_std > 1.2 and cm > threshold and cm > 4.0:
                suspicious_regions.append(
                    {
                        "type": "ela_compression_anomaly",
                        "x_pct": round((x0 / w) * 100.0, 2),
                        "y_pct": round((y0 / h) * 100.0, 2),
                        "w_pct": round((bw / w) * 100.0, 2),
                        "h_pct": round((bh / h) * 100.0, 2),
                        "score": round(min(1.0, (cm - g_mean) / max(g_std * 4.0, 1.0)), 3),
                        "note": "Local JPEG compression residual deviates significantly from image baseline.",
                    }
                )

    # Lightweight block copy-move check on downsampled grayscale image
    copy_move_pairs = _detect_copy_move_blocks(rgb)

    indicators = {
        "ela_mean_error": round(mean_diff, 3),
        "ela_std_error": round(std_diff, 3),
        "ela_max_error": round(max_diff, 2),
        "ela_anomalous_blocks": len(suspicious_regions),
        "copy_move_candidate_pairs": copy_move_pairs,
        "editing_software_detected": None,  # filled by caller from metadata
        "assessment": (
            "anomalies_detected_review_recommended"
            if (len(suspicious_regions) >= 2 or copy_move_pairs >= 3)
            else "no_strong_forensic_anomalies_detected"
        ),
    }
    return ela_path, indicators, suspicious_regions[:12]


def _detect_copy_move_blocks(rgb: Image.Image) -> int:
    """Detect duplicated non-uniform 16x16 blocks separated by > 24px (heuristic copy-move signal)."""
    small = rgb.convert("L").resize((256, 256), Image.Resampling.BILINEAR)
    arr = np.asarray(small, dtype=np.uint8)
    buckets: Dict[str, List[Tuple[int, int]]] = defaultdict(list)
    block = 16
    stride = 16
    for y in range(0, 256 - block + 1, stride):
        for x in range(0, 256 - block + 1, stride):
            patch = arr[y : y + block, x : x + block]
            # Ignore flat/low-texture regions (sky, solid backgrounds)
            if float(np.std(patch)) < 14.0:
                continue
            quantized = (patch // 16).tobytes()
            sig = hashlib.md5(quantized).hexdigest()
            buckets[sig].append((x, y))

    distant_pairs = 0
    for positions in buckets.values():
        if len(positions) < 2:
            continue
        p0 = positions[0]
        for p1 in positions[1:]:
            dist = abs(p0[0] - p1[0]) + abs(p0[1] - p1[1])
            if dist >= 32:
                distant_pairs += 1
    return distant_pairs


def run_ocr(image_bytes: bytes) -> Tuple[str, str]:
    engine = _get_ocr_engine()
    if engine is None:
        return "unavailable", ""
    kind, obj = engine
    try:
        if kind == "rapidocr":
            result, _ = obj(image_bytes)
            if not result:
                return "completed", ""
            lines = [item[1] for item in result if len(item) >= 2 and item[1]]
            return "completed", "\n".join(lines).strip()
        if kind == "pytesseract":
            with Image.open(io.BytesIO(image_bytes)) as img:
                txt = obj.image_to_string(img)
                return "completed", txt.strip()
    except Exception:
        return "unavailable", ""
    return "unavailable", ""


def analyze_image_bytes(
    analysis_id: str,
    label: str,
    image_bytes: bytes,
    corpus_image_hashes: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """Run full forensic, metadata, OCR, perceptual similarity, and optional synthetic classifier analysis."""
    settings = get_settings()
    source_path = save_artifact_bytes(analysis_id, f"orig_{label}", image_bytes)

    with Image.open(io.BytesIO(image_bytes)) as img:
        img.load()
        metadata = extract_image_metadata(img)
        phash = compute_dhash(img)
        ela_path, indicators, suspicious_regions = compute_ela_and_regions(img, analysis_id, label)

        software = metadata.get("software")
        if software:
            indicators["editing_software_detected"] = software

        # Optional Hugging Face synthetic image classifier
        hf_clf = _get_hf_image_classifier()
        synthetic_status = "unavailable"
        synthetic_likelihood: Optional[float] = None
        synthetic_model = (
            settings.hf_image_auth_model if settings.enable_hf_models else "not_enabled_locally"
        )
        if hf_clf is not None:
            try:
                preds = hf_clf(img.convert("RGB"))
                if preds:
                    ai_prob = None
                    for p in preds:
                        lbl = str(p.get("label", "")).lower()
                        if any(k in lbl for k in ("artificial", "ai", "fake", "synthetic", "generated")):
                            ai_prob = float(p.get("score", 0.0))
                            break
                    if ai_prob is not None:
                        synthetic_status = "completed"
                        synthetic_likelihood = round(ai_prob, 4)
            except Exception:
                synthetic_status = "unavailable"

    # OCR
    ocr_status, ocr_text = run_ocr(image_bytes)

    # Local corpus visual similarity via dHash Hamming distance
    similar_images: List[Dict[str, Any]] = []
    for item in corpus_image_hashes or []:
        other_hash = item.get("phash")
        if not other_hash:
            continue
        dist = hamming_distance_hex(phash, other_hash)
        if dist <= 10:
            sim_score = round(1.0 - (dist / 64.0), 4)
            similar_images.append(
                {
                    "title": item.get("title", "Indexed Image"),
                    "document_id": item.get("document_id"),
                    "similarity_score": sim_score,
                    "hamming_distance": dist,
                    "scope": "local_user_corpus",
                }
            )

    limitations = (
        "Image forensics (ELA, block noise, copy-move) are heuristic indicators affected by "
        "JPEG re-compression and resizing. Missing EXIF metadata does not prove tampering. "
        "Visual similarity compares only against your indexed local corpus, not the open web. "
        "Enable ENABLE_HF_MODELS=true with requirements-ml.txt for neural synthetic image classification "
        "and RapidOCR for optical character recognition."
    )

    return {
        "engine_version": ENGINE_VERSION,
        "image_label": label,
        "source_image_path": source_path,
        "ela_artifact_path": ela_path,
        "width": metadata["width"],
        "height": metadata["height"],
        "file_format": metadata["format"],
        "phash": phash,
        "synthetic_status": synthetic_status,
        "synthetic_likelihood": synthetic_likelihood,
        "synthetic_model": synthetic_model,
        "manipulation_indicators": indicators,
        "metadata": metadata,
        "ocr_status": ocr_status,
        "ocr_text": ocr_text,
        "similar_images": similar_images,
        "suspicious_regions": suspicious_regions,
        "limitations": limitations,
    }
