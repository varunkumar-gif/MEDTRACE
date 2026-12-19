import json
import logging
import mimetypes
import re
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

logger = logging.getLogger("medtrace.gemini")

AI_UNAVAILABLE_MESSAGE = "AI service is temporarily unavailable. Please try again later."

# Errors that warrant switching from Primary -> Secondary Gemini API project
FAILOVER_ELIGIBLE_ERRORS = {
    "quota_exceeded",
    "temporary_service_error",
    "network_timeout",
    "billing_required",
}

# Errors that allow a quick bounded retry on the SAME key before failing over
TRANSIENT_RETRY_ERRORS = {
    "temporary_service_error",
}

from ..config import settings
from ..schemas import (
    CitationItem,
    DocumentExtractionPayload,
    ExtractedFactSchema,
    GroundedQAResponse,
)

SAFETY_DISCLAIMER = (
    "Evidence-based summary only from uploaded documents. MEDTRACE does not provide "
    "medical diagnosis, treatment plans, or prescription recommendations."
)

SYSTEM_GUARDRAIL = (
    "You are MEDTRACE, an evidence-linked clinical memory assistant. "
    "STRICT RULES: "
    "1) NEVER invent medical facts, values, dates, or reference ranges. If a reference range is not explicitly printed in the document, return null. "
    "2) Every extracted fact MUST include the exact 1-based source_page and a verbatim source_quote copied from that page. "
    "3) NEVER provide a medical diagnosis, interpret a condition as confirmed beyond what is literally written, or recommend treatments/medication changes. "
    "4) Keep language objective, clear, and strictly grounded in the provided evidence."
)


def _redact_secret(text: str) -> str:
    result = str(text or "")
    for secret in (
        settings.gemini_primary_api_key,
        settings.gemini_secondary_api_key,
        settings.gemini_api_key,
    ):
        s = (secret or "").strip()
        if s and s in result:
            result = result.replace(s, "<REDACTED>")
    return result


def _extract_status_code(exc: Exception) -> Optional[int]:
    for attr in ("code", "status_code"):
        val = getattr(exc, attr, None)
        if isinstance(val, int):
            return val
    resp = getattr(exc, "response", None)
    if resp is not None:
        sc = getattr(resp, "status_code", None)
        if isinstance(sc, int):
            return sc
    return None


def _extract_retry_after_seconds(exc: Exception) -> Optional[float]:
    resp = getattr(exc, "response", None)
    headers = getattr(resp, "headers", None) if resp is not None else None
    raw = None
    if headers is not None and hasattr(headers, "get"):
        raw = headers.get("Retry-After") or headers.get("retry-after")
    if not raw:
        m = re.search(r"retry[-_\s]+(?:after|in)\s*[:=]?\s*(\d+(?:\.\d+)?)\s*s?", str(exc), re.IGNORECASE)
        if m:
            raw = m.group(1)
    if raw:
        try:
            # Cap safely so interactive API requests stay responsive
            return max(0.0, min(float(raw), 2.0))
        except ValueError:
            return None
    return None


def _classify_gemini_error(exc: Exception) -> str:
    code = _extract_status_code(exc)
    msg = _redact_secret(str(exc))
    low = msg.lower()
    if "billing" in low or "paid tier" in low or "free tier is not available" in low:
        return "billing_required"
    if code == 429 or "quota" in low or "429" in low or "resource_exhausted" in low or "rate limit" in low:
        return "quota_exceeded"
    if code in {500, 502, 503, 504} or any(
        k in low for k in ["500", "502", "503", "504", "servererror", "unavailable", "internal error", "overloaded", "deadline"]
    ):
        return "temporary_service_error"
    if code == 401 or "api_key" in low or "api key not valid" in low or ("invalid" in low and "key" in low) or "unauthenticated" in low:
        return "invalid_api_key"
    if code == 403 or "403" in low or "permission_denied" in low:
        return "permission_denied"
    if code == 404 or "404" in low or ("not found" in low and "model" in low):
        return "model_unavailable"
    if code == 400 or "invalid_argument" in low or "invalid argument" in low:
        return "invalid_request"
    if any(k in low for k in ["timeout", "timed out", "connection", "network", "dns"]):
        return "network_timeout"
    return f"api_error ({type(exc).__name__})"


def _is_failover_eligible(reason: str) -> bool:
    return reason in FAILOVER_ELIGIBLE_ERRORS


def _call_single_key(api_key: str, model: str, contents: Any, config: Any, max_retries: int = 1):
    """Executes against one Gemini API key with bounded exponential backoff and Retry-After respect."""
    client = _get_client_for_key(api_key)
    last_exc: Optional[Exception] = None
    for attempt in range(max_retries + 1):
        try:
            return client.models.generate_content(model=model, contents=contents, config=config)
        except Exception as exc:
            last_exc = exc
            reason = _classify_gemini_error(exc)
            if attempt < max_retries and reason in TRANSIENT_RETRY_ERRORS:
                retry_after = _extract_retry_after_seconds(exc)
                delay = retry_after if retry_after is not None else (0.5 * (2 ** attempt))
                time.sleep(delay)
                continue
            raise
    raise last_exc  # type: ignore[misc]


