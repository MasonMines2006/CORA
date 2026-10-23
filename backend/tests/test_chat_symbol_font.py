"""Chat must show Symbol-font Greek letters as real letters too.

See test_learning_symbol_font.py for the background: PDF text extraction stores
the Symbol font's ρ as the Private Use code point U+F072. Chat reads the same
chunks, so it has two places to repair them:
- format_documents builds the context the chat LLM answers from.
- process_chunk_data returns chunk text to the frontend's source viewer.

The chunk ids must stay untouched: the frontend looks chunks up by id.
"""

import unittest
from types import SimpleNamespace

from src.QA_integration import format_documents
from src.chunkid_entities import process_chunk_data

GARBLED = "Reactivity () is measured in pcm"
RESTORED = "Reactivity (ρ) is measured in pcm"


class ChatContextSymbolFontTests(unittest.TestCase):
    def test_chat_llm_context_contains_rho_not_private_use_code_point(self):
        # A stand-in for a LangChain retrieval document: only the attributes
        # format_documents reads.
        document = SimpleNamespace(
            page_content=GARBLED,
            metadata={"source": "Lab#2 - Reactor Startup Lab.pdf"},
            state={"query_similarity_score": 0.9},
        )

        context, _, _, _ = format_documents([document], "openai_gpt_4o_mini", {"mode": "vector"})

        self.assertIn(RESTORED, context)
        self.assertNotIn("", context)


class ChatChunkTextSymbolFontTests(unittest.TestCase):
    def test_chunk_text_sent_to_frontend_contains_rho(self):
        records = [
            {
                "doc": {"fileSource": "local file", "fileType": "pdf", "url": None},
                "chunks": [{"id": "abc123", "text": GARBLED, "element_id": "4:x:1"}],
            }
        ]

        chunks = process_chunk_data(records)

        self.assertEqual(chunks[0]["text"], RESTORED)
        # Lookup keys are left exactly as stored.
        self.assertEqual(chunks[0]["id"], "abc123")
        self.assertEqual(chunks[0]["element_id"], "4:x:1")


if __name__ == "__main__":
    unittest.main()
