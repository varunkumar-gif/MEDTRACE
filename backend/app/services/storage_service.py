import hashlib
import re
import uuid
from pathlib import Path
from typing import Tuple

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


async def save_original_upload(file: UploadFile) -> Tuple[str, str, str, int, str]:
    """
    Persists the original uploaded medical document bytes untouched.
    Returns: (stored_filename, original_filename, mime_type, file_size_bytes, sha256_hash)
    """
    original_filename = sanitize_filename(file.filename or "report.pdf")
    ext = Path(original_filename).suffix.lower()
    mime_type = (file.content_type or "application/octet-stream").lower()

    if ext not in ALLOWED_EXTENSIONS and mime_type not in ALLOWED_MIME_TYPES:
        raise HTTPException(
            status_code=400,
            detail="Unsupported file format. Please upload a PDF, PNG, JPEG, or WebP document.",
        )

    if mime_type == "application/octet-stream":
        if ext == ".pdf":
            mime_type = "application/pdf"
        elif ext == ".png":
            mime_type = "image/png"
        elif ext in {".jpg", ".jpeg"}:
            mime_type = "image/jpeg"
        elif ext == ".webp":
            mime_type = "image/webp"

    content = await file.read()
    size = len(content)
    if size == 0:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if size > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="File exceeds maximum allowed size (20 MB).")

    sha256_hash = hashlib.sha256(content).hexdigest()
    stored_filename = f"{uuid.uuid4().hex}{ext or '.bin'}"
    dest_path = settings.resolved_upload_dir / stored_filename
    dest_path.write_bytes(content)

    return stored_filename, original_filename, mime_type, size, sha256_hash


def get_stored_file_path(stored_filename: str) -> Path:
    path = settings.resolved_upload_dir / Path(stored_filename).name
    if not path.exists():
        raise HTTPException(status_code=404, detail="Original document file is missing from storage.")
    return path