def _execute_gemini_with_failover(
    contents: Any,
    config: Any,
    operation: str = "gemini_call",
) -> Tuple[Any, str]:
    """
    Centralized Primary -> Secondary Gemini API executor.
    - Always tries Primary first (enables automatic recovery when Primary recovers).
    - Switches to Secondary ONLY on eligible quota/rate-limit/temporary/timeout/billing errors.
    - Never switches unnecessarily on invalid requests or auth errors.
    - Never logs API keys or patient medical content.
    Returns (response, engine_label). Raises RuntimeError(reason) if unavailable/failed.
    """
    primary_key = settings.resolved_primary_api_key
    secondary_key = settings.resolved_secondary_api_key
    primary_model = settings.resolved_primary_model
    secondary_model = settings.resolved_secondary_model

    if not primary_key and not secondary_key:
        raise RuntimeError("no_api_key")

    primary_reason: Optional[str] = None
    if primary_key:
        try:
            resp = _call_single_key(
                primary_key,
                primary_model,
                contents=contents,
                config=config,
                max_retries=1,
            )
            return resp, f"gemini (primary: {primary_model})"
        except Exception as exc:
            primary_reason = _classify_gemini_error(exc)
            logger.warning("Gemini primary failed during %s (%s).", operation, primary_reason)

            can_failover = (
                settings.gemini_api_failover_enabled
                and bool(secondary_key)
                and secondary_key != primary_key
                and _is_failover_eligible(primary_reason)
            )
            if not can_failover:
                raise RuntimeError(primary_reason) from None

            # Honour Retry-After briefly only if not quota-exceeded on primary
            if primary_reason != "quota_exceeded":
                ra = _extract_retry_after_seconds(exc)
                if ra and ra > 0:
                    time.sleep(min(ra, 1.0))
            logger.info("Switching %s to Gemini secondary key.", operation)

    # Attempt Secondary API key (either failover from Primary, or Primary not set)
    if secondary_key and (not primary_key or (settings.gemini_api_failover_enabled and secondary_key != primary_key)):
        try:
            resp = _call_single_key(
                secondary_key,
                secondary_model,
                contents=contents,
                config=config,
                max_retries=1,
            )
            return resp, f"gemini (secondary: {secondary_model})"
        except Exception as exc:
            secondary_reason = _classify_gemini_error(exc)
            logger.warning("Gemini secondary failed during %s (%s).", operation, secondary_reason)
            if primary_reason:
                raise RuntimeError(f"primary: {primary_reason}, secondary: {secondary_reason}") from None
            raise RuntimeError(secondary_reason) from None

    raise RuntimeError(primary_reason or "no_api_key")


def _fallback_engine_label(prefix: str, reason: Optional[str]) -> str:
    if not reason or reason == "no_api_key":
        return f"{prefix} (no GEMINI_API_KEY)"
    return f"{prefix} (fallback: {reason})"


def _select_relevant_pages(
    pages: List[Dict[str, Any]],
    question: str = "",
    max_pages: int = 12,
    max_chars: int = 36000,
) -> str:
    """Keeps prompts fast and bounded even on 50+ page PDFs."""
    if not pages:
        return ""
    tokens = [
        t for t in re.findall(r"[a-z0-9]+", (question or "").lower())
        if len(t) >= 3 and t not in {"what", "was", "were", "the", "are", "any", "this", "that", "from", "with", "about", "medical", "record", "report", "document"}
    ]
    chosen_idxs = list(range(min(4, len(pages))))
    if tokens:
        scored = []
        for idx, p in enumerate(pages):
            if idx in chosen_idxs:
                continue
            low = (p.get("text") or "").lower()
            score = sum(low.count(t) for t in tokens)
            if score > 0:
                scored.append((score, idx))
        scored.sort(reverse=True)
        for _score, idx in scored[: max_pages - len(chosen_idxs)]:
            chosen_idxs.append(idx)
    chosen_idxs = sorted(set(chosen_idxs))[:max_pages]

    chunks: List[str] = []
    used = 0
    for idx in chosen_idxs:
        p = pages[idx]
        txt = (p.get("text") or "")[:3500]
        block = f"[Page {p['page_number']}]\n{txt}"
        if used + len(block) > max_chars and chunks:
            break
        chunks.append(block)
        used += len(block)
    if len(pages) > len(chosen_idxs):
        chunks.append(f"[Note: Showing {len(chosen_idxs)} of {len(pages)} total pages selected for relevance.]")
    return "\n\n".join(chunks)


def _classify_deterministic_with_reason(text: str, facts_count: int) -> Tuple[str, str, str]:
    """
    Returns (document_classification, classification_status, classification_reason).
    Never blindly marks every PDF as medical!
    """
    clean = (text or "").strip()
    if len(clean) < 30:
        return (
            "uncertain",
            "uncertain",
            "Too little readable text was found (likely a scanned PDF or image). Please confirm whether this is a medical record or re-upload a clearer copy.",
        )

    low = clean.lower()
    strong_medical_signals = [
        "hba1c", "cholesterol", "hemoglobin", "fasting glucose", "creatinine", "tsh",
        "blood pressure", "patient name", "patient id", "mrn", "dob:", "date of birth",
        "reference range", "reference interval", "specimen", "prescription", "rx:",
        "dosage", "twice daily", "once daily", "mg/dl", "miu/l", "mmhg", "bpm",
        "discharge summary", "admission date", "discharge date", "presenting complaint",
        "allergies:", "allergy:", "no known drug allergies", "nkda", "radiology",
        "mri ", "ct scan", "x-ray", "ultrasound", "ecg", "echocardiogram", "diagnosis:",
        "clinical history", "outpatient note", "consultation note", "physician",
        "metformin", "atorvastatin", "lisinopril", "amlodipine", "levothyroxine", "insulin",
    ]
    non_medical_signals = [
        "venture report", "business plan", "executive summary", "financial projection",
        "revenue model", "market analysis", "pitch deck", "invoice", "tax invoice",
        "purchase order", "receipt", "resume", "curriculum vitae", "education",
        "work experience", "github", "syllabus", "assignment", "lecture notes",
        "table of contents", "project report", "abstract", "methodology",
        "software architecture", "source code", "terms of service", "agreement",
    ]
    med_hits = [s for s in strong_medical_signals if s in low]
    non_med_hits = [s for s in non_medical_signals if s in low]

    if facts_count >= 1 or len(med_hits) >= 3:
        if any(k in low for k in ["discharge summary", "discharge date", "discharge meds"]):
            return "discharge_summary", "medical", f"Detected discharge documentation terms ({', '.join(med_hits[:4])})."
        if any(k in low for k in ["prescription", "rx:", "refills", "sig:"]):
            return "prescription", "medical", f"Detected prescription indicators ({', '.join(med_hits[:4])})."
        if any(k in low for k in ["radiology", "mri ", "ct scan", "x-ray", "ultrasound", "impression:"]):
            return "imaging_report", "medical", f"Detected imaging report indicators ({', '.join(med_hits[:4])})."
        if any(k in low for k in ["hba1c", "cholesterol", "creatinine", "reference range", "specimen", "mg/dl"]):
            return "lab_report", "medical", f"Detected laboratory panel terms and results ({', '.join(med_hits[:4])})."
        if any(k in low for k in ["outpatient note", "consultation", "presenting complaint", "follow-up"]):
            return "consultation_note", "medical", f"Detected clinician consultation terms ({', '.join(med_hits[:4])})."
        if "medical history" in low:
            return "medical_history", "medical", f"Detected medical history indicators ({', '.join(med_hits[:4])})."
        return "other_medical", "medical", f"Detected medical indicators ({', '.join(med_hits[:4])})."

    if len(non_med_hits) >= 2 and len(med_hits) <= 1:
        return (
            "non_medical",
            "non_medical",
            f"Document appears non-medical (matched {', '.join(non_med_hits[:4])}) with insufficient clinical record markers.",
        )

    if len(med_hits) == 0:
        return (
            "non_medical",
            "non_medical",
            "No laboratory results, medications, patient encounter headers, or clinical record indicators were found in the extracted text.",
        )

    return (
        "uncertain",
        "uncertain",
        f"Only weak or ambiguous medical wording was detected ({', '.join(med_hits[:3])}). Please confirm manually whether this is a medical record.",
    )


