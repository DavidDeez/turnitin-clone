from __future__ import annotations

from tests.conftest import register_and_login


def test_auth_lifecycle_and_ownership(client):
    headers_a = register_and_login(client, "alice@example.edu", name="Alice Chen")
    headers_b = register_and_login(client, "bob@example.edu", name="Bob Patel")

    # Profile read & update
    me = client.get("/api/v1/auth/me", headers=headers_a)
    assert me.status_code == 200
    assert me.json()["email"] == "alice@example.edu"

    upd = client.patch("/api/v1/auth/me", headers=headers_a, json={"retention_days": 14})
    assert upd.status_code == 200
    assert upd.json()["retention_days"] == 14

    # Alice submits a private document
    doc_resp = client.post(
        "/api/v1/documents/text",
        headers=headers_a,
        json={"title": "Alice Private Draft", "text": "This is Alice's private research manuscript containing original notes."},
    )
    assert doc_resp.status_code == 201
    doc_id = doc_resp.json()["id"]

    # Bob cannot delete or analyze Alice's private document
    del_b = client.delete(f"/api/v1/documents/{doc_id}", headers=headers_b)
    assert del_b.status_code == 404

    job_b = client.post("/api/v1/analyses", headers=headers_b, json={"document_id": doc_id})
    assert job_b.status_code == 404

    # Password reset flow
    reset_req = client.post("/api/v1/auth/password-reset/request", json={"email": "alice@example.edu"})
    assert reset_req.status_code == 200
    dev_tok = reset_req.json().get("dev_reset_token")
    assert dev_tok

    confirm = client.post(
        "/api/v1/auth/password-reset/confirm",
        json={"token": dev_tok, "new_password": "NewSecurePassword99!"},
    )
    assert confirm.status_code == 200

    # Logout revokes current token
    out = client.post("/api/v1/auth/logout", headers=headers_a)
    assert out.status_code == 200
    after_logout = client.get("/api/v1/auth/me", headers=headers_a)
    assert after_logout.status_code == 401
