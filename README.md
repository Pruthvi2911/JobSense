# JobSense

[![CI](https://github.com/Pruthvi2911/JobSense/actions/workflows/ci.yml/badge.svg?branch=cleanup/rag-upgrade)](https://github.com/Pruthvi2911/JobSense/actions/workflows/ci.yml)

Upload a resume (PDF) and get remote jobs that fit it, with an explanation of why each one matches and which skills you're missing.

```
frontend (React)   ──► node-backend (Express, MongoDB) ──► embedding-service (FastAPI)
                          │  jobs + resumes                    ├─ sentence-transformers (all-MiniLM-L6-v2)
                          │                                    ├─ ChromaDB (job vectors + metadata)
                          └─ scrapes RemoteOK                  └─ LLM (any OpenAI-compatible API)
```

**How a match works (RAG):**

1. **Index:** each scraped job is saved in MongoDB, then embedded and upserted into ChromaDB under the same id, with tags, location and posted date as filterable metadata.
2. **Retrieve (hybrid):** the resume is split into ~150-word chunks, embedded, and averaged. A vector search in ChromaDB and a BM25 keyword search run over the same jobs, under the same filters (tags, location, posted date). Their rankings are merged with Reciprocal Rank Fusion and the top 10 jobs are kept.
3. **Generate:** the LLM explains each retrieved job's fit and lists missing skills, using only those jobs' text.
   - Job order always comes from retrieval, never the LLM.
   - Missing skills not found in the job text are dropped.
   - If the LLM is unset, slow or returns junk, the jobs come back without explanations (`llmStatus: "fallback"`).
   - Repeat matches are served from a cache.

**Measured, not assumed.** On a frozen eval of 211 real jobs and 20 test resumes, hybrid retrieval scores MRR@10 0.81 vs 0.73 for vector-only, and hit rate@5 0.95 vs 0.90. Details, the per-resume breakdown and where hybrid is worse: [`docs/how-it-works.md`](docs/how-it-works.md#6-measuring-it) and [`embedding-service/eval/`](embedding-service/eval/).

## Quick start (Docker)

```bash
cp .env.example .env        # optional: add an LLM key for the "why it fits" explanations
docker compose up --build   # then open http://localhost:3000
```

This starts three containers: `web` (Express serving the API and the React app), `ai` (FastAPI, embeddings, ChromaDB) and `mongo`. On first start the database is empty, so `web` scrapes Remote OK straight away and every 6 hours after that. Jobs and the search index live in Docker volumes, so they survive restarts.

**Hosting:** any machine or service that runs Docker Compose. The `ai` container needs about 1 GB of RAM (it holds the embedding model) and runs one worker on purpose, because the keyword index lives in its memory. Keep both volumes persistent. Every setting is in [`.env.example`](.env.example); the API is documented in [`docs/api.md`](docs/api.md).

## Running locally


Prerequisites: Node 18+, Python 3.10+, MongoDB on `localhost:27017`, and optionally an LLM API key.

```bash
# AI service
cd embedding-service
python -m venv .venv && .venv/Scripts/activate   # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env        # set LLM_BASE_URL / LLM_API_KEY / LLM_MODEL for explanations
uvicorn app:app --port 8001

# backend
cd node-backend
cp .env.example .env
npm install
npm run dev
npm run backfill-index      # once, to index jobs already in MongoDB

# frontend (React + Vite; proxies /api to the backend on :3000)
cd frontend
npm install
npm run dev                 # http://localhost:5173
```

In production, `npm run build` in `frontend/` and start the backend with `NODE_ENV=production`: Express serves the built app and the API from one port.

On Windows, `start_dev_services.bat` starts all three (MongoDB must already be running) once dependencies are installed.

## Tests

```bash
cd node-backend && npm test
cd frontend && npm test
cd embedding-service && pip install -r requirements-dev.txt && pytest
```

Lint with `npm run lint` (in `frontend/` and `node-backend/`) and `ruff check .` (in `embedding-service/`). CI runs all of this, plus both Docker builds, on every push.

None of the suites needs MongoDB, the real embedding model or an LLM key. The Python tests run ChromaDB in memory with a small fake embedding model, so retrieval and filtering are tested for real. The LLM is stubbed. The frontend tests (Vitest + Testing Library) mock the API at `fetch`.

## Retrieval eval

```bash
cd embedding-service
pip install -r requirements.txt        # needs the real embedding model
python -m eval.run                     # scores vector vs hybrid on the frozen snapshot -> eval/results.md
python -m eval.make_labels             # regenerate labels after editing eval/make_labels.py
python -m eval.fetch_snapshot          # (optional) freeze a new snapshot of live Remote OK jobs
```

Job data in `eval/jobs_snapshot.json` is from [Remote OK](https://remoteok.com).
