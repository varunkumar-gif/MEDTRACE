# MEDTRACE

### AI-Powered Medical Record Management Platform

MEDTRACE is a medical record management platform designed to help patients and doctors store, organize, understand and access medical reports in one place.

It uses OCR and Google Gemini AI to extract important information from medical documents, explain reports in simple language and organize patient medical history chronologically.

## Key Features

### Intelligent Medical Records
- Medical report extraction and explanation.
- Report difference highlighting.
- Laboratory result trend analysis.
- Medical evidence confidence labels.
- Duplicate report detection.
- Multilingual report explanations.

### Patient Portal
- Single and multiple medical report uploads.
- Personal health journal.
- Consultation question generator.
- Temporary medical record sharing.
- Prescription schedule and reminders.
- Personal medical event calendar.

### Doctor Portal
- Medical record uploads and management.
- Five-minute consultation mode.
- Doctor handover summaries.
- Custom medical timeline filters.
- Medical record verification workspace.
- Medical history version tracking.

## Technology Stack

**Frontend**
- React
- TypeScript
- Vite
- Tailwind CSS

**Backend**
- Python
- FastAPI
- SQLAlchemy
- Pydantic

**Database**
- Supabase PostgreSQL

**AI and Document Processing**
- Google Gemini API
- PyMuPDF
- Tesseract OCR

## Local Development Setup

### 1. Clone the repository

```bash
git clone YOUR_GITHUB_REPOSITORY_URL
cd MEDTRACE
```

### 2. Start the backend

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\activate
pip install -r requirements.txt
```

Configure the required environment variables using the project's environment template.

Start FastAPI:

```powershell
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

### 3. Start the frontend

Open another terminal:

```powershell
cd frontend
npm install
npm run dev -- --host 127.0.0.1
```

Open the local frontend URL displayed by Vite.

## Security

- API keys and database credentials must remain in backend environment variables.
- Never commit `.env` files or private credentials.
- Patient medical records must be accessed through appropriate authorization and consent controls.

## Important Note

MEDTRACE supports medical information management and understanding. It does not replace professional medical advice, diagnosis or treatment.

