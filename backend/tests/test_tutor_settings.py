"""An admin can edit the tutor's instructions, and CORA uses the edit.

Postgres is patched out here (tutor_settings._load_rows and the route's store
calls). The real database round-trip is in TutorSettingsLiveTest at the bottom.
"""

import importlib
import os
import unittest
from datetime import datetime, timezone
from unittest.mock import patch

from fastapi.testclient import TestClient

import score
from src.auth import get_current_user
from src.learning import agent, generation, tutor_settings
from src.user_store import _learning_cache_hash

routes = importlib.import_module("src.learning.tutor_settings_router")

ADMIN = {"auth0_sub": "cora|admin-1", "email": "admin@example.com", "role": "admin"}
STUDENT = {"auth0_sub": "cora|student-1", "email": "s@example.com", "role": "student"}


def stored(**values):
    """Fake rows from the tutor_settings table: {key: value}."""
    when = datetime(2026, 10, 23, tzinfo=timezone.utc)
    return {key.replace("__", "."): {"value": v, "updated_by": "admin@example.com", "updated_at": when} for key, v in values.items()}


class StoredRowsTestCase(unittest.TestCase):
    """Run each test against a given set of stored edits (none by default)."""

    rows: dict = {}

    def use_rows(self, rows):
        tutor_settings.clear_cache()
        patcher = patch.object(tutor_settings, "_load_rows", return_value=rows)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.addCleanup(tutor_settings.clear_cache)

    def setUp(self):
        self.use_rows({})


class DefaultsTests(StoredRowsTestCase):
    def test_with_nothing_edited_every_setting_is_the_code_default(self):
        self.assertEqual(agent.effective_system_prompt(), agent.SYSTEM_PROMPT)
        self.assertEqual(agent.effective_tools(), agent.DEFAULT_TOOLS)
        self.assertEqual(tutor_settings.effective_setting("quiz.easy"), generation.DEFAULT_QUIZ_GUIDANCE["easy"])

    def test_with_nothing_edited_the_lesson_cache_key_is_unchanged(self):
        # Otherwise every cached lesson would be regenerated the day this shipped.
        self.assertEqual(_learning_cache_hash("lesson", "abc"), "concept-first-v2:abc")
        self.assertEqual(_learning_cache_hash("cards", "abc"), "abc")

    def test_the_lesson_template_fills_in_the_concept(self):
        text = generation._lesson_instructions("Decay heat")
        self.assertIn("guided lesson about Decay heat", text)
        self.assertNotIn("{concept}", text)


class EditedSettingsTests(StoredRowsTestCase):
    def test_an_edited_system_prompt_is_used(self):
        self.use_rows(stored(agent__system_prompt="Be brief."))
        self.assertEqual(agent.effective_system_prompt(), "Be brief.")

    def test_a_switched_off_tool_is_not_offered_and_a_description_can_change(self):
        tools = tutor_settings.default_settings()["agent.tools"]
        tools["start_quiz"]["enabled"] = False
        tools["start_lesson"]["description"] = "Open a lesson."
        self.use_rows(stored(agent__tools=tools))

        offered = {t["function"]["name"]: t["function"] for t in agent.TOOLS}

        self.assertNotIn("start_quiz", offered)
        self.assertEqual(offered["start_lesson"]["description"], "Open a lesson.")
        # The defaults themselves are untouched.
        self.assertEqual(len(agent.DEFAULT_TOOLS), 3)

    def test_lesson_instructions_without_the_placeholder_still_name_the_topic(self):
        self.use_rows(stored(lesson__instructions="Write a short lesson."))
        self.assertEqual(generation._lesson_instructions("Decay heat"), "Topic: Decay heat\n\nWrite a short lesson.")

    def test_an_edit_changes_the_lesson_and_quiz_cache_keys_but_not_cards(self):
        self.use_rows(stored(lesson__instructions="New lesson text {concept}", quiz__hard="Harder."))
        self.assertRegex(_learning_cache_hash("lesson", "abc"), r"^concept-first-v2:abc:ts-[0-9a-f]{12}$")
        self.assertRegex(_learning_cache_hash("quiz", "abc"), r"^concept-first-v2:abc:ts-[0-9a-f]{12}$")
        self.assertEqual(_learning_cache_hash("cards", "abc"), "abc")


