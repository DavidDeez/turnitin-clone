from __future__ import annotations

import io
import time

from PIL import Image

from tests.conftest import register_and_login


def test_end_to_end_analysis_unified_report_and_exports(client):
    headers = register_and_login(client, "analyst@example.edu", name="Dr. Maya Lin")

    # 1. Seed a reference corpus document
    ref = client.post(
        "/api/v1/documents/text",
        headers=headers,
        json={
            "title": "Reference Climate Report 2024",
            "text": (
                "Global renewable electricity capacity additions reached 510 gigawatts in 2023. "
                "The Paris Agreement was adopted in 2015 to limit global warming."
            ),
            "is_reference_corpus": True,
        },
    )
    assert ref.status_code == 201

    # 2. Submit target document
    target_text = (
        "Global renewable electricity capacity additions reached 510 gigawatts in 2023. "
        "Furthermore, this comprehensive shift underscores the pivotal importance of battery storage. "
        "The Paris Agreement was adopted in 2015 to limit global warming, supporting long-term decarbonization. "
        "Researchers continue to evaluate grid stability across diverse climates and seasonal demand cycles. "
        "Vaswani, A. (2017). Attention Is All You Need."
    )
    doc = client.post(
        "/api/v1/documents/text",
        headers=headers,
        json={"title": "Energy Storage Analysis", "text": target_text},
    )
    assert doc.status_code == 201
    doc_id = doc.json()["id"]

    # 3. Launch analysis job
    job_resp = client.post(
        "/api/v1/analyses",
        headers=headers,
        json={
            "document_id": doc_id,
            "config": {
                "run_similarity": True,
                "run_ai_detection": True,
                "run_image_forensics": False,
                "run_fact_check": True,
                "enable_external_sources": False,
            },
        },
    )
    assert job_resp.status_code == 202
    job_id = job_resp.json()["id"]

    # Poll briefly (TestClient runs BackgroundTasks synchronously before returning, so it's ready!)
    job_state = client.get(f"/api/v1/analyses/{job_id}", headers=headers).json()
    assert job_state["status"] == "completed"
    report_id = job_state["report_id"]
    assert report_id

    # 4. Inspect unified report
    rep = client.get(f"/api/v1/reports/{report_id}", headers=headers)
    assert rep.status_code == 200
    body = rep.json()
    assert body["overview"]["overall_similarity_pct"] > 0
    assert body["ai_detection"]["status"] == "completed"
    assert len(body["claims"]) >= 1

    # 5. Toggle save & check dashboard
    save = client.post(f"/api/v1/reports/{report_id}/toggle-save", headers=headers)
    assert save.status_code == 200 and save.json()["is_saved"] is True

    dash = client.get("/api/v1/reports/dashboard/overview", headers=headers)
    assert dash.status_code == 200
    assert dash.json()["total_documents_analyzed"] >= 2
    assert dash.json()["saved_reports_count"] >= 1

    # 6. Test PDF, JSON, and CSV exports
    pdf = client.get(f"/api/v1/reports/{report_id}/export/pdf", headers=headers)
    assert pdf.status_code == 200
    assert pdf.headers["content-type"] == "application/pdf"
    assert pdf.content.startswith(b"%PDF-")

    js = client.get(f"/api/v1/reports/{report_id}/export/json", headers=headers)
    assert js.status_code == 200
    assert body["report_code"] in js.text

    csv_resp = client.get(f"/api/v1/reports/{report_id}/export/csv", headers=headers)
    assert csv_resp.status_code == 200
    assert "category,item_type" in csv_resp.text


def test_image_forensics_pipeline_end_to_end(client):
    headers = register_and_login(client, "vision@example.edu")
    img = Image.new("RGB", (256, 256), color=(120, 140, 160))
    for x in range(80, 160):
        for y in range(80, 160):
            img.putpixel((x, y), (220, 40, 40))
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=95)

    up = client.post(
        "/api/v1/documents/upload",
        headers=headers,
        files={"file": ("evidence_photo.jpg", buf.getvalue(), "image/jpeg")},
    )
    assert up.status_code == 201
    doc_id = up.json()["id"]

    job = client.post(
        "/api/v1/analyses",
        headers=headers,
        json={
            "document_id": doc_id,
            "config": {
                "run_similarity": False,
                "run_ai_detection": False,
                "run_image_forensics": True,
                "run_fact_check": False,
                "enable_external_sources": False,
            },
        },
    )
    assert job.status_code == 202
    job_state = client.get(f"/api/v1/analyses/{job.json()['id']}", headers=headers).json()
    assert job_state["status"] == "completed"
    rep = client.get(f"/api/v1/reports/{job_state['report_id']}", headers=headers).json()
    assert len(rep["image_analyses"]) == 1
    img_res = rep["image_analyses"][0]
    assert img_res["width"] == 256
    assert img_res["ela_artifact_url"] is not None
    # Verify ELA artifact image can be fetched by owner
    ela_resp = client.get(img_res["ela_artifact_url"], headers=headers)
    assert ela_resp.status_code == 200
    assert ela_resp.content.startswith(b"\x89PNG")
