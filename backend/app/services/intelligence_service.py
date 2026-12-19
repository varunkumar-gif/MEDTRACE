"""Deterministic clinical intelligence helpers supporting Features 1, 2, 3, and 4."""
import json
import re
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from ..models import Document, MedicalFact

# Feature 3: Four explicit evidence verification labels (distinct from medical correctness!)
EVIDENCE_VERIFIED = "Verified Against Source Text"
EVIDENCE_PARTIAL = "Partially Verified"
EVIDENCE_UNCLEAR = "Unclear"
EVIDENCE_MISSING = "Missing Information"


def _norm(s: str) -> str:
    return re.sub(r"\s+", " ", (s or "")).strip().lower()


def _tokenize_doc(text: str) -> set:
    return {
        t for t in re.findall(r"[a-z0-9]{3,}", (text or "").lower())
        if t not in {"the", "and", "for", "with", "that", "this", "from", "are", "was", "has", "page", "medtrace"}
    }


def extract_facility_name(pages: List[Dict[str, Any]]) -> Optional[str]:
    for pg in pages[:2]:
        for ln in (pg.get("text") or "").splitlines():
            m = re.search(r"(?:facility|hospital|clinic|lab(?:oratory)?|center|centre)\s*[:\-]\s*(.+)", ln, re.IGNORECASE)
            if m:
                val = m.group(1).strip()
                if 2 <= len(val) <= 120:
                    return val
    return None


def compute_evidence_label(
    value_text: str,
    source_quote: str,
    source_page: int,
    observed_date: Optional[str],
    pages: List[Dict[str, Any]],
) -> Tuple[str, bool]:
    """
    Returns (evidence_label, quote_verified_exact).
    Never confuses evidence verification with medical correctness!
    """
    q = _norm(source_quote)
    val = _norm(value_text)
    if not val or not q:
        return EVIDENCE_MISSING, False

    page_obj = next((p for p in pages if p.get("page_number") == source_page), None)
    if not page_obj or not (page_obj.get("text") or "").strip():
        # Image/scanned page where text cannot be deterministically matched
        return EVIDENCE_UNCLEAR, False

    page_text = _norm(page_obj.get("text", ""))
    if q in page_text:
        if not observed_date:
            return EVIDENCE_PARTIAL, True
        return EVIDENCE_VERIFIED, True

    # Token overlap fallback for minor punctuation/line-wrap differences
    q_tokens = _tokenize_doc(q)
    if q_tokens:
        p_tokens = _tokenize_doc(page_text)
        overlap = len(q_tokens & p_tokens) / max(len(q_tokens), 1)
        if overlap >= 0.7:
            return EVIDENCE_PARTIAL, True
        if overlap >= 0.4:
            return EVIDENCE_UNCLEAR, False

    return EVIDENCE_UNCLEAR, False


def detect_duplicate_document(
    db: Session,
    patient_id: str,
    sha256_hash: str,
    pages: List[Dict[str, Any]],
    exclude_doc_id: Optional[str] = None,
) -> Tuple[str, Optional[str], float]:
    """
    Feature 4: Duplicate Report Detector.
    Returns (duplicate_status, duplicate_of_document_id, similarity_score).
    - Exact match via SHA-256 hash.
    - Near-duplicate match via content Jaccard token similarity >= 0.78.
    Never deletes original documents!
    """
    q = db.query(Document).filter(Document.patient_id == patient_id)
    if exclude_doc_id:
        q = q.filter(Document.id != exclude_doc_id)
    existing_docs = q.order_by(Document.uploaded_at.asc()).all()

    for ex in existing_docs:
        if ex.sha256_hash == sha256_hash:
            return "exact_duplicate", ex.id, 1.0

    new_text = " ".join(p.get("text") or "" for p in pages)
    new_tokens = _tokenize_doc(new_text)
    if len(new_tokens) < 12:
        return "none", None, 0.0

    best_score = 0.0
    best_id: Optional[str] = None
    for ex in existing_docs:
        if not ex.extracted_pages_json:
            continue
        try:
            ex_pages = json.loads(ex.extracted_pages_json)
            ex_text = " ".join(p.get("text") or "" for p in ex_pages)
        except Exception:
            continue
        ex_tokens = _tokenize_doc(ex_text)
        if len(ex_tokens) < 12:
            continue
        union = len(new_tokens | ex_tokens)
        if union == 0:
            continue
        score = len(new_tokens & ex_tokens) / union
        if score > best_score:
            best_score = score
            best_id = ex.id

    if best_score >= 0.78 and best_id:
        return "near_duplicate", best_id, round(best_score, 3)

    return "none", None, round(best_score, 3)


