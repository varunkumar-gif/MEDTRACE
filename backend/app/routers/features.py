"""Backend REST APIs for Batch Upload and MEDTRACE Advanced Features (1-15)."""
import json
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import (
    Appointment,
    Conflict,
    ConsultationQuestion,
    DoctorPatientAccess,
    Document,
    HandoverSummary,
    HealthJournalEntry,
    MedicalCalendarEvent,
    MedicalFact,
    PrescriptionReminder,
    RecordVersion,
    ShareAccessLog,
    SharedDocument,
    UploadBatch,
    User,
)
from ..security import (
    ensure_can_access_document,
    get_accessible_document_ids_for_doctor,
    get_active_access,
    get_current_user,
    log_audit,
    require_role,
)
from ..serializers import serialize_conflict, serialize_document, serialize_fact
from ..services.gemini_service import (
    SAFETY_DISCLAIMER,
    explain_document_translated,
    generate_clinical_history_summary,
    generate_consultation_questions_ai,
)
from ..services.intelligence_service import (
    build_compatible_trends,
    compare_document_facts,
)
from ..services.storage_service import save_original_upload
from .documents import _run_document_pipeline

router = APIRouter(tags=["Advanced Features"])


def _resolve_patient_and_allowed(db: Session, user: User, patient_id: Optional[str]):
    if user.role == "patient":
        return user, None
    if user.role == "doctor":
        if not patient_id:
            raise HTTPException(status_code=400, detail="Doctors must specify patient_id.")
        access = get_active_access(db, user.id, patient_id)
        if not access:
            raise HTTPException(status_code=403, detail="Active patient consent required.")
        patient = db.query(User).filter(User.id == patient_id, User.role == "patient").first()
        if not patient:
            raise HTTPException(status_code=404, detail="Patient not found.")
        return patient, get_accessible_document_ids_for_doctor(db, user.id, patient_id)
    raise HTTPException(status_code=403, detail="Admin accounts cannot access private clinical records.")


def _record_version(
    db: Session,
    patient_id: str,
    entity_type: str,
    entity_id: str,
    prev_val: Optional[dict],
    new_val: Optional[dict],
    actor_user_id: str,
    reason: Optional[str] = None,
) -> None:
    db.add(
        RecordVersion(
            patient_id=patient_id,
            entity_type=entity_type,
            entity_id=entity_id,
            previous_value_json=json.dumps(prev_val) if prev_val is not None else None,
            updated_value_json=json.dumps(new_val) if new_val is not None else None,
            changed_by_user_id=actor_user_id,
            reason=reason,
        )
    )


# --- PART 2B: MULTIPLE REPORT BATCH UPLOAD ---

