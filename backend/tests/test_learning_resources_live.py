"""The student Resources page: every published document, and its passages.

Live, because the point is the published-only boundary on the real graph: a
draft (often an answer key) must never be listed or readable here.
"""

import os
import unittest

from src.learning.graph import get_learning_graph, get_resource_passages, list_resources


class ResourcesLiveTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if not os.environ.get("NEO4J_URI"):
            raise unittest.SkipTest("No Neo4j configured; skipping live resources check")
        try:
            cls.graph = get_learning_graph()
        except Exception as exc:  # pragma: no cover - environment dependent
            raise unittest.SkipTest(f"Could not open the learning graph: {exc}")
        cls.resources = list_resources(cls.graph)
        status_rows = cls.graph.query(
            "MATCH (d:Document) WHERE d.fileName IS NOT NULL "
            "RETURN d.fileName AS name, coalesce(d.publicationStatus, 'draft') AS status"
        )
        cls.published = {row["name"] for row in status_rows if row["status"] == "published"}
        cls.drafts = {row["name"] for row in status_rows if row["status"] != "published"}
        if not cls.published:
            raise unittest.SkipTest("Nothing is published in this graph")

    def test_lists_exactly_the_published_documents_sorted(self):
        names = [resource["file_name"] for resource in self.resources]
        self.assertEqual(set(names), self.published)
        self.assertEqual(names, sorted(names, key=str.lower))
        self.assertTrue(all(resource["passage_count"] > 0 for resource in self.resources))

    def test_passages_come_in_document_order_and_page(self):
        name = max(self.resources, key=lambda resource: resource["passage_count"])["file_name"]
        first = get_resource_passages(self.graph, name, offset=0, limit=2)
        second = get_resource_passages(self.graph, name, offset=2, limit=2)

        self.assertEqual(first["total"], next(r["passage_count"] for r in self.resources if r["file_name"] == name))
        self.assertEqual([p["index"] for p in first["passages"]], [0, 1])
        self.assertEqual([p["index"] for p in second["passages"]], [2, 3])
        self.assertNotEqual(first["passages"][0]["text"], second["passages"][0]["text"])

    def test_a_draft_document_cannot_be_read(self):
        if not self.drafts:
            self.skipTest("No draft documents in this graph")
        self.assertIsNone(get_resource_passages(self.graph, sorted(self.drafts)[0], offset=0, limit=5))


if __name__ == "__main__":
    unittest.main()
