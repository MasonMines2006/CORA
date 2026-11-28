"""Admin-written guided lessons, stored in Postgres.

Lessons are normally written by the LLM and cached per concept (see
`learning_content_cache` in src/user_store.py). When an admin edits a lesson,
the edit is saved here instead, keyed only by concept id. That is deliberate:

- It is NOT stored in the generated-content cache, so a new prompt revision or a
  change in the source text can never regenerate over the admin's work.
- It has no guest/signed-in variant, so every learner gets the same edited lesson.

Deleting the row ("Revert to generated") puts the concept back on the AI lesson.
"""

from typing import Annotated, Optional

from psycopg.types.json import Jsonb
from pydantic import BaseModel, StringConstraints, model_validator

from src.learning.generation import _validate_options
from src.learning.models import Concept, GeneratedLesson, LessonBeat, LessonResponse
from src.user_store import get_pool

# Length limits keep one edit from bloating every lesson response.
MAX_STEP_LENGTH = 6000
MAX_TITLE_LENGTH = 80
MAX_QUESTION_LENGTH = 1000
MAX_OPTION_LENGTH = 300
MAX_EXPLANATION_LENGTH = 2000



def _trimmed_text(max_length: int):
    """A required string type, trimmed first so "   " counts as empty."""
    return Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=max_length)]


StepText = _trimmed_text(MAX_STEP_LENGTH)
TitleText = _trimmed_text(MAX_TITLE_LENGTH)
QuestionText = _trimmed_text(MAX_QUESTION_LENGTH)
OptionText = _trimmed_text(MAX_OPTION_LENGTH)
ExplanationText = _trimmed_text(MAX_EXPLANATION_LENGTH)


# The titles students see on each step when nobody has renamed them. The student
# lesson route uses the same words for generated lessons.
DEFAULT_TITLES = {
    "core_idea": "Core idea",
    "how_it_works": "How it works",
    "application": "In the material",
    "quick_check": "Quick check",
}
QUICK_CHECK_INTRO = "Check your understanding before moving to another concept."


class LessonTitles(BaseModel):
    core_idea: TitleText = DEFAULT_TITLES["core_idea"]
    how_it_works: TitleText = DEFAULT_TITLES["how_it_works"]
    application: TitleText = DEFAULT_TITLES["application"]


class QuickCheckEdit(BaseModel):
    question: QuestionText
    options: list[OptionText]
    answer_index: int
    explanation: ExplanationText

    @model_validator(mode="after")
    def _four_distinct_options(self):
        # The same rule generated lessons must pass: exactly four options, no
        # duplicates (ignoring case), and an answer that points at one of them.
        _validate_options(self.options, self.answer_index)
        return self


class LessonEdit(BaseModel):
    """What an admin can change in a lesson: the three steps, their titles, and
    the quick-check question."""

    core_idea: StepText
    how_it_works: StepText
    application: StepText
    quick_check: QuickCheckEdit
    titles: LessonTitles = LessonTitles()

    def to_generated(self) -> GeneratedLesson:
        """The same lesson in the shape the LLM produces (titles dropped)."""
        return GeneratedLesson.model_validate(self.model_dump(exclude={"titles"}))

    @classmethod
    def from_response(cls, response: LessonResponse) -> "LessonEdit":
        """Turn a lesson as students see it back into an editable lesson."""
        beats = {beat.key: beat for beat in response.beats}
        return cls(
            core_idea=beats["core_idea"].content,
            how_it_works=beats["how_it_works"].content,
            application=beats["application"].content,
            quick_check=response.quick_check.model_dump(),
            titles=LessonTitles(
                core_idea=beats["core_idea"].title,
                how_it_works=beats["how_it_works"].title,
                application=beats["application"].title,
            ),
        )


def lesson_response_from_override(concept: Concept, row: dict, sources: list[str]) -> LessonResponse:
    """Build the student lesson from a stored admin edit."""
    edit = LessonEdit.model_validate(row["payload"])
    beats = [
        LessonBeat(key="core_idea", title=edit.titles.core_idea, content=edit.core_idea),
        LessonBeat(key="how_it_works", title=edit.titles.how_it_works, content=edit.how_it_works),
        LessonBeat(key="application", title=edit.titles.application, content=edit.application),
        LessonBeat(key="quick_check", title=DEFAULT_TITLES["quick_check"], content=QUICK_CHECK_INTRO),
    ]
    # cached=True: the lesson came from storage, not from a fresh LLM call.
    return LessonResponse(
        concept=concept,
        beats=beats,
        quick_check=edit.to_generated().quick_check,
        sources=sources,
        cached=True,
    )


# --- Postgres storage ---


def ensure_lesson_override_table() -> None:
    """Create the table if needed. Safe to run on every start."""
    with get_pool().connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                CREATE TABLE IF NOT EXISTS lesson_overrides (
                    concept_id TEXT PRIMARY KEY,
                    payload JSONB NOT NULL,
                    updated_by TEXT,
                    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                );
                """
            )
        conn.commit()


def get_lesson_override(concept_id: str) -> Optional[dict]:
    """The admin's edit for this concept, or None if it uses the AI lesson."""
    with get_pool().connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT payload, updated_by, updated_at FROM lesson_overrides WHERE concept_id = %s;",
                (concept_id,),
            )
            row = cur.fetchone()
    if row is None:
        return None
    payload, updated_by, updated_at = row
    return {"payload": payload, "updated_by": updated_by, "updated_at": updated_at}


def list_lesson_overrides() -> dict[str, dict]:
    """Who last edited each edited concept, keyed by concept id."""
    with get_pool().connection() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT concept_id, updated_by, updated_at FROM lesson_overrides;")
            rows = cur.fetchall()
    return {
        concept_id: {"updated_by": updated_by, "updated_at": updated_at}
        for concept_id, updated_by, updated_at in rows
    }


def set_lesson_override(concept_id: str, edit: LessonEdit, updated_by: Optional[str]) -> None:
    """Save (or replace) the admin's edit for one concept."""
    with get_pool().connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO lesson_overrides (concept_id, payload, updated_by)
                VALUES (%s, %s, %s)
                ON CONFLICT (concept_id)
                DO UPDATE SET payload = EXCLUDED.payload,
                              updated_by = EXCLUDED.updated_by,
                              updated_at = NOW();
                """,
                (concept_id, Jsonb(edit.model_dump()), updated_by),
            )
        conn.commit()


def delete_lesson_override(concept_id: str) -> bool:
    """Remove the edit. Returns False when there was nothing to remove."""
    with get_pool().connection() as conn:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM lesson_overrides WHERE concept_id = %s;", (concept_id,))
            deleted = cur.rowcount > 0
        conn.commit()
    return deleted

