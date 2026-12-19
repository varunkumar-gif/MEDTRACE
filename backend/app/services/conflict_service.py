import re
from typing import Dict, List, Optional, Tuple
from sqlalchemy.orm import Session
from ..models import Conflict, MedicalFact


def normalize_metric_key(metric_name: str, category: str = "") -> str:
    raw = (metric_name or "").lower().strip()
    aliases = {
        "hemoglobin a1c": "hba1c",
        "hba1c": "hba1c",
        "a1c": "hba1c",
        "glycated hemoglobin": "hba1c",
        "ldl cholesterol": "ldl_cholesterol",
        "ldl": "ldl_cholesterol",
        "hdl cholesterol": "hdl_cholesterol",
        "hdl": "hdl_cholesterol",
        "total cholesterol": "total_cholesterol",
        "fasting blood glucose": "fasting_glucose",
        "fasting glucose": "fasting_glucose",
        "blood glucose (fasting)": "fasting_glucose",
        "blood pressure": "blood_pressure",
        "bp": "blood_pressure",
        "tsh": "tsh",
        "thyroid stimulating hormone": "tsh",
        "creatinine": "serum_creatinine",
        "serum creatinine": "serum_creatinine",
        "metformin": "med_metformin",
        "metformin hcl": "med_metformin",
        "atorvastatin": "med_atorvastatin",
        "lisinopril": "med_lisinopril",
        "levothyroxine": "med_levothyroxine",
        "penicillin": "allergy_penicillin",
        "aspirin": "med_aspirin",
        "amlodipine": "med_amlodipine",
    }
    for phrase, key in aliases.items():
        if raw == phrase or phrase in raw:
            if category == "allergy" and not key.startswith("allergy_"):
                return f"allergy_{re.sub(r'[^a-z0-9]+', '_', raw).strip('_')}"
            return key
    slug = re.sub(r"[^a-z0-9]+", "_", raw).strip("_")
    return slug or "unknown_metric"


def _extract_dose_signature(text: str) -> Optional[str]:
    m = re.search(r"(\d+(?:\.\d+)?)\s*(mg|mcg|g|ml|iu|units?)", (text or "").lower())
    if m:
        return f"{m.group(1)} {m.group(2)}"
    return None


def _compare_pair(a: MedicalFact, b: MedicalFact) -> Optional[Tuple[str, str, str]]:
    """
    Returns (conflict_type, severity, description) if two facts from different documents
    materially disagree. NEVER resolves the conflict automatically.
    """
    if a.document_id == b.document_id:
        return None

    val_a = (a.value_text or "").strip().lower()
    val_b = (b.value_text or "").strip().lower()
    if val_a == val_b and (a.unit or "").lower() == (b.unit or "").lower():
        return None

    # Allergy contradiction (e.g., NKDA vs Penicillin allergy)
    if a.category == "allergy" or b.category == "allergy":
        if ("no known" in val_a or "none" in val_a) != ("no known" in val_b or "none" in val_b):
            return (
                "allergy_mismatch",
                "high",
                f"Conflicting allergy documentation for '{a.metric_name}': '{a.value_text}' vs '{b.value_text}'. Requires clinician verification.",
            )
        return (
            "status_mismatch",
            "high",
            f"Different allergy status recorded for '{a.metric_name}': '{a.value_text}' vs '{b.value_text}'.",
        )

    # Medication dosage mismatch
    if a.category == "medication" or b.category == "medication":
        dose_a = _extract_dose_signature(f"{a.value_text} {a.unit or ''}")
        dose_b = _extract_dose_signature(f"{b.value_text} {b.unit or ''}")
        if dose_a and dose_b and dose_a != dose_b:
            return (
                "dosage_mismatch",
                "high",
                f"Medication dosage discrepancy for {a.metric_name}: '{a.value_text}' ({dose_a}) vs '{b.value_text}' ({dose_b}). Preserved for clinician review.",
            )
        if val_a != val_b:
            return (
                "status_mismatch",
                "medium",
                f"Different medication instructions recorded for {a.metric_name}: '{a.value_text}' vs '{b.value_text}'.",
            )

    # Numeric lab / vital significant shift (>12% difference OR identical date with different value)
    if a.numeric_value is not None and b.numeric_value is not None:
        unit_a = (a.unit or "").strip().lower()
        unit_b = (b.unit or "").strip().lower()
        if unit_a and unit_b and unit_a != unit_b:
            return (
                "value_discrepancy",
                "medium",
                f"Unit mismatch for {a.metric_name}: {a.value_text} {a.unit or ''} vs {b.value_text} {b.unit or ''}.",
            )
        same_date = bool(a.observed_date and b.observed_date and a.observed_date == b.observed_date)
        denom = max(abs(a.numeric_value), abs(b.numeric_value), 1e-6)
        rel_diff = abs(a.numeric_value - b.numeric_value) / denom
        if same_date and abs(a.numeric_value - b.numeric_value) > 0:
            return (
                "value_discrepancy",
                "high",
                f"Two different values recorded on the same date ({a.observed_date}) for {a.metric_name}: {a.value_text} {a.unit or ''} vs {b.value_text} {b.unit or ''}.",
            )
        if rel_diff >= 0.12:
            pct = round(rel_diff * 100)
            sev = "high" if pct >= 25 else "medium"
            return (
                "value_discrepancy",
                sev,
                f"Notable change/discrepancy ({pct}% difference) in {a.metric_name}: {a.value_text} {a.unit or ''} vs {b.value_text} {b.unit or ''}. Flagged for human review.",
            )

    return None


def detect_conflicts_for_patient(db: Session, patient_id: str) -> List[Conflict]:
    """
    Scans all extracted facts for a patient across distinct documents and creates Conflict
    rows (always `pending_review`) without duplicating existing pairs or overwriting prior reviews.
    """
    facts = (
        db.query(MedicalFact)
        .filter(MedicalFact.patient_id == patient_id)
        .order_by(MedicalFact.observed_date.asc().nullsfirst(), MedicalFact.created_at.asc())
        .all()
    )

    existing_conflicts = db.query(Conflict).filter(Conflict.patient_id == patient_id).all()
    existing_pairs = {
        tuple(sorted([c.fact_a_id, c.fact_b_id])) for c in existing_conflicts
    }

    by_key: Dict[str, List[MedicalFact]] = {}
    for fact in facts:
        by_key.setdefault(fact.normalized_key, []).append(fact)

    newly_created: List[Conflict] = []
    for key, group in by_key.items():
        if len(group) < 2:
            continue
        # Compare newest facts against older facts from different documents
        for i in range(len(group)):
            for j in range(i + 1, len(group)):
                fa, fb = group[i], group[j]
                pair = tuple(sorted([fa.id, fb.id]))
                if pair in existing_pairs:
                    continue
                comparison = _compare_pair(fa, fb)
                if not comparison:
                    continue
                conflict_type, severity, description = comparison
                conflict = Conflict(
                    patient_id=patient_id,
                    normalized_key=key,
                    metric_name=fa.metric_name,
                    conflict_type=conflict_type,
                    description=description,
                    fact_a_id=fa.id,
                    fact_b_id=fb.id,
                    severity=severity,
                    review_status="pending_review",
                )
                db.add(conflict)
                newly_created.append(conflict)
                existing_pairs.add(pair)

    if newly_created:
        db.flush()
    return newly_created
