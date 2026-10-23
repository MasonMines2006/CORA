"""Prompt revisions must not reuse the older numerical-recall lesson/quiz cache."""
import unittest
from unittest.mock import MagicMock, patch

from src import user_store


class LearningCacheRevisionTests(unittest.TestCase):
    def setUp(self):
        self.pool = MagicMock()
        self.cursor = self.pool.connection.return_value.__enter__.return_value.cursor.return_value.__enter__.return_value
        self.cursor.fetchone.return_value = None
        self.patch = patch.object(user_store, "get_pool", return_value=self.pool)
        self.patch.start()
        self.addCleanup(self.patch.stop)

    def test_lesson_and_quiz_skip_legacy_cache_but_share_the_new_read_write_key(self):
        for kind in ("lesson", "quiz"):
            with self.subTest(kind=kind):
                user_store.get_cached_learning_content("reactor", kind, "guest", "sourcehash")
                read_key = self.cursor.execute.call_args.args[1][-1]
                self.assertNotEqual(read_key, "sourcehash", "An old cached numeric-recall lesson must not survive the prompt revision")
                user_store.cache_learning_content("reactor", kind, "guest", "sourcehash", {"content": "new"})
                write_key = self.cursor.execute.call_args.args[1][-2]
                self.assertEqual(read_key, write_key)

    def test_existing_flashcard_cache_is_not_invalidated(self):
        user_store.get_cached_learning_content("reactor", "cards", "guest", "sourcehash")
        self.assertEqual(self.cursor.execute.call_args.args[1][-1], "sourcehash")
