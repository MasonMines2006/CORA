"""FastAPI router for CORA guided learning and adaptive assessment."""

import asyncio
import logging
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from src.auth import get_chat_learner, get_learner
from src.learning.generation import generate_lesson, generate_quiz
from src.learning.lesson_overrides import get_lesson_override, lesson_response_from_override
from src.model_tiers import GuestModelNotConfigured, cache_variant, chat_model_for, learning_model_for
from src.learning.graph import (
    get_concept,
    get_concept_neighbourhood,
    get_concept_network,
    get_learning_graph,
    get_source_context,
    get_source_passages,
    get_suggested_concepts,
    get_course_stats,
    list_concepts,
    get_resource_passages,
    is_published_document,
    list_resources,
    resolve_concepts,
    search_passages,
)
from src.learning.models import (
    GeneratedLesson,
    GeneratedQuiz,
    GradedQuestion,
    LessonBeat,
    LessonResponse,
    LearningDashboard,
    Mastery,
    QuizGenerateRequest,
    QuizGradeRequest,
    QuizGradeResponse,
    QuizQuestion,
    QuizResponse,
    ConceptSources,
    ConceptNetwork,
    ConceptNeighbourhood,
    ConceptSuggestions,
    SourcePassage,
)
from src.learning.resource_files import existing_resource_file, media_type_for
from src.learning.review_service import load_last_lesson, load_review_summary
from src.learning.review_store import list_touched_concepts
from src.learning.service import (
    attach_mastery,
    attach_neighbour_mastery,
    build_dashboard,
    build_suggestions,
    mastery_from_row,
)
from src.user_store import (
    cache_learning_content,
    get_cached_learning_content,
    get_mastery,
    list_mastery,
    grade_quiz_session,
    save_quiz_session,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/learning", tags=["learning"])


def _learner_id(learner: dict) -> str:
    learner_id = learner.get("learner_id") or learner.get("auth0_sub")
    if not learner_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Learner identity is missing")
    return str(learner_id)


def _service_unavailable(exc: Exception) -> HTTPException:
    logger.exception("Learning content generation failed")
    return HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="Learning content is temporarily unavailable. Please try again shortly.",
    )


@router.get("/concepts")
async def concepts(limit: int = Query(default=18, ge=1, le=50)):
    """List the highest-signal concepts extracted from completed source documents."""
    try:
        return await asyncio.to_thread(list_concepts, get_learning_graph(), limit)
    except Exception as exc:
        logger.exception("Could not load learning concepts")
        raise HTTPException(status_code=503, detail="The knowledge graph is unavailable") from exc


# Declared before the /concepts/{concept_id:path} routes so "resolve" is never
# read as a concept id.
@router.get("/concepts/resolve")
async def resolve_concept_text(
    q: str = Query(min_length=1, max_length=300),
    learner: dict = Depends(get_learner),
):
    """Rank published concepts for any free-text question (Guide me / Quiz me).

    Uses the chat's vector index plus one graph hop, so "how do control rods
    work?" finds Control Rods without the student knowing the concept's name.
    Needs a learner (guests included) because each call spends one embedding.
    """
    try:
        return await asyncio.to_thread(resolve_concepts, get_learning_graph(), q)
    except Exception as exc:
        logger.exception("Could not resolve concept text")
        raise HTTPException(status_code=503, detail="The knowledge graph is unavailable") from exc


class AgentTurn(BaseModel):
    role: str = Field(pattern="^(user|cora)$")
    text: str = Field(max_length=4000)


