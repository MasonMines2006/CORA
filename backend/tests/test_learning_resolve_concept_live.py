"""Guide me / Quiz me must accept any question, not just an exact concept name.

The browser used to compare the typed text with concept names, so "how do
control rods work?" got "No published concept matched". resolve_concepts() maps
free text to concepts the way the Neo4j LLM Graph Builder answers questions:
vector search over published passages, then one hop along HAS_ENTITY.

Live: it needs the real vector index and an embedding model (one embedding call
per question, well under a cent). Skips cleanly without Neo4j.
"""

import os
import unittest

from src.learning.graph import get_learning_graph, resolve_concepts


class ResolveConceptsLiveTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if not os.environ.get("NEO4J_URI"):
            raise unittest.SkipTest("No Neo4j configured; skipping live concept resolution")
        try:
            cls.graph = get_learning_graph()
        except Exception as exc:  # pragma: no cover - environment dependent
            raise unittest.SkipTest(f"Could not open the learning graph: {exc}")

    def names(self, text: str) -> list[str]:
        return [concept["name"].lower() for concept in resolve_concepts(self.graph, text)]

    def test_a_plain_language_question_finds_the_concept_it_is_about(self):
        names = self.names("how do the control rods work?")
        self.assertTrue(names, "A question about the course material resolved to no concept at all")
        self.assertTrue(
            any("rod" in name for name in names[:3]),
            f"Expected a control-rod concept near the top, got {names[:5]}",
        )

    def test_hub_concepts_do_not_win_every_question(self):
        # Reactor and Pulstar appear in nearly every passage. A plain vote would
        # pick them for everything; the specificity weighting must not.
        top = self.names("what is the effective decay constant in the inhour equation?")[:1]
        self.assertTrue(top)
        self.assertNotIn(top[0], {"reactor", "pulstar", "pulstar reactor"}, f"Top match was the hub concept {top}")

    def test_every_result_is_a_listable_published_concept(self):
        from src.learning.graph import get_concept

        for concept in resolve_concepts(self.graph, "fuel temperature limits")[:3]:
            self.assertIsNotNone(
                get_concept(self.graph, concept["id"]),
                f"{concept['name']} is not reachable as a published concept",
            )


if __name__ == "__main__":
    unittest.main()
