import pytest

from eval.families import job_family
from eval.metrics import hit_rate_at_k, mrr, recall_at_k

RANKED = [["a", "b", "c"], ["x", "y", "z"]]
RELEVANT = [{"a"}, {"z", "q"}]


def test_perfect_ranking_scores_one():
    assert hit_rate_at_k([["a", "b"]], [{"a", "b"}], k=2) == 1.0
    assert recall_at_k([["a", "b"]], [{"a", "b"}], k=2) == 1.0
    assert mrr([["a", "b"]], [{"a", "b"}], k=2) == 1.0


def test_hit_rate_counts_queries_with_any_relevant_in_top_k():
    assert hit_rate_at_k(RANKED, RELEVANT, k=1) == 0.5   # only query 1 has a hit at rank 1
    assert hit_rate_at_k(RANKED, RELEVANT, k=3) == 1.0


def test_recall_is_share_of_relevant_found():
    # query 1: 1/1 found; query 2: 1 of 2 found ("q" never retrieved)
    assert recall_at_k(RANKED, RELEVANT, k=3) == pytest.approx(0.75)


def test_mrr_uses_rank_of_first_relevant():
    assert mrr([["x", "a"]], [{"a"}], k=10) == 0.5
    assert mrr(RANKED, RELEVANT, k=3) == pytest.approx((1 + 1 / 3) / 2)
    assert mrr([["x", "y"]], [{"a"}], k=10) == 0.0
    assert mrr([["x", "a"]], [{"a"}], k=1) == 0.0  # beyond k doesn't count


def test_lengths_must_match():
    with pytest.raises(ValueError):
        mrr([["a"]], [{"a"}, {"b"}], k=1)


@pytest.mark.parametrize(
    "title, family",
    [
        ("Senior Full Stack Engineer (React/Node)", "fullstack"),
        ("Backend Engineer, Payments", "backend"),
        ("Senior Frontend Developer", "frontend"),
        ("DevOps / Site Reliability Engineer", "devops"),
        ("Machine Learning Engineer", "ml"),
        ("Account Executive, Mid-Market", "sales"),
        ("Product Designer", "design"),
        ("Customer Success Manager", "support"),
        ("Senior Software Engineer", "software"),
        ("Head of Vibes", "other"),
    ],
)
def test_job_family(title, family):
    assert job_family(title) == family


@pytest.mark.parametrize(
    "title, family",
    [
        ("Senior GRC & Customer Trust Engineer", "security"),  # "trust" must not match the Rust rule
        ("Rust Backend Developer", "backend"),
        ("Threat Intelligence Analyst", "security"),
        ("AI Marketer", "marketing"),
        ("Product Manager AI", "product"),
        ("UI Developer", "frontend"),
        ("Quality Engineer", "qa"),
        ("Principal DevSecOps Engineer", "devops"),
        ("Senior Civil/Structural Forensic Engineer", "other_engineering"),
        ("Senior Solutions Architect", "solutions"),
    ],
)
def test_job_family_edge_cases(title, family):
    assert job_family(title) == family