class AgentRequest(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    history: list[AgentTurn] = Field(default_factory=list, max_length=20)


@router.post("/agent")
async def ask_agent(body: AgentRequest, learner: dict = Depends(get_chat_learner)):
    """Ask, as a tool-calling tutor (src/learning/agent.py).

    Same guest quota and server-chosen model as /chat_bot. Any failure is a 503,
    and the browser then falls back to the classic /chat_bot answer.
    """
    from src.learning.agent import TOOLS, run_agent
    from src.llm import get_llm
    from src.api_response import create_api_response

    try:
        model_name = chat_model_for(learner.get("role"))
        llm, _, _ = get_llm(model_name)
        graph = get_learning_graph()
        data = await asyncio.to_thread(
            run_agent,
            body.question,
            [turn.model_dump() for turn in body.history],
            model=llm.bind_tools(TOOLS),
            search=lambda query: search_passages(graph, query),
            resolve=lambda topic: resolve_concepts(graph, topic),
        )
    except GuestModelNotConfigured as exc:
        raise HTTPException(status_code=503, detail="Ask is not available for guests right now.") from exc
    except Exception as exc:
        logger.exception("Ask agent failed")
        raise HTTPException(status_code=503, detail="The tutor is unavailable") from exc
    return create_api_response("Success", data=data)


@router.get("/resources")
async def resources(learner: dict = Depends(get_learner)):
    """Every published document, for the student Resources page.

    `has_file` tells the page whether the original file (the real PDF) is on
    disk, so it only offers the "Original" view when there is one to show.
    """
    try:
        documents = await asyncio.to_thread(list_resources, get_learning_graph())
    except Exception as exc:
        logger.exception("Could not list resources")
        raise HTTPException(status_code=503, detail="The knowledge graph is unavailable") from exc
    return [
        {**document, "has_file": existing_resource_file(document["file_name"]) is not None}
        for document in documents
    ]


@router.get("/resources/file")
async def resource_file(
    file_name: str = Query(min_length=1, max_length=500),
    learner: dict = Depends(get_learner),
):
    """The original uploaded file (e.g. the PDF) of one published document.

    Two separate checks, both required:
    1. Neo4j says the document is published. The files folder also holds
       drafts such as answer keys, so "the file exists" proves nothing.
    2. The name maps to a real file directly inside the files folder (no "..",
       no slashes), so a crafted name cannot read anything else on the server.
    Every failure is the same 404, so a guess cannot learn which check failed.
    """
    not_found = HTTPException(status_code=404, detail="That document is not available")
    path = existing_resource_file(file_name)
    if path is None:
        raise not_found
    try:
        is_published = await asyncio.to_thread(is_published_document, get_learning_graph(), file_name)
    except Exception as exc:
        logger.exception("Could not check whether a resource is published")
        raise HTTPException(status_code=503, detail="The knowledge graph is unavailable") from exc
    if not is_published:
        raise not_found
    # "inline" asks the browser to show the PDF rather than download it.
    return FileResponse(
        path,
        media_type=media_type_for(file_name),
        filename=file_name,
        content_disposition_type="inline",
    )


@router.get("/resources/passages")
async def resource_passages(
    file_name: str = Query(min_length=1, max_length=500),
    offset: int = Query(default=0, ge=0, le=100000),
    limit: int = Query(default=20, ge=1, le=50),
    learner: dict = Depends(get_learner),
):
    """One published document's passages in reading order. Drafts are a 404."""
    try:
        page = await asyncio.to_thread(get_resource_passages, get_learning_graph(), file_name, offset, limit)
    except Exception as exc:
        logger.exception("Could not load resource passages")
        raise HTTPException(status_code=503, detail="The knowledge graph is unavailable") from exc
    if page is None:
        raise HTTPException(status_code=404, detail="That document is not published")
    return page


@router.get("/dashboard", response_model=LearningDashboard)
async def dashboard(learner: dict = Depends(get_learner)):
    """Return one cohesive home-screen view of course concepts and progress."""
    learner_id = _learner_id(learner)
    try:
        graph, course, mastery_rows, review, last_lesson = await asyncio.gather(
            asyncio.to_thread(list_concepts, get_learning_graph(), 50),
            asyncio.to_thread(get_course_stats, get_learning_graph()),
            asyncio.to_thread(list_mastery, learner_id),
            load_review_summary(learner_id, role=learner.get("role")),
            load_last_lesson(learner_id),
        )
        return build_dashboard(graph, mastery_rows, course).model_copy(
            update={"review": review, "last_lesson": last_lesson}
        )
    except Exception as exc:
        logger.exception("Could not load learner dashboard")
        raise HTTPException(status_code=503, detail="Your learning dashboard is unavailable") from exc


@router.get("/network", response_model=ConceptNetwork)
async def network(
    limit: int = Query(default=120, ge=20, le=250),
    learner: dict = Depends(get_learner),
):
    """Return a fast, bounded concept-only view of the course graph."""
    learner_id = _learner_id(learner)
    try:
        # Mastery rides along so the map can colour by learning state in one
        # request. A guest saves nothing, so this comes back empty for them and
        # every node reads "not started" -- which is true.
        graph, mastery_rows = await asyncio.gather(
            asyncio.to_thread(get_concept_network, get_learning_graph(), limit),
            asyncio.to_thread(list_mastery, learner_id),
        )
        return attach_mastery(ConceptNetwork(**graph), mastery_rows)
    except Exception as exc:
        logger.exception("Could not load learning concept network")
        raise HTTPException(status_code=503, detail="The course map is unavailable") from exc


# `:path` lets the id itself contain "/" -- 30 concept ids do, such as "Cr2/Cr1" --
# which a plain {concept_id} would 404 before this handler ever ran.
@router.get("/concepts/{concept_id:path}/neighbourhood", response_model=ConceptNeighbourhood)
async def concept_neighbourhood(
    concept_id: str,
    limit: int = Query(default=8, ge=1, le=20),
    learner: dict = Depends(get_learner),
):
    """Return one concept's linked concepts, with the learner's mastery on each.

    Unlike /network, this reaches every neighbour of the concept, not only the
    ones inside the top-ranked slice the course map draws.
    """
    learner_id = _learner_id(learner)
    try:
        graph = get_learning_graph()
        concept, neighbourhood, mastery_rows = await asyncio.gather(
            asyncio.to_thread(get_concept, graph, concept_id),
            asyncio.to_thread(get_concept_neighbourhood, graph, concept_id, limit),
            asyncio.to_thread(list_mastery, learner_id),
        )
    except Exception as exc:
        logger.exception("Could not load concept neighbourhood")
        raise HTTPException(status_code=503, detail="Linked concepts are unavailable") from exc

    # Raised outside the try on purpose: `except Exception` would turn it into a 503.
    if concept is None:
        raise HTTPException(status_code=404, detail="Concept was not found in completed course material")
    return attach_neighbour_mastery(
        ConceptNeighbourhood(concept=concept, **neighbourhood), mastery_rows
    )


@router.get("/suggestions", response_model=ConceptSuggestions)
async def suggestions(
    limit: int = Query(default=3, ge=1, le=10),
    learner: dict = Depends(get_learner),
):
    """Suggest concepts linked to what the learner has worked on, but not worked on yet.

    "Worked on" is the same test the review queue uses -- a quiz, a lesson
    position or a graded card -- so reading a lesson is enough to be suggested
    from. Keying this off quiz mastery alone left Home's "Suggested next" empty
    for every learner who had only read.
    """
    learner_id = _learner_id(learner)
    try:
        # One after the other on purpose: the graph query needs the started ids.
        started_ids = await asyncio.to_thread(list_touched_concepts, learner_id)
        if not started_ids:
            # Nothing started means nothing to link from; Home shows its own
            # empty state, so skip the graph entirely.
            return ConceptSuggestions()
        items = await asyncio.to_thread(
            get_suggested_concepts, get_learning_graph(), started_ids, limit
        )
    except Exception as exc:
        logger.exception("Could not load suggested concepts")
        raise HTTPException(status_code=503, detail="Suggestions are unavailable") from exc
    return build_suggestions(items)


@router.get("/mastery/{concept_id}", response_model=Mastery)
async def mastery(concept_id: str, learner: dict = Depends(get_learner)):
    learner_id = _learner_id(learner)
    row = await asyncio.to_thread(get_mastery, learner_id, concept_id)
    return mastery_from_row(concept_id, row)


@router.get("/sources/{concept_id}", response_model=ConceptSources)
async def sources(concept_id: str, learner: dict = Depends(get_learner)):
    """Expose the exact course passages used to ground a concept."""
    _learner_id(learner)
    graph = get_learning_graph()
    concept = await asyncio.to_thread(get_concept, graph, concept_id)
    if not concept:
        raise HTTPException(status_code=404, detail="Concept was not found in completed course material")
    rows = await asyncio.to_thread(get_source_passages, graph, concept_id)
    return ConceptSources(
        concept=concept,
        passages=[
            SourcePassage(id=f"{concept_id}:{index}", **row)
            for index, row in enumerate(rows)
        ],
    )


@router.get("/lesson/{concept_id}", response_model=LessonResponse)
async def lesson(concept_id: str, learner: dict = Depends(get_learner)):
    _learner_id(learner)
    graph = get_learning_graph()
    concept = await asyncio.to_thread(get_concept, graph, concept_id)
    if not concept:
        raise HTTPException(status_code=404, detail="Concept was not found in completed course material")
    context, sources, source_hash = await asyncio.to_thread(get_source_context, graph, concept_id)

    # An admin-edited lesson (Lessons editor, /admin/lessons) wins over the AI
    # one for everyone, guests included, and is never regenerated over.
    override = await asyncio.to_thread(get_lesson_override, concept_id)
    if override:
        return lesson_response_from_override(concept, override, sources)

    if not context:
        raise HTTPException(status_code=409, detail="This concept does not have usable source material yet")

    # Guests' free-model lessons live in their own cache slot (see model_tiers).
    role = learner.get("role")
    variant = cache_variant(role, "")
    cached_payload = await asyncio.to_thread(
        get_cached_learning_content, concept_id, "lesson", variant, source_hash
    )
    cached = cached_payload is not None
    try:
        generated = (
            GeneratedLesson.model_validate(cached_payload)
            if cached_payload
            else await generate_lesson(concept.name, context, model=learning_model_for(role))
        )
        if not cached:
            await asyncio.to_thread(
                cache_learning_content,
                concept_id,
                "lesson",
                variant,
                source_hash,
                generated.model_dump(),
            )
    except Exception as exc:
        raise _service_unavailable(exc) from exc

    beats = [
        LessonBeat(key="core_idea", title="Core idea", content=generated.core_idea),
        LessonBeat(key="how_it_works", title="How it works", content=generated.how_it_works),
        LessonBeat(
            key="application",
            title="In the material",
            content=generated.application,
        ),
        LessonBeat(
            key="quick_check",
            title="Quick check",
            content="Check your understanding before moving to another concept.",
        ),
    ]
    return LessonResponse(
        concept=concept,
        beats=beats,
        quick_check=generated.quick_check,
        sources=sources,
        cached=cached,
    )


@router.post("/quiz/generate", response_model=QuizResponse)
async def quiz_generate(
    request: QuizGenerateRequest,
    learner: dict = Depends(get_learner),
):
    learner_id = _learner_id(learner)
    graph = get_learning_graph()
    concept = await asyncio.to_thread(get_concept, graph, request.concept_id)
    if not concept:
        raise HTTPException(status_code=404, detail="Concept was not found in completed course material")
    context, sources, source_hash = await asyncio.to_thread(
        get_source_context, graph, request.concept_id
    )
    if not context:
        raise HTTPException(status_code=409, detail="This concept does not have usable source material yet")

    mastery_row = await asyncio.to_thread(get_mastery, learner_id, request.concept_id)
    current_mastery = mastery_from_row(request.concept_id, mastery_row)
    role = learner.get("role")
    cache_difficulty = cache_variant(role, f"{current_mastery.difficulty}:{request.question_count}")
    cached_payload = await asyncio.to_thread(
        get_cached_learning_content,
        request.concept_id,
        "quiz",
        cache_difficulty,
        source_hash,
    )
    cached = cached_payload is not None
    try:
        generated = (
            GeneratedQuiz.model_validate(cached_payload)
            if cached_payload
            else await generate_quiz(
                concept.name,
                current_mastery.difficulty,
                request.question_count,
                context,
                model=learning_model_for(role),
            )
        )
        if not cached:
            await asyncio.to_thread(
                cache_learning_content,
                request.concept_id,
                "quiz",
                cache_difficulty,
                source_hash,
                generated.model_dump(),
            )
    except Exception as exc:
        raise _service_unavailable(exc) from exc

    quiz_id = str(uuid4())
    stored_questions = [question.model_dump() for question in generated.questions]
    await asyncio.to_thread(
        save_quiz_session,
        quiz_id,
        learner_id,
        request.concept_id,
        current_mastery.difficulty,
        stored_questions,
    )
    public_questions = [
        QuizQuestion(id=str(index), question=question.question, options=question.options)
        for index, question in enumerate(generated.questions)
    ]
    return QuizResponse(
        quiz_id=quiz_id,
        concept=concept,
        difficulty=current_mastery.difficulty,
        mastery=current_mastery,
        questions=public_questions,
        sources=sources,
        cached=cached,
    )


@router.post("/quiz/grade", response_model=QuizGradeResponse)
async def quiz_grade(
    request: QuizGradeRequest,
    learner: dict = Depends(get_learner),
):
    learner_id = _learner_id(learner)
    try:
        graded = await asyncio.to_thread(
            grade_quiz_session, request.quiz_id, learner_id, request.answers
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc

    updated_mastery = mastery_from_row(graded["concept_id"], graded["mastery"])
    return QuizGradeResponse(
        quiz_id=request.quiz_id,
        correct=graded["correct"],
        total=graded["total"],
        results=[GradedQuestion(**result) for result in graded["results"]],
        mastery=updated_mastery,
    )
