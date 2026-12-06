"""Shared fixtures. No real model, no LLM, no files on disk: ChromaDB runs in memory."""
import os
import sys
import uuid

import numpy as np
import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
os.environ["SKIP_MODEL_PRELOAD"] = "1"

import chromadb  # noqa: E402

import embeddings  # noqa: E402
import vector_store  # noqa: E402

# Each dimension of the fake embedding counts one keyword, so similarity is predictable.
VOCAB = ["python", "django", "react", "javascript", "sales", "marketing"]


class FakeModel:
    def _vec(self, text):
        words = text.lower().replace(",", " ").replace(".", " ").split()
        v = np.array([words.count(k) for k in VOCAB], dtype=float)
        return v + 1e-3  # never all-zero

    def encode(self, texts, **_kwargs):
        if isinstance(texts, str):
            return self._vec(texts)
        return np.array([self._vec(t) for t in texts])


@pytest.fixture(autouse=True)
def fake_model(monkeypatch):
    monkeypatch.setattr(embeddings, "_model", FakeModel())
    for key in ("LLM_BASE_URL", "LLM_API_KEY", "LLM_MODEL"):
        monkeypatch.delenv(key, raising=False)


@pytest.fixture
def collection(monkeypatch):
    """A fresh in-memory Chroma collection, swapped in for the persistent one."""
    client = chromadb.EphemeralClient()
    col = client.get_or_create_collection(
        name=f"jobs_{uuid.uuid4().hex}", metadata={"hnsw:space": "cosine"}, embedding_function=None
    )
    monkeypatch.setattr(vector_store, "_collection", col)
    monkeypatch.setattr(vector_store, "_bm25", None)  # keyword index is rebuilt from this collection
    return col


def make_job(job_id, title, description, tags=(), location="Remote", posted_date=1_700_000_000):
    return {
        "job_id": job_id,
        "title": title,
        "company": f"{title} Co",
        "location": location,
        "url": f"https://example.com/{job_id}",
        "tags": list(tags),
        "posted_date": posted_date,
        "description": description,
    }


@pytest.fixture
def indexed_jobs(collection):
    jobs = [
        make_job("py", "Python Developer", "Build Django APIs in Python. Docker and AWS a plus.", ["Python", "Django"]),
        make_job("fe", "Frontend Engineer", "React and JavaScript for our web app.", ["React", "JavaScript"],
                 posted_date=1_800_000_000),
        make_job("sl", "Sales Lead", "Sales and marketing for SaaS.", ["Sales"], location="Berlin"),
    ]
    vector_store.upsert_jobs(jobs)
    return jobs


@pytest.fixture(autouse=True)
def fresh_explanation_cache(monkeypatch):
    """Each test starts with an empty LLM cache, so results never leak between tests."""
    import rag
    import rag_cache

    monkeypatch.setattr(rag, "_cache", rag_cache.ExplanationCache(maxsize=16, ttl_seconds=3600))
