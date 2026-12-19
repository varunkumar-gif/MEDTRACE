
import hashlib
import re
import uuid
from pathlib import Path
from typing import Tuple
from urllib.parse import quote

import httpx
from fastapi import HTTPException, UploadFile

from ..config import settings

ALLOWED_MIME_TYPES = {
    "application/pdf",
    "image/png",
    "image/jpeg",
    "image/jpg",
    "image/webp",
}
ALLOWED_EXTENSIONS = {".pdf", ".png", ".jpg", ".jpeg", ".webp"}
MAX_UPLOAD_BYTES = 20 * 1024 * 1024  # 20 MB


def sanitize_filename(filename: str) -> str:
    base = Path(filename or "report.pdf").name
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", base).strip("._")
    return cleaned or "report.pdf"


def _active_storage_backend() -> str:
    backend = (settings.storage_backend or "local").strip().lower()
    if backend not in {"local", "supabase"}:
        raise RuntimeError(f"Unsupported STORAGE_BACKEND: '{backend}'. Expected 'local' or 'supabase'.")
    return backend


def _supabase_config():
    url = settings.supabase_url.strip().rstrip("/")
    key = settings.supabase_service_role_key.strip()
    bucket = settings.supabase_storage_bucket.strip()

    if not url or not key or not bucket:
        raise RuntimeError("Supabase Storage configuration is incomplete.")

    return url, key, bucket


def save_bytes_to_storage(content: bytes, stored_filename: str, mime_type: str, upsert: bool = False) -> None:
    """Synchronous helper used by seeding/maintenance to persist bytes through the active backend."""
    backend = _active_storage_backend()
    safe_name = Path(stored_filename).name
    if backend == "supabase":
        url, key, bucket = _supabase_config()
        response = httpx.post(
            _object_url(url, bucket, safe_name),
            headers={**_storage_headers(key, mime_type), "x-upsert": "true" if upsert else "false"},
            content=content,
            timeout=60.0,
        )
        response.raise_for_status()
        return

    dest_path = settings.resolved_upload_dir / safe_name
    dest_path.write_bytes(content)


def _storage_headers(key: str, content_type: str = ""):
    headers = {
        "apikey": key,
        "Authorization": f"Bearer {key}",
    }
    if content_type:
        headers["Content-Type"] = content_type
    return headers


def _object_url(url: str, bucket: str, filename: str) -> str:
    return (
        f"{url}/storage/v1/object/"
        f"{quote(bucket, safe='')}/{quote(filename, safe='')}"
    )


async def save_original_upload(file: UploadFile) -> Tuple[str, str, str, int, str]:
    """
    Saves the original medical document.
    Returns: (stored_filename, original_filename, mime_type, size, sha256_hash)
    """
    original_filename = sanitize_filename(file.filename or "report.pdf")
    ext = Path(original_filename).suffix.lower()
    mime_type = (file.content_type or "application/octet-stream").lower()

    if ext not in ALLOWED_EXTENSIONS and mime_type not in ALLOWED_MIME_TYPES:
        raise HTTPException(
            status_code=400,
            detail="Unsupported file format. Upload a PDF, PNG, JPEG, or WebP document.",
        )

    if mime_type == "application/octet-stream":
        mime_type = {
            ".pdf": "application/pdf",
            ".png": "image/png",
            ".jpg": "image/jpeg",
            ".jpeg": "image/jpeg",
            ".webp": "image/webp",
        }.get(ext, mime_type)

    content = await file.read()
    size = len(content)

    if size == 0:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    if size > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=413,
            detail="File exceeds maximum allowed size (20 MB).",
        )

    sha256_hash = hashlib.sha256(content).hexdigest()
    stored_filename = f"{uuid.uuid4().hex}{ext or '.bin'}"

    try:
        backend = _active_storage_backend()
    except RuntimeError:
        raise HTTPException(
            status_code=503,
            detail="Secure file storage backend is not configured correctly.",
        )

    if backend == "supabase":
        try:
            url, key, bucket = _supabase_config()
            endpoint = _object_url(url, bucket, stored_filename)

            async with httpx.AsyncClient(timeout=60.0) as client:
                response = await client.post(
                    endpoint,
                    headers={
                        **_storage_headers(key, mime_type),
                        "x-upsert": "false",
                    },
                    content=content,
                )
                response.raise_for_status()

        except httpx.HTTPError:
            raise HTTPException(
                status_code=502,
                detail="Could not save the report to secure file storage.",
            )
        except RuntimeError:
            raise HTTPException(
                status_code=503,
                detail="Secure file storage is not configured correctly.",
            )

    else:
        dest_path = settings.resolved_upload_dir / stored_filename
        dest_path.write_bytes(content)

    return stored_filename, original_filename, mime_type, size, sha256_hash


def get_stored_file_path(stored_filename: str) -> Path:
    safe_name = Path(stored_filename).name
    try:
        backend = _active_storage_backend()
    except RuntimeError:
        raise HTTPException(
            status_code=503,
            detail="Secure file storage backend is not configured correctly.",
        )

    if backend != "supabase":
        path = settings.resolved_upload_dir / safe_name
        if not path.exists():
            raise HTTPException(
                status_code=404,
                detail="Original document file is missing from storage.",
            )
        return path

    # Download to a temporary local cache for existing PDF/image processing.
    cache_dir = settings.resolved_upload_dir / "supabase_cache"
    cache_dir.mkdir(parents=True, exist_ok=True)
    cache_path = cache_dir / safe_name

    if cache_path.exists():
        return cache_path

    tmp_path = cache_dir / f".{safe_name}.{uuid.uuid4().hex}.tmp"
    try:
        url, key, bucket = _supabase_config()
        response = httpx.get(
            _object_url(url, bucket, safe_name),
            headers=_storage_headers(key),
            timeout=60.0,
        )
        if response.status_code == 404:
            raise HTTPException(
                status_code=404,
                detail="Original document file is missing from secure storage.",
            )
        response.raise_for_status()
        tmp_path.write_bytes(response.content)
        tmp_path.replace(cache_path)
        return cache_path

    except HTTPException:
        tmp_path.unlink(missing_ok=True)
        raise
    except httpx.HTTPError:
        tmp_path.unlink(missing_ok=True)
        raise HTTPException(
            status_code=502,
            detail="Could not retrieve the original report from secure storage.",
        )
    except RuntimeError:
        tmp_path.unlink(missing_ok=True)
        raise HTTPException(
            status_code=503,
            detail="Secure file storage is not configured correctly.",
        )


def delete_stored_file(stored_filename: str) -> None:
    safe_name = Path(stored_filename).name
    try:
        backend = _active_storage_backend()
    except RuntimeError:
        raise HTTPException(
            status_code=503,
            detail="Secure file storage backend is not configured correctly.",
        )

    if backend != "supabase":
        path = settings.resolved_upload_dir / safe_name
        path.unlink(missing_ok=True)
        return

    try:
        url, key, bucket = _supabase_config()
        response = httpx.request(
            "DELETE",
            f"{url}/storage/v1/object/{quote(bucket, safe='')}",
            headers=_storage_headers(key),
            json={"prefixes": [safe_name]},
            timeout=30.0,
        )
        if response.status_code not in {404}:
            response.raise_for_status()

    except httpx.HTTPError:
        raise HTTPException(
            status_code=502,
            detail="Could not delete the report from secure storage.",
        )
    except RuntimeError:
        raise HTTPException(
            status_code=503,
            detail="Secure file storage is not configured correctly.",
        )

    cache_path = settings.resolved_upload_dir / "supabase_cache" / safe_name
    cache_path.unlink(missing_ok=True)
