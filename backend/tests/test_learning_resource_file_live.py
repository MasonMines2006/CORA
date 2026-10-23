"""GET /learning/resources/file: the original PDF, published documents only.

Live, because the point is the published-only boundary on the real graph and
the real files in /data. A draft (often an answer key) sits in /data right next
to the published files, so only the Neo4j check keeps it from students.

The learner dependency is overridden (the file route does not use who you are,
only that you are signed in or a guest), so no Postgres rows are written.
"""

import importlib
import os
import unittest

from fastapi import FastAPI
from fastapi.testclient import TestClient

from src.auth import get_learner
from src.learning.graph import get_learning_graph, is_published_document
from src.learning.resource_files import existing_resource_file
from src.shared.published_corpus import published_document

router_module = importlib.import_module("src.learning.router")

FILE_URL = "/learning/resources/file"


class ResourceFileLiveTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if not os.environ.get("NEO4J_URI"):
            raise unittest.SkipTest("No Neo4j configured; skipping live resource file check")
        try:
            cls.graph = get_learning_graph()
        except Exception as exc:  # pragma: no cover - environment dependent
            raise unittest.SkipTest(f"Could not open the learning graph: {exc}")
        rows = cls.graph.query(
            "MATCH (d:Document) WHERE d.fileName IS NOT NULL "
            "RETURN d.fileName AS name, "
            "(" + published_document("d") + ") AS published"
        )
        # Only documents whose file is really on disk are useful here.
        on_disk = [row for row in rows if existing_resource_file(row["name"]) is not None]
        cls.published = sorted(row["name"] for row in on_disk if row["published"])
        cls.drafts = sorted(row["name"] for row in on_disk if not row["published"])
        if not cls.published:
            raise unittest.SkipTest("No published document has its file in the resource folder")

    def setUp(self):
        app = FastAPI()
        app.include_router(router_module.router)
        app.dependency_overrides[get_learner] = lambda: {"id": "guest:live-test", "role": "guest"}
        self.client = TestClient(app)

    def test_published_pdf_streams_inline_as_a_pdf(self):
        name = self.published[0]
        response = self.client.get(FILE_URL, params={"file_name": name})

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["content-type"], "application/pdf")
        self.assertTrue(response.headers["content-disposition"].startswith("inline"))
        self.assertTrue(response.content.startswith(b"%PDF"))

    def test_draft_is_a_404_even_though_the_file_exists(self):
        if not self.drafts:
            self.skipTest("No draft document has its file in the resource folder")
        name = self.drafts[0]
        self.assertFalse(is_published_document(self.graph, name))
        response = self.client.get(FILE_URL, params={"file_name": name})
        self.assertEqual(response.status_code, 404)

    def test_path_traversal_is_a_404(self):
        for bad in ("../etc/passwd", "/etc/passwd", "..", "sub/" + self.published[0]):
            with self.subTest(name=bad):
                response = self.client.get(FILE_URL, params={"file_name": bad})
                self.assertEqual(response.status_code, 404)

    def test_resource_list_says_which_documents_have_a_file(self):
        response = self.client.get("/learning/resources")
        self.assertEqual(response.status_code, 200)
        by_name = {item["file_name"]: item for item in response.json()}
        self.assertTrue(all(isinstance(item["has_file"], bool) for item in by_name.values()))
        for name in self.published:
            if name in by_name:
                self.assertTrue(by_name[name]["has_file"], name)


if __name__ == "__main__":
    unittest.main()
