"""
ChromaDB access for JobSense.

One persistent Chroma client, one collection called "jobs".
We always pass our own embeddings (from the sentence-transformers model), so Chroma
never loads its own embedding model.
"""
import logging
import os
import re

import chromadb

import embeddings
from bm25_index import BM25Index

logger = logging.getLogger(__name__)

COLLECTION_NAME = "jobs"

# all-MiniLM-L6-v2 only reads the first ~256 tokens (roughly 1,000-1,500 characters
# of English). Anything after that is silently ignored, so we cut the text ourselves
# and put the most useful parts (title, skills) first.
MAX_DOC_CHARS = 1500

_client = None
_collection = None
_bm25: BM25Index | None = None


def get_collection():
    """Return the "jobs" collection, creating the client and collection on first use."""
    global _client, _collection
    if _collection is None:
        path = os.getenv("CHROMA_PATH") or "./chroma_data"
        _client = chromadb.PersistentClient(path=path)
        _collection = _client.get_or_create_collection(
            name=COLLECTION_NAME,
            metadata={"hnsw:space": "cosine"},  # distance = 1 - cosine similarity
            embedding_function=None,             # we supply embeddings ourselves
        )
        logger.info(f"Chroma collection '{COLLECTION_NAME}' ready at {path} ({_collection.count()} items)")
    return _collection


def get_bm25() -> BM25Index:
    """The keyword index over the same documents, built from Chroma on first use."""
    global _bm25
    if _bm25 is None:
        _bm25 = BM25Index()
        stored = get_collection().get(include=["documents"])
        _bm25.rebuild(dict(zip(stored["ids"], (d or "" for d in stored["documents"]), strict=True)))
        logger.info(f"BM25 keyword index built ({len(_bm25)} jobs)")
    return _bm25


def embed_many(texts: list[str]) -> list[list[float]]:
    """Embed many texts in one batched call (same model, much faster than one by one)."""
    vectors = embeddings.load_model().encode(texts, batch_size=32, show_progress_bar=False)
    return [[float(x) for x in v] for v in vectors]


def tag_key(tag: str) -> str:
    """'Full Stack' -> 'tag_full_stack'. Used both when indexing and when filtering."""
    slug = re.sub(r"[^a-z0-9]+", "_", tag.strip().lower()).strip("_")
    return f"tag_{slug}" if slug else ""


def build_document(job: dict) -> str:
    """The text we embed for one job: title, then skills, then description."""
    tags = ", ".join(job.get("tags") or [])
    text = f"{job['title']}. Skills: {tags}. {job.get('description') or ''}"
    return text[:MAX_DOC_CHARS]


def build_metadata(job: dict) -> dict:
    """Flat metadata Chroma can filter on. Chroma can't search inside a string,
    so each tag becomes its own boolean key (tag_python: True)."""
    tags = [t.strip() for t in (job.get("tags") or []) if t and t.strip()]
    meta = {
        "title": job["title"],
        "company": job["company"],
        "url": job["url"],
        "location": (job.get("location") or "remote").strip().lower(),
        "posted_date": int(job.get("posted_date") or 0),
        "tags_display": ", ".join(tags),
    }
    for t in tags:
        key = tag_key(t)
        if key:
            meta[key] = True
    return meta


def upsert_jobs(jobs: list[dict]) -> int:
    """Embed and upsert jobs. The Mongo _id is the Chroma id, so re-indexing
    the same job overwrites it instead of creating a duplicate."""
    if not jobs:
        return 0
    docs = [build_document(j) for j in jobs]
    get_collection().upsert(
        ids=[j["job_id"] for j in jobs],
        embeddings=embed_many(docs),
        documents=docs,
        metadatas=[build_metadata(j) for j in jobs],
    )
    get_bm25().upsert({j["job_id"]: doc for j, doc in zip(jobs, docs, strict=True)})
    return len(jobs)


def delete_jobs(ids: list[str]) -> int:
    """Remove jobs from Chroma and the keyword index. Unknown ids are ignored."""
    if not ids:
        return 0
    get_collection().delete(ids=ids)
    get_bm25().delete(ids)
    return len(ids)