@router.post("/documents/upload-batch")
async def upload_documents_batch(
    files: List[UploadFile] = File(...),
    category: str = Form("lab_report"),
    report_date: Optional[str] = Form(None),
    patient_id: Optional[str] = Form(None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Processes each file independently; never fails the entire batch if one file fails."""
    if not files:
        raise HTTPException(status_code=400, detail="Please attach at least one file.")
    if user.role == "patient":
        target_patient_id = user.id
    elif user.role == "doctor":
        if not patient_id:
            raise HTTPException(status_code=400, detail="Doctors must specify authorised patient_id.")
        access = get_active_access(db, user.id, patient_id)
        if not access:
            raise HTTPException(status_code=403, detail="No active patient consent for batch upload.")
        target_patient_id = patient_id
    else:
        raise HTTPException(status_code=403, detail="Only patients and authorised doctors can upload.")

    batch = UploadBatch(
        patient_id=target_patient_id,
        uploaded_by_user_id=user.id,
        uploaded_by_role=user.role,
        total_files=len(files),
    )
    db.add(batch)
    db.flush()

    results = []
    succeeded = 0
    failed = 0
    duplicates = 0

    for f in files:
        fname = f.filename or "report"
        try:
            stored_name, orig_name, mime_type, size_bytes, sha256_hash = await save_original_upload(f)
            title = orig_name.rsplit(".", 1)[0].replace("_", " ").replace("-", " ").strip() or orig_name

            doc = Document(
                patient_id=target_patient_id,
                uploaded_by_user_id=user.id,
                uploaded_by_role=user.role,
                title=title,
                category=category.strip() or "lab_report",
                report_date=(report_date or "").strip() or None,
                original_filename=orig_name,
                stored_filename=stored_name,
                mime_type=mime_type,
                file_size_bytes=size_bytes,
                sha256_hash=sha256_hash,
                batch_id=batch.id,
                processing_status="pending",
            )
            db.add(doc)
            db.flush()

            if user.role == "doctor":
                access = get_active_access(db, user.id, target_patient_id)
                if access and access.access_scope == "selected_reports":
                    db.add(
                        SharedDocument(
                            access_id=access.id,
                            patient_id=target_patient_id,
                            doctor_id=user.id,
                            document_id=doc.id,
                            status="active",
                        )
                    )

            db.commit()
            db.refresh(doc)
            doc = _run_document_pipeline(db, doc)

            is_dup = doc.duplicate_status in {"exact_duplicate", "near_duplicate"}
            if is_dup:
                duplicates += 1
            succeeded += 1
            results.append(
                {
                    "filename": orig_name,
                    "status": "duplicate" if doc.duplicate_status == "exact_duplicate" else "success",
                    "duplicate_status": doc.duplicate_status or "none",
                    "duplicate_of_document_id": doc.duplicate_of_document_id,
                    "document_id": doc.id,
                    "document": serialize_document(db, doc).model_dump(mode="json"),
                    "error": None,
                }
            )
        except Exception as exc:
            db.rollback()
            failed += 1
            err_msg = getattr(exc, "detail", None) or str(exc)
            results.append(
                {
                    "filename": fname,
                    "status": "failed",
                    "duplicate_status": "none",
                    "duplicate_of_document_id": None,
                    "document_id": None,
                    "document": None,
                    "error": str(err_msg)[:240],
                }
            )

    batch.succeeded_count = succeeded
    batch.failed_count = failed
    batch.duplicate_count = duplicates
    batch.items_json = json.dumps(results)
    db.merge(batch)
    db.commit()

    return {
        "batch_id": batch.id,
        "total_files": batch.total_files,
        "succeeded_count": succeeded,
        "failed_count": failed,
        "duplicate_count": duplicates,
        "items": results,
    }


@router.get("/documents/batches")
def list_upload_batches(
    patient_id: Optional[str] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    patient, _ = _resolve_patient_and_allowed(db, user, patient_id)
    rows = (
        db.query(UploadBatch)
        .filter(UploadBatch.patient_id == patient.id)
        .order_by(UploadBatch.created_at.desc())
        .limit(20)
        .all()
    )
    return [
        {
            "id": b.id,
            "total_files": b.total_files,
            "succeeded_count": b.succeeded_count,
            "failed_count": b.failed_count,
            "duplicate_count": b.duplicate_count,
            "uploaded_by_role": b.uploaded_by_role,
            "created_at": b.created_at,
        }
        for b in rows
    ]


# --- FEATURE 4: DUPLICATE REPORT LIST ---

@router.get("/documents/duplicates")
def list_duplicate_documents(
    patient_id: Optional[str] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    patient, allowed = _resolve_patient_and_allowed(db, user, patient_id)
    q = db.query(Document).filter(
        Document.patient_id == patient.id,
        Document.duplicate_status.in_(["exact_duplicate", "near_duplicate"]),
    )
    if allowed is not None:
        q = q.filter(Document.id.in_(list(allowed))) if allowed else q.filter(False)
    rows = q.order_by(Document.uploaded_at.desc()).all()
    out = []
    for d in rows:
        orig = db.query(Document).filter(Document.id == d.duplicate_of_document_id).first() if d.duplicate_of_document_id else None
        out.append(
            {
                "document": serialize_document(db, d),
                "duplicate_status": d.duplicate_status,
                "duplicate_score": d.duplicate_score,
                "matches_document_id": orig.id if orig else d.duplicate_of_document_id,
                "matches_document_title": orig.title if orig else None,
            }
        )
    return out


# --- FEATURE 1: REPORT DIFFERENCE HIGHLIGHTER ---

@router.get("/documents/{document_id}/diff")
def get_document_diff(
    document_id: str,
    compare_to: Optional[str] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc_b = db.query(Document).filter(Document.id == document_id).first()
    if not doc_b:
        raise HTTPException(status_code=404, detail="Document not found.")
    ensure_can_access_document(db, user, doc_b)

    if compare_to:
        doc_a = db.query(Document).filter(Document.id == compare_to, Document.patient_id == doc_b.patient_id).first()
        if not doc_a:
            raise HTTPException(status_code=404, detail="Comparison baseline document not found.")
        ensure_can_access_document(db, user, doc_a)
    else:
        # Automatically pick previous medical non-duplicate document for the same patient
        candidates = (
            db.query(Document)
            .filter(
                Document.patient_id == doc_b.patient_id,
                Document.id != doc_b.id,
                Document.classification_status != "non_medical",
                Document.duplicate_status != "exact_duplicate",
            )
            .order_by(Document.uploaded_at.desc())
            .all()
        )
        doc_a = candidates[0] if candidates else None

    if not doc_a:
        return {"has_comparison": False, "message": "No previous medical report available to compare against."}

    facts_a = db.query(MedicalFact).filter(MedicalFact.document_id == doc_a.id).all()
    facts_b = db.query(MedicalFact).filter(MedicalFact.document_id == doc_b.id).all()
    diff = compare_document_facts(doc_a, facts_a, doc_b, facts_b)
    diff["has_comparison"] = True
    return diff


# --- FEATURE 2: UNIT-SAFE TEST RESULT TREND ANALYZER ---

@router.get("/trends")
def get_compatible_trends(
    patient_id: Optional[str] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    patient, allowed = _resolve_patient_and_allowed(db, user, patient_id)
    q = db.query(MedicalFact).filter(MedicalFact.patient_id == patient.id)
    if allowed is not None:
        q = q.filter(MedicalFact.document_id.in_(list(allowed))) if allowed else q.filter(False)
    facts = q.all()
    # Exclude facts from exact duplicates or non-medical docs
    valid_facts = [
        f for f in facts
        if f.document and f.document.classification_status != "non_medical" and f.document.duplicate_status != "exact_duplicate"
    ]
    return {"series": build_compatible_trends(valid_facts)}


# --- FEATURE 5: MULTILINGUAL MEDICAL REPORT EXPLANATION ---

class TranslateRequest(BaseModel):
    language: str = "Hindi"


@router.post("/documents/{document_id}/explain-translated")
def explain_translated(
    document_id: str,
    payload: TranslateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = db.query(Document).filter(Document.id == document_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    ensure_can_access_document(db, user, doc)

    pages = json.loads(doc.extracted_pages_json) if doc.extracted_pages_json else []
    facts = [
        {
            "metric_name": f.metric_name,
            "category": f.category,
            "value_text": f.value_text,
            "unit": f.unit,
            "reference_range_text": f.reference_range_text,
            "source_page": f.source_page,
            "source_quote": f.source_quote,
        }
        for f in db.query(MedicalFact).filter(MedicalFact.document_id == doc.id).all()
    ]
    explanation, engine_used = explain_document_translated(
        doc.title,
        payload.language,
        pages,
        facts,
        classification_status=doc.classification_status,
        classification_reason=doc.classification_reason,
    )
    return {
        "document_id": doc.id,
        "language": payload.language,
        "explanation": explanation,
        "engine_used": engine_used,
        "is_translation": payload.language.strip().lower() not in {"english", "en"},
        "disclaimer": SAFETY_DISCLAIMER,
    }


# --- FEATURE 6: PERSONAL HEALTH JOURNAL ---

class JournalCreateRequest(BaseModel):
    entry_date: str
    entry_type: str = "observation"
    title: str = Field(min_length=2, max_length=255)
    notes: str = Field(min_length=2)
    severity: Optional[str] = None


@router.get("/journal")
def list_journal(
    patient_id: Optional[str] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    patient, _ = _resolve_patient_and_allowed(db, user, patient_id)
    rows = (
        db.query(HealthJournalEntry)
        .filter(HealthJournalEntry.patient_id == patient.id)
        .order_by(HealthJournalEntry.entry_date.desc(), HealthJournalEntry.created_at.desc())
        .all()
    )
    return [
        {
            "id": r.id,
            "patient_id": r.patient_id,
            "entry_date": r.entry_date,
            "entry_type": r.entry_type,
            "title": r.title,
            "notes": r.notes,
            "severity": r.severity,
            "source": "patient_entered",
            "created_at": r.created_at,
        }
        for r in rows
    ]


@router.post("/journal", status_code=201)
def create_journal_entry(
    payload: JournalCreateRequest,
    user: User = Depends(require_role("patient")),
    db: Session = Depends(get_db),
):
    entry = HealthJournalEntry(
        patient_id=user.id,
        entry_date=payload.entry_date.strip(),
        entry_type=payload.entry_type.strip() or "observation",
        title=payload.title.strip(),
        notes=payload.notes.strip(),
        severity=payload.severity,
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return {
        "id": entry.id,
        "patient_id": entry.patient_id,
        "entry_date": entry.entry_date,
        "entry_type": entry.entry_type,
        "title": entry.title,
        "notes": entry.notes,
        "severity": entry.severity,
        "source": "patient_entered",
        "created_at": entry.created_at,
    }


@router.delete("/journal/{entry_id}")
def delete_journal_entry(
    entry_id: str,
    user: User = Depends(require_role("patient")),
    db: Session = Depends(get_db),
):
    entry = db.query(HealthJournalEntry).filter(HealthJournalEntry.id == entry_id, HealthJournalEntry.patient_id == user.id).first()
    if not entry:
        raise HTTPException(status_code=404, detail="Journal entry not found.")
    db.delete(entry)
    db.commit()
    return {"deleted": True}


# --- FEATURE 7: SMART CONSULTATION QUESTION GENERATOR ---

class QuestionGenerateRequest(BaseModel):
    concern: str = ""


class QuestionCreateRequest(BaseModel):
    question_text: str = Field(min_length=3)
    source_context: Optional[str] = "Manual entry"


class QuestionUpdateRequest(BaseModel):
    question_text: Optional[str] = None
    is_selected: Optional[bool] = None
    is_shared: Optional[bool] = None
    shared_with_doctor_id: Optional[str] = None


@router.get("/questions")
def list_questions(
    patient_id: Optional[str] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    patient, _ = _resolve_patient_and_allowed(db, user, patient_id)
    q = db.query(ConsultationQuestion).filter(ConsultationQuestion.patient_id == patient.id)
    if user.role == "doctor":
        q = q.filter(ConsultationQuestion.is_shared == True)
    rows = q.order_by(ConsultationQuestion.created_at.desc()).all()
    return [
        {
            "id": r.id,
            "question_text": r.question_text,
            "source_context": r.source_context,
            "is_selected": r.is_selected,
            "is_shared": r.is_shared,
            "shared_with_doctor_id": r.shared_with_doctor_id,
            "created_at": r.created_at,
        }
        for r in rows
    ]


@router.post("/questions/generate")
def generate_questions(
    payload: QuestionGenerateRequest,
    user: User = Depends(require_role("patient")),
    db: Session = Depends(get_db),
):
    unclear = [
        {"metric_name": f.metric_name, "value_text": f.value_text, "source_page": f.source_page}
        for f in db.query(MedicalFact).filter(MedicalFact.patient_id == user.id).all()
        if not f.quote_verified or f.evidence_label in {"Unclear", "Missing Information"}
    ]
    conflicts = [
        {"metric_name": c.metric_name, "description": c.description}
        for c in db.query(Conflict).filter(Conflict.patient_id == user.id, Conflict.review_status == "pending_review").all()
    ]
    journal = [
        {"entry_date": j.entry_date, "title": j.title, "notes": j.notes}
        for j in db.query(HealthJournalEntry).filter(HealthJournalEntry.patient_id == user.id).order_by(HealthJournalEntry.entry_date.desc()).limit(5).all()
    ]

    generated, engine_used = generate_consultation_questions_ai(
        user.full_name, unclear, conflicts, journal, payload.concern
    )
    saved = []
    for g in generated:
        row = ConsultationQuestion(
            patient_id=user.id,
            question_text=g["question_text"],
            source_context=g.get("source_context"),
            is_selected=True,
            is_shared=False,
        )
        db.add(row)
        db.flush()
        saved.append({
            "id": row.id,
            "question_text": row.question_text,
            "source_context": row.source_context,
            "is_selected": row.is_selected,
            "is_shared": row.is_shared,
            "created_at": row.created_at,
        })
    db.commit()
    return {"engine_used": engine_used, "questions": saved}


@router.post("/questions", status_code=201)
def create_question(
    payload: QuestionCreateRequest,
    user: User = Depends(require_role("patient")),
    db: Session = Depends(get_db),
):
    row = ConsultationQuestion(
        patient_id=user.id,
        question_text=payload.question_text.strip(),
        source_context=payload.source_context,
        is_selected=True,
        is_shared=False,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {
        "id": row.id,
        "question_text": row.question_text,
        "source_context": row.source_context,
        "is_selected": row.is_selected,
        "is_shared": row.is_shared,
        "created_at": row.created_at,
    }


@router.patch("/questions/{question_id}")
def update_question(
    question_id: str,
    payload: QuestionUpdateRequest,
    user: User = Depends(require_role("patient")),
    db: Session = Depends(get_db),
):
    row = db.query(ConsultationQuestion).filter(ConsultationQuestion.id == question_id, ConsultationQuestion.patient_id == user.id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Question not found.")
    if payload.question_text is not None:
        row.question_text = payload.question_text.strip()
    if payload.is_selected is not None:
        row.is_selected = payload.is_selected
    if payload.is_shared is not None:
        row.is_shared = payload.is_shared
    if payload.shared_with_doctor_id is not None:
        row.shared_with_doctor_id = payload.shared_with_doctor_id
    db.commit()
    return {"id": row.id, "question_text": row.question_text, "is_selected": row.is_selected, "is_shared": row.is_shared}


@router.delete("/questions/{question_id}")
def delete_question(
    question_id: str,
    user: User = Depends(require_role("patient")),
    db: Session = Depends(get_db),
):
    row = db.query(ConsultationQuestion).filter(ConsultationQuestion.id == question_id, ConsultationQuestion.patient_id == user.id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Question not found.")
    db.delete(row)
    db.commit()
    return {"deleted": True}


# --- FEATURE 8: TEMPORARY SHARE ACCESS HISTORY ---

@router.get("/sharing/history")
def list_share_access_history(
    user: User = Depends(require_role("patient")),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(ShareAccessLog)
        .filter(ShareAccessLog.patient_id == user.id)
        .order_by(ShareAccessLog.accessed_at.desc())
        .limit(50)
        .all()
    )
    out = []
    for r in rows:
        doc = db.query(Document).filter(Document.id == r.document_id).first() if r.document_id else None
        dr = db.query(User).filter(User.id == r.doctor_id).first()
        out.append(
            {
                "id": r.id,
                "doctor_name": dr.full_name if dr else r.doctor_id,
                "document_title": doc.title if doc else None,
                "action": r.action,
                "accessed_at": r.accessed_at,
            }
        )
    return out


# --- FEATURE 9: PRESCRIPTION SCHEDULE & REMINDERS ---

@router.get("/reminders")
def list_reminders(
    user: User = Depends(require_role("patient")),
    db: Session = Depends(get_db),
):
    rows = db.query(PrescriptionReminder).filter(PrescriptionReminder.patient_id == user.id).order_by(PrescriptionReminder.created_at.desc()).all()
    out = []
    for r in rows:
        doc = db.query(Document).filter(Document.id == r.document_id).first() if r.document_id else None
        out.append(
            {
                "id": r.id,
                "medicine_name": r.medicine_name,
                "documented_dosage": r.documented_dosage,
                "documented_frequency": r.documented_frequency,
                "documented_timing": r.documented_timing,
                "source_document_id": r.document_id,
                "source_document_title": doc.title if doc else None,
                "source_page": r.source_page,
                "confirmed_by_patient": r.confirmed_by_patient,
                "is_active": r.is_active,
                "confirmed_at": r.confirmed_at,
            }
        )
    return out


@router.post("/reminders/sync")
def sync_reminders_from_prescriptions(
    user: User = Depends(require_role("patient")),
    db: Session = Depends(get_db),
):
    """Populates unconfirmed reminder drafts strictly from documented medication facts (never recommends doses)."""
    med_facts = (
        db.query(MedicalFact)
        .filter(MedicalFact.patient_id == user.id, MedicalFact.category == "medication")
        .all()
    )
    existing_fact_ids = {
        r[0] for r in db.query(PrescriptionReminder.fact_id).filter(PrescriptionReminder.patient_id == user.id).all() if r[0]
    }
    added = 0
    for f in med_facts:
        if f.id in existing_fact_ids or (f.document and f.document.duplicate_status == "exact_duplicate"):
            continue
        val = (f.value_text or "").strip()
        freq = "Twice daily" if "twice" in val.lower() or "bid" in val.lower() else ("Once daily" if "once" in val.lower() or "daily" in val.lower() or "od" in val.lower() else None)
        timing = "With meals" if "meal" in val.lower() else ("At bedtime" if "bedtime" in val.lower() else None)
        db.add(
            PrescriptionReminder(
                patient_id=user.id,
                document_id=f.document_id,
                fact_id=f.id,
                medicine_name=f.metric_name,
                documented_dosage=val,
                documented_frequency=freq,
                documented_timing=timing,
                source_page=f.source_page,
                confirmed_by_patient=False,
                is_active=False,
            )
        )
        added += 1
    db.commit()
    return {"added": added}


@router.post("/reminders/{reminder_id}/confirm")
def confirm_reminder(
    reminder_id: str,
    user: User = Depends(require_role("patient")),
    db: Session = Depends(get_db),
):
    rem = db.query(PrescriptionReminder).filter(PrescriptionReminder.id == reminder_id, PrescriptionReminder.patient_id == user.id).first()
    if not rem:
        raise HTTPException(status_code=404, detail="Reminder not found.")
    rem.confirmed_by_patient = True
    rem.is_active = True
    rem.confirmed_at = datetime.now(timezone.utc)
    db.commit()
    return {"id": rem.id, "confirmed_by_patient": True, "is_active": True}


class ReminderToggleRequest(BaseModel):
    is_active: bool


@router.patch("/reminders/{reminder_id}")
def toggle_reminder(
    reminder_id: str,
    payload: ReminderToggleRequest,
    user: User = Depends(require_role("patient")),
    db: Session = Depends(get_db),
):
    rem = db.query(PrescriptionReminder).filter(PrescriptionReminder.id == reminder_id, PrescriptionReminder.patient_id == user.id).first()
    if not rem:
        raise HTTPException(status_code=404, detail="Reminder not found.")
    if payload.is_active and not rem.confirmed_by_patient:
        raise HTTPException(status_code=400, detail="Patient confirmation is required before activating a reminder.")
    rem.is_active = payload.is_active
    db.commit()
    return {"id": rem.id, "is_active": rem.is_active}


# --- FEATURE 10: PERSONAL MEDICAL EVENT CALENDAR ---

class CalendarEventCreateRequest(BaseModel):
    event_type: str = "follow_up"
    title: str = Field(min_length=2)
    event_date: str
    time_label: Optional[str] = None
    notes: Optional[str] = None


@router.get("/calendar")
def get_calendar_events(
    user: User = Depends(require_role("patient")),
    db: Session = Depends(get_db),
):
    events = []
    for a in db.query(Appointment).filter(Appointment.patient_id == user.id).all():
        events.append({
            "id": f"cal_apt_{a.id}",
            "date": a.requested_date,
            "event_type": "consultation",
            "title": f"Consultation: {a.doctor.full_name if a.doctor else 'Doctor'}",
            "subtitle": f"{a.time_slot} · {a.reason} ({a.status})",
        })
    for d in db.query(Document).filter(Document.patient_id == user.id, Document.classification_status != "non_medical").all():
        events.append({
            "id": f"cal_doc_{d.id}",
            "date": d.report_date or d.uploaded_at.strftime("%Y-%m-%d"),
            "event_type": "report_upload",
            "title": f"Report: {d.title}",
            "subtitle": f"{d.category} · {d.page_count} page(s)",
            "document_id": d.id,
        })
    for f in db.query(MedicalFact).filter(MedicalFact.patient_id == user.id, MedicalFact.category == "procedure").all():
        events.append({
            "id": f"cal_proc_{f.id}",
            "date": f.observed_date or f.created_at.strftime("%Y-%m-%d"),
            "event_type": "procedure",
            "title": f"Procedure: {f.metric_name}",
            "subtitle": f"{f.value_text} (p. {f.source_page})",
            "document_id": f.document_id,
        })
    for c in db.query(MedicalCalendarEvent).filter(MedicalCalendarEvent.patient_id == user.id).all():
        events.append({
            "id": f"cal_ev_{c.id}",
            "date": c.event_date,
            "event_type": c.event_type,
            "title": c.title,
            "subtitle": " · ".join(x for x in [c.time_label, c.notes] if x),
        })
    for r in db.query(PrescriptionReminder).filter(PrescriptionReminder.patient_id == user.id, PrescriptionReminder.is_active == True).all():
        events.append({
            "id": f"cal_rem_{r.id}",
            "date": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
            "event_type": "reminder",
            "title": f"Reminder: {r.medicine_name}",
            "subtitle": " · ".join(x for x in [r.documented_dosage, r.documented_frequency, r.documented_timing] if x),
            "document_id": r.document_id,
        })
    events.sort(key=lambda x: x["date"], reverse=True)
    return events


@router.post("/calendar/events", status_code=201)
def create_calendar_event(
    payload: CalendarEventCreateRequest,
    user: User = Depends(require_role("patient")),
    db: Session = Depends(get_db),
):
    ev = MedicalCalendarEvent(
        patient_id=user.id,
        event_type=payload.event_type,
        title=payload.title.strip(),
        event_date=payload.event_date.strip(),
        time_label=payload.time_label,
        notes=payload.notes,
    )
    db.add(ev)
    db.commit()
    db.refresh(ev)
    return {"id": ev.id, "title": ev.title, "event_date": ev.event_date, "event_type": ev.event_type}


# --- FEATURE 11: FIVE-MINUTE CONSULTATION MODE ---

@router.get("/doctors/me/patients/{patient_id}/quick-consult")
def quick_consult_overview(
    patient_id: str,
    user: User = Depends(require_role("doctor")),
    db: Session = Depends(get_db),
):
    patient, allowed = _resolve_patient_and_allowed(db, user, patient_id)
    doc_q = db.query(Document).filter(Document.patient_id == patient.id, Document.classification_status != "non_medical")
    fact_q = db.query(MedicalFact).filter(MedicalFact.patient_id == patient.id)
    if allowed is not None:
        docs = doc_q.filter(Document.id.in_(list(allowed))).order_by(Document.uploaded_at.desc()).all() if allowed else []
        facts = fact_q.filter(MedicalFact.document_id.in_(list(allowed))).all() if allowed else []
    else:
        docs = doc_q.order_by(Document.uploaded_at.desc()).all()
        facts = fact_q.all()

    conflicts = [
        serialize_conflict(c)
        for c in db.query(Conflict).filter(Conflict.patient_id == patient.id, Conflict.review_status == "pending_review").all()
        if allowed is None or (c.fact_a.document_id in allowed and c.fact_b.document_id in allowed)
    ]
    return {
        "patient_name": patient.full_name,
        "allergies_note": patient.patient_profile.allergies_note if patient.patient_profile else None,
        "allergies": [serialize_fact(f) for f in facts if f.category == "allergy"],
        "medications": [serialize_fact(f) for f in facts if f.category == "medication"],
        "conditions_history": [serialize_fact(f) for f in facts if f.category in {"condition", "procedure"}],
        "recent_reports": [serialize_document(db, d) for d in docs[:5]],
        "recent_changes": [serialize_fact(f) for f in sorted(facts, key=lambda x: x.observed_date or "", reverse=True)[:8]],
        "unresolved_conflicts": conflicts,
    }


# --- FEATURE 12: DOCTOR HANDOVER SUMMARY ---

@router.get("/doctors/me/patients/{patient_id}/handovers")
def list_handovers(
    patient_id: str,
    user: User = Depends(require_role("doctor")),
    db: Session = Depends(get_db),
):
    patient, _ = _resolve_patient_and_allowed(db, user, patient_id)
    rows = db.query(HandoverSummary).filter(HandoverSummary.patient_id == patient.id).order_by(HandoverSummary.created_at.desc()).all()
    return [
        {
            "id": r.id,
            "title": r.title,
            "summary_text": r.summary_text,
            "engine_used": r.engine_used,
            "approval_status": r.approval_status,
            "approved_at": r.approved_at,
            "created_at": r.created_at,
        }
        for r in rows
    ]


@router.post("/doctors/me/patients/{patient_id}/handovers/generate", status_code=201)
def generate_handover(
    patient_id: str,
    user: User = Depends(require_role("doctor")),
    db: Session = Depends(get_db),
):
    patient, allowed = _resolve_patient_and_allowed(db, user, patient_id)
    fact_q = db.query(MedicalFact).filter(MedicalFact.patient_id == patient.id)
    facts_orm = (fact_q.filter(MedicalFact.document_id.in_(list(allowed))).all() if allowed else []) if allowed is not None else fact_q.all()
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
        {"metric_name": c.metric_name, "review_status": c.review_status, "description": c.description}
        for c in db.query(Conflict).filter(Conflict.patient_id == patient.id).all()
        if allowed is None or (c.fact_a.document_id in allowed and c.fact_b.document_id in allowed)
    ]
    summary_text, engine_used = generate_clinical_history_summary(patient.full_name, facts_data, conflicts_data)
    row = HandoverSummary(
        patient_id=patient.id,
        doctor_id=user.id,
        title=f"Handover Summary — {patient.full_name} ({datetime.now(timezone.utc).strftime('%Y-%m-%d')})",
        summary_text=summary_text,
        summary_json=json.dumps({"facts_count": len(facts_data), "conflicts_count": len(conflicts_data)}),
        engine_used=engine_used,
        approval_status="draft",
    )
    db.add(row)
    db.flush()
    _record_version(db, patient.id, "handover_summary", row.id, None, {"approval_status": "draft", "summary_text": summary_text[:500]}, user.id, "Initial draft generated")
    db.commit()
    db.refresh(row)
    return {
        "id": row.id,
        "title": row.title,
        "summary_text": row.summary_text,
        "engine_used": row.engine_used,
        "approval_status": row.approval_status,
        "created_at": row.created_at,
    }


@router.post("/handovers/{handover_id}/approve")
def approve_handover(
    handover_id: str,
    user: User = Depends(require_role("doctor")),
    db: Session = Depends(get_db),
):
    row = db.query(HandoverSummary).filter(HandoverSummary.id == handover_id, HandoverSummary.doctor_id == user.id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Handover summary not found.")
    prev = {"approval_status": row.approval_status}
    row.approval_status = "approved"
    row.approved_by_user_id = user.id
    row.approved_at = datetime.now(timezone.utc)
    _record_version(db, row.patient_id, "handover_summary", row.id, prev, {"approval_status": "approved"}, user.id, "Doctor reviewed and approved summary")
    db.commit()
    return {"id": row.id, "approval_status": "approved", "approved_at": row.approved_at}


# --- FEATURE 14: DOCTOR VERIFICATION WORKSPACE (record review, NOT doctor identity!) ---

@router.get("/verification/queue")
def verification_queue(
    patient_id: Optional[str] = None,
    user: User = Depends(require_role("doctor")),
    db: Session = Depends(get_db),
):
    if patient_id:
        targets = [patient_id]
    else:
        targets = [g.patient_id for g in db.query(DoctorPatientAccess).filter(DoctorPatientAccess.doctor_id == user.id, DoctorPatientAccess.status == "active").all()]

    items = []
    for pid in targets:
        allowed = get_accessible_document_ids_for_doctor(db, user.id, pid)
        if allowed is not None and not allowed:
            continue
        q = db.query(MedicalFact).filter(MedicalFact.patient_id == pid)
        if allowed is not None:
            q = q.filter(MedicalFact.document_id.in_(list(allowed)))
        for f in q.all():
            needs_attention = (
                not f.quote_verified
                or not f.observed_date
                or f.evidence_label in {"Unclear", "Missing Information", "Partially Verified"}
                or (f.review_status in {"pending_review", "needs_clarification"})
            )
            if needs_attention:
                d = serialize_fact(f).model_dump(mode="json")
                d["patient_name"] = f.document.patient.full_name if f.document and f.document.patient else None
                d["reason_flagged"] = (
                    "Missing date" if not f.observed_date
                    else f.evidence_label if f.evidence_label in {"Unclear", "Missing Information"}
                    else "Pending clinician review"
                )
                items.append(d)
    return items


class FactReviewRequest(BaseModel):
    review_status: str  # reviewed | corrected | needs_clarification
    corrected_value_text: Optional[str] = None
    corrected_unit: Optional[str] = None
    reviewer_note: Optional[str] = None


@router.post("/verification/facts/{fact_id}")
def review_fact(
    fact_id: str,
    payload: FactReviewRequest,
    user: User = Depends(require_role("doctor")),
    db: Session = Depends(get_db),
):
    fact = db.query(MedicalFact).filter(MedicalFact.id == fact_id).first()
    if not fact:
        raise HTTPException(status_code=404, detail="Medical fact not found.")
    allowed = get_accessible_document_ids_for_doctor(db, user.id, fact.patient_id)
    if allowed is not None and fact.document_id not in allowed:
        raise HTTPException(status_code=403, detail="No active consent for this record.")

    prev = {
        "value_text": fact.value_text,
        "unit": fact.unit,
        "review_status": fact.review_status,
        "reviewer_note": fact.reviewer_note,
    }
    if payload.review_status == "corrected" and payload.corrected_value_text is not None:
        fact.value_text = payload.corrected_value_text.strip()
    if payload.corrected_unit is not None:
        fact.unit = payload.corrected_unit.strip() or None
    fact.review_status = payload.review_status
    fact.reviewer_note = (payload.reviewer_note or "").strip() or None
    fact.reviewed_by_user_id = user.id
    fact.reviewed_at = datetime.now(timezone.utc)

    updated = {
        "value_text": fact.value_text,
        "unit": fact.unit,
        "review_status": fact.review_status,
        "reviewer_note": fact.reviewer_note,
    }
    _record_version(
        db,
        patient_id=fact.patient_id,
        entity_type="medical_fact",
        entity_id=fact.id,
        prev_val=prev,
        new_val=updated,
        actor_user_id=user.id,
        reason=fact.reviewer_note or f"Clinician marked as {payload.review_status}",
    )
    log_audit(db, user.id, "fact.review", "medical_fact", fact.id, fact.patient_id, {"review_status": payload.review_status})
    db.commit()
    db.refresh(fact)
    return serialize_fact(fact)


# --- FEATURE 15: MEDICAL HISTORY VERSION TRACKING ---

@router.get("/versions")
def list_versions(
    patient_id: Optional[str] = None,
    entity_type: Optional[str] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    patient, _ = _resolve_patient_and_allowed(db, user, patient_id)
    q = db.query(RecordVersion).filter(RecordVersion.patient_id == patient.id)
    if entity_type:
        q = q.filter(RecordVersion.entity_type == entity_type)
    rows = q.order_by(RecordVersion.created_at.desc()).limit(60).all()
    out = []
    for r in rows:
        actor = db.query(User).filter(User.id == r.changed_by_user_id).first() if r.changed_by_user_id else None
        out.append(
            {
                "id": r.id,
                "entity_type": r.entity_type,
                "entity_id": r.entity_id,
                "previous_value": json.loads(r.previous_value_json) if r.previous_value_json else None,
                "updated_value": json.loads(r.updated_value_json) if r.updated_value_json else None,
                "changed_by_name": actor.full_name if actor else "System",
                "reason": r.reason,
                "created_at": r.created_at,
            }
        )
    return out
