"""NyAISaathi — legal document understanding prototype.

Uploaded files are processed in memory and are not persisted as case files.
When the user asks for AI analysis or translation, extracted text is sent to
Sarvam through the configured server-side API key. This is not legal advice.
"""
from __future__ import annotations

import os
import re
from typing import Any

from dotenv import load_dotenv
from flask import Flask, jsonify, render_template, request
from werkzeug.exceptions import RequestEntityTooLarge
from werkzeug.utils import secure_filename

from services.ai_service import (
    AIConfigurationError,
    AIProviderError,
    analyse_legal_document,
    answer_document_question,
    create_advocate_prep,
    create_family_summary,
)
from services.demo_service import build_demo_case
from services.document_service import DocumentExtractionError, extract_document, validate_upload
from services.translation_service import TranslationConfigurationError, TranslationError, translate_analysis, translate_text

load_dotenv()

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
app = Flask(
    __name__,
    template_folder=os.path.join(BASE_DIR, "templates"),
    static_folder=os.path.join(BASE_DIR, "static"),
    static_url_path="/static",
)
app.config["MAX_CONTENT_LENGTH"] = int(os.getenv("MAX_UPLOAD_MB", "15")) * 1024 * 1024
app.config["JSON_SORT_KEYS"] = False

MAX_DOCUMENTS_PER_REQUEST = 3
MAX_ANALYSIS_CHARS = 38_000
ALLOWED_LANGUAGES = {"bn-IN", "hi-IN", "en-IN"}


@app.after_request
def add_security_headers(response):
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    response.headers["Cache-Control"] = "no-store"
    return response


@app.get("/")
def index():
    return render_template("index.html")


@app.get("/health")
def health():
    return jsonify({"status": "ok", "service": "NyAISaathi"})


@app.get("/api/config")
def config():
    return jsonify({
        "service": "NyAISaathi",
        "ai_configured": bool(os.getenv("SARVAM_API_KEY", "").strip()),
        "chat_model": os.getenv("SARVAM_CHAT_MODEL", "sarvam-105b"),
        "translation_model": "sarvam-translate:v1",
        "max_upload_mb": int(os.getenv("MAX_UPLOAD_MB", "15")),
        "max_documents": MAX_DOCUMENTS_PER_REQUEST,
        "languages": sorted(ALLOWED_LANGUAGES),
    })


