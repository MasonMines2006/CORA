"""Chat says plainly when the published material doesn't cover a question.

The bug (2026-10-19): retrieval found 3 loosely related passages, the model
replied "I'm sorry, but I don't have information about decay heat...", and the
Ask screen still showed "Grounded in 3 published passages". The screen only
looked at whether sources came back, never at whether the model used them.

The fix is a contract between the prompt and the server:
- The chat prompt tells the model to start a reply it can't ground with the
  exact marker [NOT_IN_MATERIAL].
- The server strips the marker and sends info.grounded = False, so the screen
  shows its "not in the material" state.
- If a model forgets the marker, a short list of refusal phrases in the first
  sentence is the backup.

No Neo4j or LLM is used: the retrieval and generation steps are patched.
"""

import unittest
from unittest.mock import MagicMock, patch

from src import QA_integration
from src.chat_grounding import NOT_IN_MATERIAL_MARKER, read_grounding
from src.shared.constants import CHAT_SYSTEM_TEMPLATE


class ReadGroundingTests(unittest.TestCase):
    def test_a_normal_answer_is_grounded(self):
        text, grounded = read_grounding("Decay heat is the heat released by fission products after shutdown.")

        self.assertTrue(grounded)
        self.assertEqual(text, "Decay heat is the heat released by fission products after shutdown.")

    def test_the_marker_means_not_grounded_and_is_removed(self):
        text, grounded = read_grounding(f"{NOT_IN_MATERIAL_MARKER} The published material doesn't cover decay heat.")

        self.assertFalse(grounded)
        self.assertEqual(text, "The published material doesn't cover decay heat.")

    def test_a_marker_anywhere_is_removed(self):
        text, grounded = read_grounding(f"Sorry. {NOT_IN_MATERIAL_MARKER} Not covered.")

        self.assertFalse(grounded)
        self.assertNotIn(NOT_IN_MATERIAL_MARKER, text)

    def test_the_real_reply_from_the_bug_is_not_grounded(self):
        # Exactly what Groq's model said, without any marker.
        _, grounded = read_grounding(
            "I'm sorry, but I don't have information about decay heat in the provided material. "
            "Is there something else I can help you with?"
        )

        self.assertFalse(grounded)

    def test_common_refusals_are_spotted_without_the_marker(self):
        for reply in (
            "I don't have that information right now.",
            "I do not have enough information in the context to answer that.",
            "The provided material doesn't cover xenon poisoning.",
            "That topic isn't covered in the published material.",
            "I couldn't find any relevant documents to answer your question.",
        ):
            with self.subTest(reply=reply):
                self.assertFalse(read_grounding(reply)[1])

    def test_a_grounded_answer_that_mentions_a_gap_later_stays_grounded(self):
        # Only the opening sentence decides; an answer can admit a small gap and still be grounded.
        _, grounded = read_grounding(
            "A scram inserts all control rods to shut the reactor down. "
            "The material doesn't have information about the exact insertion time."
        )

        self.assertTrue(grounded)

    def test_empty_text_is_not_grounded(self):
        self.assertFalse(read_grounding("   ")[1])


class PromptContractTests(unittest.TestCase):
    def test_the_chat_prompt_asks_for_the_marker(self):
        self.assertIn(NOT_IN_MATERIAL_MARKER, CHAT_SYSTEM_TEMPLATE)


class ChatResponseTests(unittest.TestCase):
    """process_chat_response passes the flag on and never stores the marker."""

    def setUp(self):
        patches = [
            patch.object(QA_integration, "setup_chat", return_value=(MagicMock(), MagicMock(), "test-model")),
            patch.object(QA_integration, "retrieve_documents", return_value=(["doc"], "question")),
            patch.object(QA_integration, "summarize_and_log"),
        ]
        for item in patches:
            item.start()
            self.addCleanup(item.stop)

    def respond(self, model_reply: str, docs=("doc",)):
        result = {"sources": ["Theory Manual.pdf"], "nodedetails": {"chunkdetails": [{"id": "c1"}]}, "entities": {}}
        messages = [MagicMock()]
        with patch.object(QA_integration, "retrieve_documents", return_value=(list(docs), "question")), patch.object(
            QA_integration, "process_documents", return_value=(model_reply, result, 0, "context")
        ):
            response = QA_integration.process_chat_response(
                messages, MagicMock(), "What is decay heat?", "test-model", MagicMock(), "[]", {"mode": "vector"}
            )
        return response, messages

    def test_a_declined_answer_is_flagged_and_cleaned(self):
        response, messages = self.respond(f"{NOT_IN_MATERIAL_MARKER} The published material doesn't cover that.")

        self.assertIs(response["info"]["grounded"], False)
        self.assertEqual(response["message"], "The published material doesn't cover that.")
        # The chat history the model sees next turn holds the clean text too.
        self.assertNotIn(NOT_IN_MATERIAL_MARKER, messages[-1].content)

    def test_a_grounded_answer_is_flagged_grounded(self):
        response, _ = self.respond("Decay heat is about 6-7% of prior power right after shutdown.")

        self.assertIs(response["info"]["grounded"], True)

    def test_no_retrieved_documents_is_not_grounded(self):
        response, _ = self.respond("unused", docs=())

        self.assertIs(response["info"]["grounded"], False)


if __name__ == "__main__":
    unittest.main()