def _detect_category_from_text(text: str) -> Optional[str]:
    cls, status, _ = _classify_deterministic_with_reason(text, facts_count=0)
    if status != "medical":
        return None
    mapping = {
        "lab_report": "lab_report",
        "prescription": "prescription",
        "discharge_summary": "discharge_summary",
        "imaging_report": "imaging",
        "consultation_note": "consultation",
        "medical_history": "other",
        "other_medical": "other",
    }
    return mapping.get(cls, "other")
def _get_client_for_key(api_key: str):
    from google import genai
    from google.genai import types
    return genai.Client(
        api_key=api_key.strip(),
        http_options=types.HttpOptions(timeout=30_000),
    )


def _get_client():
    """Returns the Primary Gemini client (or Secondary if only Secondary is configured)."""
    key = settings.resolved_primary_api_key or settings.resolved_secondary_api_key
    if not key:
        return None
    return _get_client_for_key(key)


def _normalize_ws(s: str) -> str:
    return re.sub(r"\s+", " ", (s or "")).strip().lower()


def verify_quote_in_pages(source_page: int, quote: str, pages: List[Dict[str, Any]]) -> bool:
    q = _normalize_ws(quote)
    if not q:
        return False
    page_obj = next((p for p in pages if p.get("page_number") == source_page), None)
    if page_obj and q in _normalize_ws(page_obj.get("text", "")):
        return True
    # Also try a shorter substring check in case of minor line-break punctuation
    if page_obj and len(q) >= 18:
        if q[:18] in _normalize_ws(page_obj.get("text", "")):
            return True
    return False


# --- Deterministic PyMuPDF Fallback Parser (honest, zero hallucination) ---

_KNOWN_LAB_PATTERNS = [
    ("HbA1c", r"(?:HbA1c|Hemoglobin\s*A1c|Glycated\s*Hemoglobin)\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(%|mmol/mol)?"),
    ("Fasting Glucose", r"(?:Fasting\s+(?:Blood\s+)?Glucose|FBG|FBS)\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(mg/dL|mmol/L)?"),
    ("Total Cholesterol", r"Total\s+Cholesterol\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(mg/dL|mmol/L)?"),
    ("LDL Cholesterol", r"LDL(?:\s+Cholesterol)?\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(mg/dL|mmol/L)?"),
    ("HDL Cholesterol", r"HDL(?:\s+Cholesterol)?\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(mg/dL|mmol/L)?"),
    ("Triglycerides", r"Triglycerides\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(mg/dL|mmol/L)?"),
    ("Hemoglobin", r"(?<!A1c\s)\bHemoglobin\b(?!\s*A1c)\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(g/dL|g/L)?"),
    ("TSH", r"\bTSH\b(?:\s*\([^)]*\))?\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(mIU/L|uIU/mL|µIU/mL)?"),
    ("Serum Creatinine", r"(?:Serum\s+)?Creatinine\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(mg/dL|umol/L|µmol/L)?"),
    ("Blood Pressure", r"(?:Blood\s+Pressure|BP)\s*[:\-]?\s*(\d{2,3}\s*/\s*\d{2,3})\s*(mmHg)?"),
    ("Heart Rate", r"(?:Heart\s+Rate|Pulse)\s*[:\-]?\s*(\d{2,3})\s*(bpm)?"),
    ("eGFR", r"\beGFR\b\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(mL/min/1\.73m2|mL/min)?"),
    ("Vitamin D", r"Vitamin\s*D(?:\s*\(25-OH\))?\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(ng/mL|nmol/L)?"),
]

_KNOWN_MEDS = [
    "Metformin",
    "Atorvastatin",
    "Lisinopril",
    "Levothyroxine",
    "Amlodipine",
    "Aspirin",
    "Losartan",
    "Omeprazole",
    "Insulin",
]

_REF_RANGE_RE = re.compile(
    r"(?:ref(?:erence)?(?:\s+(?:range|interval))?|normal)\s*[:\-]?\s*([<>]?\s*\d+(?:\.\d+)?\s*(?:[-–to]+\s*\d+(?:\.\d+)?)?\s*(?:%|mg/dL|mmol/L|g/dL|mIU/L|uIU/mL|ng/mL|mmHg)?)",
    re.IGNORECASE,
)

_DATE_RE = re.compile(r"\b(20\d{2}-\d{2}-\d{2})\b")


