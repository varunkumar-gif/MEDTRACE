-- MEDTRACE Additive Migration (v2): Document Classification & Non-Medical Detection
-- Safe on existing databases: adds nullable columns only, never drops or resets data.

ALTER TABLE documents ADD COLUMN IF NOT EXISTS document_classification VARCHAR(64);
ALTER TABLE documents ADD COLUMN IF NOT EXISTS classification_status VARCHAR(32);
ALTER TABLE documents ADD COLUMN IF NOT EXISTS classification_reason TEXT;
ALTER TABLE documents ADD COLUMN IF NOT EXISTS user_confirmed_medical BOOLEAN;
