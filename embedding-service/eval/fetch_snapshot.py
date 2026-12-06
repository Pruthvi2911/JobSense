"""
Freeze a snapshot of live RemoteOK jobs for the eval, so results are repeatable
even after the listings expire.

Usage (from embedding-service/):  python -m eval.fetch_snapshot
Writes eval/jobs_snapshot.json. Jobs are from Remote OK (https://remoteok.com);
each entry keeps its original URL.
"""
import json
import re
import urllib.request
from html.parser import HTMLParser
from pathlib import Path

API_URL = "https://remoteok.com/api"
# The main feed is only the latest ~100 jobs (mostly sales). Tag feeds add more
# engineering, design and data roles so every test resume has relevant jobs.
TAGS = ["", "dev", "backend", "devops", "design", "data", "engineer", "javascript", "python"]
OUT = Path(__file__).with_name("jobs_snapshot.json")
MAX_DESCRIPTION_CHARS = 1500  # same cut-off the index uses (vector_store.MAX_DOC_CHARS)


class _TextExtractor(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts: list[str] = []
        self._skip = 0

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style"):
            self._skip += 1

    def handle_endtag(self, tag):
        if tag in ("script", "style") and self._skip:
            self._skip -= 1

    def handle_data(self, data):
        if not self._skip:
            self.parts.append(data)


def html_to_text(html: str) -> str:
    parser = _TextExtractor()
    parser.feed(html or "")
    return re.sub(r"\s+", " ", " ".join(parser.parts)).strip()


def fetch(tag: str) -> list[dict]:
    url = f"{API_URL}?tag={tag}" if tag else API_URL
    request = urllib.request.Request(url, headers={"User-Agent": "JobSense-eval/1.0 (educational project)"})
    with urllib.request.urlopen(request, timeout=30) as response:
        return json.load(response)[1:]  # the first item is RemoteOK's legal notice


def main() -> None:
    entries = {}
    for tag in TAGS:
        for entry in fetch(tag):
            if entry.get("id") and entry.get("position") and entry.get("company"):
                entries.setdefault(str(entry["id"]), entry)

    jobs = []
    for entry in entries.values():
        jobs.append({
            "job_id": str(entry["id"]),
            "title": entry["position"].strip(),
            "company": entry["company"].strip(),
            "location": (entry.get("location") or "Remote").strip(),
            "url": entry.get("url", ""),
            "tags": entry.get("tags") or [],
            "posted_date": int(entry.get("epoch") or 0),
            "description": html_to_text(entry.get("description", ""))[:MAX_DESCRIPTION_CHARS],
        })

    OUT.write_text(json.dumps({"source": "Remote OK (https://remoteok.com)", "jobs": jobs}, indent=1), encoding="utf-8")
    print(f"Saved {len(jobs)} jobs to {OUT}")


if __name__ == "__main__":
    main()
