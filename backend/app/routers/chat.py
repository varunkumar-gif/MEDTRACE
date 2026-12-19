from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Conflict, Document, MedicalFact, User
from ..schemas import HistoryChatCitation, HistoryChatRequest, HistoryChatResponse
from ..security import get_accessible_document_ids_for_doctor, get_active_access, get_current_user, log_audit
from ..services.gemini_service import SAFETY_DISCLAIMER, answer_clinical_history_question

router = APIRouter(prefix="/chat", tags=["Clinical History Chat"])


@router.post("/history", response_model=HistoryChatResponse)
def clinical_history_chat(
    payload: HistoryChatRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if user.role == "patient":
        patient = user
        allowed_ids = None
    elif user.role == "doctor":
        if not payload.patient_id:
            raise HTTPException(
                status_code=400,
                detail="Doctors must supply an authorised patient_id for Clinical History Chat.",
            )
        access = get_active_access(db, user.id, payload.patient_id)
        if not access:
            raise HTTPException(
                status_code=403,
                detail="No active patient consent grants access to this patient's history.",
            )
        patient = db.query(User).filter(User.id == payload.patient_id, User.role == "patient").first()
        if not patient:
            raise HTTPException(status_code=404, detail="Patient not found.")
        allowed_ids = get_accessible_document_ids_for_doctor(db, user.id, patient.id)
    else:
        raise HTTPException(
            status_code=403,
            detail="Admin accounts cannot query private patient clinical histories.",
        )

    fact_q = db.query(MedicalFact).filter(MedicalFact.patient_id == patient.id)
    doc_q = db.query(Document).filter(Document.patient_id == patient.id)
    if allowed_ids is not None:
        if not allowed_ids:
            return HistoryChatResponse(
                answer="No medical reports are currently shared for this patient.",
                citations=[],
                engine_used="no_accessible_documents",
                sources_consulted=0,
                disclaimer=SAFETY_DISCLAIMER,
            )
        fact_q = fact_q.filter(MedicalFact.document_id.in_(list(allowed_ids)))
        doc_q = doc_q.filter(Document.id.in_(list(allowed_ids)))

    docs = doc_q.all()
    facts_orm = fact_q.order_by(MedicalFact.observed_date.desc().nullslast()).all()
    conflicts_orm = [
        c
        for c in db.query(Conflict).filter(Conflict.patient_id == patient.id).all()
        if allowed_ids is None
        or (c.fact_a.document_id in allowed_ids and c.fact_b.document_id in allowed_ids)
    ]

    facts_data = [
        {
            "document_id": f.document_id,
            "document_title": f.document.title if f.document else "Report",
            "category": f.category,
            "metric_name": f.metric_name,
            "value_text": f.value_text,
            "unit": f.unit,
            "reference_range_text": f.reference_range_text,
            "observed_date": f.observed_date,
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
        for c in conflicts_orm
    ]

    answer, raw_citations, engine_used = answer_clinical_history_question(
        patient_name=patient.full_name,
        question=payload.question.strip(),
        facts=facts_data,
        conflicts=conflicts_data,
    )

    citations: List[HistoryChatCitation] = [HistoryChatCitation(**c) for c in raw_citations]

    log_audit(
        db,
        actor_user_id=user.id,
        action="chat.history",
        resource_type="patient_history",
        resource_id=patient.id,
        patient_id=patient.id,
        metadata={"engine_used": engine_used, "sources_consulted": len(docs)},
    )
    db.commit()

    return HistoryChatResponse(
        answer=answer,
        citations=citations,
        engine_used=engine_used,
        sources_consulted=len(docs),
        disclaimer=SAFETY_DISCLAIMER,
    )
