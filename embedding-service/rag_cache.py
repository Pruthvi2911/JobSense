"""
A small in-memory cache for LLM explanations.

The same resume matched against the same jobs gets the same explanation, so
there's no reason to pay for (and wait on) a second LLM call when someone
reloads the page or re-sorts their results. Entries expire after a while and
the least recently used one is dropped when the cache is full.
"""
import hashlib
import time
from collections import OrderedDict


def cache_key(resume_text: str, job_ids: list[str], model: str) -> str:
    """Same resume + same jobs in the same order + same model -> same key."""
    raw = "\x00".join([resume_text, ",".join(job_ids), model or ""])
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


class ExplanationCache:
    def __init__(self, maxsize: int, ttl_seconds: float, clock=time.monotonic):
        self.maxsize = maxsize
        self.ttl_seconds = ttl_seconds
        self._clock = clock
        self._items: OrderedDict[str, tuple[float, object]] = OrderedDict()

    def get(self, key: str):
        entry = self._items.get(key)
        if entry is None:
            return None
        stored_at, value = entry
        if self._clock() - stored_at > self.ttl_seconds:
            del self._items[key]
            return None
        self._items.move_to_end(key)  # mark as recently used
        return value

    def set(self, key: str, value) -> None:
        self._items[key] = (self._clock(), value)
        self._items.move_to_end(key)
        while len(self._items) > self.maxsize:
            self._items.popitem(last=False)  # drop the least recently used