class ValidationTests(unittest.TestCase):
    def test_blank_text_is_refused(self):
        with self.assertRaises(ValueError):
            tutor_settings.validate_setting("quiz.easy", "   ")

    def test_overlong_text_is_refused(self):
        with self.assertRaises(ValueError):
            tutor_settings.validate_setting("quiz.easy", "x" * (tutor_settings.MAX_TEXT_CHARS + 1))

    def test_tools_must_name_exactly_the_three_tools(self):
        tools = tutor_settings.default_settings()["agent.tools"]
        tools.pop("start_quiz")
        with self.assertRaises(ValueError):
            tutor_settings.validate_setting("agent.tools", tools)

    def test_an_unknown_key_is_refused(self):
        with self.assertRaises(tutor_settings.UnknownSetting):
            tutor_settings.validate_setting("grounding.rules", "anything")


class RouteTests(StoredRowsTestCase):
    def setUp(self):
        super().setUp()
        self.app = score.app
        self.addCleanup(self.app.dependency_overrides.clear)
        self.client = TestClient(self.app)
        self.saved = {}

        def fake_set(key, value, updated_by):
            self.saved[key] = tutor_settings.validate_setting(key, value)
            return {"key": key, "value": self.saved[key], "is_custom": True}

        def fake_reset(key):
            if key not in tutor_settings.ALL_KEYS:
                raise tutor_settings.UnknownSetting(key)
            self.saved.pop(key, None)
            return {"key": key, "is_custom": False}

        for name, fake in (("set_setting", fake_set), ("reset_setting", fake_reset)):
            patcher = patch.object(routes, name, side_effect=fake)
            patcher.start()
            self.addCleanup(patcher.stop)

    def act_as(self, user):
        self.app.dependency_overrides[get_current_user] = lambda: user

    def test_a_student_cannot_use_the_routes(self):
        self.act_as(STUDENT)
        self.assertEqual(self.client.get("/admin/tutor").status_code, 403)
        self.assertEqual(self.client.put("/admin/tutor/quiz.easy", json={"value": "x"}).status_code, 403)
        self.assertEqual(self.client.delete("/admin/tutor/quiz.easy").status_code, 403)

    def test_the_list_shows_every_setting_at_its_default(self):
        self.act_as(ADMIN)
        settings = self.client.get("/admin/tutor").json()["settings"]
        self.assertEqual([s["key"] for s in settings], list(tutor_settings.ALL_KEYS))
        self.assertFalse(any(s["is_custom"] for s in settings))

    def test_save_and_reset(self):
        self.act_as(ADMIN)
        self.assertEqual(self.client.put("/admin/tutor/quiz.easy", json={"value": " Simple. "}).status_code, 200)
        self.assertEqual(self.saved["quiz.easy"], "Simple.")
        self.assertEqual(self.client.delete("/admin/tutor/quiz.easy").status_code, 200)
        self.assertEqual(self.saved, {})

    def test_an_invalid_value_is_a_422_and_an_unknown_key_a_404(self):
        self.act_as(ADMIN)
        self.assertEqual(self.client.put("/admin/tutor/quiz.easy", json={"value": ""}).status_code, 422)
        self.assertEqual(self.client.put("/admin/tutor/nope", json={"value": "x"}).status_code, 404)
        self.assertEqual(self.client.delete("/admin/tutor/nope").status_code, 404)


class TutorSettingsLiveTest(unittest.TestCase):
    """The real table: save, read back, reset. Leaves no row behind."""

    KEY = "quiz.hard"

    @classmethod
    def setUpClass(cls):
        if not os.environ.get("POSTGRES_USER"):
            raise unittest.SkipTest("No Postgres configured; skipping live tutor settings checks")
        tutor_settings.ensure_tutor_settings_table()
        if tutor_settings.get_setting(cls.KEY)["is_custom"]:
            raise unittest.SkipTest(f"{cls.KEY} has a real admin edit; not touching it")

    def tearDown(self):
        tutor_settings.reset_setting(self.KEY)

    def test_round_trip(self):
        saved = tutor_settings.set_setting(self.KEY, "Live test guidance.", "live-test")
        self.assertTrue(saved["is_custom"])
        self.assertEqual(saved["value"], "Live test guidance.")
        self.assertEqual(tutor_settings.effective_setting(self.KEY), "Live test guidance.")

        reset = tutor_settings.reset_setting(self.KEY)
        self.assertFalse(reset["is_custom"])
        self.assertEqual(tutor_settings.effective_setting(self.KEY), generation.DEFAULT_QUIZ_GUIDANCE["hard"])


if __name__ == "__main__":
    unittest.main()
