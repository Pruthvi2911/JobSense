# JobSense

Upload a resume (PDF) and get remote jobs that fit it, with an explanation of why each one matches and which skills you're missing.

```
frontend (HTML/JS) ──► node-backend (Express, MongoDB) ──► embedding-service (FastAPI)
                          │  jobs + resumes                    ├─ sentence-transformers (all-MiniLM-L6-v2)
                          │                                    ├─ ChromaDB (job vectors + metadata)
                          └─ scrapes RemoteOK                  └─ LLM (any OpenAI-compatible API)
```

**How a match works (RAG):**

1. **Index:** each scraped job is saved in MongoDB, then embedded and upserted into ChromaDB under the same id, with tags, location and posted date as filterable metadata.
2. **Retrieve:** the resume is split into ~150-word chunks, embedded, and averaged. ChromaDB returns the top 5 jobs by cosine similarity, optionally filtered by tags, location or posted date.
3. **Generate:** the LLM explains each retrieved job's fit and lists missing skills, using only those jobs' text. Job order always comes from retrieval, never the LLM. Missing skills not found in the job text are dropped. If the LLM is unset, slow or returns junk, the jobs come back without explanations (`llmStatus: "fallback"`).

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

# frontend
cd frontend && npx serve -l 5501
```

On Windows, `start_dev_services.bat` starts all three once dependencies are installed.

## Tests

```bash
cd node-backend && npm test
cd embedding-service && pip install -r requirements-dev.txt && pytest
```

Neither suite needs MongoDB, the real embedding model or an LLM key. The Python tests run ChromaDB in memory with a small fake embedding model, so retrieval and filtering are tested for real. The LLM is stubbed.
