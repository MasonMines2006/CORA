"""Admin routes for the Tutor settings page (/admin/tutor).

GET    /admin/tutor        every setting: its default, current value, and who edited it
PUT    /admin/tutor/{key}  save an edit (takes effect from the next lesson, quiz or chat)
DELETE /admin/tutor/{key}  "Reset to default": forget the edit

Storage and validation live in src/learning/tutor_settings.py.
"""

from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from src.auth import require_role
from src.learning.tutor_settings import (
    UnknownSetting,
    list_settings,
    reset_setting,
    set_setting,
)

# Same list as ALLOWED_ADMIN_ROLES in score.py (importing score here would be circular).
ADMIN_ROLES = ["admin", "test_full"]

router = APIRouter(prefix="/admin/tutor", tags=["admin tutor settings"])


class SettingEdit(BaseModel):
    # Text for the prompt keys, or a {tool: {enabled, description}} object for
    # agent.tools. tutor_settings.validate_setting checks the shape per key.
    value: Any


def _not_found(key: str) -> HTTPException:
    return HTTPException(status_code=404, detail=f"Unknown tutor setting: {key}")


# Plain `def` (not async): FastAPI runs these in a worker thread, so the
# blocking Postgres calls don't stall other requests.
@router.get("")
def read_settings(admin: dict = Depends(require_role(ADMIN_ROLES))):
    return {"settings": list_settings()}


@router.put("/{key}")
def save_setting(key: str, body: SettingEdit, admin: dict = Depends(require_role(ADMIN_ROLES))):
    editor_name = admin.get("email") or admin.get("auth0_sub")
    try:
        return set_setting(key, body.value, editor_name)
    except UnknownSetting:
        raise _not_found(key)
    except ValueError as error:
        # Validation messages are written for the admin, e.g. "cannot be empty".
        raise HTTPException(status_code=422, detail=str(error))


@router.delete("/{key}")
def reset_to_default(key: str, admin: dict = Depends(require_role(ADMIN_ROLES))):
    try:
        return reset_setting(key)
    except UnknownSetting:
        raise _not_found(key)