def _extract_deterministic(pages: List[Dict[str, Any]], fallback_date: Optional[str]) -> DocumentExtractionPayload:
    facts: List[ExtractedFactSchema] = []
    seen = set()
    detected_date: Optional[str] = None

    for pg in pages:
        page_num = pg["page_number"]
        text = pg.get("text") or ""
        if not text:
            continue
        if not detected_date:
            dm = _DATE_RE.search(text)
            if dm:
                detected_date = dm.group(1)

        lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
        for line in lines:
            # Labs & vitals
            for label, pat in _KNOWN_LAB_PATTERNS:
                m = re.search(pat, line, re.IGNORECASE)
                if not m:
                    continue
                val = m.group(1).strip()
                unit = m.group(2).strip() if m.group(2) else None
                num_val: Optional[float] = None
                try:
                    num_val = float(val)
                except ValueError:
                    num_val = None
                ref_m = _REF_RANGE_RE.search(line)
                ref_range = ref_m.group(1).strip() if ref_m else None
                dedup_key = (page_num, label.lower(), val.lower())
                if dedup_key in seen:
                    continue
                seen.add(dedup_key)
                facts.append(
                    ExtractedFactSchema(
                        category="vital" if label in {"Blood Pressure", "Heart Rate"} else "lab_result",
                        metric_name=label,
                        value_text=val,
                        numeric_value=num_val,
                        unit=unit,
                        reference_range_text=ref_range,
                        observed_date=detected_date or fallback_date,
                        source_page=page_num,
                        source_quote=line[:320],
                        confidence_note="Deterministic PyMuPDF pattern match",
                    )
                )

            # Medications
            for med in _KNOWN_MEDS:
                if re.search(rf"\b{med}\b", line, re.IGNORECASE):
                    dose_m = re.search(
                        rf"\b{med}\b[^.\n]{{0,35}}?(\d+(?:\.\d+)?\s*(?:mg|mcg|g|units?)(?:\s*(?:once|twice|BID|TID|OD|daily|PO|at bedtime))*)",
                        line,
                        re.IGNORECASE,
                    )
                    if not dose_m:
                        continue
                    val = dose_m.group(1).strip()
                    dedup_key = (page_num, f"med_{med.lower()}", val.lower())
                    if dedup_key in seen:
                        continue
                    seen.add(dedup_key)
                    facts.append(
                        ExtractedFactSchema(
                            category="medication",
                            metric_name=med,
                            value_text=val,
                            numeric_value=None,
                            unit=None,
                            reference_range_text=None,
                            observed_date=detected_date or fallback_date,
                            source_page=page_num,
                            source_quote=line[:320],
                            confidence_note="Deterministic PyMuPDF medication line match",
                        )
                    )

            # Allergies
            if re.search(r"\ballerg(?:y|ies)\b", line, re.IGNORECASE):
                am = re.search(r"allerg(?:y|ies)\s*[:\-]\s*(.+)", line, re.IGNORECASE)
                if am:
                    aval = am.group(1).strip()[:120]
                    dedup_key = (page_num, "allergy", aval.lower())
                    if dedup_key not in seen:
                        seen.add(dedup_key)
                        metric_name = "Penicillin" if "penicillin" in aval.lower() else "Allergy Status"
                        facts.append(
                            ExtractedFactSchema(
                                category="allergy",
                                metric_name=metric_name,
                                value_text=aval,
                                observed_date=detected_date or fallback_date,
                                source_page=page_num,
                                source_quote=line[:320],
                                confidence_note="Deterministic PyMuPDF allergy line match",
                            )
                        )

    total_chars = sum(p.get("char_count", 0) for p in pages)
    if total_chars == 0:
        summary = (
            "No selectable text was found in this uploaded file (likely a scanned PDF or image). "
            "Set GEMINI_API_KEY in backend/.env to enable multimodal Gemini extraction."
        )
    elif facts:
        summary = (
            f"Extracted {len(facts)} evidence-linked fact(s) from {len(pages)} page(s) using the local "
            "PyMuPDF text parser. Connect GEMINI_API_KEY in backend/.env for full semantic extraction."
        )
    else:
        summary = (
            f"Parsed {total_chars} characters across {len(pages)} page(s) with PyMuPDF. "
            "No structured lab/medication patterns matched automatically; connect GEMINI_API_KEY for full AI extraction."
        )

    full_text = "\n".join(p.get("text", "") for p in pages)
    doc_cls, cls_status, cls_reason = _classify_deterministic_with_reason(full_text, len(facts))
    if cls_status == "non_medical":
        facts = []
        summary = (
            f"Classified as NON-MEDICAL document (unsupported for clinical extraction). "
            f"{cls_reason} No medical facts were extracted and this file will not appear on the clinical timeline."
        )
    elif cls_status == "uncertain":
        summary = (
            f"Classification UNCERTAIN. {cls_reason} "
            "Human confirmation is requested before adding this record to clinical history."
        )
    return DocumentExtractionPayload(
        summary=summary,
        document_classification=doc_cls,  # type: ignore[arg-type]
        classification_status=cls_status,  # type: ignore[arg-type]
        classification_reason=cls_reason,
        detected_category=_detect_category_from_text(full_text),
        report_date_detected=detected_date,
        facts=facts,
    )


def extract_medical_facts(
    file_path: Path,
    mime_type: str,
    pages: List[Dict[str, Any]],
    fallback_date: Optional[str] = None,
) -> Tuple[DocumentExtractionPayload, str]:
    """
    Returns (DocumentExtractionPayload, engine_label).
    Uses official `google-genai` SDK with structured Pydantic output when GEMINI_API_KEY is configured.
    Falls back honestly to deterministic PyMuPDF parser otherwise.
    """
    if not settings.gemini_configured:
        return _extract_deterministic(pages, fallback_date), "local_pdf_parser (no GEMINI_API_KEY)"

    from google.genai import types

    has_text = any((p.get("text") or "").strip() for p in pages)
    page_blob = _select_relevant_pages(pages, max_pages=14, max_chars=42000)

    prompt = (
        f"{SYSTEM_GUARDRAIL}\n\n"
        "FIRST, accurately classify this document. Do NOT assume every uploaded PDF is a medical record.\n"
        "Set `document_classification` to EXACTLY ONE of:\n"
        "  - lab_report\n"
        "  - prescription\n"
        "  - discharge_summary\n"
        "  - consultation_note\n"
        "  - imaging_report\n"
        "  - medical_history\n"
        "  - other_medical\n"
        "  - non_medical (invoices, resumes, venture/business reports, lecture notes, contracts, code docs, etc.)\n"
        "  - uncertain (blurry, blank, unreadable, or ambiguous)\n"
        "Set `classification_status` to `medical`, `non_medical`, or `uncertain`.\n"
        "Set `classification_reason` to one clear sentence explaining why.\n"
        "IF `classification_status` is `non_medical`, set `facts` to an EMPTY array `[]` and explain in `summary` that this is not a medical record.\n"
        "IF `classification_status` is `uncertain`, do NOT invent facts; explain why human confirmation is needed.\n"
        "IF `classification_status` is `medical`, extract all structured clinical facts (labs, vitals, medications with exact dose/frequency, allergies, conditions, procedures, imaging findings). "
        "For reference_range_text, return null unless a reference range is literally printed in the document next to the result. "
        "For source_page, use the 1-based page number. For source_quote, copy the exact verbatim snippet from that page."
    )

    contents: List[Any] = [prompt]
    if has_text and mime_type == "application/pdf":
        contents.append(f"PAGE-BY-PAGE EXTRACTED TEXT:\n{page_blob}")
    else:
        raw_bytes = file_path.read_bytes()
        guessed = mime_type or mimetypes.guess_type(str(file_path))[0] or "application/octet-stream"
        contents.append(types.Part.from_bytes(data=raw_bytes, mime_type=guessed))

    try:
        response, engine_used = _execute_gemini_with_failover(
            contents=contents,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=DocumentExtractionPayload,
                temperature=0.0,
            ),
            operation="extract_medical_facts",
        )
        parsed = DocumentExtractionPayload.model_validate_json(response.text)
        # Hard safety guard: never store facts on non-medical documents
        if parsed.classification_status == "non_medical" or parsed.document_classification == "non_medical":
            parsed.classification_status = "non_medical"
            parsed.document_classification = "non_medical"
            parsed.facts = []
        # Cross-check scanned/unreadable PDFs with no text returned & no facts
        total_chars = sum(p.get("char_count", 0) for p in pages)
        if total_chars < 30 and not parsed.facts and parsed.classification_status == "medical":
            parsed.classification_status = "uncertain"
            parsed.document_classification = "uncertain"
            parsed.classification_reason = (
                "Little or no selectable text was found and no structured facts could be verified. "
                "Please confirm whether this scanned file is a medical record."
            )
        return parsed, engine_used
    except Exception as exc:
        reason = str(exc) if isinstance(exc, RuntimeError) else _classify_gemini_error(exc)
        det = _extract_deterministic(pages, fallback_date)
        det.summary = f"{AI_UNAVAILABLE_MESSAGE} Showing local PyMuPDF extraction. " + det.summary
        return det, _fallback_engine_label("local_pdf_parser", reason)


