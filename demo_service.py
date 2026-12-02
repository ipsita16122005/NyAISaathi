"""Fictional case data for a no-API-key guided demo."""

from __future__ import annotations


def build_demo_case():
    pages = [
        {
            "page": 1,
            "text": (
                "FICTIONAL TRAINING SAMPLE — NOT A REAL COURT ORDER\n"
                "IN THE COURT OF THE JUDICIAL MAGISTRATE, SAMPLE DISTRICT\n"
                "Illustrative Case No.: DEMO/2026/014\n"
                "Order date: 18 November 2026\n"
                "Applicant: A.B. (fictional)\n"
                "The application for release on bail is allowed, subject to the conditions set out below.\n"
                "The applicant shall execute a personal bond of Rs. 10,000 with one surety for the like amount.\n"
                "The applicant shall attend the Court on each date fixed in the matter."
            ),
        },
        {
            "page": 2,
            "text": (
                "FICTIONAL TRAINING SAMPLE — NOT A REAL COURT ORDER\n"
                "The applicant shall not directly or indirectly contact or threaten any witness named in the case.\n"
                "The applicant shall not leave the territorial jurisdiction of the Court without prior permission of the Court.\n"
                "The next date of hearing is listed as 14 December 2026.\n"
                "Any question about the meaning or practical application of these conditions should be placed before the applicant's advocate.\n"
                "This sample is created only to demonstrate document understanding and must not be relied upon in any real matter."
            ),
        },
    ]
    analysis = {
        "document_type": "Illustrative bail order",
        "document_overview": "This is a fictional two-page training example of a bail order. It states that bail is allowed subject to a personal bond, a surety, court attendance and two restrictions. It also lists a next hearing date.",
        "summary_bullets": [
            "The fictional order says the bail application is allowed, subject to conditions.",
            "It specifies a personal bond of Rs. 10,000 and one surety for the same amount.",
            "It says the applicant must attend each court date.",
            "It includes restrictions about contacting witnesses and leaving the court's territorial jurisdiction.",
            "The listed next hearing date is 14 December 2026.",
        ],
        "key_facts": [
            {"key": "case_number", "label": "Illustrative case number", "value": "DEMO/2026/014", "quote": "Illustrative Case No.: DEMO/2026/014", "page": 1, "evidence_status": "Source passage matched", "verified_page": 1, "verification_required": False},
            {"key": "accused_name", "label": "Applicant", "value": "A.B. (fictional)", "quote": "Applicant: A.B. (fictional)", "page": 1, "evidence_status": "Source passage matched", "verified_page": 1, "verification_required": False},
            {"key": "order_date", "label": "Order date", "value": "18 November 2026", "quote": "Order date: 18 November 2026", "page": 1, "evidence_status": "Source passage matched", "verified_page": 1, "verification_required": False},
        ],
        "obligations": [
            {"title": "Execute a personal bond and surety", "plain_language": "The sample order specifies a personal bond of Rs. 10,000 and one surety for the same amount.", "kind": "must_do", "status": "explicit_in_document", "quote": "The applicant shall execute a personal bond of Rs. 10,000 with one surety for the like amount.", "page": 1, "evidence_status": "Source passage matched", "verified_page": 1, "verification_required": False},
            {"title": "Attend each court date", "plain_language": "The sample order says the applicant must attend Court on each date fixed in the matter.", "kind": "must_do", "status": "explicit_in_document", "quote": "The applicant shall attend the Court on each date fixed in the matter.", "page": 1, "evidence_status": "Source passage matched", "verified_page": 1, "verification_required": False},
            {"title": "Do not contact or threaten witnesses", "plain_language": "The sample order includes a restriction on direct or indirect contact with named witnesses.", "kind": "must_not_do", "status": "explicit_in_document", "quote": "The applicant shall not directly or indirectly contact or threaten any witness named in the case.", "page": 2, "evidence_status": "Source passage matched", "verified_page": 2, "verification_required": False},
            {"title": "Do not leave the stated jurisdiction without permission", "plain_language": "The sample order says prior Court permission is required before leaving the territorial jurisdiction.", "kind": "must_not_do", "status": "explicit_in_document", "quote": "The applicant shall not leave the territorial jurisdiction of the Court without prior permission of the Court.", "page": 2, "evidence_status": "Source passage matched", "verified_page": 2, "verification_required": False},
        ],
        "dates": [
            {"label": "Order date", "date": "18 November 2026", "date_iso": "2026-11-18", "description": "Date written on the sample order.", "quote": "Order date: 18 November 2026", "page": 1, "evidence_status": "Source passage matched", "verified_page": 1, "verification_required": False},
            {"label": "Next hearing", "date": "14 December 2026", "date_iso": "2026-12-14", "description": "The next hearing date listed in the sample order.", "quote": "The next date of hearing is listed as 14 December 2026.", "page": 2, "evidence_status": "Source passage matched", "verified_page": 2, "verification_required": False},
        ],
        "legal_terms": [
            {"term": "Bail", "explanation": "A court-authorised release from custody while the case continues, subject to the court's directions. The precise legal effect depends on the actual order and case.", "quote": "The application for release on bail is allowed, subject to the conditions set out below.", "page": 1, "evidence_status": "Source passage matched", "verified_page": 1, "verification_required": False},
            {"term": "Surety", "explanation": "A person who gives the assurance or security described in the court order. Ask an advocate about the required documents and responsibilities.", "quote": "with one surety for the like amount", "page": 1, "evidence_status": "Source passage matched", "verified_page": 1, "verification_required": False},
        ],
        "missing_information": [
            {"item": "Practical process and documents for the surety", "status": "unclear", "reason": "The sample gives an amount and number of sureties but does not list the supporting documents or filing process.", "verification_prompt": "Ask the advocate or court registry what documents and steps are required for the surety in the actual matter.", "quote": "one surety for the like amount", "page": 1, "evidence_status": "Source passage matched", "verified_page": 1, "verification_required": False},
        ],
        "red_flags": [
            {"title": "Pay attention to the witness-contact restriction", "description": "This is an express restriction in the fictional sample. Ask an advocate how it applies to the actual circumstances; do not infer its scope beyond the written order.", "level": "attention", "quote": "The applicant shall not directly or indirectly contact or threaten any witness named in the case.", "page": 2, "evidence_status": "Source passage matched", "verified_page": 2, "verification_required": False},
        ],
        "next_steps_to_discuss": [
            {"step": "Confirm the next hearing date against the latest court record.", "reason": "The sample order lists a date; this should be checked with the advocate or court record before relying on it.", "quote": "The next date of hearing is listed as 14 December 2026.", "page": 2, "evidence_status": "Source passage matched", "verified_page": 2, "verification_required": False},
            {"step": "Ask the advocate about the surety documents and filing process.", "reason": "The sample states the bond and surety amounts but does not list the paperwork process.", "quote": "The applicant shall execute a personal bond of Rs. 10,000 with one surety for the like amount.", "page": 1, "evidence_status": "Source passage matched", "verified_page": 1, "verification_required": False},
        ],
        "lawyer_questions": [
            "Which documents are required for the surety in the actual matter?",
            "How should the listed hearing date be confirmed with the Court?",
            "How should the restriction on contacting witnesses be understood in the actual circumstances?",
            "What is the correct process for seeking permission to leave the territorial jurisdiction, if needed?",
        ],
        "general_caveat": "This is a fictional training sample, not a real court order or legal advice. Never rely on sample conditions in a real case.",
        "analysis_truncated": False,
    }
    return {
        "results": [
            {
                "source_document": {
                    "file_name": "fictional_bail_order_sample.txt",
                    "page_count": len(pages),
                    "character_count": sum(len(p["text"]) for p in pages),
                    "extraction_method": "Preloaded fictional sample (no upload required)",
                    "pages": pages,
                    "full_text": "\n\n".join(f"[PAGE {p['page']}]\n{p['text']}" for p in pages),
                },
                "analysis": analysis,
            }
        ],
        "comparisons": [],
        "shared_facts": [],
        "privacy": "The demo sample is fictional. Uploaded files are not involved in this demo.",
        "demo": True,
    }
