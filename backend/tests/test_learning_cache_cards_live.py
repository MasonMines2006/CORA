"""Review decks must fit in the learning content cache.

Review caches each generated flashcard deck with content_type 'cards', but the
table was created with CHECK (content_type IN ('lesson', 'quiz')). Every insert
failed, so the Review tab showed "Your review queue is unavailable" for every
learner, on fresh and existing databases alike. Unit tests missed it because
they fake the store; this one writes to the real Postgres.
"""

import os
import unittest
from uuid import uuid4


class CardsCacheLiveTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if not os.environ.get("POSTGRES_USER"):
            raise unittest.SkipTest("No Postgres configured; skipping live cache checks")
        from src.user_store import ensure_learning_tables, get_pool

        try:
            ensure_learning_tables()
        except Exception as exc:  # pragma: no cover - environment dependent
            raise unittest.SkipTest(f"Could not reach Postgres: {exc}")
        cls.pool = get_pool()

    def setUp(self):
        self.concept_id = f"test-cards-{uuid4()}"

    def tearDown(self):
        with self.pool.connection() as conn, conn.cursor() as cur:
            cur.execute("DELETE FROM learning_content_cache WHERE concept_id = %s", (self.concept_id,))
            conn.commit()

    def test_a_flashcard_deck_can_be_cached_and_read_back(self):
        from src.user_store import cache_learning_content, get_cached_learning_content

        deck = {"cards": [{"question": "Q?", "answer": "A.", "source": "a.pdf"}]}
        cache_learning_content(self.concept_id, "cards", "", "hash1", deck)

        self.assertEqual(get_cached_learning_content(self.concept_id, "cards", "", "hash1"), deck)

    def test_running_the_setup_twice_keeps_working(self):
        # The migration must be idempotent: the backend runs it on every start.
        from src.user_store import cache_learning_content, ensure_learning_tables

        ensure_learning_tables()
        cache_learning_content(self.concept_id, "cards", "", "hash1", {"cards": []})


if __name__ == "__main__":
    unittest.main()
