# Set up CORA on your machine

This guide is written so that **you or an AI coding tool** can follow it top to bottom. Every
step has a command and a check. If a check fails, see [Troubleshooting](#troubleshooting)
before going on.

## Using an AI tool to do it

Open the repo in Claude Code, Codex, Cursor or similar, and paste:

> Read `docs/SETUP.md` and set up CORA on this machine, one step at a time. Run each check and
> show me the result. Stop and ask me whenever a step needs a key, a password or a file from
> another person. Follow the "Rules" section exactly.

### Rules (for people and AI tools)

1. **Never print, paste or commit a secret.** API keys, `CORA_JWT_SECRET` and passwords live
   only in `backend/.env`, which git ignores. When you check a key, print the HTTP status,
   never the key.
2. **Never run `docker compose down -v`** or `docker volume rm`/`prune`. The course graph and
   every user account live in the Docker volumes. Losing them means hours of re-ingestion and
   paid API calls. This has already happened once (2026-11-26).
3. **Ask before anything that costs money.** Ingesting PDFs (step 5B) calls OpenAI.
4. **Don't push, merge or delete branches** without the person you're working for saying so.

## What you end up with

```
 browser ──► frontend-dev :8080  (React + Vite)
                 │
                 ▼
             backend-dev :8000   (FastAPI, score.py)
              │        │      └──► OpenAI (signed-in users) / Groq (guests)
              ▼        ▼
     neo4j-dev        postgres-dev
     :7474 / :7687    :5432
     course graph,    users, mastery,
     passages,        caches
     vector index
```

All four containers come from `docker-compose.dev.yml`, and their ports are bound to
`127.0.0.1` only.

| URL | What it is |
|---|---|
| http://localhost:8080 | Landing page |
| http://localhost:8080/student | Student app |
| http://localhost:8080/admin | Admin: Materials, People, Enrollment & invites, Lessons, Tutor |
| http://localhost:8080/app | Graph builder (the Neo4j LLM Graph Builder, advanced) |
| http://localhost:8000/health | Backend health check |
| http://localhost:7474 | Neo4j browser (user `neo4j`, password `password`, local only) |

---

## 0. Prerequisites

| Need | Check | Expect |
|---|---|---|
| Docker Desktop, running | `docker info --format '{{.ServerVersion}}'` | a version number |
| git | `git --version` | a version number |
| About 10 GB free disk | `df -h .` | 10G or more available |
| Node 20+ and yarn (only for running frontend tests outside Docker) | `node -v && yarn -v` | v20 or later |
| An OpenAI API key | ask the project lead, or make your own at platform.openai.com | — |

The OpenAI key is the one thing you can't skip. Ingestion, embeddings, signed-in chat,
lessons and quizzes all use it. Set a monthly budget cap on the key. A demo day costs about
$1–3.

## 1. Get the code

```bash
git clone https://github.com/MasonMines2006/CORA.git
cd CORA
git switch main && git pull
```

**Check:** `git log -1 --format='%h %cs %s'` shows a commit from late 2026 or later.

`main` has the current product. Older branches (`student-frontend`,
`demo/friday-readiness`) are history. See [the branch map](DEVLOG.md#branches).

## 2. Create the env files

```bash
cp backend/example.env backend/.env
cp frontend/example.env frontend/.env
```

### `frontend/.env`

It holds no secrets. Change one line, so that sign-in is real:

```
VITE_SKIP_AUTH=false
```

### `backend/.env`

Fill in these lines. Everything else in the template can stay as it is.

| Line | Value for local dev | Why |
|---|---|---|
| `OPENAI_API_KEY` | your key | embeddings and every OpenAI call |
| `CORA_JWT_SECRET` | output of `python3 -c "import secrets; print(secrets.token_urlsafe(48))"` | signs login tokens; the backend refuses to start without it |
| `NEO4J_URI` | `bolt://localhost:7687` | compose overrides it inside Docker; scripts outside Docker use this |
| `NEO4J_USERNAME` / `NEO4J_PASSWORD` | `neo4j` / `password` | matches `NEO4J_AUTH` in `docker-compose.dev.yml` (local only) |
| `INGESTION_MODEL` | `openai_gpt_4o_mini` | model for building the graph |
| `EMBEDDING_MODEL` | `openai` | the vector index is 1536-dim OpenAI embeddings |
| `FRONTEND_URL` | `http://localhost:8080` | where invite links point |

Then add these four model lines, with your key after the comma:

```
LLM_MODEL_CONFIG_openai_gpt_4o_mini="gpt-4o-mini,YOUR_KEY"
LLM_MODEL_CONFIG_openai_gpt_4o="gpt-4o,YOUR_KEY"
LLM_MODEL_CONFIG_OPENAI_GPT_4O_MINI="gpt-4o-mini,YOUR_KEY"
LLM_MODEL_CONFIG_OPENAI_GPT_4O="gpt-4o,YOUR_KEY"
```

You need both spellings. `src/llm.py` looks names up exactly as written (lowercase, used by
ingestion and the graph builder), and `src/model_tiers.py` upper-cases them (used for
learners' chat, lessons and quizzes).

**Optional: guest mode** (people using CORA without an account, on a free model):

```
GUEST_LLM_MODEL="guest_free"
LLM_MODEL_CONFIG_GUEST_FREE="openai/gpt-oss-120b,https://api.groq.com/openai/v1,YOUR_GROQ_KEY"
```

Leave `GUEST_LLM_MODEL` blank to switch guest AI off. It never falls back to a paid model.

You check the key in step 3, once the backend container is running.

## 3. Start the stack

```bash
make dev
```

The first build takes 10–20 minutes. It's ready when the logs show
`Application startup complete`. Leave it running and use a second terminal from here on.

To run it in the background instead:
`DOCKER_BUILDKIT=0 COMPOSE_BAKE=false docker compose -f docker-compose.dev.yml up -d --build`

**Check:**

```bash
docker ps --format '{{.Names}}: {{.Status}}'
curl -s http://localhost:8000/health
```

Expect four containers (`neo4j-dev`, `backend-dev`, `postgres-dev`, `frontend-dev`) and
`{"healthy":true}`.

Then check the OpenAI key from inside the backend. This prints only the status code:

```bash
docker exec backend-dev python -c "import os,requests;print(requests.get('https://api.openai.com/v1/models',headers={'Authorization':'Bearer '+os.environ['OPENAI_API_KEY']},timeout=15).status_code)"
```

Expect `200`. A `401` means the key is wrong or expired (see Troubleshooting).

## 4. Make yourself an admin

```bash
docker exec backend-dev python -m src.local_auth.create_invite YOUR_EMAIL --role admin
```

Open the printed link and choose a password. There's no email service; invite and reset
links are always printed or copied by an admin.

## 5. Load the course graph

The graph starts empty. Pick **one** of these.

### 5A. Restore the graph file (recommended, free, about 10 minutes)

Ask the project lead for `cora-graph.cypher`. It's shared privately and **must never be
committed**: it contains the text of draft answer keys.

```bash
docker cp cora-graph.cypher neo4j-dev:/var/lib/neo4j/import/cora-graph.cypher
docker exec neo4j-dev cypher-shell -u neo4j -p password -f /var/lib/neo4j/import/cora-graph.cypher
```

The import takes about 8 minutes and prints nothing while it runs. The export holds the
publication status, so the 18 published documents arrive already published.

### 5B. Ingest the PDFs yourself (costs a few dollars, 1–2 hours)

**Ask before running this.** It calls OpenAI for every passage.

```bash
# One file first, as a smoke test:
docker exec backend-dev sh -c "cd /code && python ingest_pdfs.py 'Theory Manual - NE235.pdf'"
# If that ends with status 'Completed', run the rest (use its own terminal):
docker exec backend-dev sh -c "cd /code && python ingest_pdfs.py --all"
```

The script reads PDFs from `data/`. Then publish in **Admin → Materials**. Publish everything
**except** answer keys (file names with "Key"/"KEY"). `Chart of Nuclides Key.pdf` is a chart
legend, so it's fine to publish.

### Both paths: create the vector index

Ask, lessons and quizzes need it, and the export can't carry it.

```bash
docker exec neo4j-dev cypher-shell -u neo4j -p password "CREATE VECTOR INDEX \`vector\` IF NOT EXISTS FOR (c:Chunk) ON (c.embedding) OPTIONS {indexConfig: {\`vector.dimensions\`: 1536, \`vector.similarity_function\`: 'cosine'}};"
```

After 5B, also create the keyword and entity indexes from `/app` → post-processing.

**Check:**

```bash
docker exec neo4j-dev cypher-shell -u neo4j -p password "MATCH (n) RETURN count(n) AS nodes; MATCH (d:Document {publicationStatus:'published'}) RETURN count(d) AS published; SHOW VECTOR INDEXES YIELD name, state RETURN name, state;"
```

After 5A expect 2,123 nodes, 18 published documents, and `vector` `ONLINE`. After 5B, the
counts depend on what you published.

## 6. Smoke test

Open http://localhost:8080/student in a private window, sign in, then check:

- [ ] **Path / Concepts** list real course concepts.
- [ ] **Ask**: "What is decay heat?" gives an answer with sources.
- [ ] **A lesson and a quiz** open. The first one takes 20–30 s while the model writes it, and
  is cached after that.
- [ ] **Graph** shows the course map.
- [ ] **Resources** lists published documents and opens the original PDF.

## 7. Run the tests

```bash
# Backend (inside the container, where the dependencies and Neo4j settings are)
docker exec backend-dev sh -c "cd /code && python -m unittest discover -s tests -p 'test_*.py' -t ."

# Frontend (from frontend/, after `yarn install`)
yarn test        # vitest unit tests
yarn build       # type-check + production build
yarn e2e         # Playwright end-to-end tests
```

`E2E_REAL_LLM=1 yarn e2e real-llm-smoke` sends one real question, which costs well under a
cent. The normal suites make no paid calls.

---

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| Frontend build hangs on `ESOCKETTIMEDOUT` | Ctrl+C and run `make dev` again. The Makefile already turns off BuildKit to avoid this. |
| Course graph is blank, and the console says "Failed to fetch a worker script" | Happens on the first start after a fresh install. `docker restart frontend-dev`, wait 30 s, reload. |
| You edited `backend/.env` or `frontend/.env` and nothing changed | Env is read when a container is **created**, so `restart` isn't enough. `docker compose -f docker-compose.dev.yml up -d --no-deps --force-recreate backend` (or `frontend`). |
| You changed `backend/requirements.txt` | Rebuild: `docker compose -f docker-compose.dev.yml up -d --build backend` (about 8 minutes). |
| Ask says the answer is "not in the material" for everything | The `vector` index is missing or still populating. Re-run the index step and check it's `ONLINE`. |
| `401` from OpenAI | The key is expired or wrong. Update **every** place it appears in `backend/.env` (the key line and all four model lines), then force-recreate the backend. |
| A Tailwind class does nothing | Don't re-read the JSX. Measure with `getComputedStyle` in the browser. See `CLAUDE.md` → Tailwind Configuration for the known traps. |
| Chat answer bubble is empty in a background or headless tab | The typing animation uses `requestAnimationFrame`, which doesn't run in hidden tabs. Check the network response instead. |

## Day to day

```bash
docker compose -f docker-compose.dev.yml up -d      # start (keeps your data)
docker compose -f docker-compose.dev.yml stop       # stop (keeps your data)
docker logs -f backend-dev                          # backend logs
```

**Backing up your graph** before anything risky:

```bash
docker exec neo4j-dev cypher-shell -u neo4j -p password \
  "CALL apoc.export.cypher.all('cora-graph.cypher', {format:'cypher-shell', useOptimizations:{type:'UNWIND_BATCH', unwindBatchSize:100}}) YIELD nodes RETURN nodes;"
docker cp neo4j-dev:/var/lib/neo4j/import/cora-graph.cypher ./cora-graph.cypher   # git-ignored
```

**Letting other people use your local CORA** (a demo, phones in the audience): see
[DEMO.md §8](DEMO.md) for the free Cloudflare quick tunnel. Turn on open enrollment first,
in Admin → Enrollment & invites.
