"""End-to-end workflow test suite for MEDTRACE REST API.
Uses an isolated temporary SQLite database and real generated PDF files to verify
every critical requirement without polluting or modifying user data.
"""
import hashlib
import os
import tempfile
from pathlib import Path

# Point DATABASE_URL to a clean temporary DB before importing app modules
tmp_dir = tempfile.mkdtemp(prefix="medtrace_test_")
os.environ["DATABASE_URL"] = f"sqlite:///{Path(tmp_dir, 'test.db').as_posix()}"
os.environ["UPLOAD_DIR"] = str(Path(tmp_dir, "uploads"))
os.environ["SEED_DEMO_DATA"] = "true"
os.environ["GEMINI_API_KEY"] = ""  # Explicitly test deterministic offline path honestly

from fastapi.testclient import TestClient  # noqa: E402
from app.config import BACKEND_DIR, settings  # noqa: E402
settings.gemini_primary_api_key = ""  # Force offline deterministic mode even when backend/.env has live keys
settings.gemini_secondary_api_key = ""
settings.gemini_api_key = ""
from app.main import app  # noqa: E402


def login(client: TestClient, email: str, password: str = "Password123!"):
    r = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, f"Login failed for {email}: {r.text}"
    data = r.json()
    return data["access_token"], data["user"]


def auth_headers(token: str):
    return {"Authorization": f"Bearer {token}"}


