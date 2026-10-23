"""Admin lesson edits survive a real Postgres round-trip.

test_lesson_overrides.py fakes the store, so it would stay green even if the
table or the SQL were wrong. This one writes to the real database and removes
its own rows afterwards.
"""

import os
import unittest
from uuid import uuid4


def sample_edit():
    from src.learning.lesson_overrides import LessonEdit

    return LessonEdit.model_validate(
        {
            "core_idea": "Core.",
            "how_it_works": "How.",
            "application": "Where.",
            "titles": {"core_idea": "Big idea"},
            "quick_check": {
                "question": "Which?",
                "options": ["A", "B", "C", "D"],
                "answer_index": 2,
                "explanation": "Because C.",
            },
        }
    )


class LessonOverrideStoreLiveTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if not os.environ.get("POSTGRES_USER"):
            raise unittest.SkipTest("No Postgres configured; skipping live override checks")
        from src.learning.lesson_overrides import ensure_lesson_override_table
        from src.user_store import get_pool

        try:
            ensure_lesson_override_table()
        except Exception as exc:  # pragma: no cover - environment dependent
            raise unittest.SkipTest(f"Could not reach Postgres: {exc}")
        cls.pool = get_pool()

    def setUp(self):
        self.concept_id = f"test-override-{uuid4()}"

    def tearDown(self):
        with self.pool.connection() as conn, conn.cursor() as cur:
            cur.execute("DELETE FROM lesson_overrides WHERE concept_id = %s", (self.concept_id,))
            conn.commit()

    def test_save_read_list_and_delete(self):
        from src.learning import lesson_overrides as store

        self.assertIsNone(store.get_lesson_override(self.concept_id))

        store.set_lesson_override(self.concept_id, sample_edit(), "admin@example.com")
        row = store.get_lesson_override(self.concept_id)
        self.assertEqual(row["payload"]["quick_check"]["answer_index"], 2)
        self.assertEqual(row["payload"]["titles"]["core_idea"], "Big idea")
        self.assertEqual(row["updated_by"], "admin@example.com")
        self.assertIsNotNone(row["updated_at"])
        self.assertIn(self.concept_id, store.list_lesson_overrides())

        self.assertTrue(store.delete_lesson_override(self.concept_id))
        self.assertIsNone(store.get_lesson_override(self.concept_id))
        self.assertFalse(store.delete_lesson_override(self.concept_id))

    def test_saving_twice_replaces_the_first_edit(self):
        from src.learning import lesson_overrides as store

        store.set_lesson_override(self.concept_id, sample_edit(), "first@example.com")
        second = sample_edit().model_copy(update={"core_idea": "Second."})
        store.set_lesson_override(self.concept_id, second, "second@example.com")

        row = store.get_lesson_override(self.concept_id)
        self.assertEqual(row["payload"]["core_idea"], "Second.")
        self.assertEqual(row["updated_by"], "second@example.com")

    def test_running_the_setup_twice_keeps_working(self):
        from src.learning.lesson_overrides import ensure_lesson_override_table

        ensure_lesson_override_table()


if __name__ == "__main__":
    unittest.main()
