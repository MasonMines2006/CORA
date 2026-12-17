# CORA development log

Newest first. One entry per meaningful change, decision or event, with the date it happened.
**Add a line in the same PR as your change.** Git has the details; this log says what
mattered and why.

Entries before 2026-12-17 were reconstructed from git history and the project lead's notes.

---

## 2026-12

**12-17 · Grad student onboarding and tech demo.**
- Onboarding deck: `docs/onboarding/index.html`. Press N for speaker notes.
- This set of docs (README, SETUP, PROJECT_CONTEXT, ROADMAP, DEVLOG) replaces notes that
  lived on one laptop.
- The meeting's asks are now [ROADMAP.md](ROADMAP.md) items 1–8.

**12-14 · Graph builder (`/app`) rendered unstyled. Fixed.**
- Cause: a CSS layer-order bug. Tailwind v4's preflight reset (`base` layer) ran after
  NDL's styles (`ndl` layer) and wiped them, so every button, checkbox and drawer lost its
  styling.
- Fix: `ndl` now comes after `base` in `frontend/src/index.css`, and
  `frontend/src/index.css.test.ts` guards the order.
- Landed with these docs, on branch `docs/team-onboarding`.
- Write-up: CLAUDE.md, Tailwind Configuration.

**12-04 · PIVOT presented (COMP 590).** Physics-graded question variants with a
steam-property tool. Held-out results, Python shell versus the tool:
- `gpt-5.6-luna` went from 70% to 90%; `gpt-5.6-terra` from 73% to 92%.
- A 17-model practice run is in the deck.
- This is the basis of the NURETH-22 paper (due 2027-01-31). Code:
  [590_agents](https://github.com/MasonMines2006/590_agents).

**12-02 · Jev grounding second-opinion prototype** (branch `feat/jev-grounding-prototype`,
local, standalone, not wired in).

## 2026-11

**11-30 · Berkeley seminar demo.** Dr. Wu ran CORA himself from a clone plus a graph file
([BERKELEY_DEMO.md](BERKELEY_DEMO.md)).

**11-28 · Rebuilt after data loss, and `main` brought up to date** (PR #8).
- A disk cleanup on 11-26 wiped Docker, and with it every volume: the course graph and all
  accounts. There was no backup.
- Rebuilt: 26 PDFs re-ingested (314 passages, 1,245 concepts), 18 documents published.
- Graph export and restore tested. That export/restore is now the standard way to share a
  graph ([SETUP §5A](SETUP.md#5a-restore-the-graph-file-recommended-free-about-10-minutes)).
- PR #8 merged the October work into `main`. Before that, `main` dated from 09-18 and
  still used Auth0.

**11-28 · Dependabot cleanup** (PR #9, open): clears 200 of 208 alerts.

**11-07 · Backend safety fixes**, on branch `overnight/backend-safety-2026-11-07` (local,
reviewed, not merged):
- Ask time limit
- forced first search
- one guest credit for a failed agent call plus its fallback
- per-visitor sign-up rate limit
- lighter dev auto-reload

A per-user cost cap was investigated only; nothing built.

**11-03 · NURETH-22 abstract accepted.** Full paper due 2027-01-31.

## 2026-10

**10-23 · Demo day for Dr. Wu's lab.** Attendees used CORA on their phones through a
Cloudflare quick tunnel to a laptop, and signed up through open enrollment. Shipped that week:
- Ask agent: searches the course, and starts quizzes and lessons from a question
- Resources page with the original PDFs, and a PDF popup from any source panel
- Admin sidebar, with separate People and Enrollment & invites pages
- Admin Tutor settings page (instructions for Ask, lessons and quizzes)
- Admin Lessons editor (override a concept's guided lesson)
- Course map with real relationship types, zoom and pan
- CORA logo and wordmark

**10-19/20 · The product push.**
- **Auth0 replaced** by CORA's own sign-in: argon2id passwords, CORA-signed JWT, invite-only
  sign-up with an open-enrollment switch, admin-issued reset links, session revoke on logout,
  lockout decay.
- **Redesign** ("Duolingo meets ChatGPT"): Path home, native Ask view, guided LessonPlayer,
  QuizPlayer with feedback and results, Review, Progress, new landing page. Spec:
  `docs/redesign/DESIGN.md`, log: `docs/redesign/BUILD_LOG.md`.
- **Model tiers:** guests get a free Groq model, signed-in users get OpenAI, and the server
  chooses, never the browser.
- **Course-neutral generation:** lessons and chat suggestions no longer hard-code
  NE235/PULSTAR.
- **Security:** python-jose CVE bump; dev ports bound to 127.0.0.1; paid metric endpoints need
  admin; chat sessions tied to their owner; raw errors and the Neo4j URI kept out of learner
  responses; a fail-closed dev login.
- **Answers that aren't in the material now say so** (`chat_grounding.py`).
- **Symbol-font Greek letters** restored in lessons, passages and chat.
- **Playwright e2e suite** added.
- **Hosting:** the Render deployment (branch `production`) was paused on cost. Demos run from
  a laptop plus a tunnel.

**10-07 · One published-corpus filter for every student query.** Draft material can't
leak through any student path.

## 2026-09

**Late September · NUTHOS-15.** Paper and talk on CORA, including the retrieval-depth
convergence study in `eval/`.

**09-20 · Admin publication and generated learning content.** Product requirements set: material
drives content, an upload is a draft, and there is one publication boundary. See
[PROJECT_CONTEXT.md](PROJECT_CONTEXT.md).

**09-18/19 · Student app rebuilt from the artboards** (PR #6, merged 09-18).
- Features: dashboard progress, concept-first pages, course map with coverage, lesson and quiz
  generation, review cards on a small SM-2 variant, guest access for a conference.
- Fixes for silent failures:
  - entity extraction failing quietly;
  - Tailwind utilities dead under NDL's unlayered CSS;
  - the course map losing its relationships. `Neo4jGraph(sanitize=True)` drops any list with
    more than 128 items; see CLAUDE.md, Backend gotchas.

**09-17 · Parallel learning-modes push** with Claude Code and Codex in separate lanes
(`CODEX_HANDOFF.md`).

## Earlier

**2026-08-28:**
- Student frontend with role-based routing (Auth0 at the time)
- User directory moved from Neo4j to PostgreSQL
- Landing page rebuilt
- NE235 course PDFs added

**2026-02-10 · PR #5:** first student frontend (authentication and basic pages).

Before that, the repo is the upstream
[neo4j-labs/llm-graph-builder](https://github.com/neo4j-labs/llm-graph-builder) history.

---

## Branches

As of 2026-12-17:

| Branch | Where | What |
|---|---|---|
| `main` | GitHub | The current product. Branch from here. |
| `docs/team-onboarding` | GitHub, PR open | The 12-14 CSS fix and these docs. |
| `fix/dependabot-alerts` | GitHub, PR #9 | Dependency bumps. Open. |
| `security/remove-neo4j-credential-main` | GitHub, PR #7 | Removes an old credential from `backend/dbtest.py`. Open. That Aura instance is deleted. |
| `overnight/backend-safety-2026-11-07` | local | Reviewed safety fixes (11-07). Not merged. |
| `feat/jev-grounding-prototype` | local | Grounding second-opinion prototype. |
| `production` | GitHub | Render deployment config. Paused. |
| `student-frontend`, `demo/friday-readiness`, `docs/berkeley-demo-setup` | — | History. Merged into `main`. |
