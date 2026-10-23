"""The Ask agent: a tool-calling tutor over the published course.

These drive run_agent() with a scripted fake model, so they check the loop and
the reply shape without any real LLM call. The tools are fakes too.
"""

import unittest

from langchain_core.messages import AIMessage

from src.learning.agent import MAX_TOOL_ROUNDS, run_agent


class ScriptedModel:
    """Returns the queued AIMessages in order and records what it was shown."""

    def __init__(self, *replies: AIMessage):
        self.replies = list(replies)
        self.seen = []

    def invoke(self, messages):
        self.seen.append(list(messages))
        return self.replies.pop(0)


def tool_call(name: str, args: dict, call_id: str = "c1") -> AIMessage:
    return AIMessage(content="", tool_calls=[{"name": name, "args": args, "id": call_id}])


PASSAGES = [
    {"file_name": "Lab#5 - Control Rod Calibration.pdf", "text": "lambda_eff is 0.1 per second."},
    {"file_name": "Theory Manual.pdf", "text": "The inhour equation relates period and reactivity."},
]


def search(query):
    return PASSAGES


def resolve(text):
    return [{"id": "Scram", "name": "Scram"}] if "scram" in text.lower() else []


class AgentTest(unittest.TestCase):
    def test_answers_from_the_passages_it_searched_and_cites_them(self):
        model = ScriptedModel(
            tool_call("search_course_material", {"query": "effective decay constant"}),
            AIMessage(content="It is 0.1 per second [Lab#5 - Control Rod Calibration.pdf]."),
        )
        reply = run_agent("what is lambda eff?", [], model=model, search=search, resolve=resolve)

        self.assertEqual(reply["message"], "It is 0.1 per second [Lab#5 - Control Rod Calibration.pdf].")
        self.assertTrue(reply["info"]["grounded"])
        self.assertEqual(
            reply["info"]["sources"], ["Lab#5 - Control Rod Calibration.pdf", "Theory Manual.pdf"]
        )
        self.assertEqual(len(reply["info"]["nodedetails"]["chunkdetails"]), 2)
        # The tool result reached the model as data on the second call.
        self.assertIn("0.1 per second", str(model.seen[1][-1].content))

    def test_starting_a_quiz_returns_an_action_for_the_resolved_concept(self):
        model = ScriptedModel(
            tool_call("start_quiz", {"topic": "what happens in a scram"}),
            AIMessage(content="Here is a quiz on Scram."),
        )
        reply = run_agent("quiz me on scrams", [], model=model, search=search, resolve=resolve)

        self.assertEqual(reply["info"]["actions"], [{"type": "quiz", "concept_id": "Scram", "concept_name": "Scram"}])

    def test_a_lesson_on_a_topic_the_course_lacks_returns_no_action_and_tells_the_model(self):
        model = ScriptedModel(
            tool_call("start_lesson", {"topic": "baking bread"}),
            AIMessage(content="The course doesn't cover that."),
        )
        reply = run_agent("teach me baking", [], model=model, search=search, resolve=resolve)

        self.assertEqual(reply["info"]["actions"], [])
        self.assertIn("No published", str(model.seen[1][-1].content))

    def test_a_reply_without_any_search_is_not_marked_grounded(self):
        model = ScriptedModel(AIMessage(content="Hi! Ask me about the course."))
        reply = run_agent("hello", [], model=model, search=search, resolve=resolve)

        self.assertFalse(reply["info"]["grounded"])
        self.assertEqual(reply["info"]["sources"], [])

    def test_the_not_in_material_marker_is_removed_and_marks_the_answer_ungrounded(self):
        model = ScriptedModel(
            tool_call("search_course_material", {"query": "weather"}),
            AIMessage(content="[NOT_IN_MATERIAL] The published material doesn't cover the weather."),
        )
        reply = run_agent("weather?", [], model=model, search=search, resolve=resolve)

        self.assertFalse(reply["info"]["grounded"])
        self.assertNotIn("NOT_IN_MATERIAL", reply["message"])

    def test_the_tool_loop_is_bounded(self):
        endless = [tool_call("search_course_material", {"query": "x"}, f"c{i}") for i in range(MAX_TOOL_ROUNDS + 5)]
        model = ScriptedModel(*endless, AIMessage(content="final"))
        reply = run_agent("loop", [], model=model, search=search, resolve=resolve)

        self.assertLessEqual(len(model.seen), MAX_TOOL_ROUNDS + 1)
        self.assertTrue(reply["message"])

    def test_history_is_passed_to_the_model_in_order(self):
        model = ScriptedModel(AIMessage(content="ok"))
        history = [{"role": "user", "text": "what is a scram?"}, {"role": "cora", "text": "An emergency shutdown."}]
        run_agent("and why?", history, model=model, search=search, resolve=resolve)

        contents = [str(message.content) for message in model.seen[0]]
        self.assertEqual(contents[-3:], ["what is a scram?", "An emergency shutdown.", "and why?"])


if __name__ == "__main__":
    unittest.main()
