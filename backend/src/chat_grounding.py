"""Did the chat model actually answer from the published material?

Retrieval always returns the closest passages it can find, even for a question
the course never covers. So "sources came back" doesn't mean "the answer is
grounded". Only the model knows whether it used them.

The contract (see CHAT_SYSTEM_TEMPLATE in src/shared/constants.py): when the
context doesn't contain the answer, the model starts its reply with
NOT_IN_MATERIAL_MARKER. read_grounding() removes the marker and reports
grounded=False. Models don't always follow instructions, so a few common
refusal phrases in the opening sentence count as "not grounded" too.
"""

import re

NOT_IN_MATERIAL_MARKER = "[NOT_IN_MATERIAL]"

# Checked against the first sentence only: a grounded answer may still admit a
# small gap later on ("...the material doesn't give the exact time").
_REFUSAL_PATTERNS = [
    re.compile(pattern, re.IGNORECASE)
    for pattern in (
        r"\bI (?:don't|do not|didn't|did not) (?:have|find) (?:that |any |enough |the |relevant )?(?:information|details|context)\b",
        r"\bI (?:couldn't|could not|can't|cannot) find (?:any )?(?:relevant )?(?:information|documents|anything)\b",
        r"\b(?:isn't|is not|aren't|are not|wasn't|was not) (?:covered|included|mentioned|available|discussed) in the (?:provided|published|given) (?:material|context|documents|course material)",
        r"\bthe (?:provided|published|given) (?:material|context|documents|course material) (?:doesn't|does not|don't|do not) (?:cover|contain|mention|include|discuss)",
    )
]

_SENTENCE_END = re.compile(r"(?<=[.!?])\s")


def _first_sentence(text: str) -> str:
    return _SENTENCE_END.split(text, maxsplit=1)[0]


def read_grounding(answer: str) -> tuple[str, bool]:
    """Return (answer without the marker, whether it is grounded in the material)."""
    if NOT_IN_MATERIAL_MARKER in answer:
        clean = " ".join(answer.replace(NOT_IN_MATERIAL_MARKER, " ").split())
        return clean, False
    text = answer.strip()
    if not text:
        return text, False
    opening = _first_sentence(text)
    if any(pattern.search(opening) for pattern in _REFUSAL_PATTERNS):
        return text, False
    return text, True