def explain_document_simple(
    title: str,
    pages: List[Dict[str, Any]],
    facts: List[Dict[str, Any]],
    classification_status: Optional[str] = None,
    document_classification: Optional[str] = None,
    classification_reason: Optional[str] = None,
) -> Tuple[str, str]:
    if classification_status == "non_medical":
        return (
            f"\"{title}\" is classified as a NON-MEDICAL document and is unsupported for clinical explanation. "
            f"Reason: {classification_reason or 'No medical record indicators were detected.'} "
            "You can safely remove or replace this file from your document vault.",
            "classification_guard (non_medical)",
        )

    fallback_reason: Optional[str] = None
    if settings.gemini_configured:
        from google.genai import types

        facts_text = json.dumps(facts, indent=2)
        pages_text = _select_relevant_pages(pages, max_pages=10, max_chars=30000)
        prompt = (
            f"{SYSTEM_GUARDRAIL}\n\n"
            f"Document title: {title}\n"
            f"Document classification: {document_classification or 'unknown'} (status: {classification_status or 'unknown'})\n"
            f"Classification reason: {classification_reason or 'N/A'}\n"
            "Write a clear, patient-friendly plain-language explanation of ONLY the facts explicitly "
            "present in this report. Cite page numbers like (p. 1) for each finding you mention. "
            "If this document is uncertain/unreadable or not a medical record, clearly state that instead of inventing medical details. "
            "Do NOT diagnose diseases, do NOT invent reference ranges not written in the document, "
            "and do NOT recommend treatments or medication changes.\n\n"
            f"STRUCTURED FACTS:\n{facts_text}\n\n"
            f"DOCUMENT TEXT:\n{pages_text}"
        )
        try:
            resp, engine_used = _execute_gemini_with_failover(
                contents=prompt,
                config=types.GenerateContentConfig(temperature=0.2),
                operation="explain_document_simple",
            )
            return resp.text.strip(), engine_used
        except Exception as exc:
            fallback_reason = str(exc) if isinstance(exc, RuntimeError) else _classify_gemini_error(exc)

    engine_label = _fallback_engine_label("local_evidence_summary", fallback_reason)

    if not facts:
        if fallback_reason:
            return (
                f"{AI_UNAVAILABLE_MESSAGE} No structured facts are currently stored for '{title}'.",
                engine_label,
            )
        return (
            f"MEDTRACE does not currently have extracted structured facts for '{title}'. "
            "Connect a valid GEMINI_API_KEY in backend/.env to generate a plain-language explanation "
            "directly from the original PDF or image.",
            engine_label,
        )

    lines = [
        f"Here is an evidence-only breakdown of the recorded entries found in \"{title}\":",
        "",
    ]
    for f in facts:
        ref = (
            f" (printed reference range: {f['reference_range_text']})"
            if f.get("reference_range_text")
            else " (no reference range printed in report)"
        )
        vt = str(f["value_text"]).strip()
        un = str(f.get("unit") or "").strip()
        val_display = vt if (not un or vt.lower().endswith(un.lower())) else f"{vt} {un}"
        lines.append(
            f"• {f['metric_name']}: {val_display}{ref} — cited from page {f['source_page']}."
        )
    if fallback_reason:
        lines.append("")
        lines.append(f"Note: Gemini was temporarily unavailable ({fallback_reason}); showing local evidence breakdown.")
    return "\n".join(lines), engine_label


