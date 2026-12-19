# MEDTRACE — The Evidence-Linked Clinical Memory System

A full-stack healthcare SaaS hackathon MVP built with **React + Vite + TypeScript + Tailwind CSS + Framer Motion**, **Python FastAPI**, **PostgreSQL (Supabase)**, **PyMuPDF**, **Pydantic**, and the official **Google Gemini Python SDK (`google-genai`)**.

> **Safety Notice:** MEDTRACE provides evidence-linked factual summarization only. It does **not** perform AI diagnosis or recommend treatments. Doctor verification is explicitly postponed until after the hackathon (no fake verification badges). Synthetic patient data is seeded for demonstrations.

---

## Key Features

### Patient Portal
- Chronological dashboard with report stats, lab trends chart, and conflict alerts.
- Drag-and-drop **medical report upload** (PDF, PNG, JPEG, WebP) preserving the original file bytes, SHA-256 digest, and uploader provenance.
- Authenticated inline original PDF/image preview + page-by-page extracted text inspector.
- Plain-language **Gemini explanations** grounded strictly in uploaded evidence.
- **Evidence-only Q&A** with clickable page citations.
- Interactive chronological **Medical History Timeline**.
- **Doctor search** by specialization and location + **Appointment requests**.
- Granular **Consent & Sharing** (full record or selected reports, revoke anytime).

### Doctor Portal
- Doctor registration, login, and profile management (honestly marked `Pending (post-hackathon)`).
- View **authorised patients only** (strictly consent-gated by the backend API).
- **Upload medical reports directly for authorised patients**, permanently attributing the doctor as uploader while linking the record to the patient.
- Inspect original documents, extracted medical facts with verbatim quotes & page references, patient timelines, and clinical history summaries.
- Side-by-side **Conflict Review Queue** for human clinicians (conflicts are never automatically resolved).
- Appointment request queue (Accept / Decline / Complete).

### Admin Portal
- Platform overview with aggregate stats.
- View registered patients, doctors, and admins (enable/disable accounts).
- Manage doctor directory metadata (cannot inspect private clinical documents).

### Premium UI & Custom Stethoscope Cursor
- Deep navy (`#0B1730`), crisp white, medical teal (`#14B8A6`), and subtle cyan accents.
- Minimal **custom SVG stethoscope cursor** using Framer Motion spring physics, hover tilt/focus ring on interactive controls, subtle click ripple, automatic native cursor restoration inside text inputs/textareas/selects, and disabled automatically on touch devices or `prefers-reduced-motion`.

---

## Synthetic Demo Accounts

All seeded accounts share the password: `Password123!`

| Role | Name | Email | Notes |
| --- | --- | --- | --- |
| **Patient** | Aarav Patel | `patient@medtrace.demo` | 2 seeded real PDF reports (1 patient-uploaded, 1 doctor-uploaded) + detected conflicts |
| **Doctor** | Dr. Meera Nair | `doctor@medtrace.demo` | Cardiology (Bengaluru) — **has active consent** for Aarav Patel |
| **Doctor** | Dr. Arjun Rao | `dr.arjun@medtrace.demo` | Endocrinology (Mumbai) — **no consent** (proves 403 gating) |
| **Doctor** | Dr. Priya Menon | `dr.priya@medtrace.demo` | Internal Medicine (Bengaluru) — **no consent** |
| **Admin** | MEDTRACE Admin | `admin@medtrace.demo` | Manages user accounts & doctor profiles |

Sample PDFs for live upload demos are generated automatically in `backend/sample_reports/`.

---

## Exact Commands to Run Locally (Windows PowerShell)

### 1. Configure Environment (Supabase PostgreSQL + Gemini API)

Copy `backend/.env.example` to `backend/.env`:

```powershell
Copy-Item c:\MEDTRACE\backend\.env.example c:\MEDTRACE\backend\.env
```

Edit `c:\MEDTRACE\backend\.env`:
- **PostgreSQL / Supabase:** Paste your `DATABASE_URL` (and run `backend/migrations/001_initial_schema.sql` once in the Supabase SQL Editor).
  - If `DATABASE_URL` is left empty, MEDTRACE automatically falls back to a local SQLite database (`backend/medtrace_local.db`) with the identical relational schema so you can run/test immediately.
- **Gemini API:** Paste your `GEMINI_API_KEY`. Default model is `gemini-3.7-flash` via the official `google-genai` SDK.
  - If `GEMINI_API_KEY` is left empty, the backend transparently uses the deterministic PyMuPDF text parser (`local_pdf_parser`) without fabricating any medical facts or reference ranges.

### 2. Start the FastAPI Backend (Terminal 1)

```powershell
cd c:\MEDTRACE\backend
.\.venv\Scripts\uvicorn.exe app.main:app --reload --host 127.0.0.1 --port 8000
```

- API Health check: `http://127.0.0.1:8000/api/v1/health`
- Interactive OpenAPI Docs: `http://127.0.0.1:8000/docs`

### 3. Start the React + Vite Frontend (Terminal 2)

```powershell
cd c:\MEDTRACE\frontend
npm run dev
```

- Open `http://localhost:5173` (Vite proxies `/api` requests straight to `http://127.0.0.1:8000`).

### 4. Run End-to-End Automated Workflow Tests

```powershell
cd c:\MEDTRACE\backend
.\.venv\Scripts\python.exe test_workflows.py
```

---

## Project Structure

```text
c:\MEDTRACE\
├── backend/
│   ├── app/
│   │   ├── main.py              # FastAPI app, CORS, lifespan seed
│   │   ├── config.py            # Pydantic environment config
│   │   ├── database.py          # SQLAlchemy engine (PostgreSQL / SQLite fallback)
│   │   ├── models.py            # Relational ORM models
│   │   ├── schemas.py           # Pydantic API + Gemini extraction schemas
│   │   ├── security.py          # PBKDF2 hashing, JWT auth, RBAC & consent guards
│   │   ├── serializers.py       # ORM -> API schema mapping
│   │   ├── seed.py              # Synthetic users + generated PDF reports
│   │   ├── services/
│   │   │   ├── pdf_extractor.py # PyMuPDF page-by-page extraction
│   │   │   ├── gemini_service.py# google-genai structured extraction, explain, Q&A, summary
│   │   │   ├── conflict_service.py # Deterministic conflict detection (no auto-resolution)
│   │   │   └── storage_service.py  # Safe original file persistence & SHA-256 hashing
│   │   └── routers/             # REST endpoints (auth, patients, doctors, documents, facts, sharing, appointments, admin)
│   ├── migrations/
│   │   └── 001_initial_schema.sql # Supabase / PostgreSQL DDL migration
│   ├── sample_reports/          # Generated synthetic PDF medical reports
│   ├── test_workflows.py        # End-to-end API & consent workflow test suite
│   ├── requirements.txt
│   └── .env.example
└── frontend/
    ├── src/
    │   ├── components/          # Stethoscope cursor, layout, uploader, viewer, timeline, chart, conflicts
    │   ├── context/AuthContext.tsx
    │   ├── lib/                 # api.ts, types.ts, utils.ts
    │   └── pages/               # Landing, Auth, Patient Portal, Doctor Portal, Admin Portal
    └── package.json
```
