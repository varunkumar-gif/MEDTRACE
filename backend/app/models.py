import uuid
from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import relationship
from .database import Base


def new_id(prefix: str = "") -> str:
    uid = uuid.uuid4().hex
    return f"{prefix}_{uid[:20]}" if prefix else uid


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id = Column(String(64), primary_key=True, default=lambda: new_id("usr"))
    email = Column(String(255), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    full_name = Column(String(255), nullable=False)
    role = Column(String(20), nullable=False, index=True)  # patient | doctor | admin
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)

    patient_profile = relationship("PatientProfile", back_populates="user", uselist=False, cascade="all, delete-orphan")
    doctor_profile = relationship("DoctorProfile", back_populates="user", uselist=False, cascade="all, delete-orphan")


class PatientProfile(Base):
    __tablename__ = "patient_profiles"

    user_id = Column(String(64), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    date_of_birth = Column(String(32), nullable=True)
    sex = Column(String(32), nullable=True)
    blood_group = Column(String(16), nullable=True)
    phone = Column(String(64), nullable=True)
    location = Column(String(255), nullable=True)
    emergency_contact = Column(String(255), nullable=True)
    allergies_note = Column(Text, nullable=True)

    user = relationship("User", back_populates="patient_profile")


class DoctorProfile(Base):
    __tablename__ = "doctor_profiles"

    user_id = Column(String(64), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    specialization = Column(String(255), nullable=False, index=True)
    location = Column(String(255), nullable=False, index=True)
    clinic_name = Column(String(255), nullable=True)
    license_reference = Column(String(128), nullable=True)
    bio = Column(Text, nullable=True)
    consultation_fee_label = Column(String(64), nullable=True)
    years_experience = Column(Integer, nullable=True)
    accepts_new_patients = Column(Boolean, nullable=False, default=True)
    verification_status = Column(
        String(64),
        nullable=False,
        default="Pending (post-hackathon)",
    )

    user = relationship("User", back_populates="doctor_profile")


class Document(Base):
    __tablename__ = "documents"

    id = Column(String(64), primary_key=True, default=lambda: new_id("doc"))
    patient_id = Column(String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    uploaded_by_user_id = Column(String(64), ForeignKey("users.id"), nullable=False, index=True)
    uploaded_by_role = Column(String(20), nullable=False)
    title = Column(String(255), nullable=False)
    category = Column(String(64), nullable=False, default="lab_report")
    report_date = Column(String(32), nullable=True)
    original_filename = Column(String(255), nullable=False)
    stored_filename = Column(String(255), nullable=False, unique=True)
    mime_type = Column(String(128), nullable=False)
    file_size_bytes = Column(Integer, nullable=False)
    page_count = Column(Integer, nullable=False, default=1)
    sha256_hash = Column(String(64), nullable=False)
    extracted_pages_json = Column(Text, nullable=True)
    processing_status = Column(String(32), nullable=False, default="pending")
    processing_engine = Column(String(64), nullable=False, default="none")
    processing_error = Column(Text, nullable=True)
    summary_text = Column(Text, nullable=True)
    document_classification = Column(String(64), nullable=True)
    classification_status = Column(String(32), nullable=True)  # medical | non_medical | uncertain
    classification_reason = Column(Text, nullable=True)
    user_confirmed_medical = Column(Boolean, nullable=True)
    duplicate_of_document_id = Column(String(64), nullable=True)
    duplicate_status = Column(String(32), nullable=True)  # none | exact_duplicate | near_duplicate
    duplicate_score = Column(Float, nullable=True)
    facility_name = Column(String(255), nullable=True)
    batch_id = Column(String(64), nullable=True)
    uploaded_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)

    patient = relationship("User", foreign_keys=[patient_id])
    uploader = relationship("User", foreign_keys=[uploaded_by_user_id])
    facts = relationship("MedicalFact", back_populates="document", cascade="all, delete-orphan")


class MedicalFact(Base):
    __tablename__ = "medical_facts"

    id = Column(String(64), primary_key=True, default=lambda: new_id("fact"))
    document_id = Column(String(64), ForeignKey("documents.id", ondelete="CASCADE"), nullable=False, index=True)
    patient_id = Column(String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    category = Column(String(64), nullable=False)
    metric_name = Column(String(255), nullable=False)
    normalized_key = Column(String(255), nullable=False, index=True)
    value_text = Column(String(255), nullable=False)
    numeric_value = Column(Float, nullable=True)
    unit = Column(String(64), nullable=True)
    reference_range_text = Column(String(255), nullable=True)
    observed_date = Column(String(32), nullable=True)
    source_page = Column(Integer, nullable=False, default=1)
    source_quote = Column(Text, nullable=False)
    quote_verified = Column(Boolean, nullable=False, default=False)
    evidence_label = Column(String(48), nullable=True)
    review_status = Column(String(32), nullable=True)  # pending_review | reviewed | corrected | needs_clarification
    reviewed_by_user_id = Column(String(64), ForeignKey("users.id"), nullable=True)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
    reviewer_note = Column(Text, nullable=True)
    confidence_note = Column(String(255), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)

    document = relationship("Document", back_populates="facts")


class Conflict(Base):
    __tablename__ = "conflicts"

    id = Column(String(64), primary_key=True, default=lambda: new_id("cnf"))
    patient_id = Column(String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    normalized_key = Column(String(255), nullable=False)
    metric_name = Column(String(255), nullable=False)
    conflict_type = Column(String(64), nullable=False)
    description = Column(Text, nullable=False)
    fact_a_id = Column(String(64), ForeignKey("medical_facts.id", ondelete="CASCADE"), nullable=False)
    fact_b_id = Column(String(64), ForeignKey("medical_facts.id", ondelete="CASCADE"), nullable=False)
    severity = Column(String(20), nullable=False, default="medium")
    review_status = Column(String(32), nullable=False, default="pending_review")
    reviewer_user_id = Column(String(64), ForeignKey("users.id"), nullable=True)
    reviewer_note = Column(Text, nullable=True)
    detected_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)

    fact_a = relationship("MedicalFact", foreign_keys=[fact_a_id])
    fact_b = relationship("MedicalFact", foreign_keys=[fact_b_id])
    reviewer = relationship("User", foreign_keys=[reviewer_user_id])
    patient = relationship("User", foreign_keys=[patient_id])


class DoctorPatientAccess(Base):
    __tablename__ = "doctor_patient_access"

    id = Column(String(64), primary_key=True, default=lambda: new_id("acc"))
    patient_id = Column(String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    doctor_id = Column(String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    access_scope = Column(String(32), nullable=False, default="selected_reports")  # all_reports | selected_reports
    status = Column(String(20), nullable=False, default="active")  # active | revoked
    granted_by_patient_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    revoked_at = Column(DateTime(timezone=True), nullable=True)
    expires_at = Column(DateTime(timezone=True), nullable=True)
    permissions_json = Column(Text, nullable=True)
    notes = Column(Text, nullable=True)

    patient = relationship("User", foreign_keys=[patient_id])
    doctor = relationship("User", foreign_keys=[doctor_id])
    shared_docs = relationship("SharedDocument", back_populates="access", cascade="all, delete-orphan")


class SharedDocument(Base):
    __tablename__ = "shared_documents"

    id = Column(String(64), primary_key=True, default=lambda: new_id("shr"))
    access_id = Column(String(64), ForeignKey("doctor_patient_access.id", ondelete="CASCADE"), nullable=True)
    patient_id = Column(String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    doctor_id = Column(String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    document_id = Column(String(64), ForeignKey("documents.id", ondelete="CASCADE"), nullable=False, index=True)
    status = Column(String(20), nullable=False, default="active")
    shared_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    revoked_at = Column(DateTime(timezone=True), nullable=True)

    access = relationship("DoctorPatientAccess", back_populates="shared_docs")


class Appointment(Base):
    __tablename__ = "appointments"

    id = Column(String(64), primary_key=True, default=lambda: new_id("apt"))
    patient_id = Column(String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    doctor_id = Column(String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    requested_date = Column(String(32), nullable=False)
    time_slot = Column(String(32), nullable=False)
    reason = Column(Text, nullable=False)
    status = Column(String(24), nullable=False, default="requested")
    doctor_notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    patient = relationship("User", foreign_keys=[patient_id])
    doctor = relationship("User", foreign_keys=[doctor_id])


class DocumentQALog(Base):
    __tablename__ = "document_qa_logs"

    id = Column(String(64), primary_key=True, default=lambda: new_id("qa"))
    document_id = Column(String(64), ForeignKey("documents.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    question = Column(Text, nullable=False)
    answer = Column(Text, nullable=False)
    citations_json = Column(Text, nullable=True)
    engine_used = Column(String(64), nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(String(64), primary_key=True, default=lambda: new_id("aud"))
    actor_user_id = Column(String(64), ForeignKey("users.id"), nullable=True)
    action = Column(String(128), nullable=False)
    resource_type = Column(String(64), nullable=False)
    resource_id = Column(String(64), nullable=True)
    patient_id = Column(String(64), nullable=True)
    metadata_json = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


class UploadBatch(Base):
    __tablename__ = "upload_batches"

    id = Column(String(64), primary_key=True, default=lambda: new_id("bat"))
    patient_id = Column(String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    uploaded_by_user_id = Column(String(64), ForeignKey("users.id"), nullable=False)
    uploaded_by_role = Column(String(20), nullable=False)
    total_files = Column(Integer, nullable=False, default=0)
    succeeded_count = Column(Integer, nullable=False, default=0)
    failed_count = Column(Integer, nullable=False, default=0)
    duplicate_count = Column(Integer, nullable=False, default=0)
    items_json = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


class HealthJournalEntry(Base):
    __tablename__ = "health_journal_entries"

    id = Column(String(64), primary_key=True, default=lambda: new_id("jrn"))
    patient_id = Column(String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    entry_date = Column(String(32), nullable=False)
    entry_type = Column(String(32), nullable=False, default="observation")  # observation | symptom | update | note
    title = Column(String(255), nullable=False)
    notes = Column(Text, nullable=False)
    severity = Column(String(20), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)


class ConsultationQuestion(Base):
    __tablename__ = "consultation_questions"

    id = Column(String(64), primary_key=True, default=lambda: new_id("cq"))
    patient_id = Column(String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    question_text = Column(Text, nullable=False)
    source_context = Column(String(255), nullable=True)
    is_selected = Column(Boolean, nullable=False, default=True)
    is_shared = Column(Boolean, nullable=False, default=False)
    shared_with_doctor_id = Column(String(64), ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)


class PrescriptionReminder(Base):
    __tablename__ = "prescription_reminders"

    id = Column(String(64), primary_key=True, default=lambda: new_id("rem"))
    patient_id = Column(String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    document_id = Column(String(64), ForeignKey("documents.id", ondelete="SET NULL"), nullable=True)
    fact_id = Column(String(64), ForeignKey("medical_facts.id", ondelete="SET NULL"), nullable=True)
    medicine_name = Column(String(255), nullable=False)
    documented_dosage = Column(String(255), nullable=True)
    documented_frequency = Column(String(255), nullable=True)
    documented_timing = Column(String(255), nullable=True)
    source_page = Column(Integer, nullable=True)
    confirmed_by_patient = Column(Boolean, nullable=False, default=False)
    is_active = Column(Boolean, nullable=False, default=False)
    confirmed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


class MedicalCalendarEvent(Base):
    __tablename__ = "medical_calendar_events"

    id = Column(String(64), primary_key=True, default=lambda: new_id("cal"))
    patient_id = Column(String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    event_type = Column(String(32), nullable=False, default="follow_up")
    title = Column(String(255), nullable=False)
    event_date = Column(String(32), nullable=False)
    time_label = Column(String(32), nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


class HandoverSummary(Base):
    __tablename__ = "handover_summaries"

    id = Column(String(64), primary_key=True, default=lambda: new_id("hnd"))
    patient_id = Column(String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    doctor_id = Column(String(64), ForeignKey("users.id"), nullable=False)
    title = Column(String(255), nullable=False)
    summary_json = Column(Text, nullable=True)
    summary_text = Column(Text, nullable=False)
    engine_used = Column(String(128), nullable=False)
    approval_status = Column(String(32), nullable=False, default="draft")  # draft | approved | shared
    approved_by_user_id = Column(String(64), ForeignKey("users.id"), nullable=True)
    approved_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


class RecordVersion(Base):
    __tablename__ = "record_versions"

    id = Column(String(64), primary_key=True, default=lambda: new_id("ver"))
    patient_id = Column(String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    entity_type = Column(String(48), nullable=False, index=True)
    entity_id = Column(String(64), nullable=False, index=True)
    previous_value_json = Column(Text, nullable=True)
    updated_value_json = Column(Text, nullable=True)
    changed_by_user_id = Column(String(64), ForeignKey("users.id"), nullable=True)
    reason = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


class ShareAccessLog(Base):
    __tablename__ = "share_access_logs"

    id = Column(String(64), primary_key=True, default=lambda: new_id("sal"))
    access_id = Column(String(64), ForeignKey("doctor_patient_access.id", ondelete="SET NULL"), nullable=True)
    patient_id = Column(String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    doctor_id = Column(String(64), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    document_id = Column(String(64), nullable=True)
    action = Column(String(64), nullable=False)
    accessed_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
