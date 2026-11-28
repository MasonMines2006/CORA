"""Quiz and quick-check prompts must tell the model what a usable option is.

Seen 2026-10-23 with gpt-4o on the published NE235 labs: a quiz question
offered a lab table's column headers ("Initial rod reactivity value (pcm)") as
answer options and marked one of them correct. The prompt only asked for "four
distinct options", so nothing ruled that out. These tests pin the rules into
both prompts. They use a fake LLM, so they check the prompt, not the model.
"""

import asyncio
import unittest
from unittest.mock import patch

from src.learning import generation
from src.learning.models import GeneratedLesson, GeneratedQuiz


QUESTION = {
    "question": "Which rod has no SCRAM capability?",
    "options": ["Shim rod", "Regulating rod", "Safety rod", "Control rod"],
    "answer_index": 1,
    "explanation": "The excerpt says the regulating rod has no SCRAM capability.",
}


class RecordingLLM:
    """Stands in for the chat model: remembers the prompt, returns a fixed answer."""

    def __init__(self, answer):
        self.answer = answer
        self.messages = []

    def with_structured_output(self, _schema):
        return self

    async def ainvoke(self, messages):
        self.messages = messages
        return self.answer

    def prompt_text(self) -> str:
        return "\n".join(message.content for message in self.messages)


class QuestionQualityRulesTest(unittest.TestCase):
    def run_with(self, answer, call):
        llm = RecordingLLM(answer)
        with patch.object(generation, "_learning_llm", return_value=llm):
            asyncio.run(call())
        return llm.prompt_text()

    def assert_has_option_rules(self, prompt: str):
        lowered = prompt.lower()
        self.assertIn("column header", lowered)
        self.assertIn("same kind of answer", lowered)
        self.assertIn("exactly one option is correct", lowered)
        # Lab handouts include blank worksheets; the second live run asked about one.
        self.assertIn("blank data sheets", lowered)

    def test_quiz_prompt_rules_out_headers_and_labels_as_options(self):
        prompt = self.run_with(
            GeneratedQuiz.model_validate({"questions": [QUESTION]}),
            lambda: generation.generate_quiz("Control rod", "easy", 1, "excerpt", model="m"),
        )
        self.assert_has_option_rules(prompt)

    def test_lesson_quick_check_gets_the_same_rules(self):
        lesson = GeneratedLesson.model_validate(
            {"core_idea": "a", "how_it_works": "b", "application": "c", "quick_check": QUESTION}
        )
        prompt = self.run_with(lesson, lambda: generation.generate_lesson("Control rod", "excerpt", model="m"))
        self.assert_has_option_rules(prompt)


class BeginnerLearningTest(QuestionQualityRulesTest):
    def test_easy_questions_test_understanding_before_numeric_recall(self):
        prompt = self.run_with(GeneratedQuiz.model_validate({"questions": [QUESTION]}),
            lambda: generation.generate_quiz("Reactor", "easy", 1, "excerpt", model="m"))
        self.assertIn("Do not ask for memorized numerical", prompt)
        self.assertIn("concept itself", prompt)

    def test_lesson_begins_with_the_concept_before_specific_limits(self):
        lesson = GeneratedLesson.model_validate(
            {"core_idea": "a", "how_it_works": "b", "application": "c", "quick_check": QUESTION})
        prompt = self.run_with(lesson, lambda: generation.generate_lesson("Reactor", "excerpt", model="m"))
        self.assertIn("Define the concept itself", prompt)
        self.assertIn("separate Markdown list item", prompt)
        self.assertIn("not numerical recall", prompt)


if __name__ == "__main__":
    unittest.main()
