"""Path safety for serving original course files (GET /learning/resources/file).

The file name comes from the browser, so it is untrusted. These tests pin the
rule that it can only ever name a file directly inside the resource folder:
no separators, no "..", and no symlink that leads somewhere else.
"""

import os
import tempfile
import unittest
from pathlib import Path

from src.learning.resource_files import existing_resource_file, media_type_for, resource_files_dir, safe_resource_path


class SafeResourcePathTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.base = Path(self._tmp.name) / "data"
        self.base.mkdir()
        (self.base / "2025 Quiz#1.pdf").write_bytes(b"%PDF-1.4 quiz")
        # A file outside the folder, which no request may reach.
        (Path(self._tmp.name) / "secret.txt").write_text("nope")

    def tearDown(self):
        self._tmp.cleanup()

    def test_plain_name_resolves_inside_the_folder(self):
        path = safe_resource_path("2025 Quiz#1.pdf", self.base)
        self.assertEqual(path, (self.base / "2025 Quiz#1.pdf").resolve())

    def test_names_with_separators_or_dots_are_refused(self):
        for bad in (
            "../secret.txt",
            "..",
            ".",
            "",
            "sub/file.pdf",
            "/etc/passwd",
            "..\\secret.txt",
            "a\\b.pdf",
            "notes..pdf",  # contains ".." -- refused too; simpler than parsing
            "bad\x00.pdf",
        ):
            with self.subTest(name=bad):
                self.assertIsNone(safe_resource_path(bad, self.base))

    def test_symlink_pointing_outside_is_refused(self):
        (self.base / "escape.pdf").symlink_to(Path(self._tmp.name) / "secret.txt")
        self.assertIsNone(safe_resource_path("escape.pdf", self.base))

    def test_existing_file_is_found_and_missing_file_is_none(self):
        self.assertIsNotNone(existing_resource_file("2025 Quiz#1.pdf", self.base))
        self.assertIsNone(existing_resource_file("Not uploaded.pdf", self.base))
        self.assertIsNone(existing_resource_file("../secret.txt", self.base))

    def test_a_directory_is_not_a_file(self):
        (self.base / "folder.pdf").mkdir()
        self.assertIsNone(existing_resource_file("folder.pdf", self.base))


class ResourceSettingsTests(unittest.TestCase):
    def test_folder_defaults_to_data_and_follows_the_env(self):
        old = os.environ.pop("RESOURCE_FILES_DIR", None)
        try:
            self.assertEqual(resource_files_dir(), Path("/data"))
            os.environ["RESOURCE_FILES_DIR"] = "/tmp/elsewhere"
            self.assertEqual(resource_files_dir(), Path("/tmp/elsewhere"))
        finally:
            os.environ.pop("RESOURCE_FILES_DIR", None)
            if old is not None:
                os.environ["RESOURCE_FILES_DIR"] = old

    def test_media_type_by_extension(self):
        self.assertEqual(media_type_for("Lab#5.pdf"), "application/pdf")
        self.assertEqual(media_type_for("Lab#5.PDF"), "application/pdf")
        self.assertEqual(media_type_for("mystery"), "application/octet-stream")


if __name__ == "__main__":
    unittest.main()
