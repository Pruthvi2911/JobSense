from rag_cache import ExplanationCache, cache_key


class FakeClock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self):
        return self.now


def test_hit_and_miss():
    cache = ExplanationCache(maxsize=4, ttl_seconds=60)
    assert cache.get("k") is None
    cache.set("k", {"llm_status": "ok"})
    assert cache.get("k") == {"llm_status": "ok"}


def test_expires_after_ttl():
    clock = FakeClock()
    cache = ExplanationCache(maxsize=4, ttl_seconds=60, clock=clock)
    cache.set("k", {"v": 1})
    clock.now += 59
    assert cache.get("k") == {"v": 1}
    clock.now += 2
    assert cache.get("k") is None


def test_lru_evicts_oldest():
    cache = ExplanationCache(maxsize=2, ttl_seconds=60)
    cache.set("a", 1)
    cache.set("b", 2)
    cache.get("a")       # "a" is now the most recently used
    cache.set("c", 3)    # evicts "b"
    assert cache.get("a") == 1
    assert cache.get("b") is None
    assert cache.get("c") == 3


def test_key_changes_with_jobs_or_model():
    base = cache_key("resume", ["j1", "j2"], "model-a")
    assert base == cache_key("resume", ["j1", "j2"], "model-a")
    assert base != cache_key("resume", ["j2", "j1"], "model-a")
    assert base != cache_key("resume", ["j1", "j2"], "model-b")
    assert base != cache_key("resume!", ["j1", "j2"], "model-a")
    assert len(base) == 64