def run_all_tests():
    with TestClient(app) as client:
        # 1. Health check
        r = client.get("/api/v1/health")
        assert r.status_code == 200
        health = r.json()
        print("[PASS] Health:", health)
        assert health["gemini_configured"] is False

        # 2. Seeded logins
        pat_token, pat_user = login(client, "patient@medtrace.demo")
        doc_token, doc_user = login(client, "doctor@medtrace.demo")
        unauth_doc_token, unauth_doc_user = login(client, "dr.arjun@medtrace.demo")
        admin_token, admin_user = login(client, "admin@medtrace.demo")
        print("[PASS] All 4 demo accounts authenticated cleanly")

        # 3. Verify seeded reports, uploader provenance, facts, quotes, and conflicts
        docs = client.get("/api/v1/documents", headers=auth_headers(pat_token)).json()
        assert len(docs) == 2, f"Expected 2 seeded docs, got {len(docs)}"
        roles = {d["uploaded_by_role"] for d in docs}
        assert roles == {"patient", "doctor"}, f"Expected both patient & doctor uploaders, got {roles}"
        print(f"[PASS] Seeded documents retained uploader roles: {roles}")

        doc_id = docs[0]["id"]
        facts = client.get(f"/api/v1/documents/{doc_id}/facts", headers=auth_headers(pat_token)).json()
        assert len(facts) >= 3, f"Expected extracted facts from seeded PDF, got {len(facts)}"
        for f in facts:
            assert f["source_page"] >= 1
            assert len(f["source_quote"]) > 0
        print(f"[PASS] Verified {len(facts)} extracted facts with page numbers & source quotes")

        # 4. Download original file & confirm SHA-256 matches
        file_resp = client.get(f"/api/v1/documents/{doc_id}/file", headers=auth_headers(pat_token))
        assert file_resp.status_code == 200
        actual_sha = hashlib.sha256(file_resp.content).hexdigest()
        assert actual_sha == docs[0]["sha256_hash"], "Original file SHA-256 mismatch!"
        print("[PASS] Original PDF binary retrieval matches stored SHA-256 digest")

        # 5. Confirm conflicts detected and NOT auto-resolved
        conflicts = client.get("/api/v1/conflicts", headers=auth_headers(pat_token)).json()
        assert len(conflicts) >= 1, "Expected seeded conflicts (Metformin dose / Allergy / HbA1c)"
        assert all(c["review_status"] == "pending_review" for c in conflicts)
        print(f"[PASS] Detected {len(conflicts)} conflict(s), all pending human review: {[c['metric_name'] for c in conflicts]}")

        # 6. Patient uploads a brand-new PDF report
        sample_pdf = BACKEND_DIR / "sample_reports" / "Annual_Lipid_Check_Sample_Upload.pdf"
        with open(sample_pdf, "rb") as fh:
            up_r = client.post(
                "/api/v1/documents/upload",
                headers=auth_headers(pat_token),
                data={
                    "title": "Patient Uploaded Lipid Check (Nov 2026)",
                    "category": "lab_report",
                    "report_date": "2026-11-10",
                },
                files={"file": (sample_pdf.name, fh, "application/pdf")},
            )
        assert up_r.status_code == 201, up_r.text
        pat_doc = up_r.json()
        assert pat_doc["patient_id"] == pat_user["id"]
        assert pat_doc["uploaded_by_user_id"] == pat_user["id"]
        assert pat_doc["uploaded_by_role"] == "patient"
        assert pat_doc["facts_count"] >= 5
        print(f"[PASS] Patient PDF upload extracted {pat_doc['facts_count']} facts ({pat_doc['processing_engine']})")

        # 7. Explain & Ask Q&A on uploaded document
        exp = client.post(f"/api/v1/documents/{pat_doc['id']}/explain", headers=auth_headers(pat_token))
        assert exp.status_code == 200
        assert "does not provide medical diagnosis" in exp.json()["disclaimer"].lower()
        qa = client.post(
            f"/api/v1/documents/{pat_doc['id']}/ask",
            headers=auth_headers(pat_token),
            json={"question": "What was my HbA1c value and Metformin dose?"},
        )
        assert qa.status_code == 200
        assert len(qa.json()["citations"]) >= 1
        print("[PASS] Simple explanation & citation-linked Q&A verified")

        # 8. Consent enforcement: unauthorised doctor MUST be blocked (403)
        blocked_rec = client.get(
            f"/api/v1/doctors/me/patients/{pat_user['id']}",
            headers=auth_headers(unauth_doc_token),
        )
        assert blocked_rec.status_code == 403
        blocked_doc = client.get(
            f"/api/v1/documents/{pat_doc['id']}",
            headers=auth_headers(unauth_doc_token),
        )
        assert blocked_doc.status_code == 403
        with open(sample_pdf, "rb") as fh:
            blocked_up = client.post(
                "/api/v1/documents/upload",
                headers=auth_headers(unauth_doc_token),
                data={"title": "Unauthorized Upload", "category": "lab_report", "patient_id": pat_user["id"]},
                files={"file": (sample_pdf.name, fh, "application/pdf")},
            )
        assert blocked_up.status_code == 403
        print("[PASS] Unauthorised doctor blocked (403) from viewing records, files, and uploading")

        # 9. Authorised doctor (Dr. Meera Nair) uploads a report FOR Aarav Patel
        with open(sample_pdf, "rb") as fh:
            doc_up = client.post(
                "/api/v1/documents/upload",
                headers=auth_headers(doc_token),
                data={
                    "title": "Doctor-Uploaded Clinic Review (Dec 2026)",
                    "category": "consultation",
                    "report_date": "2026-12-01",
                    "patient_id": pat_user["id"],
                },
                files={"file": (sample_pdf.name, fh, "application/pdf")},
            )
        assert doc_up.status_code == 201, doc_up.text
        doctor_doc = doc_up.json()
        assert doctor_doc["patient_id"] == pat_user["id"]
        assert doctor_doc["uploaded_by_user_id"] == doc_user["id"]
        assert doctor_doc["uploaded_by_role"] == "doctor"
        # Confirm patient sees doctor's upload in their own vault
        pat_docs_after = client.get("/api/v1/documents", headers=auth_headers(pat_token)).json()
        assert any(d["id"] == doctor_doc["id"] for d in pat_docs_after)
        print("[PASS] Authorised doctor upload linked to patient & retains doctor as uploader")

        # 10. Doctor generates clinical history summary & reviews a conflict
        summary_r = client.post(
            f"/api/v1/doctors/me/patients/{pat_user['id']}/summary",
            headers=auth_headers(doc_token),
        )
        assert summary_r.status_code == 200
        assert summary_r.json()["sources_count"] >= 2

        first_conflict_id = conflicts[0]["id"]
        rev_r = client.post(
            f"/api/v1/conflicts/{first_conflict_id}/review",
            headers=auth_headers(doc_token),
            json={
                "review_status": "resolved_by_clinician",
                "reviewer_note": "Confirmed dosage with patient during clinic follow-up.",
            },
        )
        assert rev_r.status_code == 200
        assert rev_r.json()["review_status"] == "resolved_by_clinician"
        assert rev_r.json()["reviewer_name"] == doc_user["full_name"]
        print("[PASS] Clinical history summary & human clinician conflict review verified")

        # 11. Doctor search, appointment request & acceptance
        search_r = client.get(
            "/api/v1/doctors/search?specialization=Endocrinology&location=Mumbai",
            headers=auth_headers(pat_token),
        )
        assert search_r.status_code == 200
        assert len(search_r.json()) == 1
        assert search_r.json()[0]["verification_status"] == "Pending (post-hackathon)"

        appt_r = client.post(
            "/api/v1/appointments",
            headers=auth_headers(pat_token),
            json={
                "doctor_id": unauth_doc_user["id"],
                "requested_date": "2026-12-28",
                "time_slot": "02:30 PM",
                "reason": "Second opinion on glycemic trend",
            },
        )
        assert appt_r.status_code == 201
        appt_id = appt_r.json()["id"]
        acc_r = client.patch(
            f"/api/v1/appointments/{appt_id}",
            headers=auth_headers(unauth_doc_token),
            json={"status": "accepted", "doctor_notes": "Confirmed."},
        )
        assert acc_r.status_code == 200
        assert acc_r.json()["status"] == "accepted"
        print("[PASS] Doctor search, appointment request, and doctor acceptance verified")

        # 12. Granular report sharing -> doctor access -> revoke -> doctor blocked again
        grant_r = client.post(
            "/api/v1/sharing/consents",
            headers=auth_headers(pat_token),
            json={
                "doctor_id": unauth_doc_user["id"],
                "access_scope": "selected_reports",
                "document_ids": [pat_doc["id"]],
                "notes": "Share only Nov 2026 lipid report",
            },
        )
        assert grant_r.status_code == 201
        grant_id = grant_r.json()["id"]
        # Selected report IS accessible
        assert client.get(f"/api/v1/documents/{pat_doc['id']}", headers=auth_headers(unauth_doc_token)).status_code == 200
        # Unshared report is STILL blocked
        assert client.get(f"/api/v1/documents/{doctor_doc['id']}", headers=auth_headers(unauth_doc_token)).status_code == 403
        # Revoke
        rev_c = client.post(f"/api/v1/sharing/consents/{grant_id}/revoke", headers=auth_headers(pat_token))
        assert rev_c.status_code == 200
        # Now even the previously shared report is blocked
        assert client.get(f"/api/v1/documents/{pat_doc['id']}", headers=auth_headers(unauth_doc_token)).status_code == 403
        print("[PASS] Granular consent sharing & immediate revocation enforcement verified")

        # 13. Admin stats, user listing, doctor edit, AND admin blocked from clinical docs
        stats = client.get("/api/v1/admin/stats", headers=auth_headers(admin_token))
        assert stats.status_code == 200
        assert stats.json()["total_patients"] == 2
        assert stats.json()["total_doctors"] == 3
        adm_blocked = client.get(f"/api/v1/documents/{pat_doc['id']}", headers=auth_headers(admin_token))
        assert adm_blocked.status_code == 403
        adm_edit = client.put(
            f"/api/v1/admin/doctors/{unauth_doc_user['id']}",
            headers=auth_headers(admin_token),
            json={"clinic_name": "Updated Mumbai Metabolic Center"},
        )
        assert adm_edit.status_code == 200
        assert adm_edit.json()["clinic_name"] == "Updated Mumbai Metabolic Center"
        assert adm_edit.json()["verification_status"] == "Pending (post-hackathon)"
        print("[PASS] Admin portal management & privacy separation verified")

        # 14. Patient timeline check
        tl = client.get("/api/v1/patients/me/timeline", headers=auth_headers(pat_token))
        assert tl.status_code == 200
        assert len(tl.json()) >= 10
        print(f"[PASS] Patient chronological timeline returned {len(tl.json())} linked events")

        # 15. Cross-document Clinical History Chat & permission checks
        pat_chat = client.post(
            "/api/v1/chat/history",
            headers=auth_headers(pat_token),
            json={"question": "What was my HbA1c and Metformin dose?"},
        )
        assert pat_chat.status_code == 200
        assert len(pat_chat.json()["citations"]) >= 1
        doc_chat = client.post(
            "/api/v1/chat/history",
            headers=auth_headers(doc_token),
            json={"question": "Are there any conflicting records?", "patient_id": pat_user["id"]},
        )
        assert doc_chat.status_code == 200
        unauth_chat = client.post(
            "/api/v1/chat/history",
            headers=auth_headers(unauth_doc_token),
            json={"question": "Show medications", "patient_id": pat_user["id"]},
        )
        assert unauth_chat.status_code == 403
        adm_chat = client.post(
            "/api/v1/chat/history",
            headers=auth_headers(admin_token),
            json={"question": "Show medications", "patient_id": pat_user["id"]},
        )
        assert adm_chat.status_code == 403
        print("[PASS] Cross-document Clinical History Chat & RBAC/consent enforcement verified")

    print("\nALL 15 END-TO-END WORKFLOW CHECKS PASSED!")


if __name__ == "__main__":
    run_all_tests()
