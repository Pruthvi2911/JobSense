import logging
import os
from contextlib import asynccontextmanager

from dotenv import load_dotenv

load_dotenv()  # must run before importing our modules so EMBEDDING_MODEL_NAME / CHROMA_PATH are picked up

from fastapi import FastAPI, HTTPException, Request  # noqa: E402
from pydantic import BaseModel, Field  # noqa: E402

import embeddings  # noqa: E402
import rag  # noqa: E402
import vector_store  # noqa: E402
from request_context import install_log_record_factory, pick_request_id, request_id_var  # noqa: E402

install_log_record_factory()
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s [%(request_id)s] %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    if os.getenv("SKIP_MODEL_PRELOAD") != "1":
        try:
            embeddings.load_model()
        except Exception:
            # Keep serving so /health can report the problem; embedding routes will return 503.
            logger.critical("Failed to load model during startup.", exc_info=True)
    yield


app = FastAPI(
    title="JobSense AI Service",
    description="Embeddings, ChromaDB indexing and RAG job matching.",
    version="2.0.0",
    lifespan=lifespan,
)

@app.middleware("http")
async def request_id_middleware(request: Request, call_next):
    """Tag the request with an id (Node's X-Request-Id when safe) for logs, and echo it back."""
    request_id = pick_request_id(request.headers.get("x-request-id"))
    token = request_id_var.set(request_id)
    try:
        response = await call_next(request)
    finally:
        request_id_var.reset(token)
    response.headers["X-Request-Id"] = request_id
    return response


# Route handlers below are plain `def`: FastAPI runs them in a threadpool, so the
# CPU-bound model calls and Chroma queries don't block the event loop.


# ---------- Embeddings ----------

class TextPayload(BaseModel):
    text: str = Field(..., min_length=1, description="The text to be embedded.")


class EmbeddingResponse(BaseModel):
    embedding: list[float]
    dimension: int
    model_name: str


@app.post("/embed", response_model=EmbeddingResponse)
def embed_text(payload: TextPayload):
    if not payload.text.strip():
        raise HTTPException(status_code=400, detail="Text cannot be empty or whitespace only.")
    try:
        vector = embeddings.get_embedding(payload.text)
    except Exception:
        logger.exception("Embedding generation failed.")
        raise HTTPException(status_code=503, detail="Embedding model unavailable. Check service logs.") from None
    return EmbeddingResponse(embedding=vector, dimension=len(vector), model_name=embeddings.MODEL_NAME)


# ---------- Indexing ----------

class JobIn(BaseModel):
    job_id: str = Field(..., min_length=1, description="Mongo _id, used as the Chroma id.")
    title: str
    company: str
    location: str = ""
    url: str
    tags: list[str] = []
    posted_date: int = Field(0, description="Unix epoch seconds.")
    description: str = ""


class BulkJobsIn(BaseModel):
    jobs: list[JobIn]


@app.post("/index")
def index_job(job: JobIn):
    """Embed one job and upsert it into ChromaDB."""
    try:
        vector_store.upsert_jobs([job.model_dump()])
    except Exception:
        logger.exception("Indexing job %s failed.", job.job_id)
        raise HTTPException(status_code=500, detail="Indexing failed. Check service logs.") from None
    return {"indexed": 1, "count": vector_store.get_collection().count()}


@app.post("/index/bulk")
def index_jobs_bulk(payload: BulkJobsIn):
    """Embed many jobs in one batch and upsert them into ChromaDB."""
    try:
        n = vector_store.upsert_jobs([j.model_dump() for j in payload.jobs])
    except Exception:
        logger.exception("Bulk indexing of %d jobs failed.", len(payload.jobs))
        raise HTTPException(status_code=500, detail="Bulk indexing failed. Check service logs.") from None
    return {"indexed": n, "count": vector_store.get_collection().count()}


class DeleteIn(BaseModel):
    ids: list[str]


@app.post("/index/delete")
def delete_jobs(payload: DeleteIn):
    """Remove jobs (expired, or deleted from MongoDB) from ChromaDB and the keyword index."""
    try:
        deleted = vector_store.delete_jobs(payload.ids)
    except Exception:
        logger.exception("Deleting %d jobs from the index failed.", len(payload.ids))
        raise HTTPException(status_code=500, detail="Delete failed. Check service logs.") from None
    return {"deleted": deleted, "count": vector_store.get_collection().count()}


@app.get("/index/ids")
def index_ids():
    """Every job id in ChromaDB, so Node can find jobs that are missing or orphaned."""
    return {"ids": vector_store.get_collection().get(include=[])["ids"]}


@app.get("/index/stats")
def index_stats():
    """How many jobs are in ChromaDB."""
    return {"count": vector_store.get_collection().count()}


# ---------- RAG match ----------

class MatchFilters(BaseModel):
    tags: list[str] | None = None
    location: str | None = None
    posted_after: int | None = Field(None, description="Unix epoch seconds.")


class MatchIn(BaseModel):
    resume_text: str = Field(..., min_length=1)
    top_k: int = Field(10, ge=1, le=10)
    filters: MatchFilters | None = None


@app.post("/match")
def match_resume(payload: MatchIn):
    """RAG: retrieve the top_k jobs from ChromaDB, then explain them with the LLM."""
    if not payload.resume_text.strip():
        raise HTTPException(status_code=400, detail="resume_text cannot be empty.")
    filters = payload.filters.model_dump() if payload.filters else None
    try:
        return rag.match(payload.resume_text, payload.top_k, filters)
    except Exception:
        logger.exception("/match failed.")
        raise HTTPException(status_code=500, detail="Matching failed. Check service logs.") from None


# ---------- Health ----------

@app.get("/health")
def health_check():
    loaded = embeddings.is_model_loaded()
    return {
        "status": "healthy" if loaded else "degraded",
        "model_loaded": loaded,
        "model_name": embeddings.MODEL_NAME,
        "llm_configured": rag.llm_configured(),
    }


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=int(os.getenv("PORT", "8001")))
