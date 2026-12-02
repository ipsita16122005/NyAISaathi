"""Sarvam-Translate adapter with safe sentence-aware chunking.

Sarvam Translate v1 accepts up to 2,000 input characters per request. We keep
chunks below that ceiling to leave headroom and preserve sentence boundaries.
"""

from __future__ import annotations

import copy
import os
import re
from typing import Any

import requests

TRANSLATE_URL = "https://api.sarvam.ai/translate"
MAX_CHUNK_CHARS = 1850
NON_TRANSLATABLE_KEYS = {
    "key", "page", "verified_page", "date_iso", "date", "quote", "evidence_quote",
    "evidence_status", "verification_required", "kind", "status", "level", "file_name",
    "character_count", "page_count", "extraction_method", "document_id", "id", "value",
    "source_language", "target_language", "analysis_truncated", "model", "request_id",
}
STRING_ARRAY_KEYS = {"summary_bullets", "lawyer_questions", "what_the_document_says", "questions_to_ask", "system_warnings"}


class TranslationError(RuntimeError):
    pass


class TranslationConfigurationError(TranslationError):
    pass


def _get_key() -> str:
    key = os.getenv("SARVAM_API_KEY", "").strip()
    if not key:
        raise TranslationConfigurationError(
            "Translation is not connected. Add SARVAM_API_KEY to your local .env file and Render Environment settings."
        )
    return key


def split_text(text: str, max_chars: int = MAX_CHUNK_CHARS) -> list[str]:
    """Split text at paragraph/sentence/word boundaries, never over max_chars."""
    clean = str(text or "").strip()
    if not clean:
        return []
    if len(clean) <= max_chars:
        return [clean]

    sentences = re.split(r"(?<=[.!?।])\s+|\n+", clean)
    chunks: list[str] = []
    current = ""

    def flush() -> None:
        nonlocal current
        if current.strip():
            chunks.append(current.strip())
        current = ""

    for sentence in sentences:
        sentence = sentence.strip()
        if not sentence:
            continue
        if len(sentence) > max_chars:
            flush()
            words = sentence.split()
            piece = ""
            for word in words:
                candidate = f"{piece} {word}".strip()
                if len(candidate) <= max_chars:
                    piece = candidate
                else:
                    if piece:
                        chunks.append(piece)
                    # A single token may itself be longer than max_chars.
                    while len(word) > max_chars:
                        chunks.append(word[:max_chars])
                        word = word[max_chars:]
                    piece = word
            if piece:
                chunks.append(piece)
            continue
        candidate = f"{current} {sentence}".strip()
        if len(candidate) <= max_chars:
            current = candidate
        else:
            flush()
            current = sentence
    flush()
    return chunks


def translate_text(text: str, source_language: str, target_language: str) -> str:
    if not str(text or "").strip() or source_language == target_language:
        return str(text or "")

    headers = {
        "api-subscription-key": _get_key(),
        "Content-Type": "application/json",
    }
    translated_chunks: list[str] = []
    for chunk in split_text(text):
        payload = {
            "input": chunk,
            "source_language_code": source_language,
            "target_language_code": target_language,
            "model": "sarvam-translate:v1",
            "mode": "formal",
            "numerals_format": "international",
        }
        try:
            response = requests.post(TRANSLATE_URL, headers=headers, json=payload, timeout=60)
        except requests.RequestException as exc:
            raise TranslationError("Could not reach Sarvam Translate. Check your internet connection and try again.") from exc

        if response.status_code == 403:
            raise TranslationError("Sarvam rejected the API key or translation access. Check your Sarvam dashboard.")
        if response.status_code == 429:
            raise TranslationError("Sarvam translation rate/credit limit reached. Check your available credits and retry.")
        if response.status_code >= 400:
            try:
                message = response.json().get("error", {}).get("message", "")
            except (ValueError, AttributeError):
                message = ""
            raise TranslationError(f"Translation failed (HTTP {response.status_code}). {message}".strip())
        try:
            result = response.json()["translated_text"]
        except (ValueError, KeyError, TypeError) as exc:
            raise TranslationError("Sarvam returned an unexpected translation response.") from exc
        translated_chunks.append(str(result).strip())

    return "\n\n".join(translated_chunks)


def _translate_tree(value: Any, source_language: str, target_language: str, key: str | None = None) -> Any:
    if isinstance(value, dict):
        result: dict[str, Any] = {}
        for child_key, child_value in value.items():
            result[child_key] = _translate_tree(child_value, source_language, target_language, child_key)
        return result

    if isinstance(value, list):
        if key in STRING_ARRAY_KEYS:
            return [translate_text(item, source_language, target_language) if isinstance(item, str) else item for item in value]
        return [_translate_tree(item, source_language, target_language, key) for item in value]

    if isinstance(value, str) and key not in NON_TRANSLATABLE_KEYS:
        return translate_text(value, source_language, target_language)
    return value


def translate_analysis(*, analysis: dict[str, Any], source_language: str, target_language: str) -> dict[str, Any]:
    """Return a translated copy; the original analysis object remains untouched."""
    if source_language == target_language:
        return copy.deepcopy(analysis)
    translated = _translate_tree(analysis, source_language, target_language)
    if not isinstance(translated, dict):
        raise TranslationError("Could not translate the supplied analysis structure.")
    translated["_translated_language"] = target_language
    return translated
