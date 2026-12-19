from typing import List, Optional, Set

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Appointment, Conflict, Document, HealthJournalEntry, MedicalFact, User
from ..schemas import TimelineEventOut
from ..security import require_role

router = APIRouter(prefix="/patients", tags=["Patients"])


def build_timeline_for_patient(
    db: Session,
    patient_id: str,
    allowed_doc_ids: Optional[Set[str]] = None,
    category: Optional[str] = None,
    hospital: Optional[str] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    search: Optional[str] = None,
) -> List[TimelineEventOut]:
    events: List[TimelineEventOut] = []

    docs_q = db.query(Document).filter(Document.patient_id == patient_id)
    if allowed_doc_ids is not None:
        if not allowed_doc_ids:
            return []
        docs_q = docs_q.filter(Document.id.in_(list(allowed_doc_ids)))
    docs = docs_q.all()
    # Keep non-medical and exact-duplicate uploads from contaminating the clinical timeline
    medical_docs = [
        d for d in docs
        if d.classification_status != "non_medical" and d.duplicate_status != "exact_duplicate"
    ]
    if hospital and hospital.strip():
        h_low = hospital.strip().lower()
        medical_docs = [
            d for d in medical_docs
            if h_low in (d.facility_name or "").lower() or h_low in (d.title or "").lower()
        ]
    doc_map = {d.id: d for d in medical_docs}

    for d in medical_docs:
        ev_date = d.report_date or d.uploaded_at.strftime("%Y-%m-%d")
        events.append(
            TimelineEventOut(
                id=f"ev_doc_{d.id}",
                date=ev_date,
                event_type="document",
                title=d.title,
                subtitle=(d.summary_text or f"Original file: {d.original_filename} ({d.page_count} page(s))")
                + (f" · {d.facility_name}" if d.facility_name else ""),
                category=d.category,
                document_id=d.id,
                document_title=d.title,
                uploaded_by_role=d.uploaded_by_role,
                uploaded_by_name=d.uploader.full_name if d.uploader else None,
                status=d.processing_status,
            )
        )

    facts_q = db.query(MedicalFact).filter(MedicalFact.patient_id == patient_id)
    if allowed_doc_ids is not None:
        facts_q = facts_q.filter(MedicalFact.document_id.in_(list(allowed_doc_ids)))
    for f in facts_q.all():
        d = doc_map.get(f.document_id)
        if not d:
            continue
        ev_date = f.observed_date or d.report_date or f.created_at.strftime("%Y-%m-%d")
        events.append(
            TimelineEventOut(
                id=f"ev_fact_{f.id}",
                date=ev_date,
                event_type="fact",
                title=f.metric_name,
                subtitle=f"Recorded in {d.title} (p. {f.source_page}) · {f.evidence_label or ('Verified Against Source Text' if f.quote_verified else 'Unclear')}",
                category=f.category,
                document_id=f.document_id,
                document_title=d.title,
                source_page=f.source_page,
                source_quote=f.source_quote,
                value_text=f.value_text,
                unit=f.unit,
                reference_range_text=f.reference_range_text,
            )
        )

    conflicts = db.query(Conflict).filter(Conflict.patient_id == patient_id).all()
    for c in conflicts:
        if c.fact_a.document_id not in doc_map and c.fact_b.document_id not in doc_map:
            continue
        if allowed_doc_ids is not None and (
            c.fact_a.document_id not in allowed_doc_ids or c.fact_b.document_id not in allowed_doc_ids
        ):
            continue
        events.append(
            TimelineEventOut(
                id=f"ev_cnf_{c.id}",
                date=c.detected_at.strftime("%Y-%m-%d"),
                event_type="conflict",
                title=f"Conflict Flag: {c.metric_name}",
                subtitle=c.description,
                category=c.conflict_type,
                severity=c.severity,
                status=c.review_status,
                document_id=c.fact_b.document_id,
                source_page=c.fact_b.source_page,
                source_quote=c.fact_b.source_quote,
            )
        )

    # Feature 6: Include patient health journal entries alongside timeline (clearly distinguished)
    for j in db.query(HealthJournalEntry).filter(HealthJournalEntry.patient_id == patient_id).all():
        events.append(
            TimelineEventOut(
                id=f"ev_jrn_{j.id}",
                date=j.entry_date,
                event_type="journal",
                title=f"[Patient Journal] {j.title}",
                subtitle=f"Patient-entered {j.entry_type}: {j.notes}",
                category="patient_journal",
                status=j.severity or "patient_entered",
            )
        )

    appts = db.query(Appointment).filter(Appointment.patient_id == patient_id).all()
    for a in appts:
        events.append(
            TimelineEventOut(
                id=f"ev_apt_{a.id}",
                date=a.requested_date,
                event_type="appointment",
                title=f"Appointment with {a.doctor.full_name if a.doctor else 'Doctor'}",
                subtitle=f"{a.time_slot} · {a.reason}",
                status=a.status,
            )
        )

    # Feature 13: Apply combined filters
    if category and category.strip() and category.strip().lower() != "all":
        cat_map = {
            "medicines": {"medication", "prescription"},
            "medications": {"medication", "prescription"},
            "allergies": {"allergy"},
            "tests": {"lab_result", "lab_report", "vital", "imaging_finding", "imaging"},
            "conditions": {"condition", "procedure", "observation"},
            "journal": {"patient_journal"},
        }
        wanted = cat_map.get(category.strip().lower(), {category.strip().lower()})
        events = [e for e in events if (e.category or "").lower() in wanted]

    if date_from and date_from.strip():
        events = [e for e in events if e.date >= date_from.strip()]
    if date_to and date_to.strip():
        events = [e for e in events if e.date <= date_to.strip()]
    if search and search.strip():
        sq = search.strip().lower()
        events = [
            e for e in events
            if sq in (e.title or "").lower() or sq in (e.subtitle or "").lower() or sq in (e.source_quote or "").lower()
        ]

    events.sort(key=lambda e: e.date, reverse=True)
    return events


@router.get("/me/timeline", response_model=List[TimelineEventOut])
def my_timeline(
    category: Optional[str] = None,
    hospital: Optional[str] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    search: Optional[str] = None,
    user: User = Depends(require_role("patient")),
    db: Session = Depends(get_db),
):
    return build_timeline_for_patient(
        db,
        user.id,
        allowed_doc_ids=None,
        category=category,
        hospital=hospital,
        date_from=date_from,
        date_to=date_to,
        search=search,
    )
