from datetime import datetime
from typing import Any, List, Literal, Optional
from pydantic import BaseModel, Field, field_validator


# --- Auth & User Schemas ---

class PatientProfileOut(BaseModel):
    date_of_birth: Optional[str] = None
    sex: Optional[str] = None
    blood_group: Optional[str] = None
    phone: Optional[str] = None
    location: Optional[str] = None
    emergency_contact: Optional[str] = None
    allergies_note: Optional[str] = None


class DoctorProfileOut(BaseModel):
    specialization: str
    location: str
    clinic_name: Optional[str] = None
    license_reference: Optional[str] = None
    bio: Optional[str] = None
    consultation_fee_label: Optional[str] = None
    years_experience: Optional[int] = None
    accepts_new_patients: bool = True
    verification_status: str = "Pending (post-hackathon)"


class UserOut(BaseModel):
    id: str
    email: str
    full_name: str
    role: Literal["patient", "doctor", "admin"]
    is_active: bool
    created_at: datetime
    patient_profile: Optional[PatientProfileOut] = None
    doctor_profile: Optional[DoctorProfileOut] = None


class LoginRequest(BaseModel):
    email: str
    password: str


class RegisterRequest(BaseModel):
    email: str
    password: str = Field(min_length=6)
    full_name: str = Field(min_length=2)
    role: Literal["patient", "doctor"]
    # Patient optional fields
    date_of_birth: Optional[str] = None
    sex: Optional[str] = None
    blood_group: Optional[str] = None
    phone: Optional[str] = None
    location: Optional[str] = None
    # Doctor optional fields
    specialization: Optional[str] = None
    clinic_name: Optional[str] = None
    license_reference: Optional[str] = None
    bio: Optional[str] = None
    years_experience: Optional[int] = None
    consultation_fee_label: Optional[str] = None


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class DoctorProfileUpdate(BaseModel):
    specialization: str
    location: str
    clinic_name: Optional[str] = None
    license_reference: Optional[str] = None
    bio: Optional[str] = None
    consultation_fee_label: Optional[str] = None
    years_experience: Optional[int] = None
    accepts_new_patients: bool = True


class AdminDoctorUpdate(BaseModel):
    specialization: Optional[str] = None
    location: Optional[str] = None
    clinic_name: Optional[str] = None
    accepts_new_patients: Optional[bool] = None


class AdminUserStatusUpdate(BaseModel):
    is_active: bool


class DoctorDirectoryItem(BaseModel):
    id: str
    full_name: str
    email: str
    specialization: str
    location: str
    clinic_name: Optional[str] = None
    license_reference: Optional[str] = None
    bio: Optional[str] = None
    consultation_fee_label: Optional[str] = None
    years_experience: Optional[int] = None
    accepts_new_patients: bool
    verification_status: str = "Pending (post-hackathon)"
    has_active_access: bool = False
    access_scope: Optional[str] = None


# --- Gemini Structured Fact Extraction Schemas ---

FactCategory = Literal[
    "lab_result",
    "vital",
    "medication",
    "condition",
    "allergy",
    "procedure",
    "observation",
    "imaging_finding",
]


class ExtractedFactSchema(BaseModel):
    category: FactCategory = "observation"
    metric_name: str = Field(min_length=1, max_length=255)
    value_text: str = Field(min_length=1, max_length=255)
    numeric_value: Optional[float] = None
    unit: Optional[str] = None
    # Strictly NULL unless explicitly printed in the source document
    reference_range_text: Optional[str] = None
    observed_date: Optional[str] = None
    source_page: int = Field(ge=1)
    source_quote: str = Field(min_length=2)
    confidence_note: Optional[str] = None

    @field_validator("reference_range_text", "unit", "observed_date", "confidence_note", mode="before")
    @classmethod
    def _clean_empty(cls, v: Any):
        if isinstance(v, str) and not v.strip():
            return None
        if isinstance(v, str) and v.strip().lower() in {"n/a", "none", "null", "unknown", "not specified"}:
            return None
        return v


DocumentClassification = Literal[
    "lab_report",
    "prescription",
    "discharge_summary",
    "consultation_note",
    "imaging_report",
    "medical_history",
    "other_medical",
    "non_medical",
    "uncertain",
]

ClassificationStatus = Literal["medical", "non_medical", "uncertain"]


class DocumentExtractionPayload(BaseModel):
    summary: str
    document_classification: DocumentClassification = "uncertain"
    classification_status: ClassificationStatus = "uncertain"
    classification_reason: str = Field(default="Insufficient document evidence to confirm classification.")
    detected_category: Optional[Literal["lab_report", "prescription", "discharge_summary", "imaging", "consultation", "other"]] = None
    report_date_detected: Optional[str] = None
    facts: List[ExtractedFactSchema] = Field(default_factory=list)


class ConfirmClassificationRequest(BaseModel):
    confirmed_as_medical: bool
    category: Optional[str] = None


class CitationItem(BaseModel):
    page: int = 1
    quote: str = ""
    label: Optional[str] = None


class GroundedQAResponse(BaseModel):
    answer: str
    citations: List[CitationItem] = Field(default_factory=list)


# --- Document / Fact / Conflict / Timeline Outputs ---

class ExtractedPageOut(BaseModel):
    page_number: int
    text: str
    char_count: int
    extraction_method: str


