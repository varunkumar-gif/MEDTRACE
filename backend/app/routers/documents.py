import json
from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import (
    DoctorPatientAccess,
    Document,
    DocumentQALog,
    MedicalFact,
    SharedDocument,
    User,
)
from ..schemas import (
    AskQuestionRequest,
    ConfirmClassificationRequest,
    DocumentOut,
    DocumentQAOut,
    MedicalFactOut,
)
from ..security import (
    ensure_can_access_document,
    get_accessible_document_ids_for_doctor,
    get_active_access,
    get_current_user,
    log_audit,
    record_share_access,
)
from ..serializers import serialize_document, serialize_fact, serialize_qa
from ..services.conflict_service import detect_conflicts_for_patient, normalize_metric_key
from ..services.intelligence_service import (
    compute_evidence_label,
    detect_duplicate_document,
    extract_facility_name,
)
from ..services.gemini_service import (
    SAFETY_DISCLAIMER,
    answer_document_question,
    explain_document_simple,
    extract_medical_facts,
    verify_quote_in_pages,
)
from ..services.pdf_extractor import extract_document_pages
from ..services.storage_service import get_stored_file_path, save_original_upload

router = APIRouter(prefix="/documents", tags=["Documents"])


def _run_document_pipeline(db: Session, doc: Document) -> Document:
    """Runs PyMuPDF page extraction -> Gemini/local structured fact extraction -> Conflict detection."""
    file_path = get_stored_file_path(doc.stored_filename)
    doc.processing_status = "processing"
    doc.processing_error = None
    db.flush()

    try:
        pages = extract_document_pages(file_path, doc.mime_type)
        doc.page_count = max(len(pages), 1)
        doc.extracted_pages_json = json.dumps(pages)

        # Feature 4: Detect exact (SHA-256) and near-duplicate (content similarity) reports
        dup_status, dup_of, dup_score = detect_duplicate_document(
            db, doc.patient_id, doc.sha256_hash, pages, exclude_doc_id=doc.id
        )
        doc.duplicate_status = dup_status
        doc.duplicate_of_document_id = dup_of
        doc.duplicate_score = dup_score

        if not doc.facility_name:
            doc.facility_name = extract_facility_name(pages)

        extraction, engine_used = extract_medical_facts(
            file_path=file_path,
            mime_type=doc.mime_type,
            pages=pages,
            fallback_date=doc.report_date,
        )
        doc.processing_engine = engine_used
        doc.summary_text = extraction.summary
        doc.document_classification = extraction.document_classification
        doc.classification_status = extraction.classification_status
        doc.classification_reason = extraction.classification_reason

        # Map refined classification to display category if non-medical/other
        cls_to_cat = {
            "lab_report": "lab_report",
            "prescription": "prescription",
            "discharge_summary": "discharge_summary",
            "imaging_report": "imaging",
            "consultation_note": "consultation",
            "non_medical": "non_medical",
            "uncertain": "uncertain",
        }
        if extraction.classification_status == "non_medical":
            doc.category = "non_medical"
        elif extraction.detected_category and doc.category == "other":
            doc.category = extraction.detected_category
        elif extraction.document_classification in cls_to_cat and doc.category == "other":
            doc.category = cls_to_cat[extraction.document_classification]

        if not doc.report_date and extraction.report_date_detected:
            doc.report_date = extraction.report_date_detected

        # Replace previously extracted facts for clean idempotent reprocessing
        db.query(MedicalFact).filter(MedicalFact.document_id == doc.id).delete()
        db.flush()

        # Never extract/store medical facts from clearly non-medical documents
        if extraction.classification_status != "non_medical":
            for ef in extraction.facts:
                page_num = min(max(int(ef.source_page), 1), doc.page_count)
                ev_label, verified = compute_evidence_label(
                    ef.value_text,
                    ef.source_quote,
                    page_num,
                    ef.observed_date or doc.report_date,
                    pages,
                )
                db.add(
                    MedicalFact(
                        document_id=doc.id,
                        patient_id=doc.patient_id,
                        category=ef.category,
                        metric_name=ef.metric_name.strip(),
                        normalized_key=normalize_metric_key(ef.metric_name, ef.category),
                        value_text=ef.value_text.strip(),
                        numeric_value=ef.numeric_value,
                        unit=ef.unit,
                        reference_range_text=ef.reference_range_text,
                        observed_date=ef.observed_date or doc.report_date,
                        source_page=page_num,
                        source_quote=ef.source_quote.strip(),
                        quote_verified=verified,
                        evidence_label=ev_label,
                        review_status="pending_review",
                        confidence_note=ef.confidence_note,
                    )
                )

        doc.processing_status = "processed"
        db.flush()
        # Only run conflict detection for non-exact-duplicate records
        if doc.duplicate_status != "exact_duplicate":
            detect_conflicts_for_patient(db, doc.patient_id)
    except Exception as exc:
        doc.processing_status = "failed"
        doc.processing_error = str(exc)

    db.commit()
    db.refresh(doc)
    return doc


