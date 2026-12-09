from __future__ import annotations

import csv
import io
import json
from typing import Any, Dict

from reportlab.lib import colors
from reportlab.lib.pagesizes import LETTER
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


def _esc(text: Any) -> str:
    s = str(text or "")
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def export_report_json(report_payload: Dict[str, Any]) -> bytes:
    return json.dumps(report_payload, indent=2, default=str).encode("utf-8")


def export_report_csv(report_payload: Dict[str, Any]) -> bytes:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([
        "category",
        "item_type",
        "verdict_or_score",
        "passage_or_claim",
        "source_title",
        "source_url",
        "notes",
    ])

    for m in report_payload.get("similarity_matches", []):
        writer.writerow([
            "similarity",
            m.get("match_type", ""),
            f"{round(float(m.get('similarity_score', 0)) * 100, 1)}%",
            m.get("matched_passage", ""),
            m.get("source_title", ""),
            m.get("source_url", "") or "",
            f"Excluded: {m.get('exclusion_reason')}" if m.get("excluded") else "Active match",
        ])

    for c in report_payload.get("claims", []):
        ev_list = c.get("evidence") or []
        top_title = ev_list[0].get("source_title", "") if ev_list else ""
        top_url = ev_list[0].get("source_url", "") if ev_list else ""
        writer.writerow([
            "fact_check",
            c.get("claim_type", ""),
            c.get("verdict", ""),
            c.get("claim_text", ""),
            top_title,
            top_url or "",
            c.get("explanation", ""),
        ])

    for cit in report_payload.get("citation_checks", []):
        writer.writerow([
            "citation",
            cit.get("status", ""),
            cit.get("parsed_year", "") or "",
            cit.get("raw_citation", ""),
            cit.get("matched_title", "") or "",
            cit.get("matched_url", "") or "",
            cit.get("notes", ""),
        ])

    for img in report_payload.get("image_analyses", []):
        writer.writerow([
            "image_forensics",
            img.get("file_format", ""),
            img.get("manipulation_indicators", {}).get("assessment", ""),
            img.get("image_label", ""),
            img.get("synthetic_model", ""),
            "",
            f"ELA anomalous blocks: {img.get('manipulation_indicators', {}).get('ela_anomalous_blocks', 0)}",
        ])

    return buf.getvalue().encode("utf-8")