class DocumentOut(BaseModel):
    id: str
    patient_id: str
    patient_name: Optional[str] = None
    uploaded_by_user_id: str
    uploaded_by_name: Optional[str] = None
    uploaded_by_role: str
    title: str
    category: str
    report_date: Optional[str] = None
    original_filename: str
    mime_type: str
    file_size_bytes: int
    page_count: int
    sha256_hash: str
    processing_status: str
    processing_engine: str
    processing_error: Optional[str] = None
    summary_text: Optional[str] = None
    document_classification: Optional[str] = None
    classification_status: Optional[str] = None
    classification_reason: Optional[str] = None
    user_confirmed_medical: Optional[bool] = None
    duplicate_of_document_id: Optional[str] = None
    duplicate_status: Optional[str] = None
    duplicate_score: Optional[float] = None
    facility_name: Optional[str] = None
    batch_id: Optional[str] = None
    facts_count: int = 0
    uploaded_at: datetime
    extracted_pages: Optional[List[ExtractedPageOut]] = None


class MedicalFactOut(BaseModel):
    id: str
    document_id: str
    document_title: Optional[str] = None
    original_filename: Optional[str] = None
    patient_id: str
    category: str
    metric_name: str
    normalized_key: str
    value_text: str
    numeric_value: Optional[float] = None
    unit: Optional[str] = None
    reference_range_text: Optional[str] = None
    observed_date: Optional[str] = None
    source_page: int
    source_quote: str
    quote_verified: bool
    evidence_label: Optional[str] = None
    review_status: Optional[str] = None
    reviewed_by_user_id: Optional[str] = None
    reviewed_at: Optional[datetime] = None
    reviewer_note: Optional[str] = None
    confidence_note: Optional[str] = None
    created_at: datetime


class ConflictOut(BaseModel):
    id: str
    patient_id: str
    patient_name: Optional[str] = None
    normalized_key: str
    metric_name: str
    conflict_type: str
    description: str
    severity: str
    review_status: str
    reviewer_user_id: Optional[str] = None
    reviewer_name: Optional[str] = None
    reviewer_note: Optional[str] = None
    detected_at: datetime
    reviewed_at: Optional[datetime] = None
    fact_a: MedicalFactOut
    fact_b: MedicalFactOut


class ConflictReviewRequest(BaseModel):
    review_status: Literal["acknowledged", "resolved_by_clinician", "dismissed"]
    reviewer_note: Optional[str] = None


class TimelineEventOut(BaseModel):
    id: str
    date: str
    event_type: Literal["document", "fact", "conflict", "appointment", "journal"]
    title: str
    subtitle: Optional[str] = None
    category: Optional[str] = None
    document_id: Optional[str] = None
    document_title: Optional[str] = None
    source_page: Optional[int] = None
    source_quote: Optional[str] = None
    uploaded_by_role: Optional[str] = None
    uploaded_by_name: Optional[str] = None
    severity: Optional[str] = None
    status: Optional[str] = None
    value_text: Optional[str] = None
    unit: Optional[str] = None
    reference_range_text: Optional[str] = None


# --- Sharing & Appointments ---

class ConsentGrantRequest(BaseModel):
    doctor_id: str
    access_scope: Literal["all_reports", "selected_reports"] = "selected_reports"
    document_ids: List[str] = Field(default_factory=list)
    expires_at: Optional[datetime] = None
    permissions: Optional[dict] = None
    notes: Optional[str] = None


class ConsentGrantOut(BaseModel):
    id: str
    patient_id: str
    patient_name: Optional[str] = None
    patient_email: Optional[str] = None
    doctor_id: str
    doctor_name: Optional[str] = None
    doctor_specialization: Optional[str] = None
    doctor_location: Optional[str] = None
    access_scope: str
    status: str
    granted_by_patient_at: datetime
    revoked_at: Optional[datetime] = None
    expires_at: Optional[datetime] = None
    permissions: Optional[dict] = None
    notes: Optional[str] = None
    shared_document_ids: List[str] = Field(default_factory=list)


class AppointmentCreateRequest(BaseModel):
    doctor_id: str
    requested_date: str
    time_slot: str
    reason: str = Field(min_length=2)


class AppointmentUpdateRequest(BaseModel):
    status: Literal["accepted", "declined", "completed", "cancelled"]
    doctor_notes: Optional[str] = None


class AppointmentOut(BaseModel):
    id: str
    patient_id: str
    patient_name: Optional[str] = None
    patient_email: Optional[str] = None
    doctor_id: str
    doctor_name: Optional[str] = None
    doctor_specialization: Optional[str] = None
    doctor_location: Optional[str] = None
    requested_date: str
    time_slot: str
    reason: str
    status: str
    doctor_notes: Optional[str] = None
    created_at: datetime
    updated_at: datetime


# --- Q&A ---

class AskQuestionRequest(BaseModel):
    question: str = Field(min_length=2, max_length=1000)


class DocumentQAOut(BaseModel):
    id: str
    document_id: str
    question: str
    answer: str
    citations: List[CitationItem] = Field(default_factory=list)
    engine_used: str
    created_at: datetime


# --- Cross-Document Clinical History Chat ---

class HistoryChatRequest(BaseModel):
    question: str = Field(min_length=2, max_length=1200)
    patient_id: Optional[str] = None  # Required for doctors


class HistoryChatCitation(BaseModel):
    document_id: Optional[str] = None
    document_title: str
    page: int
    quote: str
    label: Optional[str] = None


class HistoryChatResponse(BaseModel):
    answer: str
    citations: List[HistoryChatCitation] = Field(default_factory=list)
    engine_used: str
    sources_consulted: int
    disclaimer: str
