import hashlib
import hmac
import json
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional, Set

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .config import settings
from .database import get_db
from .models import AuditLog, DoctorPatientAccess, Document, ShareAccessLog, SharedDocument, User

ALGORITHM = "HS256"
bearer_scheme = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    """Secure PBKDF2-HMAC-SHA256 hashing without native C dependency issues."""
    salt = secrets.token_hex(16)
    iterations = 120_000
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), iterations)
    return f"pbkdf2_sha256${iterations}${salt}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        scheme, iters_str, salt, expected_hex = stored_hash.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        dk = hashlib.pbkdf2_hmac(
            "sha256", password.encode("utf-8"), salt.encode("utf-8"), int(iters_str)
        )
        return hmac.compare_digest(dk.hex(), expected_hex)
    except Exception:
        return False


def create_access_token(user_id: str, role: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user_id,
        "role": role,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=settings.access_token_expire_minutes)).timestamp()),
    }
    return jwt.encode(payload, settings.secret_key, algorithm=ALGORITHM)


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )
    try:
        payload = jwt.decode(credentials.credentials, settings.secret_key, algorithms=[ALGORITHM])
        user_id = payload.get("sub")
        if not user_id:
            raise HTTPException(status_code=401, detail="Invalid authentication token.")
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Session expired. Please sign in again.")
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Invalid authentication token.")

    user = db.query(User).filter(User.id == user_id).first()
    if not user or not user.is_active:
        raise HTTPException(status_code=401, detail="User account not found or disabled.")
    return user


def require_role(*roles: str):
    def _dep(user: User = Depends(get_current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"This action requires role: {', '.join(roles)}.",
            )
        return user

    return _dep


def get_active_access(db: Session, doctor_id: str, patient_id: str) -> Optional[DoctorPatientAccess]:
    access = (
        db.query(DoctorPatientAccess)
        .filter(
            DoctorPatientAccess.doctor_id == doctor_id,
            DoctorPatientAccess.patient_id == patient_id,
            DoctorPatientAccess.status == "active",
        )
        .first()
    )
    if not access:
        return None
    # Enforce temporary sharing expiry strictly on the backend
    if access.expires_at is not None:
        exp = access.expires_at
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        if exp <= datetime.now(timezone.utc):
            access.status = "expired"
            db.query(SharedDocument).filter(
                SharedDocument.access_id == access.id,
                SharedDocument.status == "active",
            ).update({"status": "revoked", "revoked_at": datetime.now(timezone.utc)})
            db.commit()
            return None
    return access


def record_share_access(
    db: Session,
    access_id: Optional[str],
    patient_id: str,
    doctor_id: str,
    action: str,
    document_id: Optional[str] = None,
) -> None:
    db.add(
        ShareAccessLog(
            access_id=access_id,
            patient_id=patient_id,
            doctor_id=doctor_id,
            document_id=document_id,
            action=action,
        )
    )


def get_accessible_document_ids_for_doctor(db: Session, doctor_id: str, patient_id: str) -> Optional[Set[str]]:
    """
    Returns:
      - None if doctor has active `all_reports` access (meaning all docs for patient are accessible).
      - Set[str] of document IDs if doctor has `selected_reports` access (includes docs uploaded by this doctor).
      - Empty set if no active consent exists.
    """
    access = get_active_access(db, doctor_id, patient_id)
    if not access:
        return set()
    if access.access_scope == "all_reports":
        return None

    shared_rows = (
        db.query(SharedDocument.document_id)
        .filter(
            SharedDocument.doctor_id == doctor_id,
            SharedDocument.patient_id == patient_id,
            SharedDocument.status == "active",
        )
        .all()
    )
    ids = {r[0] for r in shared_rows}
    # Always let a doctor see documents they themselves uploaded for that authorised patient
    own_uploaded = (
        db.query(Document.id)
        .filter(
            Document.patient_id == patient_id,
            Document.uploaded_by_user_id == doctor_id,
        )
        .all()
    )
    ids.update(r[0] for r in own_uploaded)
    return ids


def ensure_can_access_document(db: Session, user: User, doc: Document) -> None:
    if user.role == "patient":
        if doc.patient_id != user.id:
            raise HTTPException(status_code=403, detail="You do not have access to this document.")
        return

    if user.role == "doctor":
        allowed = get_accessible_document_ids_for_doctor(db, user.id, doc.patient_id)
        if allowed is None or doc.id in allowed:
            return
        raise HTTPException(
            status_code=403,
            detail="Patient consent does not authorize access to this medical report.",
        )

    if user.role == "admin":
        raise HTTPException(
            status_code=403,
            detail="Admin accounts manage profiles only and cannot inspect private clinical documents.",
        )


def log_audit(
    db: Session,
    actor_user_id: Optional[str],
    action: str,
    resource_type: str,
    resource_id: Optional[str] = None,
    patient_id: Optional[str] = None,
    metadata: Optional[dict] = None,
) -> None:
    db.add(
        AuditLog(
            actor_user_id=actor_user_id,
            action=action,
            resource_type=resource_type,
            resource_id=resource_id,
            patient_id=patient_id,
            metadata_json=json.dumps(metadata) if metadata else None,
        )
    )
