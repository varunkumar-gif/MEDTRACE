-- MEDTRACE: Evidence-Linked Clinical Memory System
-- PostgreSQL / Supabase Relational Schema Migration (v1)
-- Run in Supabase SQL Editor or via psql against your DATABASE_URL.

CREATE TABLE IF NOT EXISTS users (
    id VARCHAR(64) PRIMARY KEY,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    full_name VARCHAR(255) NOT NULL,
    role VARCHAR(20) NOT NULL CHECK (role IN ('patient', 'doctor', 'admin')),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);

CREATE TABLE IF NOT EXISTS patient_profiles (
    user_id VARCHAR(64) PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    date_of_birth VARCHAR(32),
    sex VARCHAR(32),
    blood_group VARCHAR(16),
    phone VARCHAR(64),
    location VARCHAR(255),
    emergency_contact VARCHAR(255),
    allergies_note TEXT
);

CREATE TABLE IF NOT EXISTS doctor_profiles (
    user_id VARCHAR(64) PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    specialization VARCHAR(255) NOT NULL,
    location VARCHAR(255) NOT NULL,
    clinic_name VARCHAR(255),
    license_reference VARCHAR(128),
    bio TEXT,
    consultation_fee_label VARCHAR(64),
    years_experience INTEGER,
    accepts_new_patients BOOLEAN NOT NULL DEFAULT TRUE,
    -- Verification is explicitly postponed until after the hackathon
    verification_status VARCHAR(64) NOT NULL DEFAULT 'Pending (post-hackathon)'
);

CREATE INDEX IF NOT EXISTS idx_doctor_spec ON doctor_profiles(specialization);
CREATE INDEX IF NOT EXISTS idx_doctor_loc ON doctor_profiles(location);

CREATE TABLE IF NOT EXISTS documents (
    id VARCHAR(64) PRIMARY KEY,
    patient_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    uploaded_by_user_id VARCHAR(64) NOT NULL REFERENCES users(id),
    uploaded_by_role VARCHAR(20) NOT NULL CHECK (uploaded_by_role IN ('patient', 'doctor', 'admin')),
    title VARCHAR(255) NOT NULL,
    category VARCHAR(64) NOT NULL DEFAULT 'lab_report',
    report_date VARCHAR(32),
    original_filename VARCHAR(255) NOT NULL,
    stored_filename VARCHAR(255) NOT NULL UNIQUE,
    mime_type VARCHAR(128) NOT NULL,
    file_size_bytes INTEGER NOT NULL,
    page_count INTEGER NOT NULL DEFAULT 1,
    sha256_hash VARCHAR(64) NOT NULL,
    extracted_pages_json TEXT,
    processing_status VARCHAR(32) NOT NULL DEFAULT 'pending'
        CHECK (processing_status IN ('pending', 'processing', 'processed', 'failed')),
    processing_engine VARCHAR(64) NOT NULL DEFAULT 'none',
    processing_error TEXT,
    summary_text TEXT,
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_documents_patient ON documents(patient_id);
CREATE INDEX IF NOT EXISTS idx_documents_uploader ON documents(uploaded_by_user_id);

CREATE TABLE IF NOT EXISTS medical_facts (
    id VARCHAR(64) PRIMARY KEY,
    document_id VARCHAR(64) NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    patient_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category VARCHAR(64) NOT NULL,
    metric_name VARCHAR(255) NOT NULL,
    normalized_key VARCHAR(255) NOT NULL,
    value_text VARCHAR(255) NOT NULL,
    numeric_value DOUBLE PRECISION,
    unit VARCHAR(64),
    -- Strictly NULL unless explicitly printed in the source document
    reference_range_text VARCHAR(255),
    observed_date VARCHAR(32),
    source_page INTEGER NOT NULL DEFAULT 1,
    source_quote TEXT NOT NULL,
    quote_verified BOOLEAN NOT NULL DEFAULT FALSE,
    confidence_note VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_facts_document ON medical_facts(document_id);
CREATE INDEX IF NOT EXISTS idx_facts_patient_key ON medical_facts(patient_id, normalized_key);

CREATE TABLE IF NOT EXISTS conflicts (
    id VARCHAR(64) PRIMARY KEY,
    patient_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    normalized_key VARCHAR(255) NOT NULL,
    metric_name VARCHAR(255) NOT NULL,
    conflict_type VARCHAR(64) NOT NULL,
    description TEXT NOT NULL,
    fact_a_id VARCHAR(64) NOT NULL REFERENCES medical_facts(id) ON DELETE CASCADE,
    fact_b_id VARCHAR(64) NOT NULL REFERENCES medical_facts(id) ON DELETE CASCADE,
    severity VARCHAR(20) NOT NULL DEFAULT 'medium' CHECK (severity IN ('high', 'medium', 'low')),
    review_status VARCHAR(32) NOT NULL DEFAULT 'pending_review'
        CHECK (review_status IN ('pending_review', 'acknowledged', 'resolved_by_clinician', 'dismissed')),
    reviewer_user_id VARCHAR(64) REFERENCES users(id),
    reviewer_note TEXT,
    detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    reviewed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_conflicts_patient ON conflicts(patient_id);

CREATE TABLE IF NOT EXISTS doctor_patient_access (
    id VARCHAR(64) PRIMARY KEY,
    patient_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    doctor_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    access_scope VARCHAR(32) NOT NULL DEFAULT 'selected_reports'
        CHECK (access_scope IN ('all_reports', 'selected_reports')),
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
    granted_by_patient_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    revoked_at TIMESTAMPTZ,
    notes TEXT
);

CREATE INDEX IF NOT EXISTS idx_access_pair ON doctor_patient_access(patient_id, doctor_id, status);

CREATE TABLE IF NOT EXISTS shared_documents (
    id VARCHAR(64) PRIMARY KEY,
    access_id VARCHAR(64) REFERENCES doctor_patient_access(id) ON DELETE CASCADE,
    patient_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    doctor_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    document_id VARCHAR(64) NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
    shared_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    revoked_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_shared_docs_lookup ON shared_documents(doctor_id, document_id, status);

CREATE TABLE IF NOT EXISTS appointments (
    id VARCHAR(64) PRIMARY KEY,
    patient_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    doctor_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    requested_date VARCHAR(32) NOT NULL,
    time_slot VARCHAR(32) NOT NULL,
    reason TEXT NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'requested'
        CHECK (status IN ('requested', 'accepted', 'declined', 'completed', 'cancelled')),
    doctor_notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS document_qa_logs (
    id VARCHAR(64) PRIMARY KEY,
    document_id VARCHAR(64) NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    user_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    question TEXT NOT NULL,
    answer TEXT NOT NULL,
    citations_json TEXT,
    engine_used VARCHAR(64) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id VARCHAR(64) PRIMARY KEY,
    actor_user_id VARCHAR(64) REFERENCES users(id),
    action VARCHAR(128) NOT NULL,
    resource_type VARCHAR(64) NOT NULL,
    resource_id VARCHAR(64),
    patient_id VARCHAR(64),
    metadata_json TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
