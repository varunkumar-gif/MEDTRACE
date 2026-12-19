import json
from datetime import datetime, timezone
from typing import List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import DoctorPatientAccess, Document, SharedDocument, User
from ..schemas import ConsentGrantOut, ConsentGrantRequest
from ..security import get_current_user, log_audit, require_role
from ..serializers import serialize_consent

router = APIRouter(prefix="/sharing", tags=["Consent & Sharing"])


@router.get("/consents", response_model=List[ConsentGrantOut])
def list_consents(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if user.role == "patient":
        grants = (
            db.query(DoctorPatientAccess)
            .filter(DoctorPatientAccess.patient_id == user.id)
            .order_by(DoctorPatientAccess.granted_by_patient_at.desc())
            .all()
        )
        return [serialize_consent(db, g) for g in grants]

    if user.role == "doctor":
        grants = (
            db.query(DoctorPatientAccess)
            .filter(DoctorPatientAccess.doctor_id == user.id)
            .order_by(DoctorPatientAccess.granted_by_patient_at.desc())
            .all()
        )
        return [serialize_consent(db, g) for g in grants]

    raise HTTPException(status_code=403, detail="Admin accounts cannot inspect patient consent grants.")


@router.post("/consents", response_model=ConsentGrantOut, status_code=201)
def grant_or_update_consent(
    payload: ConsentGrantRequest,
    user: User = Depends(require_role("patient")),
    db: Session = Depends(get_db),
):
    doctor = db.query(User).filter(User.id == payload.doctor_id, User.role == "doctor").first()
    if not doctor:
        raise HTTPException(status_code=404, detail="Target doctor not found.")

    if payload.access_scope == "selected_reports":
        valid_docs = (
            db.query(Document.id)
            .filter(Document.patient_id == user.id, Document.id.in_(payload.document_ids or []))
            .all()
        )
        valid_doc_ids = {r[0] for r in valid_docs}
        if not valid_doc_ids:
            raise HTTPException(
                status_code=400,
                detail="Please select at least one of your own medical reports to share.",
            )
    else:
        valid_doc_ids = set()

    # Revoke any previous active grant for the same pair to keep one clean current grant
    existing_active = (
        db.query(DoctorPatientAccess)
        .filter(
            DoctorPatientAccess.patient_id == user.id,
            DoctorPatientAccess.doctor_id == doctor.id,
            DoctorPatientAccess.status == "active",
        )
        .all()
    )
    now = datetime.now(timezone.utc)
    for ex in existing_active:
        ex.status = "revoked"
        ex.revoked_at = now
        db.query(SharedDocument).filter(
            SharedDocument.access_id == ex.id, SharedDocument.status == "active"
        ).update({"status": "revoked", "revoked_at": now})

    grant = DoctorPatientAccess(
        patient_id=user.id,
        doctor_id=doctor.id,
        access_scope=payload.access_scope,
        status="active",
        expires_at=payload.expires_at,
        permissions_json=json.dumps(payload.permissions) if payload.permissions else None,
        notes=(payload.notes or "").strip() or None,
    )
    db.add(grant)
    db.flush()

    if payload.access_scope == "selected_reports":
        for doc_id in valid_doc_ids:
            db.add(
                SharedDocument(
                    access_id=grant.id,
                    patient_id=user.id,
                    doctor_id=doctor.id,
                    document_id=doc_id,
                    status="active",
                )
            )

    log_audit(
        db,
        actor_user_id=user.id,
        action="consent.grant",
        resource_type="doctor_patient_access",
        resource_id=grant.id,
        patient_id=user.id,
        metadata={
            "doctor_id": doctor.id,
            "scope": payload.access_scope,
            "document_count": len(valid_doc_ids),
        },
    )
    db.commit()
    db.refresh(grant)
    return serialize_consent(db, grant)


@router.post("/consents/{consent_id}/revoke", response_model=ConsentGrantOut)
def revoke_consent(
    consent_id: str,
    user: User = Depends(require_role("patient")),
    db: Session = Depends(get_db),
):
    grant = (
        db.query(DoctorPatientAccess)
        .filter(DoctorPatientAccess.id == consent_id, DoctorPatientAccess.patient_id == user.id)
        .first()
    )
    if not grant:
        raise HTTPException(status_code=404, detail="Consent grant not found.")

    now = datetime.now(timezone.utc)
    grant.status = "revoked"
    grant.revoked_at = now
    db.query(SharedDocument).filter(
        SharedDocument.access_id == grant.id, SharedDocument.status == "active"
    ).update({"status": "revoked", "revoked_at": now})

    log_audit(
        db,
        actor_user_id=user.id,
        action="consent.revoke",
        resource_type="doctor_patient_access",
        resource_id=grant.id,
        patient_id=user.id,
        metadata={"doctor_id": grant.doctor_id},
    )
    db.commit()
    db.refresh(grant)
    return serialize_consent(db, grant)
