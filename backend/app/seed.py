import hashlib
import shutil
from pathlib import Path
from typing import List

from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas
from sqlalchemy.orm import Session

from .config import BACKEND_DIR, settings
from .models import (
    Appointment,
    DoctorPatientAccess,
    DoctorProfile,
    Document,
    PatientProfile,
    User,
)
from .routers.documents import _run_document_pipeline
from .security import hash_password
from .services.storage_service import save_bytes_to_storage


def _write_synthetic_pdf(dest: Path, pages: List[List[str]]) -> None:
    """Creates a clean multi-page synthetic medical report PDF with selectable text."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    c = canvas.Canvas(str(dest), pagesize=letter)
    width, height = letter
    for page_idx, lines in enumerate(pages, start=1):
        c.setFont("Helvetica-Bold", 13)
        c.drawString(52, height - 56, "MEDTRACE SYNTHETIC DEMO CLINICAL REPORT")
        c.setFont("Helvetica", 9)
        c.drawString(52, height - 72, f"FOR HACKATHON DEMONSTRATION ONLY  |  Page {page_idx} of {len(pages)}")
        c.line(52, height - 80, width - 52, height - 80)

        y = height - 108
        for line in lines:
            if line.startswith("##"):
                c.setFont("Helvetica-Bold", 11)
                c.drawString(52, y, line.replace("##", "").strip())
                y -= 20
            elif line == "":
                y -= 10
            else:
                c.setFont("Helvetica", 10)
                c.drawString(56, y, line)
                y -= 16
        c.showPage()
    c.save()


def ensure_sample_reports() -> Path:
    sample_dir = BACKEND_DIR / "sample_reports"
    sample_dir.mkdir(parents=True, exist_ok=True)

    _write_synthetic_pdf(
        sample_dir / "Aarav_Metabolic_Panel_2026-06-15.pdf",
        [
            [
                "## Patient & Encounter Summary",
                "Patient Name: Aarav Patel (SYNTHETIC)",
                "Date of Birth: 1988-04-19 | Sex: Male | Blood Group: O+",
                "Report Date: 2026-06-15",
                "Facility: Horizon Diagnostics Lab, Bengaluru",
                "",
                "## Clinical History & Allergies",
                "Allergy: Penicillin (mild skin rash reported in 2021)",
                "Presenting Note: Routine metabolic screening and glycemic monitoring.",
            ],
            [
                "## Laboratory Results (Fasting Specimen)",
                "HbA1c: 6.4 % (Reference Range: 4.0 - 5.6 %)",
                "Fasting Glucose: 126 mg/dL (Reference Range: 70 - 99 mg/dL)",
                "Total Cholesterol: 212 mg/dL (Reference Range: < 200 mg/dL)",
                "LDL Cholesterol: 138 mg/dL (Reference Range: < 100 mg/dL)",
                "HDL Cholesterol: 44 mg/dL (Reference Range: > 40 mg/dL)",
                "Serum Creatinine: 0.92 mg/dL (Reference Range: 0.70 - 1.30 mg/dL)",
                "TSH: 2.35 mIU/L (Reference Range: 0.40 - 4.00 mIU/L)",
                "",
                "## Current Medications Documented",
                "Metformin 500 mg twice daily with meals",
                "Atorvastatin 10 mg once daily at bedtime",
            ],
        ],
    )

    _write_synthetic_pdf(
        sample_dir / "Cardiology_Followup_Note_2026-09-20.pdf",
        [
            [
                "## Cardiology Outpatient Note",
                "Patient Name: Aarav Patel (SYNTHETIC)",
                "Report Date: 2026-09-20",
                "Clinician: Dr. Meera Nair, Cardiology",
                "",
                "## Vitals & Measurements",
                "Blood Pressure: 132/84 mmHg",
                "Heart Rate: 76 bpm",
                "",
                "## Repeat Laboratory Findings",
                "HbA1c: 7.4 % (Reference Range: 4.0 - 5.6 %)",
                "LDL Cholesterol: 102 mg/dL (Reference Range: < 100 mg/dL)",
                "Fasting Glucose: 148 mg/dL (Reference Range: 70 - 99 mg/dL)",
            ],
            [
                "## Medication Reconciliation Note",
                "Metformin 1000 mg twice daily PO",
                "Atorvastatin 10 mg once daily at bedtime",
                "Allergy: No known drug allergies reported on intake checklist",
                "",
                "Note: Discrepancy in Metformin dose and allergy checklist flagged for review.",
            ],
        ],
    )

    _write_synthetic_pdf(
        sample_dir / "Annual_Lipid_Check_Sample_Upload.pdf",
        [
            [
                "## Sample Uploadable Lipid & Thyroid Report",
                "Patient Name: Synthetic Test Record",
                "Report Date: 2026-11-10",
                "Facility: Metro Care Labs, Mumbai",
                "",
                "## Chemistry Results",
                "HbA1c: 6.1 % (Reference Range: 4.0 - 5.6 %)",
                "Total Cholesterol: 194 mg/dL (Reference Range: < 200 mg/dL)",
                "LDL Cholesterol: 112 mg/dL (Reference Range: < 100 mg/dL)",
                "HDL Cholesterol: 49 mg/dL (Reference Range: > 40 mg/dL)",
                "Triglycerides: 142 mg/dL (Reference Range: < 150 mg/dL)",
                "Vitamin D: 24.5 ng/mL (Reference Range: 30 - 100 ng/mL)",
                "Blood Pressure: 124/80 mmHg",
                "",
                "## Medication List",
                "Metformin 500 mg twice daily",
            ]
        ],
    )
    return sample_dir


def _register_seeded_document(
    db: Session,
    src_path: Path,
    patient_id: str,
    uploader: User,
    title: str,
    category: str,
    report_date: str,
) -> Document:
    content = src_path.read_bytes()
    sha256_hash = hashlib.sha256(content).hexdigest()
    stored_filename = f"seed_{src_path.name}"
    save_bytes_to_storage(content, stored_filename, "application/pdf", upsert=True)

    doc = Document(
        patient_id=patient_id,
        uploaded_by_user_id=uploader.id,
        uploaded_by_role=uploader.role,
        title=title,
        category=category,
        report_date=report_date,
        original_filename=src_path.name,
        stored_filename=stored_filename,
        mime_type="application/pdf",
        file_size_bytes=len(content),
        sha256_hash=sha256_hash,
        processing_status="pending",
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)
    return _run_document_pipeline(db, doc)


def seed_database_if_empty(db: Session) -> None:
    sample_dir = ensure_sample_reports()

    if db.query(User).count() > 0:
        return

    demo_pw = hash_password("Password123!")

    # Admin
    admin = User(
        email="admin@medtrace.demo",
        password_hash=demo_pw,
        full_name="MEDTRACE Admin",
        role="admin",
        is_active=True,
    )

    # Synthetic Patients
    patient1 = User(
        email="patient@medtrace.demo",
        password_hash=demo_pw,
        full_name="Aarav Patel",
        role="patient",
        is_active=True,
    )
    patient2 = User(
        email="kavya@medtrace.demo",
        password_hash=demo_pw,
        full_name="Kavya Reddy",
        role="patient",
        is_active=True,
    )

    # Synthetic Doctors (honestly marked pending verification)
    doctor1 = User(
        email="doctor@medtrace.demo",
        password_hash=demo_pw,
        full_name="Dr. Meera Nair",
        role="doctor",
        is_active=True,
    )
    doctor2 = User(
        email="dr.arjun@medtrace.demo",
        password_hash=demo_pw,
        full_name="Dr. Arjun Rao",
        role="doctor",
        is_active=True,
    )
    doctor3 = User(
        email="dr.priya@medtrace.demo",
        password_hash=demo_pw,
        full_name="Dr. Priya Menon",
        role="doctor",
        is_active=True,
    )

    db.add_all([admin, patient1, patient2, doctor1, doctor2, doctor3])
    db.flush()

    db.add_all(
        [
            PatientProfile(
                user_id=patient1.id,
                date_of_birth="1988-04-19",
                sex="Male",
                blood_group="O+",
                phone="+91-90000-11111",
                location="Bengaluru",
                emergency_contact="Riya Patel (+91-90000-22222)",
                allergies_note="Penicillin reported in June 2026 lab intake (verify conflicting note in Sep 2026 record)",
            ),
            PatientProfile(
                user_id=patient2.id,
                date_of_birth="1994-11-02",
                sex="Female",
                blood_group="A+",
                location="Hyderabad",
            ),
            DoctorProfile(
                user_id=doctor1.id,
                specialization="Cardiology",
                location="Bengaluru",
                clinic_name="Indiranagar Heart & Vascular Center",
                license_reference="DEMO-KMC-4021",
                bio="Focuses on preventive cardiology, lipid management, and structured longitudinal chart reviews.",
                consultation_fee_label="₹1,200",
                years_experience=12,
                accepts_new_patients=True,
                verification_status="Pending (post-hackathon)",
            ),
            DoctorProfile(
                user_id=doctor2.id,
                specialization="Endocrinology",
                location="Mumbai",
                clinic_name="Bandra Metabolic Clinic",
                license_reference="DEMO-MMC-7812",
                bio="Supports evidence-linked glycemic tracking, thyroid reviews, and long-term care coordination.",
                consultation_fee_label="₹1,000",
                years_experience=9,
                accepts_new_patients=True,
                verification_status="Pending (post-hackathon)",
            ),
            DoctorProfile(
                user_id=doctor3.id,
                specialization="Internal Medicine",
                location="Bengaluru",
                clinic_name="Koramangala Medical Associates",
                license_reference="DEMO-KMC-5539",
                bio="General physician coordinating multi-specialty medical timelines and medication reconciliation.",
                consultation_fee_label="₹800",
                years_experience=7,
                accepts_new_patients=True,
                verification_status="Pending (post-hackathon)",
            ),
        ]
    )

    # Grant Dr. Meera Nair full active access to Aarav Patel so doctor workflows work out-of-the-box,
    # while leaving Dr. Arjun Rao & Dr. Priya Menon WITHOUT access to prove consent enforcement!
    db.add(
        DoctorPatientAccess(
            patient_id=patient1.id,
            doctor_id=doctor1.id,
            access_scope="all_reports",
            status="active",
            notes="Seeded demo consent so Cardiology consultation can review all reports.",
        )
    )

    db.add(
        Appointment(
            patient_id=patient1.id,
            doctor_id=doctor1.id,
            requested_date="2026-12-22",
            time_slot="10:30 AM",
            reason="Review HbA1c increase and Metformin dosage discrepancy between June and September notes.",
            status="requested",
        )
    )
    db.commit()

    # Seed two real PDF medical reports processed through PyMuPDF (+ Gemini if configured)
    # Report 1 uploaded by Patient; Report 2 uploaded by Doctor (proves dual uploader provenance & conflict detection!)
    _register_seeded_document(
        db=db,
        src_path=sample_dir / "Aarav_Metabolic_Panel_2026-06-15.pdf",
        patient_id=patient1.id,
        uploader=patient1,
        title="Comprehensive Metabolic & Lipid Panel (Jun 2026)",
        category="lab_report",
        report_date="2026-06-15",
    )
    _register_seeded_document(
        db=db,
        src_path=sample_dir / "Cardiology_Followup_Note_2026-09-20.pdf",
        patient_id=patient1.id,
        uploader=doctor1,
        title="Cardiology Follow-up & Reconciliation Note (Sep 2026)",
        category="consultation",
        report_date="2026-09-20",
    )
