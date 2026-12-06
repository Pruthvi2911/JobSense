import logging
import re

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


# ---------- request ids ----------

def test_request_id_is_echoed_and_logged(client, monkeypatch, caplog):
    monkeypatch.setattr(rag, "match", lambda *a, **k: (logging.getLogger("rag").info("matching"), {"llm_status": "fallback", "results": []})[1])
    with caplog.at_level(logging.INFO):
        res = client.post("/match", json={"resume_text": "cv text"}, headers={"X-Request-Id": "abc-123"})
    assert res.headers["x-request-id"] == "abc-123"
    assert any(getattr(r, "request_id", None) == "abc-123" for r in caplog.records)


@pytest.mark.parametrize("bad", ["bad id", "x" * 65, "<script>"])
def test_unsafe_request_id_is_replaced(client, bad):
    res = client.get("/health", headers={"X-Request-Id": bad})
    rid = res.headers["x-request-id"]
    assert rid != bad
    assert re.fullmatch(r"[0-9a-f]{32}", rid)


def test_match_default_top_k_is_10(client, monkeypatch):
    seen = {}
    monkeypatch.setattr(rag, "match", lambda text, top_k, filters: seen.update(top_k=top_k) or {"llm_status": "fallback", "results": []})
    client.post("/match", json={"resume_text": "cv text"})
    assert seen["top_k"] == 10


# ---------- index maintenance ----------

def _job(job_id, title="Python Developer", description="python django"):
    return {"job_id": job_id, "title": title, "company": "Acme", "url": f"https://x.test/{job_id}", "description": description}


def test_index_ids_lists_every_indexed_job(client, collection):
    client.post("/index/bulk", json={"jobs": [_job("a"), _job("b"), _job("c")]})
    assert sorted(client.get("/index/ids").json()["ids"]) == ["a", "b", "c"]


def test_index_delete_removes_from_chroma_and_keyword_index(client, collection):
    import vector_store

    client.post("/index/bulk", json={"jobs": [_job("a"), _job("b", "Terraform Engineer", "terraform")]})
    res = client.post("/index/delete", json={"ids": ["b", "does-not-exist"]})
    assert res.status_code == 200
    assert res.json()["count"] == 1
    assert client.get("/index/ids").json()["ids"] == ["a"]
    assert vector_store.get_bm25().search("terraform", k=5) == []


def test_index_delete_with_no_ids_is_a_noop(client, collection):
    client.post("/index/bulk", json={"jobs": [_job("a")]})
    assert client.post("/index/delete", json={"ids": []}).json() == {"deleted": 0, "count": 1}
