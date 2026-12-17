# CORA: project context

The "why" behind the code: what CORA is for, the product rules, the decisions already made,
and the questions still open. Read this before proposing a change in direction.

## Purpose

CORA helps nuclear engineering students learn from their own course material. In nuclear
training, traceability matters as much as the answer, so:

- every answer and study item comes from material an instructor or admin approved, and can
  be traced back to the passage it came from;
- CORA says plainly when the material doesn't cover something, instead of guessing.

The pilot is NE 235 at NC State (PULSTAR reactor), in Dr. Wu's group. Grad students in the
group are now contributing.

## Product requirements (set 2026-09-20)

These are product rules. When code disagrees with them, the code is wrong.

1. **Material drives content.** Course names, examples, suggested prompts, concepts, lessons,
   quiz questions and review cards come from published material or admin-managed course
   settings. No course-specific fact or institution belongs in application code or fixed UI
   copy. Interface structure and generic learning controls may stay coded.
2. **An upload is a draft.** Processing finishing is not publication. Draft, failed, rejected
   and retired material is invisible to students everywhere, Chat and graph search
   included.
3. **Admins review and publish.** Publishing is an explicit admin action. Admins can unpublish
   or replace material.
4. **One publication boundary.** Chat, concepts, graph, sources, lessons, quizzes, review
   cards and recommendations all read from the same published corpus. The **server**
   enforces this. Hiding drafts in the admin UI is not enough, and a student must never
   reach draft material by editing a request.
5. **Dynamic Q&A and study.** Students can ask anything about the published material.
   Answers cite their source and say when the material is insufficient. Caching is fine if
   it's tied to the published version and cleared when that version changes.
6. **Visible provenance and progress.** Students can open the passage behind any answer or
   study item. Progress should survive a publication update where possible, but obsolete
   items must not keep appearing as current.

**Acceptance test:** an admin uploads a document on a topic the course doesn't cover yet.
1. Until it's published, no student can find that topic anywhere.
2. Once it's published, the topic is discoverable, students can ask about it with citations,
   and CORA can make questions and flashcards about it, with no code change.
3. Unpublishing removes it again.

## Decisions already made

Don't reopen these without a new reason. Record a change in [DEVLOG.md](DEVLOG.md).

| Decision | Date | Why |
|---|---|---|
| CORA's own email and password sign-in, not Auth0 | 2026-10-19 | Decided by the project lead. University SSO comes later (see Open questions). |
| Bearer tokens in browser storage, not cookies | 2026-10-19 | The frontend and backend run on different origins. |
| Invite-only sign-up, plus an admin open-enrollment switch | 2026-10-19 | Pilot courses need a closed roster, and demos need open sign-up. |
| Password resets are admin-issued one-time links; no email service | 2026-10-19 | No email provider to run or pay for. |
| Dev login needs two flags (`APP_ENV=development` and `DEV_AUTH_BYPASS=true`), fails closed, and is never on in `docker-compose.yml` | 2026-10-19 | A dev shortcut must not reach production by accident. |
| Guests get a free model (Groq `openai/gpt-oss-120b`); signed-in users get OpenAI; **the server picks the model** | 2026-10-19 | Guests cost nothing, and a browser can't choose a paid model. |
| No "learning style" quiz. Every learner can use every mode; adaptivity comes from measured mastery | 2026-10-19 | Pashler et al. (2008) found no evidence for teaching to a diagnosed learning style. |
| UI direction "Duolingo meets ChatGPT": a visible path, bite-sized lessons, instant feedback, earned celebrations, a chat with inline citations. No mascot, and no hearts that block training. | 2026-10-19 | Serious operator training that people still want to open. Spec: `docs/redesign/DESIGN.md`. |
| The admin approves **source material**. Generated items are not approved one by one (yet). | 2026-09-20 | The publish gate is confirmed; item approval is an open question (below). |
| Demos run from a laptop plus a Cloudflare quick tunnel; the Render deployment is paused | 2026-10-19 | Cost. |
| Answer-key PDFs stay in draft | 2026-11-28 | Students shouldn't get the answers. |

## Open questions

- **Item approval.** Should admins also approve generated questions and cards before students
  see them, or only the source material?
- **One course or many.** One course per installation, or separate course spaces? Either way,
  sources must not leak between courses.
- **TA permissions.** Which roles may upload, publish, unpublish and see student progress?
- **University SSO.** The pilot is at NC State, so this probably means NC State Shibboleth
  (SAML), which needs IT to register the app. Reference implementation:
  [cssgunc/senate](https://github.com/cssgunc/senate) (`onelogin` SAML, allowlist, a
  production-blocked dev login).
- **Hosting.** Where CORA runs for a real class, and who pays for it.
- **Answer keys in the public repo.** `data/` tracks answer-key PDFs, and the repo is public.
  Confirm with the course instructor whether they may stay public. Removing them from history
  needs a history rewrite.
- The grad students' questions from 2026-12-17 are in [ROADMAP.md](ROADMAP.md).

## Research context

CORA doubles as a research testbed:

- **NUTHOS-15 (Sept 2026).** Does CORA's answer quality converge as retrieval depth `k`
  grows, the way a physics code converges with mesh density? Code and the leakage caveat:
  `eval/README.md`.
- **PIVOT (COMP 590, Dec 2026) → NURETH-22 (paper due 2027-01-31).**
  - The idea: take vetted exam questions, make physics-checked variants, and grade models on
    them.
  - The finding: a steam-property tool lifts accuracy far more than a Python shell or printed
    steam tables. Held-out: 70% → 90% and 73% → 92%.
  - Code: [590_agents](https://github.com/MasonMines2006/590_agents), branch
    `claude/pivot-final-a9cf11`.
  - Bringing numeric, tool-graded questions into CORA is on the roadmap.

## Lessons that cost real time

The technical traps are in [CLAUDE.md](../CLAUDE.md), so every AI tool reads them. The short
version:

- **Docker volumes are the database.** `docker compose down -v` or a disk cleanup that prunes
  volumes deletes the course graph and every account. Export the graph before anything risky
  ([SETUP.md](SETUP.md#day-to-day)).
- **Silent failures are the common bug here**: a class that generates no CSS, a list Neo4j
  quietly drops, a query that a fake-graph test never parses. Measure; don't assume.
- **Env changes need `--force-recreate`**, not `restart`.
- **Keys expire, and they leak.** Rotate any key that was ever printed in a log or committed.