def _normalise_key(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", value.lower()).strip("_")


def compare_analyses(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Flag matching fact keys with differing extracted values, not legal contradictions."""
    collected: dict[str, list[dict[str, Any]]] = {}
    for item in items:
        analysis = item.get("analysis", {})
        fact_rows = list(analysis.get("key_facts", []) or [])
        for date_item in analysis.get("dates", []) or []:
            label_key = _normalise_key(str(date_item.get("label", "date")))
            fact_rows.append({
                "key": f"date_{label_key}",
                "label": date_item.get("label", "Date"),
                "value": date_item.get("date", ""),
                "quote": date_item.get("quote", ""),
                "page": date_item.get("verified_page") or date_item.get("page"),
                "evidence_status": date_item.get("evidence_status", "Needs source check"),
            })
        for fact in fact_rows:
            key = fact.get("key") or _normalise_key(str(fact.get("label", "")))
            value = str(fact.get("value", "")).strip()
            if not key or not value:
                continue
            collected.setdefault(key, []).append({
                "label": fact.get("label", key.replace("_", " ").title()),
                "value": value,
                "file_name": item.get("source_document", {}).get("file_name", "Document"),
                "page": fact.get("verified_page") or fact.get("page"),
                "quote": fact.get("quote", ""),
                "evidence_status": fact.get("evidence_status", "Needs source check"),
            })
    differences = []
    for key, entries in collected.items():
        unique_values = {re.sub(r"\s+", " ", entry["value"]).casefold() for entry in entries}
        if len(entries) > 1 and len(unique_values) > 1:
            differences.append({
                "key": key,
                "label": entries[0]["label"],
                "entries": entries,
                "notice": "Different values were extracted under the same fact label. This is a review flag, not a finding of contradiction; documents may refer to different events or stages.",
            })
    return differences


def find_shared_facts(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    collected: dict[str, list[dict[str, Any]]] = {}
    for item in items:
        analysis = item.get("analysis", {})
        fact_rows = list(analysis.get("key_facts", []) or [])
        for date_item in analysis.get("dates", []) or []:
            label_key = _normalise_key(str(date_item.get("label", "date")))
            fact_rows.append({
                "key": f"date_{label_key}",
                "label": date_item.get("label", "Date"),
                "value": date_item.get("date", ""),
                "page": date_item.get("verified_page") or date_item.get("page"),
            })
        for fact in fact_rows:
            key = fact.get("key") or _normalise_key(str(fact.get("label", "")))
            value = str(fact.get("value", "")).strip()
            if not key or not value:
                continue
            collected.setdefault(key, []).append({
                "label": fact.get("label", key.replace("_", " ").title()),
                "value": value,
                "file_name": item.get("source_document", {}).get("file_name", "Document"),
                "page": fact.get("verified_page") or fact.get("page"),
            })
    shared = []
    for key, entries in collected.items():
        unique_values = {re.sub(r"\s+", " ", entry["value"]).casefold() for entry in entries}
        if len(entries) > 1 and len(unique_values) == 1:
            shared.append({"key": key, "label": entries[0]["label"], "value": entries[0]["value"], "entries": entries})
    return shared


def verify_answer_evidence(answer: dict[str, Any], source_text: str) -> dict[str, Any]:
    """Only return an answer quotation and page when it matches extracted text."""
    quote = str(answer.get("evidence_quote", "")).strip()
    normalise = lambda value: re.sub(r"\s+", " ", str(value)).strip().casefold()
    pages: dict[int, str] = {}
    parts = re.split(r"\[PAGE\s+(\d+)\]\s*", source_text)
    if len(parts) > 1:
        for index in range(1, len(parts) - 1, 2):
            try:
                pages[int(parts[index])] = parts[index + 1]
            except (ValueError, IndexError):
                continue
    else:
        pages[1] = source_text
    matched_page = None
    if quote:
        quote_normalised = normalise(quote)
        for page_number, page_text in pages.items():
            if quote_normalised and quote_normalised in normalise(page_text):
                matched_page = page_number
                break
    if matched_page is not None:
        answer["page"] = matched_page
        answer["evidence_status"] = "Source passage matched"
        answer["verification_required"] = False
    else:
        answer["evidence_quote"] = ""
        answer["page"] = None
        answer["evidence_status"] = "No exact source passage matched"
        answer["verification_required"] = True
        answer["needs_advocate"] = True
        answer["why_verification"] = "The proposed quotation could not be matched to extracted document text. Check the original file and ask a qualified advocate."
    return answer


def _language_payload(payload: dict[str, Any]) -> tuple[str, str] | tuple[None, None]:
    source = str(payload.get("source_language", "en-IN"))
    target = str(payload.get("target_language", "bn-IN"))
    if source not in ALLOWED_LANGUAGES or target not in ALLOWED_LANGUAGES:
        return None, None
    return source, target


@app.post("/api/analyze")
def analyse_uploads():
    files = [file for file in request.files.getlist("documents") if file and file.filename]
    if not files:
        return jsonify({"error": "Choose at least one PDF, DOCX, TXT or image file."}), 400
    if len(files) > MAX_DOCUMENTS_PER_REQUEST:
        return jsonify({"error": f"Upload no more than {MAX_DOCUMENTS_PER_REQUEST} documents at a time."}), 400
    try:
        results = []
        for uploaded in files:
            validate_upload(uploaded)
            extracted = extract_document(uploaded)
            if not extracted["full_text"].strip():
                return jsonify({"error": f"No readable text was found in {uploaded.filename}. Try a clearer scan."}), 422
            analysis_text = extracted["full_text"][:MAX_ANALYSIS_CHARS]
            truncated = len(extracted["full_text"]) > MAX_ANALYSIS_CHARS
            analysis = analyse_legal_document(
                file_name=secure_filename(uploaded.filename or "legal_document"),
                pages=extracted["pages"],
                full_text=analysis_text,
            )
            analysis["analysis_truncated"] = truncated
            if truncated:
                analysis.setdefault("system_warnings", []).append(
                    "The extracted document exceeded the analysis limit. Only its beginning was sent for AI analysis; review the remaining pages manually."
                )
            remaining = MAX_ANALYSIS_CHARS
            browser_pages = []
            for page in extracted["pages"]:
                clipped = str(page.get("text", ""))[:remaining]
                browser_pages.append({"page": page.get("page"), "text": clipped})
                remaining = max(0, remaining - len(clipped))
            results.append({
                "source_document": {
                    "file_name": secure_filename(uploaded.filename or "legal_document"),
                    "page_count": len(extracted["pages"]),
                    "character_count": len(extracted["full_text"]),
                    "extraction_method": extracted["method"],
                    "pages": browser_pages,
                    "full_text": analysis_text,
                },
                "analysis": analysis,
            })
        return jsonify({
            "results": results,
            "comparisons": compare_analyses(results),
            "shared_facts": find_shared_facts(results),
            "privacy": "Uploaded files are processed in memory and are not saved as case files. Extracted text is sent to Sarvam only when AI analysis is requested.",
        })
    except AIConfigurationError as exc:
        return jsonify({"error": str(exc), "code": "AI_NOT_CONFIGURED"}), 503
    except DocumentExtractionError as exc:
        return jsonify({"error": str(exc), "code": "DOCUMENT_EXTRACTION_ERROR"}), 422
    except AIProviderError as exc:
        return jsonify({"error": str(exc), "code": "AI_PROVIDER_ERROR"}), 502
    except Exception:
        app.logger.exception("Unexpected document analysis error")
        return jsonify({"error": "The document could not be analysed. Check the service logs and try again."}), 500


@app.post("/api/translate")
def translate_results():
    payload = request.get_json(silent=True) or {}
    analysis = payload.get("analysis")
    source, target = _language_payload(payload)
    if not isinstance(analysis, dict):
        return jsonify({"error": "No analysis was provided for translation."}), 400
    if source is None or target is None:
        return jsonify({"error": "Choose English, Bengali or Hindi as the source and target language."}), 400
    try:
        translated = translate_analysis(analysis=analysis, source_language=source, target_language=target)
        return jsonify({"analysis": translated, "target_language": target})
    except (AIConfigurationError, TranslationConfigurationError) as exc:
        return jsonify({"error": str(exc), "code": "AI_NOT_CONFIGURED"}), 503
    except TranslationError as exc:
        return jsonify({"error": str(exc), "code": "TRANSLATION_ERROR"}), 502
    except Exception:
        app.logger.exception("Unexpected analysis translation error")
        return jsonify({"error": "The explanation could not be translated. Please retry."}), 500


@app.post("/api/translate-text")
def translate_original_text():
    payload = request.get_json(silent=True) or {}
    text = str(payload.get("text", ""))
    source, target = _language_payload(payload)
    if not text.strip():
        return jsonify({"error": "No extracted document text was provided."}), 400
    if source is None or target is None:
        return jsonify({"error": "Choose English, Bengali or Hindi as the source and target language."}), 400
    if len(text) > 14_000:
        return jsonify({"error": "Translate up to 14,000 characters at a time. Use the original document viewer for remaining pages."}), 413
    try:
        translated_text = translate_text(text, source, target)
        return jsonify({
            "translated_text": translated_text,
            "source_language": source,
            "target_language": target,
            "machine_translation": True,
            "notice": "Machine translation may not preserve every legal nuance. Check important wording against the original and consult a qualified advocate.",
        })
    except TranslationConfigurationError as exc:
        return jsonify({"error": str(exc), "code": "AI_NOT_CONFIGURED"}), 503
    except TranslationError as exc:
        return jsonify({"error": str(exc), "code": "TRANSLATION_ERROR"}), 502
    except Exception:
        app.logger.exception("Unexpected original-text translation error")
        return jsonify({"error": "The original document text could not be translated. Please retry."}), 500


@app.post("/api/ask")
def ask_document():
    payload = request.get_json(silent=True) or {}
    source_text = str(payload.get("source_text", ""))[:MAX_ANALYSIS_CHARS]
    question = str(payload.get("question", "")).strip()
    if len(source_text.strip()) < 20:
        return jsonify({"error": "The source document text is missing. Analyse or load a document first."}), 400
    if not question or len(question) > 700:
        return jsonify({"error": "Enter a question of up to 700 characters."}), 400
    try:
        answer = answer_document_question(source_text=source_text, question=question)
        return jsonify(verify_answer_evidence(answer, source_text))
    except AIConfigurationError as exc:
        return jsonify({"error": str(exc), "code": "AI_NOT_CONFIGURED"}), 503
    except AIProviderError as exc:
        return jsonify({"error": str(exc), "code": "AI_PROVIDER_ERROR"}), 502
    except Exception:
        app.logger.exception("Unexpected document question error")
        return jsonify({"error": "The question could not be answered. Please retry."}), 500


@app.post("/api/family-summary")
def family_summary():
    payload = request.get_json(silent=True) or {}
    source_text = str(payload.get("source_text", ""))[:MAX_ANALYSIS_CHARS]
    analysis = payload.get("analysis", {})
    if len(source_text.strip()) < 20 or not isinstance(analysis, dict):
        return jsonify({"error": "A document analysis is required."}), 400
    try:
        return jsonify(create_family_summary(source_text=source_text, analysis=analysis))
    except AIConfigurationError as exc:
        return jsonify({"error": str(exc), "code": "AI_NOT_CONFIGURED"}), 503
    except AIProviderError as exc:
        return jsonify({"error": str(exc), "code": "AI_PROVIDER_ERROR"}), 502
    except Exception:
        app.logger.exception("Unexpected family summary error")
        return jsonify({"error": "The family-friendly explanation could not be generated."}), 500


@app.post("/api/advocate-prep")
def advocate_preparation():
    payload = request.get_json(silent=True) or {}
    source_text = str(payload.get("source_text", ""))[:MAX_ANALYSIS_CHARS]
    analysis = payload.get("analysis", {})
    if len(source_text.strip()) < 20 or not isinstance(analysis, dict):
        return jsonify({"error": "Analyse a document before generating advocate questions."}), 400
    try:
        return jsonify(create_advocate_prep(source_text=source_text, analysis=analysis))
    except AIConfigurationError as exc:
        return jsonify({"error": str(exc), "code": "AI_NOT_CONFIGURED"}), 503
    except AIProviderError as exc:
        return jsonify({"error": str(exc), "code": "AI_PROVIDER_ERROR"}), 502
    except Exception:
        app.logger.exception("Unexpected advocate preparation error")
        return jsonify({"error": "Advocate questions could not be generated. Please retry."}), 500


@app.get("/api/demo")
def demo():
    return jsonify(build_demo_case())


@app.errorhandler(RequestEntityTooLarge)
def too_large(_error):
    limit_mb = int(os.getenv("MAX_UPLOAD_MB", "15"))
    return jsonify({"error": f"The upload is too large. The current per-request limit is {limit_mb} MB."}), 413


if __name__ == "__main__":
    port = int(os.getenv("PORT", "5000"))
    app.run(host="0.0.0.0", port=port, debug=False)
