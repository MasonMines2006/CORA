"""An admin can rewrite any guided lesson, and students then get that version.

Three things are checked here, with Postgres, Neo4j and the LLM all patched out:
- what an edited lesson must look like (four distinct options, a valid answer),
- the /admin/lessons routes, including that only admins may use them,
- that the student lesson route serves the admin's edit instead of generating.

The real database round-trip lives in test_lesson_overrides_live.py.
"""

import importlib
import unittest
from datetime import datetime, timezone
from unittest.mock import AsyncMock, MagicMock, patch

from fastapi.testclient import TestClient
from pydantic import ValidationError

import score
from src.auth import get_current_user, get_learner
from src.learning import lesson_overrides
from src.learning.lesson_overrides import LessonEdit
from src.learning.models import Concept

# `from src.learning import router` returns the APIRouter, not the module.
router_module = importlib.import_module("src.learning.router")
admin_module = importlib.import_module("src.learning.lesson_overrides_router")

ADMIN = {"auth0_sub": "cora|admin-1", "email": "admin@example.com", "role": "admin"}
STUDENT = {"auth0_sub": "cora|student-1", "email": "s@example.com", "role": "student"}
CONCEPT = Concept(id="decay-heat", name="Decay heat", chunk_count=3, document_count=1, connectivity=2)


def edit_payload(**changes) -> dict:
    """A valid edited lesson; pass keyword arguments to break one part of it."""
    quick_check = {
        "question": "What keeps producing heat after shutdown?",
        "options": ["Fission products", "Control rods", "Coolant pumps", "Moderator"],
        "answer_index": 0,
        "explanation": "Fission products keep decaying.",
        **changes.pop("quick_check", {}),
    }
    return {
        "core_idea": "Decay heat is heat from radioactive decay.",
        "how_it_works": "- Fission products decay\n- Decay releases energy",
        "application": "The course material shows it in the shutdown procedure.",
        "quick_check": quick_check,
        **changes,
    }


class LessonEditValidationTests(unittest.TestCase):
    def test_a_valid_edit_is_accepted_and_trimmed(self):
        edit = LessonEdit.model_validate(edit_payload(core_idea="  Spaced out.  "))
        self.assertEqual(edit.core_idea, "Spaced out.")

    def test_titles_default_to_the_generated_lessons_titles(self):
        edit = LessonEdit.model_validate(edit_payload())
        self.assertEqual(edit.titles.core_idea, "Core idea")
        self.assertEqual(edit.titles.application, "In the material")

    def test_three_options_are_rejected(self):
        with self.assertRaises(ValidationError):
            LessonEdit.model_validate(edit_payload(quick_check={"options": ["A", "B", "C"]}))

    def test_duplicate_options_are_rejected_ignoring_case(self):
        with self.assertRaises(ValidationError):
            LessonEdit.model_validate(edit_payload(quick_check={"options": ["A", "a", "B", "C"]}))

    def test_an_answer_outside_the_options_is_rejected(self):
        with self.assertRaises(ValidationError):
            LessonEdit.model_validate(edit_payload(quick_check={"answer_index": 4}))

    def test_a_blank_step_is_rejected(self):
        with self.assertRaises(ValidationError):
            LessonEdit.model_validate(edit_payload(how_it_works="   "))

    def test_an_overlong_step_is_rejected(self):
        with self.assertRaises(ValidationError):
            LessonEdit.model_validate(edit_payload(application="x" * 6001))


class RouteTestCase(unittest.TestCase):
    """Shared setup: patch every database, graph and LLM call the routes make."""

    def setUp(self):
        self.app = score.app
        self.addCleanup(self.app.dependency_overrides.clear)
        self.client = TestClient(self.app)
        self.stored = {}  # concept_id -> stored override row, standing in for Postgres

        def fake_get(concept_id):
            return self.stored.get(concept_id)

        def fake_set(concept_id, edit, updated_by):
            self.stored[concept_id] = {
                "payload": edit.model_dump(),
                "updated_by": updated_by,
                "updated_at": datetime(2026, 10, 23, tzinfo=timezone.utc),
            }

        def fake_delete(concept_id):
            return self.stored.pop(concept_id, None) is not None

        self.generate_lesson = AsyncMock(return_value=lesson_overrides.LessonEdit.model_validate(
            edit_payload(core_idea="The generated core idea.")
        ).to_generated())
        patches = [
            patch.object(router_module, "get_learning_graph", return_value=MagicMock()),
            patch.object(router_module, "get_concept", return_value=CONCEPT),
            patch.object(router_module, "get_source_context", return_value=("excerpt", ["a.pdf"], "hash1")),
            patch.object(router_module, "get_cached_learning_content", return_value=None),
            patch.object(router_module, "cache_learning_content"),
            patch.object(router_module, "generate_lesson", self.generate_lesson),
            patch.object(router_module, "get_lesson_override", side_effect=fake_get),
            patch.object(admin_module, "get_learning_graph", return_value=MagicMock()),
            patch.object(admin_module, "get_concept", return_value=CONCEPT),
            patch.object(admin_module, "list_concepts", return_value=[CONCEPT]),
            patch.object(admin_module, "get_lesson_override", side_effect=fake_get),
            patch.object(admin_module, "set_lesson_override", side_effect=fake_set),
            patch.object(admin_module, "delete_lesson_override", side_effect=fake_delete),
            patch.object(admin_module, "list_lesson_overrides", side_effect=lambda: dict(self.stored)),
        ]
        for item in patches:
            item.start()
            self.addCleanup(item.stop)

    def act_as(self, user):
        self.app.dependency_overrides[get_current_user] = lambda: user


