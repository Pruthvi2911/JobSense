"""
Retrieval metrics. Each function takes, per test resume, the ranked job ids the
system returned and the set of job ids a person labelled as relevant, and
averages over resumes.
"""


def _check(ranked: list[list[str]], relevant: list[set[str]]) -> None:
    if len(ranked) != len(relevant):
        raise ValueError("ranked and relevant must have one entry per query")
    if not ranked:
        raise ValueError("need at least one query")


def hit_rate_at_k(ranked: list[list[str]], relevant: list[set[str]], k: int) -> float:
    """Share of resumes with at least one relevant job in the top k.
    "Would the user see something useful without scrolling?" """
    _check(ranked, relevant)
    hits = sum(1 for r, rel in zip(ranked, relevant, strict=True) if rel & set(r[:k]))
    return hits / len(ranked)


def recall_at_k(ranked: list[list[str]], relevant: list[set[str]], k: int) -> float:
    """Average share of each resume's relevant jobs that appear in the top k."""
    _check(ranked, relevant)
    scores = [len(rel & set(r[:k])) / len(rel) if rel else 0.0 for r, rel in zip(ranked, relevant, strict=True)]
    return sum(scores) / len(scores)


def mrr(ranked: list[list[str]], relevant: list[set[str]], k: int) -> float:
    """Mean Reciprocal Rank: 1 / (rank of the first relevant job), 0 if none in the
    top k, averaged. First place scores 1, second 1/2, third 1/3, ..."""
    _check(ranked, relevant)
    total = 0.0
    for r, rel in zip(ranked, relevant, strict=True):
        for rank, job_id in enumerate(r[:k], start=1):
            if job_id in rel:
                total += 1 / rank
                break
    return total / len(ranked)
