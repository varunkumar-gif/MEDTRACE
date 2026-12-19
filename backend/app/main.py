from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from sqlalchemy import text
from .config import settings
from .database import Base, SessionLocal, engine
from .routers import admin, appointments, auth, chat, doctors, documents, facts, features, patients, sharing
from .seed import seed_database_if_empty


def _ensure_additive_columns() -> None:
    """Safely adds v2 document classification columns on existing PostgreSQL or SQLite DBs."""
    cols = [
        ("documents", "document_classification", "VARCHAR(64)"),
        ("documents", "classification_status", "VARCHAR(32)"),
        ("documents", "classification_reason", "TEXT"),
        ("documents", "user_confirmed_medical", "BOOLEAN"),
        ("documents", "duplicate_of_document_id", "VARCHAR(64)"),
        ("documents", "duplicate_status", "VARCHAR(32)"),
        ("documents", "duplicate_score", "DOUBLE PRECISION"),
        ("documents", "facility_name", "VARCHAR(255)"),
        ("documents", "batch_id", "VARCHAR(64)"),
        ("medical_facts", "evidence_label", "VARCHAR(48)"),
        ("medical_facts", "review_status", "VARCHAR(32)"),
        ("medical_facts", "reviewed_by_user_id", "VARCHAR(64)"),
        ("medical_facts", "reviewed_at", "TIMESTAMPTZ"),
        ("medical_facts", "reviewer_note", "TEXT"),
        ("doctor_patient_access", "expires_at", "TIMESTAMPTZ"),
        ("doctor_patient_access", "permissions_json", "TEXT"),
    ]
    is_pg = "postgres" in settings.resolved_database_url
    with engine.begin() as conn:
        if is_pg:
            for tbl, name, col_type in cols:
                conn.execute(text(f"ALTER TABLE {tbl} ADD COLUMN IF NOT EXISTS {name} {col_type}"))
        else:
            cache = {}
            for tbl, name, col_type in cols:
                if tbl not in cache:
                    cache[tbl] = {r[1] for r in conn.execute(text(f"PRAGMA table_info({tbl})")).fetchall()}
                if name not in cache[tbl]:
                    sq_type = col_type.replace("TIMESTAMPTZ", "DATETIME").replace("DOUBLE PRECISION", "REAL")
                    conn.execute(text(f"ALTER TABLE {tbl} ADD COLUMN {name} {sq_type}"))


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    _ensure_additive_columns()
    if settings.seed_demo_data:
        db = SessionLocal()
        try:
            seed_database_if_empty(db)
        finally:
            db.close()
    yield


app = FastAPI(
    title="MEDTRACE API",
    description="Evidence-Linked Clinical Memory System — REST API",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/v1/health")
def health():
    return {
        "status": "ok",
        "database_backend": settings.database_backend_label,
        "storage_backend": (settings.storage_backend or "local").strip().lower(),
        "supabase_storage_configured": settings.supabase_storage_configured,
        "gemini_configured": settings.gemini_configured,
        "gemini_primary_configured": settings.gemini_primary_configured,
        "gemini_secondary_configured": settings.gemini_secondary_configured,
        "gemini_failover_enabled": settings.gemini_api_failover_enabled,
        "gemini_keys_independent": settings.gemini_keys_independent,
        "gemini_model": settings.resolved_primary_model,
        "gemini_secondary_model": settings.resolved_secondary_model,
        "demo_mode_notice": "Synthetic patient data included for hackathon demonstration.",
    }


app.include_router(auth.router, prefix="/api/v1")
app.include_router(patients.router, prefix="/api/v1")
app.include_router(doctors.router, prefix="/api/v1")
app.include_router(documents.router, prefix="/api/v1")
app.include_router(facts.router, prefix="/api/v1")
app.include_router(sharing.router, prefix="/api/v1")
app.include_router(appointments.router, prefix="/api/v1")
app.include_router(admin.router, prefix="/api/v1")
app.include_router(chat.router, prefix="/api/v1")
app.include_router(features.router, prefix="/api/v1")