def answer_document_question(
    title: str,
    question: str,
    pages: List[Dict[str, Any]],
    facts: List[Dict[str, Any]],
    classification_status: Optional[str] = None,
    document_classification: Optional[str] = None,
    classification_reason: Optional[str] = None,
) -> Tuple[GroundedQAResponse, str]:
    fallback_reason: Optional[str] = None
    is_medical_check_q = bool(
        re.search(r"\b(is this|whether this|this a)\b.*\bmedical\b|\bmedical record\b|\bmedical document\b|\bwhat kind of document\b|\bwhat type of document\b", question.lower())
    )

    if settings.gemini_configured:
        from google.genai import types

        facts_text = json.dumps(facts, indent=2)
        pages_text = _select_relevant_pages(pages, question=question, max_pages=12, max_chars=36000)
        prompt = (
            f"{SYSTEM_GUARDRAIL}\n\n"
            f"Document title: {title}\n"
            f"Stored classification: {document_classification or 'unknown'} (status: {classification_status or 'unknown'})\n"
            f"Classification reason: {classification_reason or 'Not yet classified'}\n\n"
            "Answer the user's question strictly using the provided document text, classification metadata, and extracted facts.\n"
            "- If the user asks whether this is a medical record, answer clearly using the actual content AND classification (if non-medical, explicitly say it is NOT a medical record and briefly explain what it appears to be).\n"
            "- If the document IS non-medical, do NOT invent medical findings.\n"
            "- If the document IS medical but does not contain evidence to answer the question, explicitly say the information is not present in this document.\n"
            "- Return citations with exact 1-based page number and short supporting quote (empty list if none apply).\n\n"
            f"QUESTION: {question}\n\n"
            f"EXTRACTED FACTS:\n{facts_text}\n\n"
            f"DOCUMENT TEXT:\n{pages_text}"
        )
        try:
            resp, engine_used = _execute_gemini_with_failover(
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    response_schema=GroundedQAResponse,
                    temperature=0.1,
                ),
                operation="answer_document_question",
            )
            parsed = GroundedQAResponse.model_validate_json(resp.text)
            for c in parsed.citations:
                c.page = max(1, min(int(c.page or 1), max(len(pages), 1)))
            return parsed, engine_used
        except Exception as exc:
            fallback_reason = str(exc) if isinstance(exc, RuntimeError) else _classify_gemini_error(exc)

    engine_label = _fallback_engine_label("local_evidence_search", fallback_reason)

    # Direct classification-aware answer when asking "Is this a medical record?"
    if is_medical_check_q or classification_status == "non_medical":
        if classification_status == "non_medical":
            return (
                GroundedQAResponse(
                    answer=(
                        f"No — \"{title}\" is classified as a **non-medical document** and is not supported as a clinical record. "
                        f"Reason: {classification_reason or 'Insufficient clinical record markers.'} "
                        "No medical facts were extracted from it, and it is excluded from the clinical timeline."
                    ),
                    citations=[],
                ),
                engine_label,
            )
        if is_medical_check_q and classification_status == "medical":
            return (
                GroundedQAResponse(
                    answer=(
                        f"Yes — \"{title}\" is classified as **{(document_classification or 'medical').replace('_', ' ')}**. "
                        f"{classification_reason or ''}".strip()
                    ),
                    citations=[
                        CitationItem(page=int(f["source_page"]), quote=str(f["source_quote"])[:180], label=str(f["metric_name"]))
                        for f in facts[:2]
                    ],
                ),
                engine_label,
            )
        if is_medical_check_q and classification_status == "uncertain":
            return (
                GroundedQAResponse(
                    answer=(
                        f"Uncertain — MEDTRACE could not confidently confirm whether \"{title}\" is a medical record. "
                        f"{classification_reason or ''} Please review the original file and confirm manually.".strip()
                    ),
                    citations=[],
                ),
                engine_label,
            )

    # Deterministic keyword search strictly over stored facts & page lines
    tokens = [
        t for t in re.findall(r"[a-z0-9]+", question.lower())
        if len(t) >= 3 and t not in {"what", "was", "were", "the", "are", "any", "this", "that", "from", "with", "about", "report", "list", "listed"}
    ]
    matched_facts = []
    for f in facts:
        hay = f"{f.get('metric_name', '')} {f.get('category', '')} {f.get('value_text', '')} {f.get('source_quote', '')}".lower()
        score = sum(1 for t in tokens if t in hay)
        if score > 0 or any(w in question.lower() for w in ["summary", "summarize", "all", "result", "medication"]):
            if "medication" in question.lower() and f.get("category") != "medication":
                continue
            matched_facts.append((score, f))

    matched_facts.sort(key=lambda x: x[0], reverse=True)
    top = [x[1] for x in matched_facts[:5]]

    if top:
        bullets = []
        for f in top:
            vt = str(f["value_text"]).strip()
            un = str(f.get("unit") or "").strip()
            val_display = vt if (not un or vt.lower().endswith(un.lower())) else f"{vt} {un}"
            bullets.append(
                f"• {f['metric_name']}: {val_display}"
                + (f" (printed ref: {f['reference_range_text']})" if f.get("reference_range_text") else "")
                + f" [p. {f['source_page']}]"
            )
        citations = [
            CitationItem(
                page=int(f["source_page"]),
                quote=str(f["source_quote"])[:180],
                label=str(f["metric_name"]),
            )
            for f in top
        ]
        note = (
            f"\n(Note: Gemini was temporarily unavailable — {fallback_reason}. Showing local evidence match.)"
            if fallback_reason
            else ""
        )
        return (
            GroundedQAResponse(
                answer="Based strictly on the extracted evidence in this document:\n" + "\n".join(bullets) + note,
                citations=citations,
            ),
            engine_label,
        )

    if fallback_reason:
        return (
            GroundedQAResponse(
                answer=AI_UNAVAILABLE_MESSAGE,
                citations=[],
            ),
            engine_label,
        )

    return (
        GroundedQAResponse(
            answer=(
                "No matching evidence for that question was found in the structured text of this document. "
                "Add GEMINI_API_KEY in backend/.env to enable full Gemini semantic Q&A."
            ),
            citations=[],
        ),
        engine_label,
    )


def generate_clinical_history_summary(
    patient_name: str,
    facts: List[Dict[str, Any]],
    conflicts: List[Dict[str, Any]],
) -> Tuple[str, str]:
    fallback_reason: Optional[str] = None
    if settings.gemini_configured:
        from google.genai import types

        prompt = (
            f"{SYSTEM_GUARDRAIL}\n\n"
            f"Create a concise, objective clinician-facing history summary for patient {patient_name} "
            "organized chronologically with inline document/page citations like [Doc Title, p. 2]. "
            "Explicitly list any unresolved conflicting records requiring clinician review. "
            "Do NOT diagnose or recommend treatments.\n\n"
            f"EXTRACTED FACTS:\n{json.dumps(facts, indent=2)}\n\n"
            f"CONFLICTS:\n{json.dumps(conflicts, indent=2)}"
        )
        try:
            resp, engine_used = _execute_gemini_with_failover(
                contents=prompt,
                config=types.GenerateContentConfig(temperature=0.15),
                operation="generate_clinical_history_summary",
            )
            return resp.text.strip(), engine_used
        except Exception as exc:
            fallback_reason = str(exc) if isinstance(exc, RuntimeError) else _classify_gemini_error(exc)

    engine_label = _fallback_engine_label("local_structured_summary", fallback_reason)

    lines = [
        f"Clinical Memory Summary for {patient_name}",
        f"Total evidence-linked facts indexed: {len(facts)}",
        "",
        "Recorded Findings:",
    ]
    for f in facts[:20]:
        unit = f" {f['unit']}" if f.get("unit") else ""
        ref = f" | Ref: {f['reference_range_text']}" if f.get("reference_range_text") else ""
        lines.append(
            f"• [{f.get('observed_date') or 'Undated'}] {f['metric_name']}: {f['value_text']}{unit}{ref} "
            f"({f.get('document_title')}, p. {f['source_page']})"
        )
    if conflicts:
        lines.append("")
        lines.append(f"Open Conflicts Requiring Human Review ({len(conflicts)}):")
        for c in conflicts:
            lines.append(f"• {c['metric_name']} [{c['review_status']}]: {c['description']}")
    return "\n".join(lines), engine_label


