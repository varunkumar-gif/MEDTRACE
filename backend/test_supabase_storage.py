"""Mocked end-to-end test suite for Supabase Storage & local storage backends.
Uses an isolated temporary SQLite DB and an in-memory fake Supabase Storage HTTP layer.
Never contacts live Supabase Storage, never uploads real patient records, and never prints secrets.
"""
import hashlib
import io
import os
import shutil
import tempfile
from pathlib import Path
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

# Configure isolated temp DB & upload dir BEFORE importing app modules
tmp_dir = tempfile.mkdtemp(prefix="medtrace_storage_test_")
os.environ["DATABASE_URL"] = f"sqlite:///{Path(tmp_dir, 'test.db').as_posix()}"
os.environ["UPLOAD_DIR"] = str(Path(tmp_dir, "uploads"))
os.environ["SEED_DEMO_DATA"] = "true"
os.environ["STORAGE_BACKEND"] = "local"
os.environ["GEMINI_API_KEY"] = ""

from app.config import settings  # noqa: E402

settings.gemini_primary_api_key = ""
settings.gemini_secondary_api_key = ""
settings.gemini_api_key = ""
settings.storage_backend = "supabase"
settings.supabase_url = "https://example-project.supabase.co"
settings.supabase_service_role_key = "fake-service-role-secret-do-not-leak"
settings.supabase_storage_bucket = "medtrace-medical-reports"

from app.main import app  # noqa: E402
from app.services import storage_service  # noqa: E402

FAKE_BUCKET_STORE: dict[str, bytes] = {}
HTTP_CALL_LOG: list[dict] = []
FORCE_ERROR: dict[str, int | None] = {"post": None, "get": None, "delete": None}

MINIMAL_PDF = (
    b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n"
)
# Tiny valid 1x1 PNG
MINIMAL_PNG = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0"
    b"\x00\x00\x03\x01\x01\x00\x18\xdd\x8d\xb0\x00\x00\x00\x00IEND\xaeB`\x82"
)


def _check_auth_headers(headers: dict) -> None:
    assert headers.get("apikey") == settings.supabase_service_role_key, "Missing apikey header"
    assert headers.get("Authorization") == f"Bearer {settings.supabase_service_role_key}", "Missing Bearer header"


class FakeAsyncClient:
    def __init__(self, timeout=60.0):
        self.timeout = timeout

    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc, tb):
        return False

    async def post(self, url: str, headers: dict, content: bytes):
        _check_auth_headers(headers)
        HTTP_CALL_LOG.append({"method": "POST", "url": url, "headers": dict(headers), "size": len(content)})
        req = httpx.Request("POST", url, headers=headers, content=content)
        if FORCE_ERROR["post"]:
            return httpx.Response(FORCE_ERROR["post"], json={"error": "forced"}, request=req)
        prefix = f"{settings.supabase_url}/storage/v1/object/{settings.supabase_storage_bucket}/"
        assert url.startswith(prefix), f"Unexpected upload URL: {url}"
        key = url[len(prefix):]
        if headers.get("x-upsert") == "false" and key in FAKE_BUCKET_STORE:
            return httpx.Response(409, json={"error": "already exists"}, request=req)
        FAKE_BUCKET_STORE[key] = content
        return httpx.Response(200, json={"Key": f"{settings.supabase_storage_bucket}/{key}"}, request=req)


def fake_sync_post(url: str, headers: dict, content: bytes, timeout=60.0):
    _check_auth_headers(headers)
    HTTP_CALL_LOG.append({"method": "SYNC_POST", "url": url, "headers": dict(headers), "size": len(content)})
    req = httpx.Request("POST", url, headers=headers, content=content)
    if FORCE_ERROR["post"]:
        return httpx.Response(FORCE_ERROR["post"], json={"error": "forced"}, request=req)
    prefix = f"{settings.supabase_url}/storage/v1/object/{settings.supabase_storage_bucket}/"
    assert url.startswith(prefix), f"Unexpected seed upload URL: {url}"
    key = url[len(prefix):]
    FAKE_BUCKET_STORE[key] = content
    return httpx.Response(200, json={"Key": f"{settings.supabase_storage_bucket}/{key}"}, request=req)


def fake_sync_get(url: str, headers: dict, timeout=60.0):
    _check_auth_headers(headers)
    HTTP_CALL_LOG.append({"method": "GET", "url": url, "headers": dict(headers)})
    req = httpx.Request("GET", url, headers=headers)
    if FORCE_ERROR["get"]:
        return httpx.Response(FORCE_ERROR["get"], json={"error": "forced"}, request=req)
    prefix = f"{settings.supabase_url}/storage/v1/object/{settings.supabase_storage_bucket}/"
    assert url.startswith(prefix), f"Unexpected download URL: {url}"
    key = url[len(prefix):]
    if key not in FAKE_BUCKET_STORE:
        return httpx.Response(404, json={"error": "not found"}, request=req)
    return httpx.Response(200, content=FAKE_BUCKET_STORE[key], request=req)


