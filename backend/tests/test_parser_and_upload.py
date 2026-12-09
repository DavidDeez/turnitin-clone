from __future__ import annotations

import io

from PIL import Image

from tests.conftest import register_and_login


def test_file_validation_rejects_disallowed_and_spoofed_files(client):
    headers = register_and_login(client, "uploader@example.edu")

    # Reject executable extension
    r1 = client.post(
        "/api/v1/documents/upload",
        headers=headers,
        files={"file": ("malware.exe", b"MZ\x90\x00fakeexe", "application/octet-stream")},
    )
    assert r1.status_code == 400

    # Reject spoofed PDF (wrong magic bytes)
    r2 = client.post(
        "/api/v1/documents/upload",
        headers=headers,
        files={"file": ("spoofed.pdf", b"not a real pdf header", "application/pdf")},
    )
    assert r2.status_code == 400

    # Accept valid TXT
    r3 = client.post(
        "/api/v1/documents/upload",
        headers=headers,
        files={"file": ("essay.txt", b"Climate science relies on reproducible measurements across decades.", "text/plain")},
    )
    assert r3.status_code == 201
    assert r3.json()["word_count"] >= 8

    # Accept valid PNG image
    img = Image.new("RGB", (128, 128), color=(34, 98, 145))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    r4 = client.post(
        "/api/v1/documents/upload",
        headers=headers,
        files={"file": ("sample.png", buf.getvalue(), "image/png")},
    )
    assert r4.status_code == 201
    assert r4.json()["source_type"] == "image"
    assert r4.json()["embedded_image_count"] == 1
