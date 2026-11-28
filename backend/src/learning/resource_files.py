"""Find original course files (the real PDFs) on disk, safely.

The student Resources page shows the uploaded PDF itself, not just the text we
extracted from it. Those files live in one folder (the repo's ./data, mounted
read-only at /data in the backend container). A Document node's `fileName` is
the file's basename in that folder.

Why so careful: the file name arrives from the browser, so it is untrusted.
Without these checks a request for "../../etc/passwd" would read any file the
server can. The router must ALSO check that Neo4j says the document is
published -- this module only answers "which file, and is it safe to open?".
"""

import mimetypes
import os
from pathlib import Path

DEFAULT_RESOURCE_FILES_DIR = "/data"
FALLBACK_MEDIA_TYPE = "application/octet-stream"


def resource_files_dir() -> Path:
    """The folder that holds the original files (env RESOURCE_FILES_DIR, else /data)."""
    return Path(os.environ.get("RESOURCE_FILES_DIR") or DEFAULT_RESOURCE_FILES_DIR)


def _is_plain_file_name(file_name: str) -> bool:
    """True only for a bare name such as "2025 Quiz#1.pdf".

    We refuse anything with a slash, backslash, "..", or a NUL byte outright.
    That also refuses a harmless name like "notes..pdf", which is fine: it is
    far simpler to reason about than trying to tell safe dots from unsafe ones.
    """
    if not file_name:
        return False
    forbidden = ("/", "\\", "..", "\x00")
    return not any(piece in file_name for piece in forbidden)


def safe_resource_path(file_name: str, base_dir: Path) -> Path | None:
    """The absolute path for `file_name` directly inside `base_dir`, or None if unsafe.

    It does not check that the file exists; see existing_resource_file.
    """
    if not _is_plain_file_name(file_name):
        return None
    base = base_dir.resolve()
    # resolve() follows symlinks, so a link inside the folder that points
    # outside it ends up with a different parent and is refused below.
    candidate = (base / file_name).resolve()
    if candidate.parent != base:
        return None
    return candidate


def existing_resource_file(file_name: str, base_dir: Path | None = None) -> Path | None:
    """The safe path to an existing regular file, or None (unsafe, missing, or a folder)."""
    path = safe_resource_path(file_name, base_dir or resource_files_dir())
    if path is None or not path.is_file():
        return None
    return path


def media_type_for(file_name: str) -> str:
    """The Content-Type to send, from the extension (".pdf" -> application/pdf)."""
    guessed, _encoding = mimetypes.guess_type(file_name.lower())
    return guessed or FALLBACK_MEDIA_TYPE
