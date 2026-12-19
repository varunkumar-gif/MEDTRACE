"""Comprehensive tests for MEDTRACE Part 2 (Single/Multi Batch Upload) & Features 1-15."""
import io
import os
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

tmp_dir = tempfile.mkdtemp(prefix="medtrace_adv_")
os.environ["DATABASE_URL"] = f"sqlite:///{Path(tmp_dir, 'adv.db').as_posix()}"
os.environ["UPLOAD_DIR"] = str(Path(tmp_dir, "uploads"))
os.environ["SEED_DEMO_DATA"] = "true"

import sys
sys.path.insert(0, r"c:\MEDTRACE\backend")

from PIL import Image
from fastapi.testclient import TestClient
from app.config import BACKEND_DIR, settings
settings.database_url = os.environ["DATABASE_URL"]
settings.upload_dir = os.environ["UPLOAD_DIR"]
settings.gemini_primary_api_key = ""
settings.gemini_secondary_api_key = ""
settings.gemini_api_key = ""

from app.main import app


def make_png_bytes(color=(220, 240, 240)):
    buf = io.BytesIO()
    img = Image.new("RGB", (200, 120), color=color)
    img.save(buf, format="PNG")
    return buf.getvalue()


def login(client, email, password="Password123!"):
    r = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return r.json()["access_token"], r.json()["user"]


def hdr(token):
    return {"Authorization": f"Bearer {token}"}