def fake_sync_request(method: str, url: str, headers: dict, json=None, timeout=30.0):
    assert method == "DELETE", f"Unexpected method: {method}"
    _check_auth_headers(headers)
    HTTP_CALL_LOG.append({"method": "DELETE", "url": url, "json": json})
    req = httpx.Request("DELETE", url, headers=headers, json=json)
    if FORCE_ERROR["delete"]:
        return httpx.Response(FORCE_ERROR["delete"], json={"error": "forced"}, request=req)
    expected_url = f"{settings.supabase_url}/storage/v1/object/{settings.supabase_storage_bucket}"
    assert url == expected_url, f"Unexpected delete URL: {url}"
    prefixes = (json or {}).get("prefixes", [])
    deleted = []
    for name in prefixes:
        if name in FAKE_BUCKET_STORE:
            del FAKE_BUCKET_STORE[name]
            deleted.append({"name": name})
    if not deleted:
        return httpx.Response(404, json={"error": "not found"}, request=req)
    return httpx.Response(200, json=deleted, request=req)


def login(client: TestClient, email: str, password: str = "Password123!"):
    r = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, f"Login failed for {email}: {r.text}"
    data = r.json()
    return data["access_token"], data["user"]


def auth_headers(token: str):
    return {"Authorization": f"Bearer {token}"}


