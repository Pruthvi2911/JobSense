import pytest
from fastapi.testclient import TestClient

import app as app_module
import embeddings
import rag


@pytest.fixture
def client():
    with TestClient(app_module.app) as c:
        yield c


def test_embed_returns_vector_and_metadata(client):
    res = client.post("/embed", json={"text": "python developer"})
    assert res.status_code == 200
    body = res.json()
    assert body["dimension"] == len(body["embedding"]) > 0
    assert body["model_name"] == embeddings.MODEL_NAME


@pytest.mark.parametrize("payload, status", [({"text": "   "}, 400), ({"text": ""}, 422), ({}, 422)])
def test_embed_rejects_empty_text(client, payload, status):
    assert client.post("/embed", json=payload).status_code == status


def test_embed_returns_503_when_model_fails(client, monkeypatch):
    monkeypatch.setattr(embeddings, "get_embedding", lambda _t: (_ for _ in ()).throw(RuntimeError("no model")))
    assert client.post("/embed", json={"text": "hello"}).status_code == 503


def test_index_then_stats_then_match(client, collection):
    job = {
        "job_id": "abc123", "title": "Python Developer", "company": "Acme",
        "url": "https://example.com/abc123", "tags": ["Python"], "description": "Django and Python",
    }
    assert client.post("/index", json=job).json() == {"indexed": 1, "count": 1}
    bulk = [{**job, "job_id": f"b{i}", "title": "Sales Rep", "description": "sales"} for i in range(3)]
    assert client.post("/index/bulk", json={"jobs": bulk}).json()["count"] == 4
    assert client.get("/index/stats").json() == {"count": 4}

    res = client.post("/match", json={"resume_text": "python django", "top_k": 2})
    assert res.status_code == 200
    body = res.json()
    assert body["llm_status"] == "fallback"
    assert body["results"][0]["job_id"] == "abc123"


@pytest.mark.parametrize(
    "payload",
    [{"resume_text": ""}, {"resume_text": "x", "top_k": 0}, {"resume_text": "x", "top_k": 11}, {"top_k": 3}],
)
def test_match_validates_input(client, payload):
    assert client.post("/match", json=payload).status_code == 422


def test_match_blank_resume_is_400(client):
    assert client.post("/match", json={"resume_text": "   "}).status_code == 400


def test_match_passes_filters_through(client, monkeypatch):
    seen = {}

    def fake_match(text, top_k, filters):
        seen.update(text=text, top_k=top_k, filters=filters)
        return {"llm_status": "fallback", "results": []}

    monkeypatch.setattr(rag, "match", fake_match)
    client.post("/match", json={"resume_text": "cv", "top_k": 3, "filters": {"tags": ["go"], "posted_after": 5}})
    assert seen == {"text": "cv", "top_k": 3, "filters": {"tags": ["go"], "location": None, "posted_after": 5}}


def test_index_failure_is_500(client, monkeypatch):
    import vector_store

    monkeypatch.setattr(vector_store, "upsert_jobs", lambda _jobs: (_ for _ in ()).throw(RuntimeError("disk full")))
    res = client.post("/index", json={"job_id": "1", "title": "t", "company": "c", "url": "u"})
    assert res.status_code == 500


def test_health_reports_model_and_llm_state(client, monkeypatch):
    body = client.get("/health").json()
    assert body["status"] == "healthy"
    assert body["llm_configured"] is False

    monkeypatch.setattr(embeddings, "_model", None)
    assert client.get("/health").json()["status"] == "degraded"
