# NyAISaathi

**Legal clarity. Human understanding.**

NyAISaathi is a Flask-based legal-document literacy prototype. It extracts text from uploaded digital or scanned documents, requests structured analysis from Sarvam, supports English/Bengali/Hindi translation, and presents eight connected workspaces. The interface uses a dark, high-contrast theme with light typography and responsive navigation.

> This is a legal-awareness and accessibility prototype, not legal advice, legal representation, a court service, or a way to predict case outcomes.

## Eight interactive modules

1. **Document Overview** — plain-language summary, extracted facts, important dates, attention flags and file metadata.
2. **Legal Life Map** — dates, explicitly stated obligations/restrictions and a browser-session discussion checklist.
3. **Evidence & Verification** — clickable findings, original extracted passages, page references and quotation-match status. A source match only confirms that quoted words occur in extracted text; it does not prove authenticity or legal correctness.
4. **Document Comparison** — compare up to three uploaded documents for shared facts and different extracted values. Differences are review flags, not legal findings of contradiction.
5. **Ask Your Document** — document-grounded Q&A with a source quotation checked against extracted text before it is shown as matched.
6. **Contextual Legal Glossary** — terms found in the document plus general learning notes and search.
7. **Family Support Mode** — family-friendly summary, Bengali/Hindi translation, browser voice playback and copying.
8. **Advocate Preparation** — tailored questions generated from document analysis, selectable discussion points, copy and print.

## Project structure

```text
NyAISaathi/
├── app.py
├── Dockerfile
├── render.yaml
├── requirements.txt
├── .env.example
├── .gitignore
├── .dockerignore
├── services/
│   ├── __init__.py
│   ├── ai_service.py
│   ├── demo_service.py
│   ├── document_service.py
│   └── translation_service.py
├── templates/
│   └── index.html
├── static/
│   ├── css/styles.css
│   └── js/app.js
├── samples/
│   └── fictional_bail_order_sample.txt
└── tests/
    └── test_services.py
```

Keep the directory structure intact when uploading to GitHub. `app.py`, `Dockerfile`, `render.yaml` and `requirements.txt` must be at the repository root. Do not upload `.env` or real confidential case documents.

## Deploy directly from a new GitHub repository to Render

1. Download and extract the NyAISaathi ZIP.
2. Create a new GitHub repository named `NyAISaathi`.
3. Upload the **contents** of the extracted `NyAISaathi` folder into the repository root. Do not upload the `.env` file; the ZIP contains only `.env.example` with a placeholder.
4. Open [Render](https://dashboard.render.com/) and choose **New → Blueprint**.
5. Connect the new GitHub repository. Set the Blueprint file path to `render.yaml`.
6. Render reads the Docker runtime and service configuration from the Blueprint. Supply `SARVAM_API_KEY` when prompted, or add it under the service's **Environment** settings.
7. Keep `SARVAM_CHAT_MODEL` set to `sarvam-105b` and `MAX_UPLOAD_MB` set to `15`.
8. Deploy. Render provides the public `onrender.com` URL on the Web Service page.

The included Blueprint uses a Docker-based Render web service. It installs Tesseract and English, Bengali and Hindi OCR language packs as part of the image build. The service name in Render is `nyaisaathi`; the visible product branding is `NyAISaathi`.

## Environment variables

Set these in Render's Environment settings (or in a local `.env` for optional local development):

```env
SARVAM_API_KEY=your_server_side_key
SARVAM_CHAT_MODEL=sarvam-105b
MAX_UPLOAD_MB=15
```

Never commit the real API key. If a key is exposed, revoke it with the provider and create a replacement. The frontend never receives the API key; calls to Sarvam are made server-side.

## Optional local development

```bash
python -m venv .venv
# Windows PowerShell: .venv\Scripts\Activate.ps1
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
python app.py
```

Open `http://127.0.0.1:5000`.

For scanned PDFs and images, the Dockerfile installs Tesseract with English, Bengali and Hindi language packs. A local Windows installation requires Tesseract to be installed separately and available on PATH.

## API routes

- `GET /` — responsive NyAISaathi website
- `GET /health` — health check
- `GET /api/config` — reports whether a Sarvam key is configured (never exposes the key)
- `GET /api/demo` — fictional sample, no AI call required
- `POST /api/analyze` — extract and analyse up to three documents
- `POST /api/translate` — translate structured analysis
- `POST /api/translate-text` — translate extracted original document text
- `POST /api/ask` — document-grounded question answering
- `POST /api/family-summary` — family-friendly explanation
- `POST /api/advocate-prep` — tailored advocate discussion questions

## Prototype constraints and safety

- Uploaded files are processed in memory; this prototype does not save them as case files in a database or persistent upload directory.
- When users request AI analysis, extracted text is sent to Sarvam using the server-side API key. Translation requests also send the selected analysis/text to Sarvam.
- Maximum three documents per comparison request.
- The document extractor limits PDF processing to 20 pages per file. AI analysis context is capped at 38,000 characters; long documents are marked as truncated.
- A source-quotation match only means that the quotation appears in extracted text. It does not establish document authenticity, completeness or legal correctness.
- Machine translation may lose legal nuance. Check important wording against the original and consult a qualified advocate.
- Use fictional or anonymised documents in public demonstrations. Do not upload confidential case files without appropriate authorisation and privacy review.
