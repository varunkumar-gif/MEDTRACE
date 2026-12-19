export type UserRole = 'patient' | 'doctor' | 'admin';

export interface PatientProfile {
  date_of_birth?: string | null;
  sex?: string | null;
  blood_group?: string | null;
  phone?: string | null;
  location?: string | null;
  emergency_contact?: string | null;
  allergies_note?: string | null;
}

export interface DoctorProfile {
  specialization: string;
  location: string;
  clinic_name?: string | null;
  license_reference?: string | null;
  bio?: string | null;
  consultation_fee_label?: string | null;
  years_experience?: number | null;
  accepts_new_patients: boolean;
  verification_status: string; // Always honest post-hackathon status
}

export interface User {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  created_at: string;
  patient_profile?: PatientProfile | null;
  doctor_profile?: DoctorProfile | null;
}

export interface DoctorDirectoryItem {
  id: string;
  full_name: string;
  email: string;
  specialization: string;
  location: string;
  clinic_name?: string | null;
  license_reference?: string | null;
  bio?: string | null;
  consultation_fee_label?: string | null;
  years_experience?: number | null;
  accepts_new_patients: boolean;
  verification_status: string;
  has_active_access?: boolean;
  access_scope?: 'all_reports' | 'selected_reports' | null;
}

export interface ExtractedPage {
  page_number: number;
  text: string;
  char_count: number;
  extraction_method: string;
}

export interface MedicalDocument {
  id: string;
  patient_id: string;
  patient_name?: string | null;
  uploaded_by_user_id: string;
  uploaded_by_name?: string | null;
  uploaded_by_role: UserRole;
  title: string;
  category: string;
  report_date?: string | null;
  original_filename: string;
  mime_type: string;
  file_size_bytes: number;
  page_count: number;
  sha256_hash: string;
  processing_status: 'pending' | 'processing' | 'processed' | 'failed';
  processing_engine: string;
  processing_error?: string | null;
  summary_text?: string | null;
  document_classification?:
    | 'lab_report'
    | 'prescription'
    | 'discharge_summary'
    | 'consultation_note'
    | 'imaging_report'
    | 'medical_history'
    | 'other_medical'
    | 'non_medical'
    | 'uncertain'
    | string
    | null;
  classification_status?: 'medical' | 'non_medical' | 'uncertain' | string | null;
  classification_reason?: string | null;
  user_confirmed_medical?: boolean | null;
  duplicate_of_document_id?: string | null;
  duplicate_status?: string | null;
  duplicate_score?: number | null;
  facility_name?: string | null;
  batch_id?: string | null;
  facts_count: number;
  conflicts_count?: number;
  is_shared_with_me?: boolean;
  uploaded_at: string;
  extracted_pages?: ExtractedPage[];
}

export interface MedicalFact {
  id: string;
  document_id: string;
  document_title?: string | null;
  original_filename?: string | null;
  patient_id: string;
  category:
    | 'lab_result'
    | 'vital'
    | 'medication'
    | 'condition'
    | 'allergy'
    | 'procedure'
    | 'observation'
    | 'imaging_finding';
  metric_name: string;
  normalized_key: string;
  value_text: string;
  numeric_value?: number | null;
  unit?: string | null;
  reference_range_text?: string | null;
  observed_date?: string | null;
  source_page: number;
  source_quote: string;
  quote_verified?: boolean;
  evidence_label?: string | null;
  review_status?: string | null;
  reviewed_by_user_id?: string | null;
  reviewed_at?: string | null;
  reviewer_note?: string | null;
  confidence_note?: string | null;
  uploaded_by_role?: string | null;
  created_at: string;
}

export interface MedicalConflict {
  id: string;
  patient_id: string;
  patient_name?: string | null;
  normalized_key: string;
  metric_name: string;
  conflict_type:
    | 'value_discrepancy'
    | 'dosage_mismatch'
    | 'allergy_mismatch'
    | 'date_mismatch'
    | 'status_mismatch';
  description: string;
  severity: 'high' | 'medium' | 'low';
  review_status:
    | 'pending_review'
    | 'acknowledged'
    | 'resolved_by_clinician'
    | 'dismissed';
  reviewer_user_id?: string | null;
  reviewer_name?: string | null;
  reviewer_note?: string | null;
  detected_at: string;
  reviewed_at?: string | null;
  fact_a: MedicalFact;
  fact_b: MedicalFact;
}

export interface TimelineEvent {
  id: string;
  date: string;
  event_type: 'document' | 'fact' | 'conflict' | 'appointment' | 'journal';
  title: string;
  subtitle?: string | null;
  category?: string | null;
  document_id?: string | null;
  document_title?: string | null;
  source_page?: number | null;
  source_quote?: string | null;
  uploaded_by_role?: string | null;
  uploaded_by_name?: string | null;
  severity?: string | null;
  status?: string | null;
  value_text?: string | null;
  unit?: string | null;
  reference_range_text?: string | null;
}

export interface ConsentGrant {
  id: string;
  patient_id: string;
  patient_name?: string | null;
  patient_email?: string | null;
  doctor_id: string;
  doctor_name?: string | null;
  doctor_specialization?: string | null;
  doctor_location?: string | null;
  access_scope: 'all_reports' | 'selected_reports';
  status: 'active' | 'revoked';
  granted_by_patient_at: string;
  revoked_at?: string | null;
  expires_at?: string | null;
  permissions?: Record<string, boolean> | null;
  notes?: string | null;
  shared_document_ids: string[];
}

export interface Appointment {
  id: string;
  patient_id: string;
  patient_name?: string | null;
  patient_email?: string | null;
  doctor_id: string;
  doctor_name?: string | null;
  doctor_specialization?: string | null;
  doctor_location?: string | null;
  requested_date: string;
  time_slot: string;
  reason: string;
  status: 'requested' | 'accepted' | 'declined' | 'completed' | 'cancelled';
  doctor_notes?: string | null;
  created_at: string;
  updated_at: string;
}

export interface DocumentQAItem {
  id: string;
  document_id: string;
  question: string;
  answer: string;
  citations: Array<{
    page: number;
    quote: string;
    label?: string;
  }>;
  engine_used: string;
  created_at: string;
}

export interface SystemStatus {
  database_backend: string;
  gemini_configured: boolean;
  gemini_model: string;
  demo_mode_notice: string;
}
