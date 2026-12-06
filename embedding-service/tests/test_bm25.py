from bm25_index import BM25Index, tokenize


def test_tokenize_keeps_cpp_csharp_nodejs():
    assert tokenize("C++, C#, and Node.js. Go!") == ["c++", "c#", "node.js", "go"]


def test_tokenize_drops_stopwords_and_case():
    assert tokenize("The Python and the Django") == ["python", "django"]


def _index():
    idx = BM25Index()
    idx.rebuild({
        "tf": "Infrastructure engineer. Terraform modules on AWS.",
        "py": "Python developer building Django APIs.",
        "fe": "Frontend engineer, React and TypeScript.",
        "sl": "Sales lead for SaaS products.",
    })
    return idx


def test_bm25_finds_exact_rare_skill():
    assert _index().search("I write Terraform every day", k=3)[0] == "tf"


def test_bm25_only_returns_matching_docs():
    assert _index().search("terraform", k=10) == ["tf"]
    assert _index().search("the and of", k=10) == []


def test_bm25_respects_allowed_ids():
    assert _index().search("terraform python", k=10, allowed_ids={"py"}) == ["py"]


def test_bm25_upsert_and_delete_stay_in_sync():
    idx = _index()
    idx.upsert({"go": "Go engineer, Kubernetes operators."})
    assert idx.search("kubernetes", k=5) == ["go"]
    assert len(idx) == 5
    idx.delete(["go", "tf"])
    assert idx.search("kubernetes terraform", k=5) == []
    assert len(idx) == 3


def test_empty_index_returns_nothing():
    assert BM25Index().search("python", k=5) == []