def run_all_tests():
    patches = [
        patch.object(storage_service.httpx, "AsyncClient", FakeAsyncClient),
        patch.object(storage_service.httpx, "post", fake_sync_post),
        patch.object(storage_service.httpx, "get", fake_sync_get),
        patch.object(storage_service.httpx, "request", fake_sync_request),
    ]
    for p in patches:
        p.start()

    try:
        with TestClient(app) as client:
            # 1. Health check reports supabase storage without exposing credentials
            h = client.get("/api/v1/health").json()
            assert h["storage_backend"] == "supabase"
            assert h["supabase_storage_configured"] is True
            assert settings.supabase_service_role_key not in str(h)
            assert settings.supabase_url not in str(h)
            print("[PASS] 1. Health reports storage_backend=supabase with zero secret/URL exposure")

            pat_token, pat_user = login(client, "patient@medtrace.demo")
            doc_token, _ = login(client, "doctor@medtrace.demo")
            unauth_doc_token, _ = login(client, "dr.arjun@medtrace.demo")

            # Seeded docs should have been uploaded to fake Supabase bucket
            seed_keys = [k for k in FAKE_BUCKET_STORE if k.startswith("seed_")]
            assert len(seed_keys) >= 2, f"Expected seeded docs in bucket, got {list(FAKE_BUCKET_STORE)}"
            print(f"[PASS] 2. Seeding persisted {len(seed_keys)} synthetic reports via Supabase Storage helper")

            # 2. Single patient PDF upload -> unique key, SHA-256, x-upsert: false, no public URL
            r = client.post(
                "/api/v1/documents/upload",
                headers=auth_headers(pat_token),
                data={"title": "Patient Synthetic Lab", "category": "lab_report", "report_date": "2026-12-01"},
                files={"file": ("my lab.pdf", io.BytesIO(MINIMAL_PDF), "application/pdf")},
            )
            assert r.status_code == 201, r.text
            doc1 = r.json()
            expected_sha = hashlib.sha256(MINIMAL_PDF).hexdigest()
            assert doc1["sha256_hash"] == expected_sha
            assert settings.supabase_service_role_key not in r.text
            assert "/storage/v1/object/public/" not in r.text
            post_calls = [c for c in HTTP_CALL_LOG if c["method"] == "POST"]
            assert post_calls[-1]["headers"].get("x-upsert") == "false"
            print("[PASS] 3. Single patient PDF upload stored in private bucket with SHA-256 & x-upsert=false")

            # 3. Single image upload (PNG/JPEG/WebP acceptance check via PNG)
            r_img = client.post(
                "/api/v1/documents/upload",
                headers=auth_headers(pat_token),
                data={"title": "Patient Scan Image", "category": "imaging"},
                files={"file": ("scan.png", io.BytesIO(MINIMAL_PNG), "image/png")},
            )
            assert r_img.status_code == 201, r_img.text
            doc_img = r_img.json()
            assert doc_img["mime_type"] == "image/png"
            print("[PASS] 4. Single patient PNG image upload stored in private bucket")

            # 4. Unique filenames even for identical content uploaded twice
            r_dup = client.post(
                "/api/v1/documents/upload",
                headers=auth_headers(pat_token),
                data={"title": "Duplicate Check Lab", "category": "lab_report"},
                files={"file": ("my lab.pdf", io.BytesIO(MINIMAL_PDF), "application/pdf")},
            )
            assert r_dup.status_code == 201, r_dup.text
            doc_dup = r_dup.json()
            non_seed_keys = [k for k in FAKE_BUCKET_STORE if not k.startswith("seed_")]
            assert len(non_seed_keys) == 3, f"Expected 3 unique objects, got {non_seed_keys}"
            print("[PASS] 5. Unique storage filenames generated for duplicate uploads")

            # 5. Reject > 20 MB upload without calling Supabase Storage
            before_posts = len([c for c in HTTP_CALL_LOG if c["method"] == "POST"])
            oversized = b"0" * (20 * 1024 * 1024 + 1)
            r_big = client.post(
                "/api/v1/documents/upload",
                headers=auth_headers(pat_token),
                data={"title": "Too Big", "category": "lab_report"},
                files={"file": ("big.pdf", io.BytesIO(oversized), "application/pdf")},
            )
            assert r_big.status_code == 413, r_big.text
            after_posts = len([c for c in HTTP_CALL_LOG if c["method"] == "POST"])
            assert before_posts == after_posts
            print("[PASS] 6. 20 MB upload limit enforced before calling storage")

            # 6. Doctor upload with active consent succeeds; without consent returns 403
            r_doc_ok = client.post(
                "/api/v1/documents/upload",
                headers=auth_headers(doc_token),
                data={"title": "Doctor Consent Upload", "category": "consultation", "patient_id": pat_user["id"]},
                files={"file": ("consult.pdf", io.BytesIO(MINIMAL_PDF), "application/pdf")},
            )
            assert r_doc_ok.status_code == 201, r_doc_ok.text
            doc_by_doctor = r_doc_ok.json()
            assert doc_by_doctor["uploaded_by_role"] == "doctor"

            r_doc_no = client.post(
                "/api/v1/documents/upload",
                headers=auth_headers(unauth_doc_token),
                data={"title": "Unauthorized Upload", "category": "consultation", "patient_id": pat_user["id"]},
                files={"file": ("unauth.pdf", io.BytesIO(MINIMAL_PDF), "application/pdf")},
            )
            assert r_doc_no.status_code == 403, r_doc_no.text
            print("[PASS] 7. Doctor upload enforced active consent (201 allowed, 403 blocked)")

            # 7. Batch upload uses Supabase Storage and isolates partial failures
            r_batch = client.post(
                "/api/v1/documents/upload-batch",
                headers=auth_headers(pat_token),
                data={"category": "lab_report"},
                files=[
                    ("files", ("batch_ok.pdf", io.BytesIO(MINIMAL_PDF), "application/pdf")),
                    ("files", ("batch_bad.exe", io.BytesIO(b"MZbad"), "application/octet-stream")),
                    ("files", ("batch_img.png", io.BytesIO(MINIMAL_PNG), "image/png")),
                ],
            )
            assert r_batch.status_code == 200, r_batch.text
            batch = r_batch.json()
            assert batch["total_files"] == 3
            assert batch["succeeded_count"] == 2
            assert batch["failed_count"] == 1
            batch_doc_id = [it["document_id"] for it in batch["items"] if it["document_id"]][0]
            print("[PASS] 8. Batch upload used Supabase Storage and isolated partial failure (2 ok, 1 failed)")

            # 8. Private file download works after auth (patient & consented doctor), 403 for unconsented doctor
            # Clear cache first so download genuinely hits fake Supabase GET
            cache_dir = settings.resolved_upload_dir / "supabase_cache"
            if cache_dir.exists():
                shutil.rmtree(cache_dir)

            r_dl_pat = client.get(f"/api/v1/documents/{doc1['id']}/file", headers=auth_headers(pat_token))
            assert r_dl_pat.status_code == 200
            assert r_dl_pat.content == MINIMAL_PDF
            assert any(c["method"] == "GET" for c in HTTP_CALL_LOG)

            r_dl_doc = client.get(f"/api/v1/documents/{doc1['id']}/file", headers=auth_headers(doc_token))
            assert r_dl_doc.status_code == 200
            assert r_dl_doc.content == MINIMAL_PDF

            r_dl_unauth = client.get(f"/api/v1/documents/{doc1['id']}/file", headers=auth_headers(unauth_doc_token))
            assert r_dl_unauth.status_code == 403
            print("[PASS] 9. Private file download enforced consent & fetched from Supabase Storage")

            # 9. Missing remote object returns 404 (not 500)
            target_cache = list(cache_dir.glob("*.png"))
            if target_cache:
                target_cache[0].unlink()
            # Clear PNG object from fake bucket directly
            for k in list(FAKE_BUCKET_STORE.keys()):
                if k.endswith(".png"):
                    del FAKE_BUCKET_STORE[k]
            r_miss = client.get(f"/api/v1/documents/{doc_img['id']}/file", headers=auth_headers(pat_token))
            assert r_miss.status_code == 404, f"Expected 404, got {r_miss.status_code}: {r_miss.text}"
            print("[PASS] 10. Missing remote Supabase object returns HTTP 404 cleanly")

            # 10. Delete document calls Supabase DELETE API with {"prefixes": [...]} & clears cache
            objects_before = len(FAKE_BUCKET_STORE)
            r_del = client.delete(f"/api/v1/documents/{doc1['id']}", headers=auth_headers(pat_token))
            assert r_del.status_code == 200, r_del.text
            assert len(FAKE_BUCKET_STORE) == objects_before - 1
            delete_calls = [c for c in HTTP_CALL_LOG if c["method"] == "DELETE"]
            assert delete_calls, "Expected Supabase DELETE call"
            assert isinstance(delete_calls[-1]["json"].get("prefixes"), list)
            print("[PASS] 11. Document deletion removed Supabase object via DELETE /object/{bucket} JSON prefixes")

            # 11. Remote delete failure returns 502 and leaves DB record intact
            FORCE_ERROR["delete"] = 500
            r_del_fail = client.delete(f"/api/v1/documents/{batch_doc_id}", headers=auth_headers(pat_token))
            FORCE_ERROR["delete"] = None
            assert r_del_fail.status_code == 502, r_del_fail.text
            r_still_there = client.get(f"/api/v1/documents/{batch_doc_id}", headers=auth_headers(pat_token))
            assert r_still_there.status_code == 200
            print("[PASS] 12. Remote delete failure returned HTTP 502 and preserved DB record")

            # 12. Missing Supabase config returns HTTP 503 — NEVER silently falls back to local disk
            saved_key = settings.supabase_service_role_key
            settings.supabase_service_role_key = ""
            local_files_before = set(p.name for p in settings.resolved_upload_dir.glob("*"))
            r_misconf = client.post(
                "/api/v1/documents/upload",
                headers=auth_headers(pat_token),
                data={"title": "Should Fail 503", "category": "lab_report"},
                files={"file": ("fail503.pdf", io.BytesIO(MINIMAL_PDF), "application/pdf")},
            )
            local_files_after = set(p.name for p in settings.resolved_upload_dir.glob("*"))
            settings.supabase_service_role_key = saved_key
            assert r_misconf.status_code == 503, f"Expected 503, got {r_misconf.status_code}: {r_misconf.text}"
            assert local_files_before == local_files_after, "Silently wrote to local disk!"
            print("[PASS] 13. Incomplete Supabase config returned HTTP 503 with zero local fallback")

            # 13. Invalid STORAGE_BACKEND returns HTTP 503
            settings.storage_backend = "s3_typo"
            r_bad_be = client.post(
                "/api/v1/documents/upload",
                headers=auth_headers(pat_token),
                data={"title": "Should Fail Invalid Backend", "category": "lab_report"},
                files={"file": ("badbe.pdf", io.BytesIO(MINIMAL_PDF), "application/pdf")},
            )
            assert r_bad_be.status_code == 503, r_bad_be.text
            print("[PASS] 14. Unsupported STORAGE_BACKEND returned HTTP 503 cleanly")

            # 14. Local storage mode still works cleanly
            settings.storage_backend = "local"
            r_local = client.post(
                "/api/v1/documents/upload",
                headers=auth_headers(pat_token),
                data={"title": "Local Mode Report", "category": "lab_report"},
                files={"file": ("local.pdf", io.BytesIO(MINIMAL_PDF), "application/pdf")},
            )
            assert r_local.status_code == 201, r_local.text
            loc_doc = r_local.json()
            r_loc_dl = client.get(f"/api/v1/documents/{loc_doc['id']}/file", headers=auth_headers(pat_token))
            assert r_loc_dl.status_code == 200 and r_loc_dl.content == MINIMAL_PDF
            r_loc_del = client.delete(f"/api/v1/documents/{loc_doc['id']}", headers=auth_headers(pat_token))
            assert r_loc_del.status_code == 200
            print("[PASS] 15. Local storage mode (upload -> download -> delete) remains fully working")

            print(f"\nALL 15 SUPABASE & LOCAL STORAGE TESTS PASSED (0 errors).")
    finally:
        for p in patches:
            p.stop()
        shutil.rmtree(tmp_dir, ignore_errors=True)


if __name__ == "__main__":
    run_all_tests()