def compare_document_facts(
    doc_a: Document,
    facts_a: List[MedicalFact],
    doc_b: Document,
    facts_b: List[MedicalFact],
) -> Dict[str, Any]:
    """
    Feature 1: Report Difference Highlighter.
    Compares older/baseline report A vs newer report B side-by-side.
    """
    def _serialize(doc: Document, f: MedicalFact) -> Dict[str, Any]:
        return {
            "fact_id": f.id,
            "document_id": doc.id,
            "document_title": doc.title,
            "report_date": doc.report_date or f.observed_date,
            "metric_name": f.metric_name,
            "normalized_key": f.normalized_key,
            "category": f.category,
            "value_text": f.value_text,
            "unit": f.unit,
            "reference_range_text": f.reference_range_text,
            "source_page": f.source_page,
            "source_quote": f.source_quote,
        }

    map_a: Dict[str, MedicalFact] = {}
    for f in facts_a:
        map_a[f.normalized_key] = f
    map_b: Dict[str, MedicalFact] = {}
    for f in facts_b:
        map_b[f.normalized_key] = f

    newly_added = []
    changed = []
    missing = []
    unchanged = []

    all_keys = sorted(set(map_a.keys()) | set(map_b.keys()))
    for k in all_keys:
        fa = map_a.get(k)
        fb = map_b.get(k)
        if fa and not fb:
            missing.append({"metric_name": fa.metric_name, "old": _serialize(doc_a, fa), "new": None})
        elif fb and not fa:
            newly_added.append({"metric_name": fb.metric_name, "old": None, "new": _serialize(doc_b, fb)})
        elif fa and fb:
            same_val = _norm(fa.value_text) == _norm(fb.value_text)
            same_unit = _norm(fa.unit or "") == _norm(fb.unit or "")
            if same_val and same_unit:
                unchanged.append({"metric_name": fb.metric_name, "old": _serialize(doc_a, fa), "new": _serialize(doc_b, fb)})
            else:
                changed.append({"metric_name": fb.metric_name, "old": _serialize(doc_a, fa), "new": _serialize(doc_b, fb)})

    return {
        "baseline_document": {"id": doc_a.id, "title": doc_a.title, "report_date": doc_a.report_date},
        "target_document": {"id": doc_b.id, "title": doc_b.title, "report_date": doc_b.report_date},
        "counts": {
            "newly_added": len(newly_added),
            "changed": len(changed),
            "missing": len(missing),
            "unchanged": len(unchanged),
        },
        "newly_added": newly_added,
        "changed": changed,
        "missing": missing,
        "unchanged": unchanged,
    }


def build_compatible_trends(facts: List[MedicalFact]) -> List[Dict[str, Any]]:
    """
    Feature 2: Test Result Trend Analyzer.
    Groups compatible numeric lab measurements by (normalized_key, unit) so
    incompatible or missing units are NEVER plotted on the same axis.
    """
    groups: Dict[str, Dict[str, Any]] = {}
    units_per_key: Dict[str, set] = {}

    for f in facts:
        if f.numeric_value is None:
            continue
        unit_clean = (f.unit or "").strip()
        unit_norm = unit_clean.lower() or "unspecified"
        units_per_key.setdefault(f.normalized_key, set()).add(unit_norm)

        gkey = f"{f.normalized_key}::{unit_norm}"
        if gkey not in groups:
            groups[gkey] = {
                "series_key": gkey,
                "normalized_key": f.normalized_key,
                "metric_name": f.metric_name,
                "unit": unit_clean or None,
                "unit_warning": None,
                "reference_range_text": f.reference_range_text,
                "points": [],
            }
        groups[gkey]["points"].append(
            {
                "date": f.observed_date or (f.document.report_date if f.document else None) or f.created_at.strftime("%Y-%m-%d"),
                "value": f.numeric_value,
                "value_text": f.value_text,
                "unit": unit_clean or None,
                "reference_range_text": f.reference_range_text,
                "document_id": f.document_id,
                "document_title": f.document.title if f.document else "Report",
                "source_page": f.source_page,
                "evidence_label": f.evidence_label or (EVIDENCE_VERIFIED if f.quote_verified else EVIDENCE_UNCLEAR),
            }
        )

    out = []
    for g in groups.values():
        g["points"].sort(key=lambda x: x["date"])
        all_units = units_per_key.get(g["normalized_key"], set())
        if g["unit"] is None:
            g["unit_warning"] = "Measurement unit is missing in source report(s); compare cautiously."
        elif len(all_units) > 1:
            g["unit_warning"] = f"Multiple incompatible units found ({', '.join(sorted(all_units))}). Kept in separate series."
        out.append(g)

    out.sort(key=lambda s: len(s["points"]), reverse=True)
    return out
