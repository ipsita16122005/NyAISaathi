import unittest

from services.translation_service import split_text
from app import compare_analyses


class TranslationChunkTests(unittest.TestCase):
    def test_chunks_stay_under_provider_limit(self):
        text = ("This is a legal sentence. " * 250) + ("শেষ বাক্য। " * 120)
        chunks = split_text(text, max_chars=1850)
        self.assertTrue(chunks)
        self.assertTrue(all(len(chunk) <= 1850 for chunk in chunks))
        self.assertGreater(len(chunks), 1)

    def test_short_text_is_not_changed(self):
        self.assertEqual(split_text("Short text."), ["Short text."])


class ComparisonTests(unittest.TestCase):
    def test_flags_different_case_number_values(self):
        items = [
            {"source_document": {"file_name": "fir.pdf"}, "analysis": {"key_facts": [{"key": "case_number", "label": "Case number", "value": "FIR/01"}]}},
            {"source_document": {"file_name": "order.pdf"}, "analysis": {"key_facts": [{"key": "case_number", "label": "Case number", "value": "FIR/02"}]}},
        ]
        result = compare_analyses(items)
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]["key"], "case_number")

    def test_same_value_is_not_flagged(self):
        items = [
            {"source_document": {"file_name": "fir.pdf"}, "analysis": {"key_facts": [{"key": "case_number", "label": "Case number", "value": "FIR/01"}]}},
            {"source_document": {"file_name": "order.pdf"}, "analysis": {"key_facts": [{"key": "case_number", "label": "Case number", "value": "FIR/01"}]}},
        ]
        self.assertEqual(compare_analyses(items), [])


if __name__ == "__main__":
    unittest.main()
