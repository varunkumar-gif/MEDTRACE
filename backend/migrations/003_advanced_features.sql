-- MEDTRACE Additive Migration (v3): Advanced Clinical Features & Batch Upload
-- Safe & reversible on existing PostgreSQL databases: adds nullable columns and new tables only.
-- Never drops or overwrites existing records.

ALTER TABLE documents ADD COLUMN IF NOT EXISTS duplicate_of_document_id VARCHAR(64);
ALTER TABLE documents ADD COLUMN IF NOT EXISTS duplicate_status VARCHAR(32);
ALTER TABLE documents ADD COLUMN IF NOT EXISTS duplicate_score DOUBLE PRECISION;
ALTER TABLE documents ADD COLUMN IF NOT EXISTS facility_name VARCHAR(255);
ALTER TABLE documents ADD COLUMN IF NOT EXISTS batch_id VARCHAR(64);

ALTER TABLE medical_facts ADD COLUMN IF NOT EXISTS evidence_label VARCHAR(48);
ALTER TABLE medical_facts ADD COLUMN IF NOT EXISTS review_status VARCHAR(32);
ALTER TABLE medical_facts ADD COLUMN IF NOT EXISTS reviewed_by_user_id VARCHAR(64);
ALTER TABLE medical_facts ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;
ALTER TABLE medical_facts ADD COLUMN IF NOT EXISTS reviewer_note TEXT;

ALTER TABLE doctor_patient_access ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;
ALTER TABLE doctor_patient_access ADD COLUMN IF NOT EXISTS permissions_json TEXT;

CREATE TABLE IF NOT EXISTS upload_batches (
    id VARCHAR(64) PRIMARY KEY,
    patient_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    uploaded_by_user_id VARCHAR(64) NOT NULL REFERENCES users(id),
    uploaded_by_role VARCHAR(20) NOT NULL,
    total_files INTEGER NOT NULL DEFAULT 0,
    succeeded_count INTEGER NOT NULL DEFAULT 0,
    failed_count INTEGER NOT NULL DEFAULT 0,
    duplicate_count INTEGER NOT NULL DEFAULT 0,
    items_json TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS health_journal_entries (
    id VARCHAR(64) PRIMARY KEY,
    patient_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    entry_date VARCHAR(32) NOT NULL,
    entry_type VARCHAR(32) NOT NULL DEFAULT 'observation',
    title VARCHAR(255) NOT NULL,
    notes TEXT NOT NULL,
    severity VARCHAR(20),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_journal_patient ON health_journal_entries(patient_id);

CREATE TABLE IF NOT EXISTS consultation_questions (
    id VARCHAR(64) PRIMARY KEY,
    patient_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    question_text TEXT NOT NULL,
    source_context VARCHAR(255),
    is_selected BOOLEAN NOT NULL DEFAULT TRUE,
    is_shared BOOLEAN NOT NULL DEFAULT FALSE,
    shared_with_doctor_id VARCHAR(64) REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_questions_patient ON consultation_questions(patient_id);

CREATE TABLE IF NOT EXISTS prescription_reminders (
    id VARCHAR(64) PRIMARY KEY,
    patient_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    document_id VARCHAR(64) REFERENCES documents(id) ON DELETE SET NULL,
    fact_id VARCHAR(64) REFERENCES medical_facts(id) ON DELETE SET NULL,
    medicine_name VARCHAR(255) NOT NULL,
    documented_dosage VARCHAR(255),
    documented_frequency VARCHAR(255),
    documented_timing VARCHAR(255),
    source_page INTEGER,
    confirmed_by_patient BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT FALSE,
    confirmed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_reminders_patient ON prescription_reminders(patient_id);

CREATE TABLE IF NOT EXISTS medical_calendar_events (
    id VARCHAR(64) PRIMARY KEY,
    patient_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    event_type VARCHAR(32) NOT NULL DEFAULT 'follow_up',
    title VARCHAR(255) NOT NULL,
    event_date VARCHAR(32) NOT NULL,
    time_label VARCHAR(32),
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_cal_patient ON medical_calendar_events(patient_id);

CREATE TABLE IF NOT EXISTS handover_summaries (
    id VARCHAR(64) PRIMARY KEY,
    patient_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    doctor_id VARCHAR(64) NOT NULL REFERENCES users(id),
    title VARCHAR(255) NOT NULL,
    summary_json TEXT,
    summary_text TEXT NOT NULL,
    engine_used VARCHAR(128) NOT NULL,
    approval_status VARCHAR(32) NOT NULL DEFAULT 'draft',
    approved_by_user_id VARCHAR(64) REFERENCES users(id),
    approved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_handover_patient ON handover_summaries(patient_id);

CREATE TABLE IF NOT EXISTS record_versions (
    id VARCHAR(64) PRIMARY KEY,
    patient_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    entity_type VARCHAR(48) NOT NULL,
    entity_id VARCHAR(64) NOT NULL,
    previous_value_json TEXT,
    updated_value_json TEXT,
    changed_by_user_id VARCHAR(64) REFERENCES users(id),
    reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_versions_patient ON record_versions(patient_id);
CREATE INDEX IF NOT EXISTS idx_versions_entity ON record_versions(entity_type, entity_id);

CREATE TABLE IF NOT EXISTS share_access_logs (
    id VARCHAR(64) PRIMARY KEY,
    access_id VARCHAR(64) REFERENCES doctor_patient_access(id) ON DELETE SET NULL,
    patient_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    doctor_id VARCHAR(64) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    document_id VARCHAR(64),
    action VARCHAR(64) NOT NULL,
    accessed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_share_log_patient ON share_access_logs(patient_id);
