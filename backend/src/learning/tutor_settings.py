"""Tutor settings: the instructions behind each learning mode, editable by an admin.

The admin's Tutor settings page (/admin/tutor) can replace:

    agent.system_prompt   the Ask tutor's instructions (agent.SYSTEM_PROMPT)
    agent.tools           for each Ask tool: on/off, and its description
    lesson.instructions   how a guided lesson is structured ({concept} = topic name)
    quiz.easy/medium/hard what each quiz level asks for

Only edits are stored, one row per key in the `tutor_settings` table. A key with
no row uses its default, which lives next to the code that uses it (agent.py,
generation.py), so with nothing edited CORA behaves exactly as before.

What is NOT editable: GROUNDING_RULES and OPTION_RULES in generation.py, the
source excerpts, and the tool names and parameters. Those are added in code
around the admin's text, so no edit can stop answers being grounded.

Reads go through a small in-process cache (CACHE_SECONDS), so a lesson or chat
message does not cost a Postgres round trip. A save or reset clears this
process's cache at once; other worker processes see it within CACHE_SECONDS.
"""

from __future__ import annotations

import copy
import hashlib
import json
import logging
import threading
import time
from typing import Any, Optional

from psycopg.types.json import Jsonb

from src.user_store import get_pool

logger = logging.getLogger(__name__)

CACHE_SECONDS = 30
MAX_TEXT_CHARS = 8000

TEXT_KEYS = ("agent.system_prompt", "lesson.instructions", "quiz.easy", "quiz.medium", "quiz.hard")
TOOLS_KEY = "agent.tools"
# Every editable key, in the order the admin page shows them.
ALL_KEYS = ("agent.system_prompt", TOOLS_KEY, "lesson.instructions", "quiz.easy", "quiz.medium", "quiz.hard")

# Which settings feed lessons and quizzes, for the content cache key (see
# content_settings_tag). Flashcards use none of them.
CONTENT_KEYS = {"lesson": ("lesson.instructions",), "quiz": ("quiz.easy", "quiz.medium", "quiz.hard")}


# ---------------------------------------------------------------- defaults


def default_settings() -> dict[str, Any]:
    """Every key's default value, read from the modules that use them.

    The imports are inside the function on purpose: agent.py and generation.py
    import this module, so importing them at the top would be a circular import.
    """
    from src.learning.agent import DEFAULT_TOOLS, SYSTEM_PROMPT
    from src.learning.generation import DEFAULT_LESSON_INSTRUCTIONS, DEFAULT_QUIZ_GUIDANCE

    return {
        "agent.system_prompt": SYSTEM_PROMPT,
        TOOLS_KEY: {
            tool["function"]["name"]: {"enabled": True, "description": tool["function"]["description"]}
            for tool in DEFAULT_TOOLS
        },
        "lesson.instructions": DEFAULT_LESSON_INSTRUCTIONS,
        "quiz.easy": DEFAULT_QUIZ_GUIDANCE["easy"],
        "quiz.medium": DEFAULT_QUIZ_GUIDANCE["medium"],
        "quiz.hard": DEFAULT_QUIZ_GUIDANCE["hard"],
    }


# ---------------------------------------------------------------- validation


class UnknownSetting(KeyError):
    """The key is not one of ALL_KEYS."""


def _clean_text(value: Any, what: str) -> str:
    if not isinstance(value, str):
        raise ValueError(f"{what} must be text")
    text = value.strip()
    if not text:
        raise ValueError(f"{what} cannot be empty")
    if len(text) > MAX_TEXT_CHARS:
        raise ValueError(f"{what} is too long ({len(text)} characters; the limit is {MAX_TEXT_CHARS})")
    return text


def _clean_tools(value: Any) -> dict:
    """Exactly the three tool names, each with `enabled` (bool) and `description`."""
    names = set(default_settings()[TOOLS_KEY])
    if not isinstance(value, dict) or set(value) != names:
        raise ValueError(f"Tools must list exactly these tools: {', '.join(sorted(names))}")
    cleaned = {}
    for name, tool in value.items():
        if not isinstance(tool, dict) or set(tool) != {"enabled", "description"}:
            raise ValueError(f"{name} needs exactly 'enabled' and 'description'")
        if not isinstance(tool["enabled"], bool):
            raise ValueError(f"{name}: 'enabled' must be true or false")
        cleaned[name] = {"enabled": tool["enabled"], "description": _clean_text(tool["description"], f"{name} description")}
    return cleaned


def validate_setting(key: str, value: Any) -> Any:
    """Return the cleaned value, or raise UnknownSetting / ValueError."""
    if key not in ALL_KEYS:
        raise UnknownSetting(key)
    if key == TOOLS_KEY:
        return _clean_tools(value)
    return _clean_text(value, "The instructions")


