# JobSense API

The Express backend, base path `/api/v1`. The FastAPI AI service is internal (Express calls it); its own docs are at `http://localhost:8001/docs`.

## Conventions

- **Responses** are JSON: `{ "success": true, "message": "...", "data": ... }`.
- **Errors** are `{ "success": false, "message": "..." }` with the HTTP status below. The message is safe to show to users.
- **Request IDs:** every response carries `X-Request-Id`. Send your own (letters, digits, `_`, `-`, up to 64 characters) to trace a request; otherwise one is generated. The same id appears in both services' logs.
- **Rate limits** (per IP, 15-minute window): resume upload 10, match 30. Over the limit: `429` with `RateLimit-*` headers saying when to retry. Set `RATE_LIMIT_UPLOAD_MAX` / `RATE_LIMIT_MATCH_MAX` to change them (`0` = no limit).

| Status | Meaning |
|---|---|
| 400 | Bad input (wrong file type, file over 5 MB, bad `topK` or filter) |
| 403 | Admin token missing or wrong |
| 404 | Unknown route, or a `resumeId` that has expired (resumes are kept 30 days) |
| 429 | Rate limited |
| 502 | The AI service returned an error |
| 503 | The AI service is down or timed out |

---

## POST `/resume/upload`

Uploads a PDF resume and extracts its text. The resume is stored for 30 days, so it can be matched by id.

**Request:** `multipart/form-data` with one file field, `resumeFile` (PDF, max 5 MB).

```bash
curl -F "resumeFile=@cv.pdf;type=application/pdf" http://localhost:3000/api/v1/resume/upload
```

**200:**

```json
{
  "success": true,
  "message": "Resume uploaded, parsed and saved.",
  "data": { "resumeId": "6750f1...", "originalFilename": "cv.pdf", "parsedText": "Alex Rivera\nFull-stack developer..." }
}
```

A PDF with no extractable text (a scanned image) returns 200 with `resumeId: null` and `parsedText: ""`, and nothing is stored.

---

## POST `/match/jobs`

Finds the jobs that fit a resume (hybrid retrieval), then asks the LLM why each one fits.

**Body:** `resumeId` (from the upload) **or** `resumeText` (at least 10 characters), plus optional `filters` and `topK`.

| Field | Type | Notes |
|---|---|---|
| `resumeId` | string | Takes priority over `resumeText` |
| `resumeText` | string | Matched directly; nothing is stored |
| `filters.tags` | string[] or `"a, b"` | A job matches if it has **any** of the tags |
| `filters.location` | string | Exact match, case-insensitive |
| `filters.postedAfter` | date string or epoch seconds | Only jobs posted on or after this |
| `topK` | 1–10 | Default 10 |

```json
{ "resumeText": "Python developer, 4 years of Django and AWS.", "filters": { "tags": ["python"] }, "topK": 5 }
```

**200:**

```json
{
  "success": true,
  "message": "Found 5 matched jobs.",
  "llmStatus": "ok",
  "cached": false,
  "timings": { "retrieve_ms": 38.2, "llm_ms": 2140.7 },
  "data": [
    {
      "job_id": "6750f2...",
      "title": "Backend Engineer",
      "company": "Ledgerline",
      "url": "https://remoteok.com/remote-jobs/...",
      "location": "remote",
      "tags": ["python", "django"],
      "posted_date": 1796463603,
      "similarity": 0.6123,
      "fit_explanation": "Your Django REST work maps onto their payments API.",
      "missing_skills": ["Kafka"]
    }
  ]
}
```

- **Order** is the retrieval ranking, best first. `similarity` is the cosine similarity between the resume and the job (0–1), not a hiring prediction.
- **`llmStatus`:** `ok` (every job explained), `partial` (some), or `fallback` (none: LLM not configured, slow or failed). Without an explanation, `fit_explanation` is `null` and `missing_skills` is `[]`; the jobs still come back.
- **`cached`** is `true` when the same resume and jobs were explained recently, so no LLM call was made.
- **`404`** means the `resumeId` has expired: send `resumeText` instead.

---

## GET `/jobs/stats`

```json
{ "success": true, "data": { "totalJobs": 1284, "lastUpdated": "2026-12-07T06:00:12.000Z" } }
```

`lastUpdated` is the newest scrape time, or `null` when there are no jobs yet.

## GET `/jobs/recent?limit=20`

The newest jobs, for the home page ticker. `limit` defaults to 20, max 50; anything that isn't a positive number falls back to 20.

```json
{ "success": true, "data": [{ "title": "Data Engineer", "company": "Quanta Labs", "url": "https://remoteok.com/..." }] }
```

## GET `/jobs`

Paged job list from MongoDB. Query parameters, all optional: `searchTerm` (case-insensitive text in the title, company, description or tags), `title`, `company`, `location`, `source`, `experienceLevel` (each a case-insensitive "contains"), `isRemote` (`true`/`false`), `page` (default 1), `limit` (default 10, max 100).

```json
{
  "success": true,
  "message": "Jobs retrieved successfully.",
  "data": [{ "title": "...", "company": "...", "url": "...", "tags": ["..."], "postedDate": "..." }],
  "meta": { "totalItems": 1284, "totalPages": 129, "currentPage": 1, "itemsPerPage": 10 }
}
```

## POST `/jobs/scrape` (admin)

Fetches new jobs from Remote OK and indexes them. Normally the server's scheduler does this every `SCRAPE_INTERVAL_HOURS`.

- **Header:** `X-Admin-Token: <ADMIN_TOKEN>`. If `ADMIN_TOKEN` is unset, the endpoint is disabled (always 403).
- **Query:** `source` (optional) runs one scraper only.
- **Status:** `200` all scrapers succeeded, `207` some failed, `502` all failed, `404` no such scraper. `data` has one entry per scraper.

```bash
curl -X POST -H "X-Admin-Token: $ADMIN_TOKEN" http://localhost:3000/api/v1/jobs/scrape
```

---

## Outside `/api/v1`

- **GET `/health`:** `{ "status": "healthy", "timestamp": "..." }`, used by Docker and load balancers.
- **In production**, every other GET returns the React app (`frontend/dist`). Unknown `/api/...` paths still return the JSON 404.
