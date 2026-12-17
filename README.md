# CORA

**Cognitive Operator Reactor Assistant.** CORA is a study tool for nuclear engineering
students. It is built from a course's own material, and every answer points back to it.

An admin uploads course PDFs. CORA builds a knowledge graph from them, and the admin
publishes the documents students should see. Students then get:
- a learning path of concepts;
- guided lessons;
- adaptive quizzes;
- spaced-repetition review;
- an Ask tutor that cites its sources;
- a map of the course.

**Students only ever see published material.** The server enforces that boundary on every
request.

The pilot course is NE 235 at NC State (PULSTAR reactor). None of that course's facts are
written into the code; they all come from the uploaded material.

## Start here

| I want to… | Read |
|---|---|
| Run CORA on my machine (by hand or with an AI tool) | [docs/SETUP.md](docs/SETUP.md) |
| Understand what we're building and why | [docs/PROJECT_CONTEXT.md](docs/PROJECT_CONTEXT.md) |
| See what's been done, and when | [docs/DEVLOG.md](docs/DEVLOG.md) |
| Find something to work on | [docs/ROADMAP.md](docs/ROADMAP.md) |
| Change code with an AI tool | [CLAUDE.md](CLAUDE.md): standards and traps every tool must read |
| Change the student UI | [docs/STUDENT_UI.md](docs/STUDENT_UI.md) and [docs/artboards/](docs/artboards/README.md) |
| Give a demo | [docs/DEMO.md](docs/DEMO.md) |
| See the onboarding slides | `docs/onboarding/index.html`: open it in a browser, press **N** for speaker notes |

## Quick start

You need Docker Desktop and an OpenAI API key. Full steps and checks:
[docs/SETUP.md](docs/SETUP.md).

```bash
git clone https://github.com/MasonMines2006/CORA.git && cd CORA
cp backend/example.env backend/.env && cp frontend/example.env frontend/.env   # then fill in keys
make dev                                                                       # http://localhost:8080
```

With an AI coding tool, open the repo and say: *"Read docs/SETUP.md and set up CORA on this
machine. Stop and ask me whenever a step needs a key or a file."*

## How it works

```
 course PDFs
     │  upload (admin)
     ▼
 graph builder ──► Neo4j ─────────────────────────────────────────────┐
 (LLM extraction   Document ─► Chunk (passage + embedding)            │
  with a schema)        └────► concepts and relationships              │
                                 │                                    │
                   admin publishes documents (Admin → Materials)      │
                                 ▼                                    │
          one "published corpus" filter on every student query ◄──────┘
                                 │
     ┌──────────┬──────────┬─────┴─────┬──────────┬───────────┐
     Path      Lesson      Quiz       Review      Ask        Graph /
   (concepts) (guided)  (adaptive   (SM-2      (agent +    Resources
                          MCQ)       cards)     sources)    (PDFs)
                                 │
                       Postgres: users, mastery, review schedules, caches
```

- **Models:** signed-in users get OpenAI (`gpt-4o` for lessons and quizzes, `gpt-4o-mini`
  for chat). Guests get a free model through Groq. The server picks the model, never the
  browser.
- **Auth:** CORA's own email and password sign-in (argon2id, CORA-signed JWT). Roles are
  `student`, `ta` and `admin`. Sign-up is invite-only, with an admin "open enrollment" switch.

## What's in the repo

CORA is a fork of [neo4j-labs/llm-graph-builder](https://github.com/neo4j-labs/llm-graph-builder).
Most of the tree is that upstream project, treated as vendor code. CORA's own work is mainly
here:

| Area | Path |
|---|---|
| Student app (path, lesson, quiz, review, ask, progress, resources) | `frontend/src/components/{Student,path,lesson,quiz,ask,progress,resources,profile,shell,ui-kit}/` |
| Admin pages (materials, people, enrollment, lessons, tutor) | `frontend/src/components/{Admin,admin-users,admin-lessons,admin-tutor}/` |
| Landing page and sign-in | `frontend/src/components/{Landing,Auth}/` |
| Learning backend (graph queries, lesson and quiz generation, review scheduling) | `backend/src/learning/` |
| Sign-in, roles, dev login | `backend/src/local_auth/`, `auth.py`, `dev_auth.py`, `user_store.py` |
| Publication gate | `backend/src/publication.py`, `backend/src/shared/published_corpus.py` |
| Model tiers and grounding | `backend/src/model_tiers.py`, `chat_grounding.py`, `chat_sessions.py` |
| Bulk PDF ingestion | `backend/ingest_pdfs.py` |
| Course PDFs | `data/` |
| Retrieval eval (NUTHOS-15 k-sweep) | `eval/` |
| Tests | `backend/tests/` (unittest), `frontend/src/**/*.test.ts(x)` (vitest), `frontend/e2e/` (Playwright) |

The graph builder UI at `/app` (`frontend/src/components/Content.tsx` and friends) and most of
`backend/src/` (`main.py`, `llm.py`, `QA_integration.py`, …) are upstream. Change them only
when you have a reason. The upstream README is kept at
[docs/UPSTREAM_README.md](docs/UPSTREAM_README.md).

## Working on CORA together

- **Branch from `main` and open a pull request.** `main` is protected and needs a PR.
- **Add a line to [docs/DEVLOG.md](docs/DEVLOG.md)** in the same PR when you change behaviour,
  fix something non-obvious, or make a decision.
- **Run the tests** before you ask for review (commands are in [SETUP §7](docs/SETUP.md#7-run-the-tests)).
- **Secrets stay in `.env` files**, which git ignores. If a key leaks, rotate it; deleting the
  commit is not enough.
- **Never run `docker compose down -v`.** It deletes your local course graph and users.
- AI tools read [CLAUDE.md](CLAUDE.md). `AGENTS.md` points to it. Put new rules there, not in
  chat.

## Research

CORA is the testbed for work in Dr. Wu's group at NC State:

- **NUTHOS-15 (2026):** a retrieval-depth convergence study of CORA's answers (`eval/`).
- **PIVOT / NURETH-22 (paper due 2027-01-31):** physics-graded question variants. A
  steam-property tool lets models compute answers instead of recalling them. Code and results:
  [MasonMines2006/590_agents](https://github.com/MasonMines2006/590_agents) (branch
  `claude/pivot-final-a9cf11`). Moving it into CORA is on the [roadmap](docs/ROADMAP.md).

## License

Apache 2.0, the same as the upstream project. See [LICENSE](LICENSE).