def export_report_pdf(report_payload: Dict[str, Any]) -> bytes:
    """Generate a structured, evidence-backed CheckerAI PDF Integrity Report."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=LETTER,
        leftMargin=0.75 * inch,
        rightMargin=0.75 * inch,
        topMargin=0.75 * inch,
        bottomMargin=0.75 * inch,
        title=f"CheckerAI Integrity Report - {report_payload.get('report_code', '')}",
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "CheckerTitle",
        parent=styles["Heading1"],
        fontSize=18,
        textColor=colors.HexColor("#0F172A"),
        spaceAfter=6,
    )
    h2_style = ParagraphStyle(
        "CheckerH2",
        parent=styles["Heading2"],
        fontSize=12.5,
        textColor=colors.HexColor("#0F766E"),
        spaceBefore=14,
        spaceAfter=6,
    )
    body_style = ParagraphStyle(
        "CheckerBody",
        parent=styles["BodyText"],
        fontSize=9.5,
        leading=13.5,
        textColor=colors.HexColor("#1E293B"),
    )
    small_style = ParagraphStyle(
        "CheckerSmall",
        parent=styles["BodyText"],
        fontSize=8.2,
        leading=11.5,
        textColor=colors.HexColor("#475569"),
    )

    story = []
    story.append(Paragraph("CheckerAI — Unified Content Integrity Report", title_style))
    story.append(
        Paragraph(
            f"<b>Document:</b> {_esc(report_payload.get('title'))}<br/>"
            f"<b>Report Identifier:</b> {_esc(report_payload.get('report_code'))} &nbsp;&nbsp;|&nbsp;&nbsp; "
            f"<b>Analysis Date:</b> {_esc(str(report_payload.get('created_at'))[:19])} UTC<br/>"
            f"<b>Word Count:</b> {report_payload.get('word_count', 0)} &nbsp;&nbsp;|&nbsp;&nbsp; "
            f"<b>Pages:</b> {report_payload.get('page_count', 1)}",
            small_style,
        )
    )
    story.append(Spacer(1, 10))

    # Engine versions table
    versions = report_payload.get("engine_versions") or {}
    v_rows = [["Engine", "Version"]] + [[k, str(v)] for k, v in versions.items()]
    if len(v_rows) > 1:
        vt = Table(v_rows, colWidths=[2.2 * inch, 4.8 * inch])
        vt.setStyle(
            TableStyle([
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0F172A")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
                ("PADDING", (0, 0), (-1, -1), 5),
            ])
        )
        story.append(vt)
        story.append(Spacer(1, 10))

    # Overview metrics
    ov = report_payload.get("overview") or {}
    ai_det = report_payload.get("ai_detection") or {}
    ai_val = (
        f"{round(float(ai_det['document_score']) * 100, 1)}% ({ai_det.get('classification', '')})"
        if ai_det.get("document_score") is not None
        else f"Status: {ai_det.get('status', 'not run')}"
    )
    story.append(Paragraph("1. Executive Overview", h2_style))
    ov_table = Table(
        [
            ["Text Similarity", "AI Writing Indicator", "Claims Verified", "Claims Contradicted", "Citation Issues"],
            [
                f"{ov.get('overall_similarity_pct', 0.0)}%",
                ai_val,
                str(ov.get("claims_supported", 0)),
                str(ov.get("claims_contradicted", 0)),
                str(ov.get("citation_issues", 0)),
            ],
        ],
        colWidths=[1.35 * inch, 1.85 * inch, 1.25 * inch, 1.35 * inch, 1.2 * inch],
    )
    ov_table.setStyle(
        TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#F1F5F9")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#0F172A")),
            ("FONTSIZE", (0, 0), (-1, -1), 8.5),
            ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
            ("PADDING", (0, 0), (-1, -1), 6),
        ])
    )
    story.append(ov_table)

    # Similarity matches
    story.append(Paragraph("2. Text Similarity Findings", h2_style))
    sim_matches = report_payload.get("similarity_matches") or []
    if not sim_matches:
        story.append(Paragraph("No textual matches were detected against the indexed sources.", body_style))
    else:
        for idx, m in enumerate(sim_matches[:15], start=1):
            score_pct = round(float(m.get("similarity_score", 0)) * 100, 1)
            status_tag = f" [Excluded: {m.get('exclusion_reason')}]" if m.get("excluded") else ""
            story.append(
                Paragraph(
                    f"<b>#{idx} ({_esc(m.get('match_type'))}, {score_pct}%){_esc(status_tag)}</b> — "
                    f"Source: {_esc(m.get('source_title'))} {_esc(m.get('source_url') or '')}<br/>"
                    f"<i>Matched passage:</i> {_esc(str(m.get('matched_passage', ''))[:260])}",
                    body_style,
                )
            )
            story.append(Spacer(1, 4))

    # AI writing indicators
    story.append(Paragraph("3. AI Writing Pattern Analysis", h2_style))
    if ai_det:
        story.append(
            Paragraph(
                f"<b>Mode:</b> {_esc(ai_det.get('detector_mode'))} | "
                f"<b>Model:</b> {_esc(ai_det.get('model_name'))}<br/>"
                f"<b>Calibration:</b> {_esc(ai_det.get('calibration_status'))}<br/>"
                f"<b>Limitations:</b> {_esc(ai_det.get('limitations'))}",
                body_style,
            )
        )
    else:
        story.append(Paragraph("AI text detection was not run on this document.", body_style))

    # Factual claims
    story.append(Paragraph("4. Factual Claim Verification", h2_style))
    claims = report_payload.get("claims") or []
    if not claims:
        story.append(Paragraph("No verifiable factual claims were extracted from the text.", body_style))
    else:
        for idx, c in enumerate(claims[:12], start=1):
            ev_text = ""
            if c.get("evidence"):
                top = c["evidence"][0]
                ev_text = f"<br/><i>Top Evidence ({_esc(top.get('source_provider'))}):</i> {_esc(top.get('source_title'))} — {_esc(str(top.get('excerpt', ''))[:220])}"
            story.append(
                Paragraph(
                    f"<b>Claim #{idx} [{_esc(c.get('verdict'))}] ({_esc(c.get('claim_type'))}):</b> "
                    f"{_esc(c.get('claim_text'))}<br/>"
                    f"<i>Assessment:</i> {_esc(c.get('explanation'))}{ev_text}",
                    body_style,
                )
            )
            story.append(Spacer(1, 5))

    # Citations
    citations = report_payload.get("citation_checks") or []
    if citations:
        story.append(Paragraph("5. Citation Verification", h2_style))
        for cit in citations[:10]:
            story.append(
                Paragraph(
                    f"<b>{_esc(cit.get('status'))}:</b> {_esc(cit.get('raw_citation'))}<br/>"
                    f"<i>Note:</i> {_esc(cit.get('notes'))}",
                    body_style,
                )
            )
            story.append(Spacer(1, 4))

    # Disclaimers & Limitations
    story.append(Paragraph("6. Methodological Limitations & Disclaimers", h2_style))
    for d in report_payload.get("disclaimers") or []:
        story.append(Paragraph(f"• {_esc(d)}", small_style))
        story.append(Spacer(1, 2))

    doc.build(story)
    return buf.getvalue()