@router.get("", response_model=List[DocumentOut])
def list_documents(
    patient_id: Optional[str] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if user.role == "patient":
        docs = (
            db.query(Document)
            .filter(Document.patient_id == user.id)
            .order_by(Document.uploaded_at.desc())
            .all()
        )
        return [serialize_document(db, d) for d in docs]

    if user.role == "doctor":
        if patient_id:
            allowed = get_accessible_document_ids_for_doctor(db, user.id, patient_id)
            if allowed is None:
                docs = (
                    db.query(Document)
                    .filter(Document.patient_id == patient_id)
                    .order_by(Document.uploaded_at.desc())
                    .all()
                )
            elif allowed:
                docs = (
                    db.query(Document)
                    .filter(Document.patient_id == patient_id, Document.id.in_(list(allowed)))
                    .order_by(Document.uploaded_at.desc())
                    .all()
                )
            else:
                raise HTTPException(
                    status_code=403,
                    detail="No active patient consent grants access to this patient's reports.",
                )
            return [serialize_document(db, d) for d in docs]

        # All accessible docs across all authorised patients
        active_grants = (
            db.query(DoctorPatientAccess)
            .filter(
                DoctorPatientAccess.doctor_id == user.id,
                DoctorPatientAccess.status == "active",
            )
            .all()
        )
        results: List[Document] = []
        seen_ids = set()
        for grant in active_grants:
            allowed = get_accessible_document_ids_for_doctor(db, user.id, grant.patient_id)
            q = db.query(Document).filter(Document.patient_id == grant.patient_id)
            if allowed is not None:
                if not allowed:
                    continue
                q = q.filter(Document.id.in_(list(allowed)))
            for d in q.all():
                if d.id not in seen_ids:
                    seen_ids.add(d.id)
                    results.append(d)
        results.sort(key=lambda x: x.uploaded_at, reverse=True)
        return [serialize_document(db, d) for d in results]

    raise HTTPException(status_code=403, detail="Admin users cannot list private medical documents.")


@router.post("/upload", response_model=DocumentOut, status_code=201)
async def upload_document(
    file: UploadFile = File(...),
    title: str = Form(...),
    category: str = Form("lab_report"),
    report_date: Optional[str] = Form(None),
    patient_id: Optional[str] = Form(None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if user.role == "patient":
        target_patient_id = user.id
    elif user.role == "doctor":
        if not patient_id:
            raise HTTPException(
                status_code=400,
                detail="Doctors must specify the authorised patient_id when uploading a report.",
            )
        target_patient = db.query(User).filter(User.id == patient_id, User.role == "patient").first()
        if not target_patient:
            raise HTTPException(status_code=404, detail="Target patient not found.")
        access = get_active_access(db, user.id, target_patient_id := target_patient.id)
        if not access:
            raise HTTPException(
                status_code=403,
                detail="You are not authorised to upload reports for this patient without active patient consent.",
            )
    else:
        raise HTTPException(status_code=403, detail="Only patients and authorised doctors can upload reports.")

    stored_name, orig_name, mime_type, size_bytes, sha256_hash = await save_original_upload(file)

    doc = Document(
        patient_id=target_patient_id,
        uploaded_by_user_id=user.id,
        uploaded_by_role=user.role,
        title=title.strip() or orig_name,
        category=category.strip() or "lab_report",
        report_date=(report_date or "").strip() or None,
        original_filename=orig_name,
        stored_filename=stored_name,
        mime_type=mime_type,
        file_size_bytes=size_bytes,
        sha256_hash=sha256_hash,
        processing_status="pending",
    )
    db.add(doc)
    db.flush()

    # If a doctor uploaded it under a selected_reports consent, keep it linked & visible to them too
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

    log_audit(
        db,
        actor_user_id=user.id,
        action="document.upload",
        resource_type="document",
        resource_id=doc.id,
        patient_id=target_patient_id,
        metadata={"uploader_role": user.role, "filename": orig_name, "sha256": sha256_hash},
    )
    db.commit()
    db.refresh(doc)

    # Process immediately so user gets extracted facts & citations on upload
    doc = _run_document_pipeline(db, doc)
    return serialize_document(db, doc, include_pages=True)


@router.get("/{document_id}", response_model=DocumentOut)
def get_document(
    document_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = db.query(Document).filter(Document.id == document_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    ensure_can_access_document(db, user, doc)
    if user.role == "doctor":
        acc = get_active_access(db, user.id, doc.patient_id)
        record_share_access(db, acc.id if acc else None, doc.patient_id, user.id, "view_document", doc.id)
        db.commit()
    return serialize_document(db, doc, include_pages=True)


@router.get("/{document_id}/file")
def get_document_file(
    document_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = db.query(Document).filter(Document.id == document_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    ensure_can_access_document(db, user, doc)
    path = get_stored_file_path(doc.stored_filename)
    return FileResponse(
        path=str(path),
        media_type=doc.mime_type,
        filename=doc.original_filename,
        headers={"Content-Disposition": f'inline; filename="{doc.original_filename}"'},
    )


@router.get("/{document_id}/facts", response_model=List[MedicalFactOut])
def get_document_facts(
    document_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = db.query(Document).filter(Document.id == document_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    ensure_can_access_document(db, user, doc)
    facts = (
        db.query(MedicalFact)
        .filter(MedicalFact.document_id == doc.id)
        .order_by(MedicalFact.source_page.asc(), MedicalFact.created_at.asc())
        .all()
    )
    return [serialize_fact(f) for f in facts]


@router.post("/{document_id}/process", response_model=DocumentOut)
def reprocess_document(
    document_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = db.query(Document).filter(Document.id == document_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    ensure_can_access_document(db, user, doc)
    doc = _run_document_pipeline(db, doc)
    return serialize_document(db, doc, include_pages=True)


@router.post("/{document_id}/explain")
def explain_document(
    document_id: str,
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
    explanation, engine_used = explain_document_simple(
        doc.title,
        pages,
        facts,
        classification_status=doc.classification_status,
        document_classification=doc.document_classification,
        classification_reason=doc.classification_reason,
    )
    return {
        "document_id": doc.id,
        "explanation": explanation,
        "engine_used": engine_used,
        "disclaimer": SAFETY_DISCLAIMER,
    }


@router.get("/{document_id}/qa", response_model=List[DocumentQAOut])
def get_document_qa_history(
    document_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = db.query(Document).filter(Document.id == document_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    ensure_can_access_document(db, user, doc)

    logs = (
        db.query(DocumentQALog)
        .filter(DocumentQALog.document_id == doc.id)
        .order_by(DocumentQALog.created_at.desc())
        .all()
    )
    return [serialize_qa(l) for l in logs]


@router.post("/{document_id}/ask", response_model=DocumentQAOut)
def ask_document(
    document_id: str,
    payload: AskQuestionRequest,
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
    qa_resp, engine_used = answer_document_question(
        doc.title,
        payload.question,
        pages,
        facts,
        classification_status=doc.classification_status,
        document_classification=doc.document_classification,
        classification_reason=doc.classification_reason,
    )

    log = DocumentQALog(
        document_id=doc.id,
        user_id=user.id,
        question=payload.question.strip(),
        answer=qa_resp.answer,
        citations_json=json.dumps([c.model_dump() for c in qa_resp.citations]),
        engine_used=engine_used,
    )
    db.add(log)
    db.commit()
    db.refresh(log)
    return serialize_qa(log)


@router.post("/{document_id}/confirm-classification", response_model=DocumentOut)
def confirm_document_classification(
    document_id: str,
    payload: ConfirmClassificationRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = db.query(Document).filter(Document.id == document_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    ensure_can_access_document(db, user, doc)

    doc.user_confirmed_medical = payload.confirmed_as_medical
    if payload.confirmed_as_medical:
        doc.classification_status = "medical"
        doc.document_classification = payload.category or doc.document_classification or "other_medical"
        if doc.document_classification in {"non_medical", "uncertain"}:
            doc.document_classification = "other_medical"
        doc.classification_reason = f"Manually confirmed as medical record by {user.full_name} ({user.role})."
    else:
        doc.classification_status = "non_medical"
        doc.document_classification = "non_medical"
        doc.category = "non_medical"
        doc.classification_reason = f"Manually marked as non-medical by {user.full_name} ({user.role})."
        db.query(MedicalFact).filter(MedicalFact.document_id == doc.id).delete()

    log_audit(
        db,
        actor_user_id=user.id,
        action="document.confirm_classification",
        resource_type="document",
        resource_id=doc.id,
        patient_id=doc.patient_id,
        metadata={"confirmed_as_medical": payload.confirmed_as_medical},
    )
    db.commit()
    db.refresh(doc)
    return serialize_document(db, doc, include_pages=True)


@router.delete("/{document_id}", status_code=200)
def delete_document(
    document_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = db.query(Document).filter(Document.id == document_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")

    # Only owning patient OR uploading doctor (with active consent) may remove a document
    if user.role == "patient":
        if doc.patient_id != user.id:
            raise HTTPException(status_code=403, detail="You can only remove your own documents.")
    elif user.role == "doctor":
        if doc.uploaded_by_user_id != user.id or not get_active_access(db, user.id, doc.patient_id):
            raise HTTPException(
                status_code=403,
                detail="Doctors can only remove documents they uploaded for an authorised patient.",
            )
    else:
        raise HTTPException(status_code=403, detail="Admin accounts cannot remove clinical documents.")

    stored_name = doc.stored_filename
    title = doc.title
    patient_id = doc.patient_id

    log_audit(
        db,
        actor_user_id=user.id,
        action="document.delete",
        resource_type="document",
        resource_id=doc.id,
        patient_id=patient_id,
        metadata={"title": title, "classification_status": doc.classification_status},
    )
    db.delete(doc)
    db.commit()

    # Delete stored binary safely (never delete shared seed_ files)
    if stored_name and not stored_name.startswith("seed_"):
        try:
            path = get_stored_file_path(stored_name)
            path.unlink(missing_ok=True)
        except Exception:
            pass

    return {"deleted": True, "document_id": document_id}
