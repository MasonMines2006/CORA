"""Admin routes for editing the guided lessons students see.

GET    /admin/lessons               concepts, and which ones have an edited lesson
GET    /admin/lessons/{concept_id}  the lesson students currently get for a concept
PUT    /admin/lessons/{concept_id}  save the admin's version (students get it from now on)
DELETE /admin/lessons/{concept_id}  "Revert to generated": back to the AI lesson

Storage and validation live in src/learning/lesson_overrides.py.
"""

import asyncio
import importlib
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from src.auth import require_role
from src.learning.graph import get_concept, get_learning_graph, list_concepts
from src.learning.lesson_overrides import (
    LessonEdit,
    delete_lesson_override,
    get_lesson_override,
    list_lesson_overrides,
    set_lesson_override,
)
from src.learning.models import Concept

# `from src.learning import router` gives the APIRouter object, not the module,
# because src/learning/__init__.py re-exports it under that name.
student_routes = importlib.import_module("src.learning.router")

# Same list as ALLOWED_ADMIN_ROLES in score.py (importing score here would be circular).
ADMIN_ROLES = ["admin", "test_full"]
# Matches the admin concept browser elsewhere: list_concepts allows up to 50.
EDITOR_CONCEPT_LIMIT = 50

router = APIRouter(prefix="/admin/lessons", tags=["admin lessons"])


class EditorConcept(BaseModel):
    concept: Concept
    is_edited: bool = False
    updated_by: Optional[str] = None
    updated_at: Optional[datetime] = None


class EditorConceptList(BaseModel):
    concepts: list[EditorConcept] = Field(default_factory=list)


class EditorLesson(BaseModel):
    concept: Concept
    lesson: LessonEdit
    is_edited: bool = False
    updated_by: Optional[str] = None
    updated_at: Optional[datetime] = None
    sources: list[str] = Field(default_factory=list)


async def _lesson_for_editor(concept_id: str, admin: dict) -> EditorLesson:
    """The lesson exactly as a signed-in student would get it right now.

    We call the student route itself rather than copying its logic, so the
    editor always shows the same thing students see: the admin's edit if there
    is one, otherwise the cached (or freshly generated) AI lesson. The admin's
    own role picks the signed-in cache slot, never the guest one.
    """
    learner = {"learner_id": admin.get("auth0_sub"), "role": admin.get("role")}
    response = await student_routes.lesson(concept_id, learner=learner)
    row = await asyncio.to_thread(get_lesson_override, concept_id)
    return EditorLesson(
        concept=response.concept,
        lesson=LessonEdit.from_response(response),
        is_edited=row is not None,
        updated_by=row["updated_by"] if row else None,
        updated_at=row["updated_at"] if row else None,
        sources=response.sources,
    )


@router.get("", response_model=EditorConceptList)
async def list_editable_lessons(admin: dict = Depends(require_role(ADMIN_ROLES))):
    graph = get_learning_graph()
    concepts, overrides = await asyncio.gather(
        asyncio.to_thread(list_concepts, graph, EDITOR_CONCEPT_LIMIT),
        asyncio.to_thread(list_lesson_overrides),
    )
    rows = []
    for concept in concepts:
        info = overrides.get(concept.id)
        rows.append(
            EditorConcept(
                concept=concept,
                is_edited=info is not None,
                updated_by=info["updated_by"] if info else None,
                updated_at=info["updated_at"] if info else None,
            )
        )
    return EditorConceptList(concepts=rows)


@router.get("/{concept_id:path}", response_model=EditorLesson)
async def read_lesson(concept_id: str, admin: dict = Depends(require_role(ADMIN_ROLES))):
    return await _lesson_for_editor(concept_id, admin)


@router.put("/{concept_id:path}", response_model=EditorLesson)
async def save_lesson(concept_id: str, edit: LessonEdit, admin: dict = Depends(require_role(ADMIN_ROLES))):
    # Only save edits for concepts that exist, so a typo in the URL cannot
    # leave an orphan row nobody can see in the editor.
    concept = await asyncio.to_thread(get_concept, get_learning_graph(), concept_id)
    if not concept:
        raise HTTPException(status_code=404, detail="Concept was not found in completed course material")
    editor_name = admin.get("email") or admin.get("auth0_sub")
    await asyncio.to_thread(set_lesson_override, concept_id, edit, editor_name)
    return await _lesson_for_editor(concept_id, admin)


@router.delete("/{concept_id:path}", response_model=EditorLesson)
async def revert_lesson(concept_id: str, admin: dict = Depends(require_role(ADMIN_ROLES))):
    await asyncio.to_thread(delete_lesson_override, concept_id)
    # Returns the AI lesson students get again, generating it if none is cached.
    return await _lesson_for_editor(concept_id, admin)