def answer_clinical_history_question(
    patient_name: str,
    question: str,
    facts: List[Dict[str, Any]],
    conflicts: List[Dict[str, Any]],
) -> Tuple[str, List[Dict[str, Any]], str]:
    """Cross-document, evidence-grounded Clinical History Chat (never diagnoses or prescribes)."""
    fallback_note = ""

    if settings.gemini_configured and facts:
        from google.genai import types
        from pydantic import BaseModel, Field

        class _HistoryCit(BaseModel):
            document_id: Optional[str] = None
            document_title: str
            page: int = Field(ge=1)
            quote: str
            label: Optional[str] = None

        class _HistoryOut(BaseModel):
            answer: str
            citations: List[_HistoryCit] = Field(default_factory=list)

        prompt = (
            f"{SYSTEM_GUARDRAIL}\n\n"
            f"Answer this question strictly using the chronological facts and conflict records for {patient_name}. "
            "Cite exact document_title, page, and supporting quote from the provided facts only. "
            "Never invent values, dates, reference ranges, diagnoses, or treatment recommendations. "
            "If the answer is not in the records, explicitly say so.\n\n"
            f"QUESTION: {question}\n\n"
            f"FACTS:\n{json.dumps(facts[:60], indent=2)}\n\n"
            f"CONFLICTS:\n{json.dumps(conflicts[:20], indent=2)}"
        )
        try:
            resp, engine_used = _execute_gemini_with_failover(
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    response_schema=_HistoryOut,
                    temperature=0.15,
                ),
                operation="answer_clinical_history_question",
            )
            parsed = _HistoryOut.model_validate_json(resp.text)
            valid_doc_ids = {f["document_id"] for f in facts if f.get("document_id")}
            citations = []
            for c in parsed.citations:
                doc_id = c.document_id if c.document_id in valid_doc_ids else None
                citations.append(
                    {
                        "document_id": doc_id,
                        "document_title": c.document_title,
                        "page": int(c.page),
                        "quote": c.quote[:240],
                        "label": c.label,
                    }
                )
            return parsed.answer.strip(), citations, engine_used
        except Exception as exc:
            fallback_note = str(exc) if isinstance(exc, RuntimeError) else _classify_gemini_error(exc)

    # Honest deterministic keyword lookup across all accessible facts
    stop = {
        "what", "were", "have", "been", "with", "from", "this", "that", "about",
        "does", "there", "show", "give", "patient", "history", "medical", "records",
        "across", "tell", "list", "please", "compare",
    }
    tokens = [t for t in re.findall(r"[a-z0-9]+", question.lower()) if len(t) >= 3 and t not in stop]
    scored = []
    for f in facts:
        hay = f"{f.get('metric_name', '')} {f.get('category', '')} {f.get('value_text', '')} {f.get('source_quote', '')}".lower()
        score = sum(1 for t in tokens if t in hay)
        if score > 0:
            scored.append((score, f))
    scored.sort(key=lambda x: x[0], reverse=True)
    top = [x[1] for x in scored[:6]]

    if not top and any(w in question.lower() for w in ["conflict", "discrepanc", "mismatch", "differ"]):
        if conflicts:
            lines = [f"Found {len(conflicts)} recorded conflict(s) requiring human review:"]
            for c in conflicts[:5]:
                lines.append(f"• {c['metric_name']} [{c['review_status']}]: {c['description']}")
            eng = _fallback_engine_label("local_evidence_search", fallback_note)
            return "\n".join(lines), [], eng

    if not top and facts:
        top = facts[:5]

    if top:
        lines = [f"Based strictly on the accessible records for {patient_name}:"]
        citations = []
        for f in top:
            vt = str(f["value_text"]).strip()
            un = str(f.get("unit") or "").strip()
            val_display = vt if (not un or vt.lower().endswith(un.lower())) else f"{vt} {un}"
            ref = f" (printed ref: {f['reference_range_text']})" if f.get("reference_range_text") else ""
            dt = f.get("observed_date") or "Undated"
            lines.append(
                f"• [{dt}] {f['metric_name']}: {val_display}{ref} — {f.get('document_title')} (p. {f['source_page']})"
            )
            citations.append(
                {
                    "document_id": f.get("document_id"),
                    "document_title": str(f.get("document_title") or "Report"),
                    "page": int(f["source_page"]),
                    "quote": str(f.get("source_quote") or "")[:200],
                    "label": str(f.get("metric_name") or ""),
                }
            )
        eng = _fallback_engine_label("local_evidence_search", fallback_note)
        return "\n".join(lines), citations, eng

    eng = _fallback_engine_label("local_evidence_search", fallback_note)
    return (
        AI_UNAVAILABLE_MESSAGE
        if fallback_note
        else "No matching evidence was found across the currently accessible medical records for this question.",
        [],
        eng,
    )


def compare_medical_reports(
    report_a_title: str,
    facts_a: List[Dict[str, Any]],
    report_b_title: str,
    facts_b: List[Dict[str, Any]],
) -> Tuple[str, str]:
    """Compares two medical reports objectively using the centralized dual-key Gemini service."""
    fallback_reason: Optional[str] = None
    if settings.gemini_configured:
        from google.genai import types

        prompt = (
            f"{SYSTEM_GUARDRAIL}\n\n"
            f"Compare these two medical reports objectively without diagnosing or recommending treatments.\n"
            "Highlight any differences in numeric values, dosages, or allergy status with exact source pages.\n\n"
            f"REPORT A ({report_a_title}):\n{json.dumps(facts_a[:40], indent=2)}\n\n"
            f"REPORT B ({report_b_title}):\n{json.dumps(facts_b[:40], indent=2)}"
        )
        try:
            resp, engine_used = _execute_gemini_with_failover(
                contents=prompt,
                config=types.GenerateContentConfig(temperature=0.1),
                operation="compare_medical_reports",
            )
            return resp.text.strip(), engine_used
        except Exception as exc:
            fallback_reason = str(exc) if isinstance(exc, RuntimeError) else _classify_gemini_error(exc)

    engine_label = _fallback_engine_label("local_report_comparison", fallback_reason)
    if fallback_reason:
        return AI_UNAVAILABLE_MESSAGE, engine_label
    return (
        f"Loaded {len(facts_a)} fact(s) from '{report_a_title}' and {len(facts_b)} fact(s) from '{report_b_title}'. "
        "Automated comparison requires a configured Gemini API key.",
        engine_label,
    )


