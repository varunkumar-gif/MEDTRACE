"""Comprehensive mocked test suite for Primary -> Secondary Gemini API key failover.
Tests all 10 required scenarios without making live quota-consuming requests or exposing secrets.
"""
import json
import sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, r"c:\MEDTRACE\backend")

from app.config import BACKEND_DIR, settings
from app.services import gemini_service as gs
from app.services.pdf_extractor import extract_document_pages


class FakeAPIError(Exception):
    def __init__(self, message: str, code: int = None, retry_after: str = None):
        super().__init__(message)
        self.code = code
        if retry_after is not None:
            self.response = SimpleNamespace(status_code=code, headers={"Retry-After": retry_after})
        else:
            self.response = None


def fake_resp(text: str):
    return SimpleNamespace(text=text)


def configure_keys(primary="FAKE_PRIMARY_KEY_111", secondary="FAKE_SECONDARY_KEY_222", failover=True):
    settings.gemini_primary_api_key = primary
    settings.gemini_secondary_api_key = secondary
    settings.gemini_api_key = ""
    settings.gemini_primary_model = "gemini-2.5-flash"
    settings.gemini_secondary_model = "gemini-2.5-flash"
    settings.gemini_api_failover_enabled = failover


def run_tests():
    # Save originals
    orig = (
        settings.gemini_primary_api_key,
        settings.gemini_secondary_api_key,
        settings.gemini_api_key,
        settings.gemini_primary_model,
        settings.gemini_secondary_model,
        settings.gemini_api_failover_enabled,
    )
    sample_pdf = BACKEND_DIR / "sample_reports" / "Annual_Lipid_Check_Sample_Upload.pdf"
    pages = extract_document_pages(sample_pdf, "application/pdf")

    try:
        # 1. Primary API working successfully
        configure_keys()
        calls = []

        def fake_client_1(api_key):
            def gen(model, contents, config):
                calls.append(("ok", api_key, model))
                return fake_resp("Plain explanation (p. 1).")
            return SimpleNamespace(models=SimpleNamespace(generate_content=gen))

        with patch.object(gs, "_get_client_for_key", side_effect=fake_client_1):
            txt, eng = gs.explain_document_simple("Lab", pages, [{"metric_name": "HbA1c", "value_text": "6.1", "unit": "%", "source_page": 1}])
        assert eng == "gemini (primary: gemini-2.5-flash)", eng
        assert len(calls) == 1 and calls[0][1] == "FAKE_PRIMARY_KEY_111"
        print("[PASS] 1. Primary API working successfully")

        # 2. Primary API quota exceeded (429) -> Secondary API working
        configure_keys()
        calls = []

        def fake_client_2(api_key):
            def gen(model, contents, config):
                calls.append(api_key)
                if api_key == "FAKE_PRIMARY_KEY_111":
                    raise FakeAPIError("429 RESOURCE_EXHAUSTED: Quota exceeded", code=429, retry_after="0.01")
                return fake_resp("Recovered via secondary (p. 1).")
            return SimpleNamespace(models=SimpleNamespace(generate_content=gen))

        with patch.object(gs, "_get_client_for_key", side_effect=fake_client_2):
            txt, eng = gs.explain_document_simple("Lab", pages, [{"metric_name": "HbA1c", "value_text": "6.1", "unit": "%", "source_page": 1}])
        assert eng == "gemini (secondary: gemini-2.5-flash)", eng
        assert txt == "Recovered via secondary (p. 1)."
        assert calls == ["FAKE_PRIMARY_KEY_111", "FAKE_SECONDARY_KEY_222"], calls
        print("[PASS] 2. Primary 429 quota exceeded -> seamless Secondary failover")

        # 3. Primary API temporarily unavailable (503) -> retries Primary once with backoff -> Secondary succeeds
        configure_keys()
        calls = []

        def fake_client_3(api_key):
            def gen(model, contents, config):
                calls.append(api_key)
                if api_key == "FAKE_PRIMARY_KEY_111":
                    raise FakeAPIError("503 Service Unavailable", code=503, retry_after="0.01")
                return fake_resp("Secondary handled 503.")
            return SimpleNamespace(models=SimpleNamespace(generate_content=gen))

        with patch.object(gs, "_get_client_for_key", side_effect=fake_client_3), patch.object(gs.time, "sleep") as slp:
            txt, eng = gs.explain_document_simple("Lab", pages, [{"metric_name": "HbA1c", "value_text": "6.1", "unit": "%", "source_page": 1}])
        assert eng == "gemini (secondary: gemini-2.5-flash)", eng
        assert calls.count("FAKE_PRIMARY_KEY_111") == 2  # 1 initial + 1 transient retry
        assert calls[-1] == "FAKE_SECONDARY_KEY_222"
        assert slp.called, "Expected exponential/Retry-After backoff sleep"
        print("[PASS] 3. Primary 503 temporary outage -> backoff retry -> Secondary failover")

        # 4. Both API keys failing -> honest fallback + simple unavailable message
        configure_keys()

        def fake_client_4(api_key):
            def gen(model, contents, config):
                if api_key == "FAKE_PRIMARY_KEY_111":
                    raise FakeAPIError("429 Quota exceeded", code=429)
                raise FakeAPIError("503 Unavailable", code=503)
            return SimpleNamespace(models=SimpleNamespace(generate_content=gen))

        with patch.object(gs, "_get_client_for_key", side_effect=fake_client_4), patch.object(gs.time, "sleep"):
            qa, eng = gs.answer_document_question("Lab", "Any unrelated xyzzy query?", pages, [])
        assert qa.answer == gs.AI_UNAVAILABLE_MESSAGE, qa.answer
        assert "primary: quota_exceeded" in eng and "secondary: temporary_service_error" in eng, eng
        assert "FAKE_PRIMARY_KEY_111" not in eng and "FAKE_SECONDARY_KEY_222" not in eng
        print("[PASS] 4. Both keys failing -> clean unavailable message & redacted fallback label")

        # 5. Invalid primary API key (401) -> MUST NOT unnecessarily switch to Secondary
        configure_keys()
        calls = []

        def fake_client_5(api_key):
            def gen(model, contents, config):
                calls.append(api_key)
                raise FakeAPIError("401 UNAUTHENTICATED: API key not valid: FAKE_PRIMARY_KEY_111", code=401)
            return SimpleNamespace(models=SimpleNamespace(generate_content=gen))

        with patch.object(gs, "_get_client_for_key", side_effect=fake_client_5):
            qa, eng = gs.answer_document_question("Lab", "Any unrelated xyzzy?", pages, [])
        assert calls == ["FAKE_PRIMARY_KEY_111"], f"Should NOT switch on 401 auth error! Got {calls}"
        assert "invalid_api_key" in eng and "FAKE_PRIMARY_KEY_111" not in eng, eng
        print("[PASS] 5. Invalid Primary key (401) -> no unnecessary failover & key redacted")

        # 6. Invalid secondary API key after Primary 429
        configure_keys()

        def fake_client_6(api_key):
            def gen(model, contents, config):
                if api_key == "FAKE_PRIMARY_KEY_111":
                    raise FakeAPIError("429 RESOURCE_EXHAUSTED", code=429)
                raise FakeAPIError("401 API key not valid", code=401)
            return SimpleNamespace(models=SimpleNamespace(generate_content=gen))

        with patch.object(gs, "_get_client_for_key", side_effect=fake_client_6):
            qa, eng = gs.answer_document_question("Lab", "Any unrelated xyzzy?", pages, [])
        assert "primary: quota_exceeded" in eng and "secondary: invalid_api_key" in eng, eng
        print("[PASS] 6. Primary 429 + invalid Secondary key (401) -> both error categories reported")

        # 7. Both API keys missing -> honest local fallback
        configure_keys(primary="", secondary="")
        res, eng = gs.extract_medical_facts(sample_pdf, "application/pdf", pages, "2026-11-10")
        assert "no GEMINI_API_KEY" in eng, eng
        assert len(res.facts) >= 5
        print(f"[PASS] 7. Both keys missing -> honest local parser ({len(res.facts)} facts)")

        # 8. Normal document extraction via failover AND automatic Primary recovery on next request
        configure_keys()
        primary_down = [True]
        calls = []
        valid_extract = json.dumps({
            "summary": "Synthetic lipid report.",
            "document_classification": "lab_report",
            "classification_status": "medical",
            "classification_reason": "Lab panel measurements present.",
            "detected_category": "lab_report",
            "report_date_detected": "2026-11-10",
            "facts": [{
                "category": "lab_result",
                "metric_name": "HbA1c",
                "value_text": "6.1",
                "numeric_value": 6.1,
                "unit": "%",
                "reference_range_text": "4.0 - 5.6 %",
                "observed_date": "2026-11-10",
                "source_page": 1,
                "source_quote": "HbA1c: 6.1 % (Reference Range: 4.0 - 5.6 %)",
            }],
        })

        def fake_client_8(api_key):
            def gen(model, contents, config):
                calls.append(api_key)
                if api_key == "FAKE_PRIMARY_KEY_111" and primary_down[0]:
                    raise FakeAPIError("429 Quota exceeded", code=429)
                return fake_resp(valid_extract)
            return SimpleNamespace(models=SimpleNamespace(generate_content=gen))

        with patch.object(gs, "_get_client_for_key", side_effect=fake_client_8):
            r1, e1 = gs.extract_medical_facts(sample_pdf, "application/pdf", pages, "2026-11-10")
            assert e1 == "gemini (secondary: gemini-2.5-flash)" and len(r1.facts) == 1
            # Simulate Primary recovering
            primary_down[0] = False
            r2, e2 = gs.extract_medical_facts(sample_pdf, "application/pdf", pages, "2026-11-10")
            assert e2 == "gemini (primary: gemini-2.5-flash)" and len(r2.facts) == 1
        print("[PASS] 8. Extraction via Secondary failover + automatic Primary recovery verified")

        # 9. AI Clinical History Chat + Report Comparison after failover
        configure_keys()
        chat_json = json.dumps({
            "answer": "HbA1c was 6.1% on Nov 10, 2026.",
            "citations": [{"document_id": "d1", "document_title": "Lipid Check", "page": 1, "quote": "HbA1c: 6.1 %", "label": "HbA1c"}],
        })

        def fake_client_9(api_key):
            def gen(model, contents, config):
                if api_key == "FAKE_PRIMARY_KEY_111":
                    raise FakeAPIError("429 rate limit", code=429)
                txt = chat_json if config and getattr(config, "response_schema", None) else "HbA1c increased from 6.1% to 6.4%."
                return fake_resp(txt)
            return SimpleNamespace(models=SimpleNamespace(generate_content=gen))

        facts_d = [{"document_id": "d1", "document_title": "Lipid Check", "category": "lab_result", "metric_name": "HbA1c", "value_text": "6.1", "unit": "%", "source_page": 1, "source_quote": "HbA1c: 6.1 %"}]
        with patch.object(gs, "_get_client_for_key", side_effect=fake_client_9):
            ans, cits, eng_c = gs.answer_clinical_history_question("Demo", "What was HbA1c?", facts_d, [])
            cmp_txt, eng_cmp = gs.compare_medical_reports("Report A", facts_d, "Report B", facts_d)
        assert eng_c == "gemini (secondary: gemini-2.5-flash)" and len(cits) == 1
        assert eng_cmp == "gemini (secondary: gemini-2.5-flash)" and "6.1%" in cmp_txt
        print("[PASS] 9. Clinical History Chat & Report Comparison succeeded via Secondary failover")

        # 10. Secret redaction check
        configure_keys(primary="SECRET_ALPHA_XYZ", secondary="SECRET_BETA_XYZ")
        redacted = gs._redact_secret("err with SECRET_ALPHA_XYZ and SECRET_BETA_XYZ")
        assert "SECRET_ALPHA_XYZ" not in redacted and "SECRET_BETA_XYZ" not in redacted
        print("[PASS] 10. Secret redaction verified for both Primary and Secondary keys")

    finally:
        (
            settings.gemini_primary_api_key,
            settings.gemini_secondary_api_key,
            settings.gemini_api_key,
            settings.gemini_primary_model,
            settings.gemini_secondary_model,
            settings.gemini_api_failover_enabled,
        ) = orig

    print("\nALL 10 GEMINI DUAL-KEY FAILOVER TESTS PASSED!")


if __name__ == "__main__":
    run_tests()