# ---------------------------------------------------------------- storage


def ensure_tutor_settings_table() -> None:
    """Create the table if needed. Called once at startup (score.py)."""
    with get_pool().connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS tutor_settings (
                    key TEXT PRIMARY KEY,
                    value JSONB NOT NULL,
                    updated_by TEXT,
                    updated_at TIMESTAMPTZ DEFAULT now()
                );
                """
            )
        conn.commit()


def _load_rows() -> dict[str, dict]:
    """Every stored edit, keyed by setting key. Unknown keys are ignored."""
    with get_pool().connection() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT key, value, updated_by, updated_at FROM tutor_settings;")
            rows = cur.fetchall()
    return {
        row[0]: {"value": row[1], "updated_by": row[2], "updated_at": row[3]}
        for row in rows
        if row[0] in ALL_KEYS
    }


_cache_lock = threading.Lock()
_cache: dict = {"rows": None, "loaded_at": 0.0}


def clear_cache() -> None:
    with _cache_lock:
        _cache["rows"] = None


def _cached_rows() -> dict[str, dict]:
    with _cache_lock:
        fresh = _cache["rows"] is not None and time.monotonic() - _cache["loaded_at"] < CACHE_SECONDS
        if fresh:
            return _cache["rows"]
    try:
        rows = _load_rows()
    except Exception:
        # Postgres is down or the table is missing: teach with the defaults
        # rather than failing every lesson and chat message. Cached like a
        # normal read so we don't retry on every single request.
        logger.warning("Could not read tutor settings; using the defaults", exc_info=True)
        rows = {}
    with _cache_lock:
        _cache["rows"] = rows
        _cache["loaded_at"] = time.monotonic()
    return rows


def effective_setting(key: str) -> Any:
    """The value in force for `key`: the admin's edit if there is one, else the default."""
    defaults = default_settings()
    if key not in defaults:
        raise UnknownSetting(key)
    row = _cached_rows().get(key)
    # A copy, so a caller can't change the cached value by accident.
    return copy.deepcopy(row["value"] if row else defaults[key])


def _describe(key: str, defaults: dict, row: Optional[dict]) -> dict:
    """One setting as the admin page sees it."""
    updated_at = row["updated_at"] if row else None
    return {
        "key": key,
        "default": defaults[key],
        "value": row["value"] if row else defaults[key],
        "is_custom": row is not None,
        "updated_by": row["updated_by"] if row else None,
        "updated_at": updated_at.isoformat() if updated_at else None,
    }


def list_settings() -> list[dict]:
    """Every setting with its default, current value and who last edited it.

    Reads Postgres directly (not the cache) so the admin always sees the truth.
    """
    defaults = default_settings()
    rows = _load_rows()
    return [_describe(key, defaults, rows.get(key)) for key in ALL_KEYS]


def get_setting(key: str) -> dict:
    if key not in ALL_KEYS:
        raise UnknownSetting(key)
    return _describe(key, default_settings(), _load_rows().get(key))


def set_setting(key: str, value: Any, updated_by: Optional[str]) -> dict:
    """Validate and store an edit. Takes effect from the next generation."""
    cleaned = validate_setting(key, value)
    with get_pool().connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO tutor_settings (key, value, updated_by, updated_at)
                VALUES (%s, %s, %s, now())
                ON CONFLICT (key)
                DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now();
                """,
                (key, Jsonb(cleaned), updated_by),
            )
        conn.commit()
    clear_cache()
    return get_setting(key)


def reset_setting(key: str) -> dict:
    """Forget the edit, so the key goes back to its default."""
    if key not in ALL_KEYS:
        raise UnknownSetting(key)
    with get_pool().connection() as conn:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM tutor_settings WHERE key = %s;", (key,))
        conn.commit()
    clear_cache()
    return get_setting(key)


# ---------------------------------------------------------------- content cache


def content_settings_tag(content_type: str) -> str:
    """A short tag for the lesson/quiz settings in force, for the cache key.

    Generated lessons and quizzes are cached by their source text
    (user_store._learning_cache_hash). Without this, a lesson made under the
    old instructions would keep being served after the admin edits them.

    Returns "" when every relevant setting is at its default, so the cache keys
    from before this feature still match and nothing is regenerated needlessly.
    Flashcards ('cards') use no tutor setting, so they always get "".
    """
    keys = CONTENT_KEYS.get(content_type, ())
    rows = _cached_rows()
    custom = {key: rows[key]["value"] for key in keys if key in rows}
    if not custom:
        return ""
    digest = hashlib.sha256(json.dumps(custom, sort_keys=True).encode("utf-8")).hexdigest()
    return f"ts-{digest[:12]}"