def explain_document_translated(
    title: str,
    target_language: str,
    pages: List[Dict[str, Any]],
    facts: List[Dict[str, Any]],
    classification_status: Optional[str] = None,
    classification_reason: Optional[str] = None,
) -> Tuple[str, str]:
    """
    Feature 5: Multilingual Medical Report Explanation.
    Preserves numeric values, units, medicine names, and source page references.
    Uses the centralized dual-key Gemini service.
    """
    if classification_status == "non_medical":
        return (
            f"\"{title}\" is classified as a non-medical document. {classification_reason or ''}".strip(),
            "classification_guard (non_medical)",
        )

    lang = (target_language or "English").strip()
    if lang.lower() in {"english", "en"}:
        return explain_document_simple(
            title, pages, facts, classification_status=classification_status, classification_reason=classification_reason
        )

    fallback_reason: Optional[str] = None
    if settings.gemini_configured:
        from google.genai import types

        facts_text = json.dumps(facts[:40], indent=2)
        pages_text = _select_relevant_pages(pages, max_pages=8, max_chars=24000)
        prompt = (
            f"{SYSTEM_GUARDRAIL}\n\n"
            f"Explain the medical report '{title}' in simple, patient-friendly **{lang}**.\n"
            "STRICT TRANSLATION RULES:\n"
            "- Keep ALL numeric values, measurement units (e.g., mg/dL, %, mIU/L), medicine names (e.g., Metformin), and page citations like (p. 2) in their exact original form.\n"
            "- Clearly note at the top that this is a translated plain-language explanation and NOT the original medical report.\n"
            "- Do NOT diagnose or recommend treatments.\n\n"
            f"EXTRACTED FACTS:\n{facts_text}\n\n"
            f"DOCUMENT TEXT:\n{pages_text}"
        )
        try:
            resp, engine_used = _execute_gemini_with_failover(
                contents=prompt,
                config=types.GenerateContentConfig(temperature=0.2),
                operation="explain_document_translated",
            )
            return resp.text.strip(), engine_used
        except Exception as exc:
            fallback_reason = str(exc) if isinstance(exc, RuntimeError) else _classify_gemini_error(exc)

    engine_label = _fallback_engine_label("local_translation_unavailable", fallback_reason)
    if fallback_reason:
        return f"{AI_UNAVAILABLE_MESSAGE} Translation into {lang} could not be generated right now.", engine_label
    return (
        f"Translation into {lang} requires a configured Gemini API key. Original extracted entries remain available in English.",
        engine_label,
    )


def generate_consultation_questions_ai(
    patient_name: str,
    unclear_facts: List[Dict[str, Any]],
    conflicts: List[Dict[str, Any]],
    journal_entries: List[Dict[str, Any]],
    concern: str = "",
) -> Tuple[List[Dict[str, str]], str]:
    """
    Feature 7: Smart Consultation Question Generator.
    Generates editable, non-diagnostic discussion questions for the doctor visit.
    """
    fallback_reason: Optional[str] = None
    if settings.gemini_configured and (unclear_facts or conflicts or journal_entries or concern.strip()):
        from google.genai import types
        from pydantic import BaseModel, Field

        class _QItem(BaseModel):
            question_text: str
            source_context: str

        class _QOut(BaseModel):
            questions: List[_QItem] = Field(default_factory=list)

        prompt = (
            f"{SYSTEM_GUARDRAIL}\n\n"
            f"Generate 4 to 6 helpful, concise, neutral questions for patient {patient_name} to ask their doctor "
            "during an upcoming consultation, based strictly on unclear report entries, conflicting records, "
            "patient journal observations, and submitted concerns.\n"
            "Do NOT suggest diagnoses, treatments, or dosage changes.\n\n"
            f"UNCLEAR/UNVERIFIED ENTRIES:\n{json.dumps(unclear_facts[:15], indent=2)}\n\n"
            f"CONFLICTS:\n{json.dumps(conflicts[:10], indent=2)}\n\n"
            f"PATIENT JOURNAL:\n{json.dumps(journal_entries[:10], indent=2)}\n\n"
            f"PATIENT CONCERN: {concern.strip() or 'None specified'}"
        )
        try:
            resp, engine_used = _execute_gemini_with_failover(
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    response_schema=_QOut,
                    temperature=0.2,
                ),
                operation="generate_consultation_questions",
            )
            parsed = _QOut.model_validate_json(resp.text)
            return [{"question_text": q.question_text.strip(), "source_context": q.source_context.strip()} for q in parsed.questions if q.question_text.strip()], engine_used
        except Exception as exc:
            fallback_reason = str(exc) if isinstance(exc, RuntimeError) else _classify_gemini_error(exc)

    # Honest deterministic question builder grounded in actual data
    out: List[Dict[str, str]] = []
    for c in conflicts[:3]:
        out.append({
            "question_text": f"My records show different entries for {c['metric_name']}. Could you help confirm which value is current?",
            "source_context": f"Conflict: {c['metric_name']}",
        })
    for f in unclear_facts[:2]:
        out.append({
            "question_text": f"Could you clarify the entry for {f['metric_name']} ({f['value_text']}) noted on page {f['source_page']}?",
            "source_context": f"Unclear entry (p. {f['source_page']})",
        })
    for j in journal_entries[:2]:
        out.append({
            "question_text": f"I recorded '{j['title']}' in my health journal on {j['entry_date']}. Could we discuss this during the visit?",
            "source_context": f"Health journal ({j['entry_date']})",
        })
    if concern.strip():
        out.append({
            "question_text": f"Regarding my concern ('{concern.strip()}'), what additional information from my records should we review?",
            "source_context": "Patient concern",
        })
    if not out:
        out.append({
            "question_text": "Are there any follow-up tests or records I should bring to my next consultation?",
            "source_context": "General consultation prep",
        })
    return out, _fallback_engine_label("local_question_builder", fallback_reason)
