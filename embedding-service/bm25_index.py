"""
Keyword search (BM25) over the same job documents that ChromaDB stores.

Embeddings are good at meaning but fuzzy on exact terms: "Terraform" is just one
word among many to the model. BM25 is classic search-engine scoring: a job scores
higher the more often it contains the query's words, and rare words count for
more than common ones. rag.py combines both rankings (hybrid search).

The index lives in memory. It's rebuilt from Chroma's documents when the service
starts and kept in sync on every upsert/delete, which is instant for a few
thousand jobs.
"""
import re

from rank_bm25 import BM25Okapi

# Keeps tech names intact: "c++", "c#", "node.js".
_TOKEN_RE = re.compile(r"[a-z0-9][a-z0-9+#.]*")

STOPWORDS = frozenset(
    "a an and are as at be but by for from has have i in is it its of on or our "
    "that the their this to was we were will with you your".split()
)


def tokenize(text: str) -> list[str]:
    tokens = (t.rstrip(".") for t in _TOKEN_RE.findall((text or "").lower()))
    return [t for t in tokens if t and t not in STOPWORDS]


class BM25Index:
    def __init__(self):
        self._docs: dict[str, str] = {}
        self._ids: list[str] = []
        self._bm25: BM25Okapi | None = None
        self._dirty = True

    def __len__(self) -> int:
        return len(self._docs)

    def rebuild(self, docs: dict[str, str]) -> None:
        self._docs = dict(docs)
        self._dirty = True

    def upsert(self, docs: dict[str, str]) -> None:
        self._docs.update(docs)
        self._dirty = True

    def delete(self, ids: list[str]) -> None:
        for job_id in ids:
            self._docs.pop(job_id, None)
        self._dirty = True

    def _ensure_built(self) -> None:
        # BM25 scores depend on the whole corpus, so rebuild after any change (lazily).
        if self._dirty:
            self._ids = list(self._docs)
            self._bm25 = BM25Okapi([tokenize(self._docs[i]) for i in self._ids]) if self._ids else None
            self._dirty = False

    def search(self, query: str, k: int, allowed_ids: set[str] | None = None) -> list[str]:
        """Ids of the k best-matching documents, best first. Only documents that share
        at least one word with the query are returned."""
        self._ensure_built()
        terms = tokenize(query)
        if self._bm25 is None or not terms:
            return []
        scores = self._bm25.get_scores(terms)
        ranked = sorted(
            (
                (score, job_id)
                for job_id, score in zip(self._ids, scores, strict=True)
                if score > 0 and (allowed_ids is None or job_id in allowed_ids)
            ),
            key=lambda pair: (-pair[0], pair[1]),  # ties broken by id so results are stable
        )
        return [job_id for _, job_id in ranked[:k]]
