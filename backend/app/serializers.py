import json
from typing import List, Optional
from sqlalchemy.orm import Session

from .models import (
    Appointment,
    Conflict,
    DoctorPatientAccess,
    DoctorProfile,
    Document,
    DocumentQALog,
    MedicalFact,
    SharedDocument,
    User,
)
from .schemas import (
    AppointmentOut,
    CitationItem,
    ConflictOut,
    ConsentGrantOut,
    DoctorDirectoryItem,
    DoctorProfileOut,
    DocumentOut,
    DocumentQAOut,
    ExtractedPageOut,
    MedicalFactOut,
    PatientProfileOut,
    UserOut,
)


def serialize_user(user: User) -> UserOut:
    pp = None
    if user.patient_profile:
        p = user.patient_profile
        pp = PatientProfileOut(
            date_of_birth=p.date_of_birth,
            sex=p.sex,
            blood_group=p.blood_group,
            phone=p.phone,
            location=p.location,
            emergency_contact=p.emergency_contact,
            allergies_note=p.allergies_note,
        )
    dp = None
    if user.doctor_profile:
        d = user.doctor_profile
        dp = DoctorProfileOut(
            specialization=d.specialization,
            location=d.location,
            clinic_name=d.clinic_name,
            license_reference=d.license_reference,
            bio=d.bio,
            consultation_fee_label=d.consultation_fee_label,
            years_experience=d.years_experience,
            accepts_new_patients=d.accepts_new_patients,
            verification_status="Pending (post-hackathon)",
        )
    return UserOut(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=user.role,
        is_active=user.is_active,
        created_at=user.created_at,
        patient_profile=pp,
        doctor_profile=dp,
    )


def serialize_doctor_directory(
    user: User,
    profile: DoctorProfile,
    active_access: Optional[DoctorPatientAccess] = None,
) -> DoctorDirectoryItem:
    return DoctorDirectoryItem(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        specialization=profile.specialization,
        location=profile.location,
        clinic_name=profile.clinic_name,
        license_reference=profile.license_reference,
        bio=profile.bio,
        consultation_fee_label=profile.consultation_fee_label,
        years_experience=profile.years_experience,
        accepts_new_patients=profile.accepts_new_patients,
        verification_status="Pending (post-hackathon)",
        has_active_access=bool(active_access),
        access_scope=active_access.access_scope if active_access else None,
    )


def serialize_document(db: Session, doc: Document, include_pages: bool = False) -> DocumentOut:
    facts_count = db.query(MedicalFact).filter(MedicalFact.document_id == doc.id).count()
    pages_out: Optional[List[ExtractedPageOut]] = None
    if include_pages and doc.extracted_pages_json:
        try:
            raw_pages = json.loads(doc.extracted_pages_json)
            pages_out = [ExtractedPageOut(**p) for p in raw_pages]
        except Exception:
            pages_out = []

    return DocumentOut(
        id=doc.id,
        patient_id=doc.patient_id,
        patient_name=doc.patient.full_name if doc.patient else None,
        uploaded_by_user_id=doc.uploaded_by_user_id,
        uploaded_by_name=doc.uploader.full_name if doc.uploader else None,
        uploaded_by_role=doc.uploaded_by_role,
        title=doc.title,
        category=doc.category,
        report_date=doc.report_date,
        original_filename=doc.original_filename,
        mime_type=doc.mime_type,
        file_size_bytes=doc.file_size_bytes,
        page_count=doc.page_count,
        sha256_hash=doc.sha256_hash,
        processing_status=doc.processing_status,
        processing_engine=doc.processing_engine,
        processing_error=doc.processing_error,
        summary_text=doc.summary_text,
        document_classification=doc.document_classification,
        classification_status=doc.classification_status,
        classification_reason=doc.classification_reason,
        user_confirmed_medical=doc.user_confirmed_medical,
        duplicate_of_document_id=doc.duplicate_of_document_id,
        duplicate_status=doc.duplicate_status,
        duplicate_score=doc.duplicate_score,
        facility_name=doc.facility_name,
        batch_id=doc.batch_id,
        facts_count=facts_count,
        uploaded_at=doc.uploaded_at,
        extracted_pages=pages_out,
    )


