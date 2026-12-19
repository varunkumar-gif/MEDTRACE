from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Conflict, DoctorPatientAccess, DoctorProfile, Document, MedicalFact, User
from ..schemas import DoctorDirectoryItem, DoctorProfileUpdate, TimelineEventOut
from ..security import get_accessible_document_ids_for_doctor, get_active_access, get_current_user, require_role
from ..serializers import serialize_conflict, serialize_doctor_directory, serialize_document, serialize_fact, serialize_user
from ..services.gemini_service import SAFETY_DISCLAIMER, generate_clinical_history_summary
from .patients import build_timeline_for_patient

router = APIRouter(prefix="/doctors", tags=["Doctors"])


@router.get("/search", response_model=List[DoctorDirectoryItem])
def search_doctors(
    specialization: Optional[str] = None,
    location: Optional[str] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = (
        db.query(User, DoctorProfile)
        .join(DoctorProfile, DoctorProfile.user_id == User.id)
        .filter(User.role == "doctor", User.is_active == True)
    )
    if specialization and specialization.strip():
        q = q.filter(DoctorProfile.specialization.ilike(f"%{specialization.strip()}%"))
    if location and location.strip():
        q = q.filter(DoctorProfile.location.ilike(f"%{location.strip()}%"))

    results = []
    for doc_user, profile in q.all():
        access = get_active_access(db, doc_user.id, user.id) if user.role == "patient" else None
        results.append(serialize_doctor_directory(doc_user, profile, access))
    return results


@router.put("/me/profile")
def update_my_doctor_profile(
    payload: DoctorProfileUpdate,
    user: User = Depends(require_role("doctor")),
    db: Session = Depends(get_db),
):
    profile = db.query(DoctorProfile).filter(DoctorProfile.user_id == user.id).first()
    if not profile:
        profile = DoctorProfile(user_id=user.id, specialization=payload.specialization, location=payload.location)
        db.add(profile)
    profile.specialization = payload.specialization.strip()
    profile.location = payload.location.strip()
    profile.clinic_name = payload.clinic_name
    profile.license_reference = payload.license_reference
    profile.bio = payload.bio
    profile.consultation_fee_label = payload.consultation_fee_label
    profile.years_experience = payload.years_experience
    profile.accepts_new_patients = payload.accepts_new_patients
    # Always preserve honest post-hackathon verification status
    profile.verification_status = "Pending (post-hackathon)"
    db.commit()
    db.refresh(user)
    return serialize_user(user)


@router.get("/me/patients")
def list_authorised_patients(
    user: User = Depends(require_role("doctor")),
    db: Session = Depends(get_db),
):
    grants = (
        db.query(DoctorPatientAccess)
        .filter(
            DoctorPatientAccess.doctor_id == user.id,
            DoctorPatientAccess.status == "active",
        )
        .all()
    )
    items = []
    for grant in grants:
        patient = grant.patient
        if not patient:
            continue
        allowed = get_accessible_document_ids_for_doctor(db, user.id, patient.id)
        doc_q = db.query(Document).filter(Document.patient_id == patient.id)
        fact_q = db.query(MedicalFact).filter(MedicalFact.patient_id == patient.id)
        if allowed is not None:
            doc_count = doc_q.filter(Document.id.in_(list(allowed))).count() if allowed else 0
            fact_count = fact_q.filter(MedicalFact.document_id.in_(list(allowed))).count() if allowed else 0
        else:
            doc_count = doc_q.count()
            fact_count = fact_q.count()

        pending_conflicts = 0
        for c in db.query(Conflict).filter(Conflict.patient_id == patient.id, Conflict.review_status == "pending_review").all():
            if allowed is None or (c.fact_a.document_id in allowed and c.fact_b.document_id in allowed):
                pending_conflicts += 1

        pp = patient.patient_profile
        items.append(
            {
                "patient_id": patient.id,
                "full_name": patient.full_name,
                "email": patient.email,
                "date_of_birth": pp.date_of_birth if pp else None,
                "sex": pp.sex if pp else None,
                "blood_group": pp.blood_group if pp else None,
                "location": pp.location if pp else None,
                "access_scope": grant.access_scope,
                "granted_at": grant.granted_by_patient_at,
                "accessible_documents_count": doc_count,
                "facts_count": fact_count,
                "pending_conflicts_count": pending_conflicts,
            }
        )
    return items


@router.get("/me/patients/{patient_id}")
def get_authorised_patient_record(
    patient_id: str,
    user: User = Depends(require_role("doctor")),
    db: Session = Depends(get_db),
):
    access = get_active_access(db, user.id, patient_id)
    if not access:
        raise HTTPException(
            status_code=403,
            detail="Patient has not granted you active consent to view their clinical record.",
        )
    patient = db.query(User).filter(User.id == patient_id, User.role == "patient").first()
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found.")

    allowed = get_accessible_document_ids_for_doctor(db, user.id, patient_id)
    doc_q = db.query(Document).filter(Document.patient_id == patient_id)
    fact_q = db.query(MedicalFact).filter(MedicalFact.patient_id == patient_id)
    if allowed is not None:
        docs = doc_q.filter(Document.id.in_(list(allowed))).order_by(Document.uploaded_at.desc()).all() if allowed else []
        facts = fact_q.filter(MedicalFact.document_id.in_(list(allowed))).order_by(MedicalFact.observed_date.desc().nullslast()).all() if allowed else []
    else:
        docs = doc_q.order_by(Document.uploaded_at.desc()).all()
        facts = fact_q.order_by(MedicalFact.observed_date.desc().nullslast()).all()

    conflicts = [
        c
        for c in db.query(Conflict).filter(Conflict.patient_id == patient_id).order_by(Conflict.detected_at.desc()).all()
        if allowed is None or (c.fact_a.document_id in allowed and c.fact_b.document_id in allowed)
    ]

    return {
        "patient": serialize_user(patient),
        "access_scope": access.access_scope,
        "documents": [serialize_document(db, d) for d in docs],
        "facts": [serialize_fact(f) for f in facts],
        "conflicts": [serialize_conflict(c) for c in conflicts],
    }


@router.get("/me/patients/{patient_id}/timeline", response_model=List[TimelineEventOut])
def get_authorised_patient_timeline(
    patient_id: str,
    category: Optional[str] = None,
    hospital: Optional[str] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    search: Optional[str] = None,
    user: User = Depends(require_role("doctor")),
    db: Session = Depends(get_db),
):
    access = get_active_access(db, user.id, patient_id)
    if not access:
        raise HTTPException(status_code=403, detail="Active patient consent required.")
    allowed = get_accessible_document_ids_for_doctor(db, user.id, patient_id)
    return build_timeline_for_patient(
        db,
        patient_id,
        allowed_doc_ids=allowed,
        category=category,
        hospital=hospital,
        date_from=date_from,
        date_to=date_to,
        search=search,
    )


@router.post("/me/patients/{patient_id}/summary")
def generate_patient_summary(
    patient_id: str,
    user: User = Depends(require_role("doctor")),
    db: Session = Depends(get_db),
):
    access = get_active_access(db, user.id, patient_id)
    if not access:
        raise HTTPException(status_code=403, detail="Active patient consent required.")
    patient = db.query(User).filter(User.id == patient_id).first()
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found.")

    allowed = get_accessible_document_ids_for_doctor(db, user.id, patient_id)
    fact_q = db.query(MedicalFact).filter(MedicalFact.patient_id == patient_id)
    if allowed is not None:
        facts_orm = fact_q.filter(MedicalFact.document_id.in_(list(allowed))).all() if allowed else []
    else:
        facts_orm = fact_q.all()

    facts_data = [
        {
            "metric_name": f.metric_name,
            "category": f.category,
            "value_text": f.value_text,
            "unit": f.unit,
            "reference_range_text": f.reference_range_text,
            "observed_date": f.observed_date,
            "document_title": f.document.title if f.document else "Report",
            "source_page": f.source_page,
            "source_quote": f.source_quote,
        }
        for f in facts_orm
    ]

    conflicts_data = [
        {
            "metric_name": c.metric_name,
            "review_status": c.review_status,
            "description": c.description,
        }
        for c in db.query(Conflict).filter(Conflict.patient_id == patient_id).all()
        if allowed is None or (c.fact_a.document_id in allowed and c.fact_b.document_id in allowed)
    ]

    source_doc_ids = {f.document_id for f in facts_orm}
    summary_text, engine_used = generate_clinical_history_summary(
        patient.full_name, facts_data, conflicts_data
    )
    return {
        "patient_id": patient.id,
        "summary": summary_text,
        "engine_used": engine_used,
        "sources_count": len(source_doc_ids),
        "disclaimer": SAFETY_DISCLAIMER,
    }
