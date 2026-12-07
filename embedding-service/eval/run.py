"""
Measure retrieval quality on the frozen snapshot, vector-only vs hybrid.

Indexes eval/jobs_snapshot.json into a temporary in-memory ChromaDB collection with
the real embedding model, runs every resume in eval/resumes/ through rag.retrieve
in both modes, and scores the rankings against eval/labels.json.
No LLM is called: this measures retrieval only.

Usage (from embedding-service/):  python -m eval.run
Writes eval/results.md.
"""
import json
import time
from pathlib import Path

import chromadb

import rag
import vector_store
from eval.metrics import hit_rate_at_k, mrr, recall_at_k

HERE = Path(__file__).parent
MODES = ["vector", "hybrid"]
TOP_K = 10


def index_snapshot(jobs: list[dict]) -> None:
    client = chromadb.EphemeralClient()
    vector_store._collection = client.get_or_create_collection(
        name=f"eval_{int(time.time())}", metadata={"hnsw:space": "cosine"}, embedding_function=None
    )
    vector_store._bm25 = None
    vector_store.upsert_jobs(jobs)


def main() -> None:
    jobs = json.loads((HERE / "jobs_snapshot.json").read_text(encoding="utf-8"))["jobs"]
    labels = json.loads((HERE / "labels.json").read_text(encoding="utf-8"))
    names = sorted(labels)
    resumes = {n: (HERE / "resumes" / f"{n}.txt").read_text(encoding="utf-8") for n in names}
    relevant = [set(labels[n]["relevant"]) for n in names]

    print(f"Indexing {len(jobs)} jobs with the real model...")
    index_snapshot(jobs)

    rows, per_resume = [], {}
    for mode in MODES:
        ranked = [[j["job_id"] for j in rag.retrieve(resumes[n], TOP_K, None, mode=mode)] for n in names]
        rows.append(
            (mode, hit_rate_at_k(ranked, relevant, 5), recall_at_k(ranked, relevant, 10), mrr(ranked, relevant, 10))
        )
        per_resume[mode] = [mrr([r], [rel], 10) for r, rel in zip(ranked, relevant, strict=True)]

    lines = [
        "# Retrieval eval results",
        "",
        f"{len(jobs)} Remote OK jobs (frozen snapshot), {len(names)} test resumes, top {TOP_K} retrieved, no LLM.",
        "Labels: see LABELING.md. Re-run with `python -m eval.run`.",
        "",
        "| Mode | Hit rate@5 | Recall@10 | MRR@10 |",
        "|---|---|---|---|",
        *[f"| {m} | {h:.2f} | {r:.2f} | {q:.2f} |" for m, h, r, q in rows],
        "",
        "## MRR@10 per resume",
        "",
        "| Resume | Relevant jobs | " + " | ".join(MODES) + " |",
        "|---|---|" + "---|" * len(MODES),
        *[
            f"| {n} | {len(rel)} | " + " | ".join(f"{per_resume[m][i]:.2f}" for m in MODES) + " |"
            for i, (n, rel) in enumerate(zip(names, relevant, strict=True))
        ],
        "",
    ]
    (HERE / "results.md").write_text("\n".join(lines), encoding="utf-8")
    print("\n".join(lines[:9]))


if __name__ == "__main__":
    main()