def serialize_fact(fact: MedicalFact) -> MedicalFactOut:
    return MedicalFactOut(
        id=fact.id,
        document_id=fact.document_id,
        document_title=fact.document.title if fact.document else None,
        original_filename=fact.document.original_filename if fact.document else None,
        patient_id=fact.patient_id,
        category=fact.category,
        metric_name=fact.metric_name,
        normalized_key=fact.normalized_key,
        value_text=fact.value_text,
        numeric_value=fact.numeric_value,
        unit=fact.unit,
        reference_range_text=fact.reference_range_text,
        observed_date=fact.observed_date,
        source_page=fact.source_page,
        source_quote=fact.source_quote,
        quote_verified=fact.quote_verified,
        evidence_label=fact.evidence_label or ("Verified Against Source Text" if fact.quote_verified else "Unclear"),
        review_status=fact.review_status or "pending_review",
        reviewed_by_user_id=fact.reviewed_by_user_id,
        reviewed_at=fact.reviewed_at,
        reviewer_note=fact.reviewer_note,
        confidence_note=fact.confidence_note,
        created_at=fact.created_at,
    )


def serialize_conflict(conflict: Conflict) -> ConflictOut:
    return ConflictOut(
        id=conflict.id,
        patient_id=conflict.patient_id,
        patient_name=conflict.patient.full_name if conflict.patient else None,
        normalized_key=conflict.normalized_key,
        metric_name=conflict.metric_name,
        conflict_type=conflict.conflict_type,
        description=conflict.description,
        severity=conflict.severity,
        review_status=conflict.review_status,
        reviewer_user_id=conflict.reviewer_user_id,
        reviewer_name=conflict.reviewer.full_name if conflict.reviewer else None,
        reviewer_note=conflict.reviewer_note,
        detected_at=conflict.detected_at,
        reviewed_at=conflict.reviewed_at,
        fact_a=serialize_fact(conflict.fact_a),
        fact_b=serialize_fact(conflict.fact_b),
    )


def serialize_consent(db: Session, grant: DoctorPatientAccess) -> ConsentGrantOut:
    shared_ids = [
        r[0]
        for r in db.query(SharedDocument.document_id)
        .filter(
            SharedDocument.access_id == grant.id,
            SharedDocument.status == "active",
        )
        .all()
    ]
    dp = grant.doctor.doctor_profile if grant.doctor else None
    return ConsentGrantOut(
        id=grant.id,
        patient_id=grant.patient_id,
        patient_name=grant.patient.full_name if grant.patient else None,
        patient_email=grant.patient.email if grant.patient else None,
        doctor_id=grant.doctor_id,
        doctor_name=grant.doctor.full_name if grant.doctor else None,
        doctor_specialization=dp.specialization if dp else None,
        doctor_location=dp.location if dp else None,
        access_scope=grant.access_scope,
        status=grant.status,
        granted_by_patient_at=grant.granted_by_patient_at,
        revoked_at=grant.revoked_at,
        expires_at=grant.expires_at,
        permissions=json.loads(grant.permissions_json) if grant.permissions_json else None,
        notes=grant.notes,
        shared_document_ids=shared_ids,
    )


def serialize_appointment(a: Appointment) -> AppointmentOut:
    dp = a.doctor.doctor_profile if a.doctor else None
    return AppointmentOut(
        id=a.id,
        patient_id=a.patient_id,
        patient_name=a.patient.full_name if a.patient else None,
        patient_email=a.patient.email if a.patient else None,
        doctor_id=a.doctor_id,
        doctor_name=a.doctor.full_name if a.doctor else None,
        doctor_specialization=dp.specialization if dp else None,
        doctor_location=dp.location if dp else None,
        requested_date=a.requested_date,
        time_slot=a.time_slot,
        reason=a.reason,
        status=a.status,
        doctor_notes=a.doctor_notes,
        created_at=a.created_at,
        updated_at=a.updated_at,
    )


def serialize_qa(item: DocumentQALog) -> DocumentQAOut:
    citations: List[CitationItem] = []
    if item.citations_json:
        try:
            raw = json.loads(item.citations_json)
            citations = [CitationItem(**c) for c in raw]
        except Exception:
            citations = []
    return DocumentQAOut(
        id=item.id,
        document_id=item.document_id,
        question=item.question,
        answer=item.answer,
        citations=citations,
        engine_used=item.engine_used,
        created_at=item.created_at,
    )