class AdminLessonRouteTests(RouteTestCase):
    def test_a_student_cannot_use_the_admin_routes(self):
        self.act_as(STUDENT)
        self.assertEqual(self.client.get("/admin/lessons").status_code, 403)
        self.assertEqual(self.client.get("/admin/lessons/decay-heat").status_code, 403)
        self.assertEqual(self.client.put("/admin/lessons/decay-heat", json=edit_payload()).status_code, 403)
        self.assertEqual(self.client.delete("/admin/lessons/decay-heat").status_code, 403)

    def test_the_list_marks_which_concepts_are_edited(self):
        self.act_as(ADMIN)
        self.client.put("/admin/lessons/decay-heat", json=edit_payload())

        rows = self.client.get("/admin/lessons").json()["concepts"]

        self.assertEqual(rows[0]["concept"]["id"], "decay-heat")
        self.assertTrue(rows[0]["is_edited"])
        self.assertEqual(rows[0]["updated_by"], "admin@example.com")

    def test_an_unedited_lesson_shows_the_generated_version(self):
        self.act_as(ADMIN)

        body = self.client.get("/admin/lessons/decay-heat").json()

        self.assertFalse(body["is_edited"])
        self.assertEqual(body["lesson"]["core_idea"], "The generated core idea.")
        self.assertEqual(body["sources"], ["a.pdf"])

    def test_save_then_read_then_revert(self):
        self.act_as(ADMIN)

        saved = self.client.put("/admin/lessons/decay-heat", json=edit_payload(core_idea="Admin wrote this."))
        self.assertEqual(saved.status_code, 200)
        self.assertTrue(saved.json()["is_edited"])
        self.assertEqual(self.client.get("/admin/lessons/decay-heat").json()["lesson"]["core_idea"], "Admin wrote this.")

        reverted = self.client.delete("/admin/lessons/decay-heat")
        self.assertEqual(reverted.status_code, 200)
        self.assertFalse(reverted.json()["is_edited"])
        self.assertEqual(reverted.json()["lesson"]["core_idea"], "The generated core idea.")

    def test_an_invalid_edit_is_refused_with_422(self):
        self.act_as(ADMIN)
        bad = edit_payload(quick_check={"options": ["A", "A", "B", "C"]})
        self.assertEqual(self.client.put("/admin/lessons/decay-heat", json=bad).status_code, 422)
        self.assertEqual(self.stored, {})

    def test_editing_an_unknown_concept_is_a_404(self):
        self.act_as(ADMIN)
        with patch.object(admin_module, "get_concept", return_value=None):
            response = self.client.put("/admin/lessons/nope", json=edit_payload())
        self.assertEqual(response.status_code, 404)


class StudentLessonUsesTheEditTests(RouteTestCase):
    def learner(self, user):
        self.app.dependency_overrides[get_learner] = lambda: user

    def save_edit(self):
        self.act_as(ADMIN)
        payload = edit_payload(core_idea="Admin wrote this.", titles={"core_idea": "The big idea"})
        self.assertEqual(self.client.put("/admin/lessons/decay-heat", json=payload).status_code, 200)

    def test_a_student_gets_the_admins_edit_without_any_generation(self):
        self.save_edit()
        self.learner({**STUDENT, "learner_id": STUDENT["auth0_sub"]})

        body = self.client.get("/learning/lesson/decay-heat").json()

        self.assertEqual(body["beats"][0]["content"], "Admin wrote this.")
        self.assertEqual(body["beats"][0]["title"], "The big idea")
        self.assertEqual(body["quick_check"]["options"][0], "Fission products")
        self.assertEqual(body["sources"], ["a.pdf"])
        self.assertTrue(body["cached"])
        self.generate_lesson.assert_not_called()

    def test_a_guest_gets_the_same_edit(self):
        # Guests normally have their own cache slot; an edit must reach them too.
        self.save_edit()
        self.learner({"learner_id": "guest:11111111-1111-4111-8111-111111111111", "role": "guest"})

        body = self.client.get("/learning/lesson/decay-heat").json()

        self.assertEqual(body["beats"][0]["content"], "Admin wrote this.")
        self.generate_lesson.assert_not_called()


if __name__ == "__main__":
    unittest.main()
