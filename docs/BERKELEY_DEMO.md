# CORA: Berkeley seminar demo (Mon 2026-11-30)

Dr. Wu wants to run CORA himself (a "full test"), not just watch a recording.
This page has two parts:

- **Part A: for Mason.** Rebuild the local database, which was lost, then package it for Wu.
- **Part B: for Dr. Wu.** Run CORA on his own machine from a clone plus a graph file.

Written 2026-11-28 by Claude, overnight.

---

## What happened (read this first)

- **The local database is gone.** The disk cleanup on 2026-11-26 wiped Docker: every
  container, image and volume. The Neo4j graph (17 published docs, 282 passages, about
  1,231 concepts) and every Postgres account lived in those volumes. There was no backup.
- **The OpenAI key has expired.** `backend/.env` → `OPENAI_API_KEY` returns
  `401 expired_secret_key`. Ingestion, embeddings, signed-in chat, lessons and quizzes all
  use OpenAI, so **nothing can be rebuilt until there's a new key.** The Anthropic key is also
  dead (401). The Groq guest key still works (200).
- **What already works (checked 2026-11-28):** the Docker images rebuilt cleanly. All four
  containers run. `/health` returns `{"healthy":true}`. The landing page loads at
  http://localhost:8080. The graph and the user table are both empty.

---

## Part A: Mason's checklist (about 2–3 hours, mostly waiting)

### A1. New OpenAI key (5 min, only you can do this)

1. Create a key at platform.openai.com → API keys. Set a budget cap while you're there. The
   last demo cost $1–3; ingestion is extra (see A2).
2. In `backend/.env`, replace the key in **every** place it appears: `OPENAI_API_KEY` **and**
   the key part at the end of each `LLM_MODEL_CONFIG_openai_*` / `LLM_MODEL_CONFIG_OPENAI_*`
   line.
3. Recreate the backend so it picks up the new env. `restart` is not enough, because env
   is read when the container is created:

   ```bash
   docker compose -f docker-compose.dev.yml up -d --no-deps --force-recreate backend
   ```

4. Check it. This prints only the status code, never the key:

   ```bash
   docker exec backend-dev python -c "import os,requests;print(requests.get('https://api.openai.com/v1/models',headers={'Authorization':'Bearer '+os.environ['OPENAI_API_KEY']},timeout=15).status_code)"
   ```

   You want `200`.

### A2. Re-ingest the course PDFs (about 1–2 hours, unattended)

This uses `INGESTION_MODEL` (`openai_gpt_4o_mini`) plus OpenAI embeddings. It costs money,
but with 4o-mini it should be a few dollars, not tens. Watch the usage page after the first
file to be sure.

```bash
# One file first as a smoke test:
docker exec backend-dev sh -c "cd /code && python ingest_pdfs.py 'Theory Manual - NE235.pdf'"
# If that prints status 'Completed', do the rest. Run it in its own terminal; it takes a while:
docker exec backend-dev sh -c "cd /code && python ingest_pdfs.py --all"
```

Notes:
- The script reads PDFs from `data/`. Inside the container, `/code/../data` is the
  read-only `/data` mount, so the paths line up.
- Then create the search indexes Chat and Ask need (`vector`, `keyword`, `entities`). Do it
  in the admin "Graph builder (advanced)" tool → post-processing, or ask Claude to call
  `create_vector_fulltext_indexes` from inside the container.

### A3. Admin account and publishing (10 min)

```bash
# Prints a sign-up link for your admin account. You choose the password in the browser.
docker exec backend-dev python -m src.local_auth.create_invite mvmines@ncsu.edu --role admin
```

Open the link, set a password, then go to **Admin → Materials** and publish the documents.

**Decide on answer keys before publishing.** Last time the answer keys stayed in draft.
Publish everything **except** files with "Key"/"KEY" in the name (`2025_HW1-2_Key`,
`2025_HW3 KEY`, `2025_HW6_Key`, `2025_HW7_Key`, `2025 Quiz#2 - Key`). `Chart of Nuclides
Key.pdf` is a chart legend, not an answer key, so it's fine to publish.

Then open `/student` in a private window and check that Concepts, Graph and Ask show data.

### A4. Screenshots and a recording for Wu's fallback (20 min)

If the live demo fails on Monday, Wu needs something to show. Capture these on the
signed-in student view: Path → a Lesson → a Quiz → Results → Ask (with sources) → Graph →
Resources (original PDF) → Admin Materials. A 2-minute screen recording
(Cmd+Shift+5) of the same click path is even better.