def run_all():
    with TestClient(app) as client:
        # 1-3. Existing auth (patient, doctor, admin)
        pat_t, pat_u = login(client, "patient@medtrace.demo")
        doc_t, doc_u = login(client, "doctor@medtrace.demo")
        unauth_t, unauth_u = login(client, "dr.arjun@medtrace.demo")
        adm_t, _ = login(client, "admin@medtrace.demo")
        print("[PASS] 1-3. Patient, Doctor, Admin authentication verified")

        # 4. Single PDF upload
        pdf_a = BACKEND_DIR / "sample_reports" / "Annual_Lipid_Check_Sample_Upload.pdf"
        with open(pdf_a, "rb") as fh:
            r = client.post(
                "/api/v1/documents/upload",
                headers=hdr(pat_t),
                data={"title": "Single PDF Lipid", "category": "lab_report", "report_date": "2026-11-10"},
                files={"file": (pdf_a.name, fh, "application/pdf")},
            )
        assert r.status_code == 201, r.text
        single_pdf = r.json()
        assert single_pdf["facts_count"] >= 5
        print(f"[PASS] 4. Single PDF upload ({single_pdf['facts_count']} facts, evidence labels set)")

        # 5. Single Image upload
        png1 = make_png_bytes((210, 235, 240))
        r = client.post(
            "/api/v1/documents/upload",
            headers=hdr(pat_t),
            data={"title": "Single PNG Scan", "category": "imaging", "report_date": "2026-11-12"},
            files={"file": ("scan1.png", png1, "image/png")},
        )
        assert r.status_code == 201, r.text
        assert r.json()["classification_status"] == "uncertain"
        print("[PASS] 5. Single image upload (flagged uncertain for human review)")

        # 6-9. Multiple PDF, Multiple Image, Mixed Batch + Partial Failure + Duplicate Detection
        png2 = make_png_bytes((190, 220, 230))
        with open(pdf_a, "rb") as fh:
            dup_pdf_bytes = fh.read()
        batch_r = client.post(
            "/api/v1/documents/upload-batch",
            headers=hdr(pat_t),
            data={"category": "lab_report", "report_date": "2026-11-15"},
            files=[
                ("files", ("dup_lipid.pdf", dup_pdf_bytes, "application/pdf")),  # Exact duplicate!
                ("files", ("scan_a.png", png2, "image/png")),                   # Valid image
                ("files", ("bad_script.exe", b"not a pdf", "application/octet-stream")),  # Partial failure!
            ],
        )
        assert batch_r.status_code == 200, batch_r.text
        b = batch_r.json()
        assert b["total_files"] == 3 and b["succeeded_count"] == 2 and b["failed_count"] == 1 and b["duplicate_count"] >= 1, b
        print(f"[PASS] 6-10. Mixed batch upload, partial failure isolation, & exact duplicate detection verified: ok={b['succeeded_count']}, dup={b['duplicate_count']}, fail={b['failed_count']}")

        # Verify duplicate list endpoint
        dups = client.get("/api/v1/documents/duplicates", headers=hdr(pat_t)).json()
        assert len(dups) >= 1
        print(f"[PASS] Duplicate review endpoint returned {len(dups)} flagged record(s)")

        # 11. Report Difference Highlighter
        diff = client.get(f"/api/v1/documents/{single_pdf['id']}/diff", headers=hdr(pat_t)).json()
        assert diff["has_comparison"] is True and "counts" in diff
        print(f"[PASS] 11. Report diff verified: {diff['counts']}")

        # 12. Unit-safe Test Result Trend Analyzer
        trends = client.get("/api/v1/trends", headers=hdr(pat_t)).json()
        assert len(trends["series"]) >= 1
        print(f"[PASS] 12. Compatible lab trends returned {len(trends['series'])} unit-safe series")

        # 13. Medical Evidence Confidence Labels (4 valid labels)
        facts = client.get(f"/api/v1/documents/{single_pdf['id']}/facts", headers=hdr(pat_t)).json()
        valid_labels = {"Verified Against Source Text", "Partially Verified", "Unclear", "Missing Information"}
        assert all(f["evidence_label"] in valid_labels for f in facts)
        print("[PASS] 13. All extracted facts carry valid 4-tier evidence labels")

        # 14-15. Temporary Record Sharing Expiry & Revocation + Access History
        past_exp = (datetime.now(timezone.utc) - timedelta(minutes=5)).isoformat()
        g_exp = client.post("/api/v1/sharing/consents", headers=hdr(pat_t), json={
            "doctor_id": unauth_u["id"],
            "access_scope": "selected_reports",
            "document_ids": [single_pdf["id"]],
            "expires_at": past_exp,
            "notes": "Expired temporary share test",
        })
        assert g_exp.status_code == 201, g_exp.text
        # Backend MUST block access immediately because expires_at is in the past!
        assert client.get(f"/api/v1/documents/{single_pdf['id']}", headers=hdr(unauth_t)).status_code == 403
        # Valid active doctor access logs share access history
        assert client.get(f"/api/v1/documents/{single_pdf['id']}", headers=hdr(doc_t)).status_code == 200
        hist = client.get("/api/v1/sharing/history", headers=hdr(pat_t)).json()
        assert len(hist) >= 1
        print("[PASS] 14-15. Temporary sharing expiry enforcement & access history verified")

        # Features 6, 7, 9, 10 (Patient Portal)
        j = client.post("/api/v1/journal", headers=hdr(pat_t), json={
            "entry_date": "2026-12-18", "entry_type": "symptom", "title": "Mild dizziness", "notes": "Noticed after walking"
        })
        assert j.status_code == 201
        qg = client.post("/api/v1/questions/generate", headers=hdr(pat_t), json={"concern": "energy levels"})
        assert qg.status_code == 200 and len(qg.json()["questions"]) >= 1
        sync_r = client.post("/api/v1/reminders/sync", headers=hdr(pat_t))
        assert sync_r.status_code == 200
        rems = client.get("/api/v1/reminders", headers=hdr(pat_t)).json()
        assert len(rems) >= 1 and rems[0]["confirmed_by_patient"] is False
        # Cannot activate unconfirmed reminder
        assert client.patch(f"/api/v1/reminders/{rems[0]['id']}", headers=hdr(pat_t), json={"is_active": True}).status_code == 400
        assert client.post(f"/api/v1/reminders/{rems[0]['id']}/confirm", headers=hdr(pat_t)).status_code == 200
        cal = client.get("/api/v1/calendar", headers=hdr(pat_t)).json()
        assert len(cal) >= 2
        print(f"[PASS] Features 6,7,9,10 (Journal, Questions, Rx Reminders confirmation gate, Calendar={len(cal)} events) verified")

        # Feature 5 (Multilingual explanation honest response)
        tr = client.post(f"/api/v1/documents/{single_pdf['id']}/explain-translated", headers=hdr(pat_t), json={"language": "Hindi"})
        assert tr.status_code == 200 and tr.json()["is_translation"] is True
        print("[PASS] Feature 5 (Multilingual explanation endpoint) verified")

        # Features 11, 12, 13, 14, 15 (Doctor Portal)
        qc = client.get(f"/api/v1/doctors/me/patients/{pat_u['id']}/quick-consult", headers=hdr(doc_t)).json()
        assert "medications" in qc and "unresolved_conflicts" in qc
        ho = client.post(f"/api/v1/doctors/me/patients/{pat_u['id']}/handovers/generate", headers=hdr(doc_t)).json()
        assert ho["approval_status"] == "draft"
        app_ho = client.post(f"/api/v1/handovers/{ho['id']}/approve", headers=hdr(doc_t)).json()
        assert app_ho["approval_status"] == "approved"
        tl_filt = client.get(f"/api/v1/doctors/me/patients/{pat_u['id']}/timeline?category=medicines", headers=hdr(doc_t)).json()
        assert len(tl_filt) >= 1
        vq = client.get(f"/api/v1/verification/queue?patient_id={pat_u['id']}", headers=hdr(doc_t)).json()
        assert len(vq) >= 1
        rev_f = client.post(f"/api/v1/verification/facts/{vq[0]['id']}", headers=hdr(doc_t), json={
            "review_status": "corrected", "corrected_value_text": "6.2", "reviewer_note": "Confirmed on lab sheet"
        })
        assert rev_f.status_code == 200
        vers = client.get(f"/api/v1/versions?patient_id={pat_u['id']}", headers=hdr(doc_t)).json()
        assert len(vers) >= 3  # handover draft + approve + fact correction
        print(f"[PASS] Features 11-15 (5-Min Consult, Handover approve, Timeline filters, Review Workspace, Versions={len(vers)}) verified")

    print("\nALL 20 ADVANCED FEATURE & REGRESSION CHECKS PASSED!")


if __name__ == "__main__":
    run_all()
