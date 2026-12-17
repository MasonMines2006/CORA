# CORA roadmap

Open work, grouped by theme. Nothing here is assigned yet. To take something:
1. Say so in the group chat or on a GitHub issue.
2. Branch from `main`.
3. When it lands, add a line to [DEVLOG.md](DEVLOG.md).

Sizes (S, M, L) are rough guesses. Last updated 2026-12-17.

## 1. Asks from the grad student meeting (2026-12-17)

| # | Ask | What exists now | First step | Size |
|---|---|---|---|---|
| 1.1 | **Safety evaluation.** How do we know what students ask is safe, and not help with something illegal? | Answers only use published material (`backend/src/publication.py`), and answers that don't come from it are flagged (`backend/src/chat_grounding.py`). **Nothing screens the question itself.** | Write 30–50 unsafe questions, each with an expected behaviour ("refuse" or "answer"). Run them through Ask and report the refusal rate. Then add a check on the question before retrieval. | M |
| 1.2 | **Admins control the flow of information into the graph.** | Each document is draft or published (Admin → Materials). Nothing is reviewed between upload and publish. | Agree on the meaning first (see questions below). Likely next: review extracted concepts before publishing, plus a change history. | S–M |
| 1.3 | **Admins control the schema used to build the graph.** | Every extraction already accepts `allowedNodes`, `allowedRelationship` and `additional_instructions` (`backend/src/main.py`, set in `/app`). Nothing is saved per course, so `/app` warns "No Graph Schema configured". | A schema saved per course and used on every upload. Decide what a schema change does to the existing graph. | M |
| 1.4 | **Cost and time for every step**: add material, rebuild the graph, generate quizzes, chat. | Extraction saves `processing_time` and `token_usage` per document. Nothing else is measured. | One log table that every LLM call writes to: step, model, tokens in and out, milliseconds, dollars. An admin-only endpoint to read it. | M |
| 1.5 | **Visuals in explanations.** | Text answers, source panels, and the original PDF in a popup. | Cheap version: show the PDF page image of the cited passage. Generated diagrams are much more work and can be wrong. | S–L |
| 1.6 | **Developer tab** with those stats and the evals. | Admin pages exist (`/admin/*`). No stats page. The eval results live in the 590 repo. | An admin-only `/admin/dev` page reading the 1.4 log and an eval results file. Build it after 1.4. | M |
| 1.7 | **More question types.** | Multiple choice only (`backend/src/learning/generation.py`). | **Numeric**, graded with the PIVOT steam tool. Its grading code and eval already exist. Then ordering, source-page and diagram-label questions. All four are mocked up in the onboarding deck. | M each |
| 1.8 | **Transfer to other reactors.** | Course facts come from uploaded material, not code. The PIVOT steam tool only covers water and steam, so it fits light-water reactors. | Ingest one document about a different reactor type into a scratch course and list what breaks. | ? |

**Questions to settle with the group first**
- **1.1:** what counts as unsafe here? General harmful content, sabotage, or export-controlled
  nuclear information?
- **1.2:** approval before content reaches students, or updating the graph as material
  changes over time?
- **1.5:** figures from the textbook, or new diagrams?
- **1.8:** which "data" should transfer: the graph, the question templates, or the eval
  results?

## 2. Reliability and hosting

| Item | Why | Size |
|---|---|---|
| **Real hosting** (an NC State VM or Render) **with nightly backups** of the graph and Postgres | Demos depend on one laptop. The 2026-11-26 wipe lost all data, and free tunnels throttle. | L |
| A `make up` target (`docker compose -f docker-compose.dev.yml up -d --no-build`) | Bring the stack back without a rebuild after containers vanish. | S |
| Review and merge `overnight/backend-safety-2026-11-07` | Ask time limit, forced first search, guest fallback credit, per-visitor sign-up limit. Already reviewed. | S |
| Merge PR #7 (old credential) and finish PR #9 (Dependabot) | Security housekeeping. | S |
| **Guest tier reliability** | Groq's free tier returns 429 after about one question. Options: queue and back off, fall back to a capped paid model, or require sign-in. | M |
| **Per-user cost cap** for signed-in students | Investigated 2026-11-07; nothing built. Pairs with 1.4. | M |
| **University SSO** (NC State Shibboleth / SAML) | Needed for a real class. Needs IT registration. See PROJECT_CONTEXT, Open questions. | L |

## 3. Content quality

| Item | Why | Size |
|---|---|---|
| OCR plus figure and equation extraction | Three image-only PDFs have no text at all: Co-60 decay series, Chart of Nuclides (bottom section), Table 3-11. | M–L |
| Quiz results survive a page refresh | They're lost today. | S |
| Better questions on very broad concepts (for example "Reactor") | They come out weak today. | M |
| Course map shows all concepts, not a 120-concept sample | It says it's a sample, but students expect the whole course. | M |
| Guest model starts quizzes and lessons from Ask | The free model rarely does. | S–M |

## 4. Research directions

| Item | Why |
|---|---|
| **Grounding eval:** do answers match the passages they cite? | Measures CORA's core promise, and feeds NURETH-22 and the Jev grounding prototype (`feat/jev-grounding-prototype`). |
| **Learner modelling** (for example Bayesian Knowledge Tracing) plus an instructor dashboard | Makes "adaptive" measurable and publishable. |
| **"AI drafts, teacher owns" authoring** of lessons and a quiz bank | Open question for the course instructor. The admin Lessons editor is a first step. |
| **PIVOT inside CORA** | Numeric, physics-checked question variants (1.7), plus the evals behind them (1.6). |

## 5. Graph builder (`/app`) polish

Small fixes, good first tasks:
- The header user chip overflows with a long name or email.
- The model dropdown label wraps.
- Say on the page that graph-builder chat reads **all** documents, drafts included, so nobody
  demos it as the student view.
- Below 1440 px wide, the file list and chat switch to compact modes. Check whether upstream
  does the same before "fixing" it.
