from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Conflict, DoctorPatientAccess, MedicalFact, User
from ..schemas import ConflictOut, ConflictReviewRequest, MedicalFactOut
from ..security import get_accessible_document_ids_for_doctor, get_current_user, log_audit
from ..serializers import serialize_conflict, serialize_fact

router = APIRouter(tags=["Facts & Conflicts"])


@router.get("/facts", response_model=List[MedicalFactOut])
def list_facts(
    patient_id: Optional[str] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if user.role == "patient":
        facts = (
            db.query(MedicalFact)
            .filter(MedicalFact.patient_id == user.id)
            .order_by(MedicalFact.observed_date.desc().nullslast(), MedicalFact.created_at.desc())
            .all()
        )
        return [serialize_fact(f) for f in facts]

    if user.role == "doctor":
        target_patients = (
            [patient_id]
            if patient_id
            else [
                g.patient_id
                for g in db.query(DoctorPatientAccess)
                .filter(
                    DoctorPatientAccess.doctor_id == user.id,
                    DoctorPatientAccess.status == "active",
                )
                .all()
            ]
        )
        collected: List[MedicalFact] = []
        for pid in target_patients:
            allowed = get_accessible_document_ids_for_doctor(db, user.id, pid)
            if allowed is not None and not allowed:
                if patient_id:
                    raise HTTPException(status_code=403, detail="No active consent for this patient.")
                continue
            q = db.query(MedicalFact).filter(MedicalFact.patient_id == pid)
            if allowed is not None:
                q = q.filter(MedicalFact.document_id.in_(list(allowed)))
            collected.extend(q.all())
        collected.sort(key=lambda x: x.observed_date or "", reverse=True)
        return [serialize_fact(f) for f in collected]

    raise HTTPException(status_code=403, detail="Admin accounts cannot access clinical facts.")


@router.get("/conflicts", response_model=List[ConflictOut])
def list_conflicts(
    patient_id: Optional[str] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if user.role == "patient":
        rows = (
            db.query(Conflict)
            .filter(Conflict.patient_id == user.id)
            .order_by(Conflict.detected_at.desc())
            .all()
        )
        return [serialize_conflict(c) for c in rows]

    if user.role == "doctor":
        target_patients = (
            [patient_id]
            if patient_id
            else [
                g.patient_id
                for g in db.query(DoctorPatientAccess)
                .filter(
                    DoctorPatientAccess.doctor_id == user.id,
                    DoctorPatientAccess.status == "active",
                )
                .all()
            ]
        )
        visible: List[Conflict] = []
        for pid in target_patients:
            allowed = get_accessible_document_ids_for_doctor(db, user.id, pid)
            if allowed is not None and not allowed:
                if patient_id:
                    raise HTTPException(status_code=403, detail="No active consent for this patient.")
                continue
            rows = db.query(Conflict).filter(Conflict.patient_id == pid).all()
            for c in rows:
                if allowed is None or (
                    c.fact_a.document_id in allowed and c.fact_b.document_id in allowed
                ):
                    visible.append(c)
        visible.sort(key=lambda x: x.detected_at, reverse=True)
        return [serialize_conflict(c) for c in visible]

    raise HTTPException(status_code=403, detail="Admin accounts cannot inspect clinical conflicts.")


@router.post("/conflicts/{conflict_id}/review", response_model=ConflictOut)
def review_conflict(
    conflict_id: str,
    payload: ConflictReviewRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if user.role != "doctor":
        raise HTTPException(
            status_code=403,
            detail="Only authorised human clinicians can record conflict reviews.",
        )

    conflict = db.query(Conflict).filter(Conflict.id == conflict_id).first()
    if not conflict:
        raise HTTPException(status_code=404, detail="Conflict record not found.")

    allowed = get_accessible_document_ids_for_doctor(db, user.id, conflict.patient_id)
    if allowed is not None and (
        conflict.fact_a.document_id not in allowed or conflict.fact_b.document_id not in allowed
    ):
        raise HTTPException(
            status_code=403,
            detail="Patient consent does not authorize reviewing this conflict.",
        )

    conflict.review_status = payload.review_status
    conflict.reviewer_user_id = user.id
    conflict.reviewer_note = (payload.reviewer_note or "").strip() or None
    conflict.reviewed_at = datetime.now(timezone.utc)

    log_audit(
        db,
        actor_user_id=user.id,
        action="conflict.review",
        resource_type="conflict",
        resource_id=conflict.id,
        patient_id=conflict.patient_id,
        metadata={"review_status": payload.review_status},
    )
    db.commit()
    db.refresh(conflict)
    return serialize_conflict(conflict)