### A5. Export the graph for Wu (5 min)

The graph is the expensive part. Don't make Wu re-ingest. Export it once:

```bash
docker exec neo4j-dev cypher-shell -u neo4j -p password \
  "CALL apoc.export.cypher.all('cora-graph.cypher', {format:'cypher-shell', useOptimizations:{type:'UNWIND_BATCH', unwindBatchSize:100}}) YIELD nodes, relationships RETURN nodes, relationships;"
docker cp neo4j-dev:/var/lib/neo4j/import/cora-graph.cypher ./cora-graph.cypher
```

- The export command was tested on 2026-11-28, on the empty database only.
- **Don't commit `cora-graph.cypher`.** It includes the draft answer keys' text. Send it to
  Wu directly, for example as a Google Drive link shared only with him.
- **Test the restore yourself** before sending (Part B, step 4) in a fresh clone in another
  folder. It's the only way to know it works on someone else's machine.

### A6. Get the code to Wu

The working CORA lives only on your laptop, on the local branch `demo/friday-readiness`.
GitHub `main` is from 2026-09-18 and still uses Auth0. Before Wu clones:

1. **The repo is public and `data/` tracks answer-key PDFs.** Ask Wu whether they may stay
   public. If not, remove them from the branch you push. They stay in old history unless you
   rewrite it, so ask Claude for the right approach.
2. **An old Neo4j Aura password is in public git history.** That instance was deleted, so
   the risk is low. Still merge PR MasonMines2006/CORA#7 and don't reuse that password.
3. Push `demo/friday-readiness`. Optionally merge `overnight/backend-safety-2026-11-07`
   first (4 reviewed fixes: Ask time limit, forced first search, guest fallback credit,
   per-visitor rate limit).

### A7. Send Wu his `.env` files privately

The `.env` files are gitignored. Wu needs his own copies.

- Send `frontend/.env` as is. It holds no secrets.
- For `backend/.env`, send a copy with **your keys removed**. Wu puts in his own OpenAI key
  (and Groq key if he wants guest mode).
- Generate him a **new** `CORA_JWT_SECRET`:

  ```bash
  python3 -c "import secrets; print(secrets.token_urlsafe(48))"
  ```

- Never send `.env` files over email or Slack in plain text if you can avoid it. A
  shared password manager or a one-time link is better.

---

## Part B: For Dr. Wu: run CORA on your own machine

**You need:** Docker Desktop (running), git, about 8 GB free disk, an OpenAI API key, and
the two files Mason sends you: `backend/.env` (without keys) and `cora-graph.cypher`.

1. **Get the code**

   ```bash
   git clone https://github.com/MasonMines2006/CORA-test.git
   cd CORA-test
   git switch demo/friday-readiness
   ```

2. **Add the env files** Mason sent: `backend/.env` and `frontend/.env`. In `backend/.env`,
   paste your OpenAI key into `OPENAI_API_KEY` **and** at the end of each
   `LLM_MODEL_CONFIG_openai_*` line.

3. **Start CORA** (the first build takes 10–20 minutes)

   ```bash
   make dev
   ```

   Wait for `Application startup complete` in the logs. Then in another terminal check that
   `curl http://localhost:8000/health` returns `{"healthy":true}`.

   If the frontend build hangs on `ESOCKETTIMEDOUT`, stop it (Ctrl+C) and run `make dev`
   again. The Makefile already disables BuildKit to avoid this.

4. **Load the course graph**

   ```bash
   docker cp cora-graph.cypher neo4j-dev:/var/lib/neo4j/import/cora-graph.cypher
   docker exec neo4j-dev cypher-shell -u neo4j -p password -f /var/lib/neo4j/import/cora-graph.cypher
   ```

5. **Make yourself an admin**

   ```bash
   docker exec backend-dev python -m src.local_auth.create_invite YOUR_EMAIL --role admin
   ```

   Open the printed link and choose a password.

6. **Use it** at http://localhost:8080. Student view: `/student`. Admin: sidebar → Materials,
   Enrollment & invites, People.

**Important:**
- **Never run `docker compose down -v`.** `-v` deletes the database volumes.
- To let the audience use CORA on their phones, see `docs/DEMO.md` §8 (Cloudflare quick
  tunnel). Turn on open enrollment first, in Admin → Enrollment & invites.
- **Known rough edges:**
  - Quiz results are lost on page refresh.
  - Quiz questions on very broad concepts like "Reactor" can be weak.
  - The guest model rarely starts quizzes or lessons from Ask.
  - The course map shows a sample of 120 concepts, not all of them.
