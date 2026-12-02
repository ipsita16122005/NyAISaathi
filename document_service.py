"""In-memory extraction for PDF, DOCX, TXT, and image files."""

from __future__ import annotations

import io
import os
from typing import Any

import fitz  # PyMuPDF
import pytesseract
from PIL import Image, ImageOps
from docx import Document
from werkzeug.datastructures import FileStorage
from werkzeug.utils import secure_filename

ALLOWED_EXTENSIONS = {"pdf", "docx", "txt", "png", "jpg", "jpeg", "webp", "tif", "tiff"}
MAX_PAGES = 20


class DocumentExtractionError(RuntimeError):
    pass


def validate_upload(uploaded: FileStorage) -> None:
    filename = secure_filename(uploaded.filename or "")
    if not filename or "." not in filename:
        raise DocumentExtractionError("The uploaded file has no valid filename.")
    extension = filename.rsplit(".", 1)[1].lower()
    if extension not in ALLOWED_EXTENSIONS:
        raise DocumentExtractionError(
            f"Unsupported file type for {filename}. Use PDF, DOCX, TXT, PNG, JPG, WEBP or TIFF."
        )


def _ocr_image(image: Image.Image) -> str:
    image = ImageOps.exif_transpose(image).convert("RGB")
    # eng+ben+hin supports the three prototype UI languages. Tesseract will
    # use whichever language packs are installed in the local/Render runtime.
    try:
        return pytesseract.image_to_string(image, lang="eng+ben+hin", config="--psm 3")
    except pytesseract.TesseractNotFoundError as exc:
        raise DocumentExtractionError(
            "Tesseract OCR is not installed. Follow the local setup or use the supplied Dockerfile on Render."
        ) from exc
    except pytesseract.TesseractError as exc:
        raise DocumentExtractionError(
            "Tesseract could not load the required language data. Install the English (eng), Bengali (ben) and Hindi (hin) language packs."
        ) from exc


def extract_document(uploaded: FileStorage) -> dict[str, Any]:
    filename = secure_filename(uploaded.filename or "document")
    extension = filename.rsplit(".", 1)[1].lower()
    file_bytes = uploaded.read()
    uploaded.stream.seek(0)
    if not file_bytes:
        raise DocumentExtractionError(f"{filename} is empty.")

    pages: list[dict[str, Any]] = []
    methods: set[str] = set()

    try:
        if extension == "pdf":
            with fitz.open(stream=file_bytes, filetype="pdf") as pdf:
                if pdf.page_count > MAX_PAGES:
                    raise DocumentExtractionError(
                        f"{filename} has {pdf.page_count} pages. The prototype limit is {MAX_PAGES} pages per PDF."
                    )
                for index, page in enumerate(pdf, start=1):
                    text = page.get_text("text", sort=True).strip()
                    if len(text) < 35:
                        pix = page.get_pixmap(matrix=fitz.Matrix(2.0, 2.0), alpha=False)
                        image = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
                        ocr_text = _ocr_image(image).strip()
                        if len(ocr_text) > len(text):
                            text = ocr_text
                            methods.add("OCR")
                        else:
                            methods.add("PDF text extraction")
                    else:
                        methods.add("PDF text extraction")
                    pages.append({"page": index, "text": text})

        elif extension == "docx":
            document = Document(io.BytesIO(file_bytes))
            text_parts = [p.text.strip() for p in document.paragraphs if p.text.strip()]
            for table in document.tables:
                for row in table.rows:
                    cells = [cell.text.strip() for cell in row.cells if cell.text.strip()]
                    if cells:
                        text_parts.append(" | ".join(cells))
            pages.append({"page": 1, "text": "\n".join(text_parts)})
            methods.add("DOCX text extraction")

        elif extension == "txt":
            try:
                text = file_bytes.decode("utf-8-sig")
            except UnicodeDecodeError:
                text = file_bytes.decode("utf-8", errors="replace")
            pages.append({"page": 1, "text": text.strip()})
            methods.add("TXT text extraction")

        else:
            with Image.open(io.BytesIO(file_bytes)) as image:
                pages.append({"page": 1, "text": _ocr_image(image).strip()})
            methods.add("Image OCR")

    except DocumentExtractionError:
        raise
    except (fitz.FileDataError, fitz.EmptyFileError) as exc:
        raise DocumentExtractionError(f"{filename} could not be opened as a valid PDF.") from exc
    except Exception as exc:
        raise DocumentExtractionError(f"Could not read {filename}. Check that the file is valid and not password-protected.") from exc

    full_text = "\n\n".join(
        f"[PAGE {p['page']}]\n{p['text']}" for p in pages if p.get("text", "").strip()
    )
    return {
        "pages": pages,
        "full_text": full_text,
        "method": " + ".join(sorted(methods)) or "Unknown",
    }
