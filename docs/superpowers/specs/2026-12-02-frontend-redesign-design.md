# JobSense frontend redesign and deploy readiness: design

Date: 2026-12-02 · Branch: `cleanup/rag-upgrade` (based on `feature/rag-upgrade`)

## Intent

JobSense works, but the user-facing side is a plain three-card page with no state: refresh it and your resume and matches are gone. It's a portfolio project on the owner's resume, so it has two audiences with the same bar:

- **Recruiters** click through from the resume and decide within about 30 seconds. They need it smooth, fast and obviously working, with no PDF needed to see it work.
- **Real job seekers** (and recruiters checking whether it's actually usable) need it to hold up for repeat use: their matches, saved jobs and resume are still there when they come back.

It will be deployed publicly later, so the work must also remove what's unsafe or unworkable in public: the scrape on every page load, the hard-coded localhost URL, and open, unlimited LLM calls.

## Goals

1. A new React + Vite frontend in Swiss Style (International Typographic Style).
2. A first-visit path that shows real results in one click ("Try a sample resume").
3. A results view worth reading: ranked list, match %, why it fits, missing skills, expand for detail.
4. State that persists in the browser: last resume, last results, saved jobs.
5. Filters (tags, posted within) and sorting.
6. Backend changes those features need, and for safe public deployment.
7. Tests for the new frontend and the new backend behavior; old frontend removed.
8. Docker setup so it can be deployed to any host later.
9. A RAG pipeline with measured retrieval quality and a hybrid search improvement the owner can explain, plus the backend basics a reviewer expects: CI, linting, tracing, caching, data cleanup and docs.

## Non-goals

- Accounts, login, or syncing across devices (decided: no accounts).
- Choosing or configuring a hosting provider (deploy is "later"; we only make it deployable).
- New job sources beyond RemoteOK.
- Editing a resume in the app, cover letters, applying from inside the app.
- Dark mode. Swiss Style is a light, high-contrast style, so the old theme toggle goes.
- Browser end-to-end tests (Playwright). Component and API tests only for now.

## Anti-goals (would count as failure even if it technically works)

- Any wall before the first result: sign-up, cookie modal, or required upload.
- A slow or confusing first impression: a blank screen while the model works, or unexplained spinners.
- "Swiss-flavoured" decoration: Helvetica slapped on rounded cards with shadows and gradients.
- Fake or hard-coded job data. Every job shown is real and indexed.
- A deployed instance that anyone can use to burn the LLM budget or hammer RemoteOK.

## Constraints

- **Existing API:** `POST /api/v1/resume/upload` returns `{resumeId, originalFilename, parsedText}`. `POST /api/v1/match/jobs` takes `{resumeId | resumeText, filters}` and returns `{llmStatus, data: [{job_id, title, company, url, location, tags, similarity, fit_explanation, missing_skills}]}`.
- **The FastAPI `/match` caps `top_k` at 10.** Node currently hard-codes 5.
- **The Python service loads PyTorch (`all-MiniLM-L6-v2`) and keeps ChromaDB on local disk.** It needs about 1 GB RAM and a persistent volume.
- **RemoteOK API terms** require linking back to Remote OK and naming it as the source.
- **Resumes are personal data:** they're stored in MongoDB today with no expiry.

## Approaches considered

| | Approach | Trade-off | Outcome |
|---|---|---|---|
| A | **React + Vite**, served by Express in production | Build step and about 40 kB of React. In return: clean state for saved jobs, filters and expandable rows, proper component tests (Vitest + Testing Library), and it matches the React on the owner's resume. | **Chosen** |
| B | Plain HTML/CSS/JS rewrite | Lightest option, but hand-written DOM updates get messy at this feature count, tests need jsdom wiring, and it reads as less serious to reviewers. | Rejected |
| C | Next.js | Server rendering and routing that aren't needed, and it fights the existing Express backend. | Rejected |

Styling is hand-written CSS (no Pico or Tailwind): the strict grid and type scale are easier to get exactly right without a framework's defaults.

## Decided by the owner

- Both audiences matter equally.
- No accounts; persistence is in the browser.
- Swiss Style.
- React + Vite.
- Improve the RAG and backend so they are real, showable engineering, but only as far as the owner can understand and explain. Measure retrieval, then add hybrid (BM25 + vector) search; no reranker.

## The frontend

### Look (approved from mockup v3, 2026-12-02)

The owner rejected two earlier directions: quiet corporate Swiss (too bland) and a multi-color poster (cheap-looking type). The approved direction, v3, is modelled on real Swiss and type-studio sites (Grilli Type, Swiss Typefaces, Experimental Jetset, ECAL, Museum für Gestaltung Zürich). The reference is `docs/design/mockup-v3.html`.

- **Type:**
  - One grotesk, **Inter Tight** (400/500/600), at medium weight with tight tracking (-0.035 to -0.07em at display sizes).
  - **JetBrains Mono** in uppercase at 12px for labels and metadata (`(01) READ`, `UPDATED 2H AGO`).
  - Drama comes from scale contrast (headlines of 56 to 280px next to 12px mono), never from black or heavy weights.
  - Both fonts are self-hosted via `@fontsource`.
- **Color:** white, black, one gray (`#8a8a8a`), and one red (`#ff2a14`) used as a full-bleed field (the upload half and hovered or open rows) and for small accents. Nothing else.
- **Structure:**
  - 1px black hairline rules and edge-to-edge layout with 20px padding.
  - The header has the logo, Matches and Saved at the same 28px size (inactive in gray), plus mono metadata on the right: jobs indexed, source, last updated, local time.
- **Shapes:** rounded pills for buttons and tags only; everything else is square. No shadows, gradients, emoji or icons, apart from ↗ and →.
- **Motion:** row hover turns the row red and the ticker scrolls; both respect `prefers-reduced-motion`.
- **Responsive:** under 900px the split screen stacks and the table drops its location and posted columns.

### Screen

- **Home:** split screen.
  - Left: the headline "Find the remote jobs your resume is *actually* good for." with "actually" in red, and three mono-numbered steps underneath.
  - Right: a solid red field with a giant "Drop." The whole field is the dropzone. It also holds the privacy note and a "Try a sample resume →" pill.
  - Below: a ticker of real indexed job titles (from a new `GET /api/v1/jobs/recent?limit=20`).
- **Progress:** one giant sentence that changes per step ("Reading your resume.", then "Searching 1,284 jobs.", then "Writing explanations."), with the three numbered steps along the bottom.
- **Results:**
  - A bar for the resume name (View text / Replace / Start over) with Tags, Posted and Sort controls.
  - A large "Matches" heading with the count in mono superscript.
  - A table of rows with index `(01)`, title, company, why it fits, missing-skill pills, location, posted date, match % and a thin bar, and Save.
  - Hovering a row turns it red; clicking expands the detail (the longer explanation, tags, all missing skills, and "Apply on Remote OK ↗").
- **Saved:** the same table, reached from the header.

One page, no router. "Saved (n)" switches the list area between Matches and Saved.

### Features

1. **Home:** headline, the red dropzone half, and header metadata "N jobs indexed · Source: Remote OK · Updated X ago" from a new stats endpoint, plus the live job ticker. "Remote OK" links to remoteok.com (required by their terms).
2. **Upload:** drag-and-drop or browse; PDF only, 5 MB max, checked in the browser before uploading. Progress steps are shown in order: *Reading PDF → Finding jobs → Writing explanations*. The steps are timed by which request is in flight; there's no server streaming.
3. **Sample resume:** a fictional resume (a mid-level full-stack developer) ships with the frontend. It's matched via `resumeText` and labelled "Sample resume" in the resume bar.
4. **Results list** (up to 10, rank order from retrieval):
   - rank, title, company, location, posted date, match %, the first line of "why it fits", up to 4 missing skills, and Save.
   - Clicking a row expands it to show the full explanation, all missing skills, tags, and an "Apply on Remote OK →" link (new tab, `noopener`).
   - If `llmStatus` isn't `ok`, one quiet line says explanations are unavailable right now, and rows still show the match % and tags.
5. **Filters:** tags (free text, comma-separated) and posted within (Any / 7 days / 30 days). Changing a filter re-runs the match on the server, debounced. **Sort** (Best match / Newest) works on the client.
6. **Resume bar:** filename (or "Sample resume"), "View text" (expands the parsed text), "Replace" (opens the file picker), and "Start over" (clears the current resume and results; saved jobs are kept).
7. **Saved jobs:**
   - Save/Unsave on any row. Saved jobs keep the job snapshot (title, company, url, match %, explanation), so they still show even when they're no longer in the results.
   - The Saved view lists them newest first, with Remove.
8. **Persistence (localStorage, versioned key `jobsense:v1`):** last resume `{resumeId | sample, filename, text}`, last filters, last results, and saved jobs. On return the page restores everything without calling the server. Stored data that's corrupt or from an old version is discarded silently.
9. **States:**
   - first visit: hero only;
   - loading: the progress steps;
   - no matches: suggests loosening filters;
   - errors: plain language plus Retry. Cases include the AI service being down, a PDF with no text ("looks like a scanned image"), the file being too large, and being rate limited.
10. **Accessibility:**
    - everything keyboard reachable, with a visible red focus ring;
    - rows are buttons with `aria-expanded`, and progress steps use `aria-live`;
    - contrast meets AA;
    - labels on all inputs.
11. **Privacy note** under the upload: "Your resume is stored for 30 days to run matches, then deleted. Saved jobs stay in this browser."

### Structure

`frontend/` becomes a Vite + React (JavaScript) app:

- `src/api.js`: a thin `fetch` client. The base URL comes from `VITE_API_URL`, defaulting to the same origin (`/api/v1`).
- `src/storage.js`: reads and writes localStorage with version checks.
- Components: `Hero`, `Dropzone`, `ProgressSteps`, `ResumeBar`, `Filters`, `ResultsList`, `JobRow`, `SavedList`, `ErrorNotice`.
- State lives in one `useReducer` in `App`. No state library.
- `src/sample-resume.js`: the sample text.
- In development, Vite proxies `/api` to `localhost:3000`, so there's no CORS setup.

The old `index.html`, `script.js` and `style.css` are deleted.

## Backend changes

1. **No scrape on page load.**
   - The Node server runs the RemoteOK scrape on a timer when `SCRAPE_INTERVAL_HOURS` is set (default 6 in production; unset means off), plus once at startup if the database has no jobs. It uses plain `setInterval` and doesn't run overlapping scrapes.
   - `POST /api/v1/jobs/scrape` requires the header `X-Admin-Token` matching `ADMIN_TOKEN`. If `ADMIN_TOKEN` is unset, the endpoint is disabled (403).
2. **New `GET /api/v1/jobs/stats`:** returns `{ totalJobs, lastUpdated }`, where `lastUpdated` is the newest `scrapedAt`. **New `GET /api/v1/jobs/recent?limit=20`** (max 50) returns `[{title, company, url}]`, newest first, for the ticker.
3. **Match `topK`:** the request may pass `topK` (1 to 10, default 10), forwarded to FastAPI as `top_k`.
4. **Rate limits** (`express-rate-limit`, per IP): upload 10 per 15 minutes, match 30 per 15 minutes. They return 429 with a JSON message.
5. **Hardening:** `helmet`; CORS limited to `CORS_ORIGIN` when it's set; JSON body limit of 1 MB; `app.set('trust proxy', 1)` behind a proxy.
6. **Resume TTL:** a MongoDB TTL index deletes resumes 30 days after `createdAt`.
7. **Static serving:** in production Express serves `frontend/dist` and falls back to `index.html` for non-API GETs.

## RAG and backend: production quality worth showing

The owner wants the RAG pipeline and backend to stand up as real engineering, not only the UI. There's one hard limit: **the owner must be able to understand and explain every part in an interview.** Prefer well-known techniques with a one-sentence explanation over clever ones. Nothing that reads as generic AI boilerplate: no abstraction layers, frameworks or comments that don't earn their place.

### Retrieval quality (owner chose: measure, then improve with hybrid search)

1. **Eval set** (`embedding-service/eval/`):
   - A frozen snapshot of about 200 real RemoteOK jobs, stored as JSON in the repo, and about 20 short fictional resumes covering different roles (backend, frontend, data, DevOps, design, sales, and so on).
   - For each resume, the jobs that are genuinely relevant are labelled by the builder using written rules in `eval/LABELING.md`, for the owner to review and adjust.
   - The labels and rules are plain files that anyone can read.
2. **Eval script** (`python -m eval.run`):
   - Indexes the snapshot into a temporary Chroma collection with the real embedding model and runs every resume.
   - Reports **hit rate@5** (did at least one relevant job make the top 5?), **recall@10** and **MRR** (how high the first relevant job ranks), per retrieval mode. The results are printed as a table and written to `eval/results.md`.
   - It does not call the LLM; it measures retrieval only.
3. **Hybrid retrieval:**
   - Alongside the vector search, run a **BM25 keyword search** (`rank-bm25`, a small pure-Python library) over the same job documents.
   - Merge the two rankings with **Reciprocal Rank Fusion**: each job scores `1/(60 + rank)` in each list, and the scores are summed. It's about five lines of code and needs no tuning.
   - Filters (tags, location, date) apply to both searches.
   - The BM25 index is built in memory from Chroma's documents at startup and updated on index/delete calls. With hundreds to a few thousand jobs this is instant.
   - The retrieval mode is configurable (`RETRIEVAL_MODE=hybrid|vector`, default `hybrid`) so the eval can compare the two.
4. **Decision rule:** hybrid becomes the default only if the eval shows it isn't worse than vector-only on MRR. The README reports whatever the numbers actually are, good or bad.
5. **Similarity shown to users:** the match % stays the cosine similarity from the vector search, because a fused rank score isn't a meaningful percentage. The rank order comes from the fused ranking.
6. **`docs/how-it-works.md`:** a plain-language walkthrough of the whole pipeline, written for the owner to learn from and explain in interviews:
   - scrape, index, chunk and embed, hybrid retrieve, LLM explain, grounding checks, fallback;
   - why each step exists;
   - the eval numbers;
   - likely interview questions with short answers.

Rejected for now: a cross-encoder reranker (about 100 MB more RAM and 0.5–1 s per match; harder to deploy and explain).

### Production basics (my calls)

1. **Stale job cleanup:**
   - RemoteOK listings expire, so jobs older than `JOB_MAX_AGE_DAYS` (default 45, by `postedDate`) are deleted from MongoDB **and** ChromaDB on each scheduled run.
   - A new FastAPI `POST /index/delete` takes a list of ids.
   - The backfill script also removes Chroma ids that no longer exist in MongoDB, so the two stores can't drift apart.
2. **LLM response cache:**
   - Explanations are cached in memory in the AI service, keyed by a hash of resume text, job ids and model (LRU, default 256 entries, 24 h).
   - Re-running the same match after changing only the sort, or reloading, costs no LLM call. The response says `cached: true`.
3. **Request IDs and structured logs:**
   - Node generates `X-Request-Id` (or accepts an incoming one), logs it on every line, and forwards it to FastAPI, which logs it too. One match can be traced across both services.
   - Production logs are JSON.
4. **Timing in the match response:** a `timings` object (`retrieve_ms`, `llm_ms`) is returned and logged. It's useful for the README and for spotting a slow LLM provider.
5. **API documentation:**
   - FastAPI's OpenAPI docs stay at `/docs`.
   - The Node API gets a hand-written `docs/api.md` covering endpoints, request/response examples and error codes (no Swagger dependency).
6. **Linting and CI:**
   - ESLint (frontend and backend) and Ruff (Python), with one `lint` script per package.
   - A GitHub Actions workflow runs lint and all three test suites on every push and PR, and builds both Docker images. A badge goes in the README.
7. **Fewer hard-coded values:** retrieval `top_k`, chunk size, LLM timeout and cache size move to environment variables with the current values as defaults.
8. **Edge cases found while reviewing this design:**
   - A saved `resumeId` can expire (30-day TTL). If `/match` returns 404 for it, the frontend retries once with the stored resume text and updates the saved state.
   - `GET /jobs/stats` returns `lastUpdated: null` when there are no jobs, and the hero then reads "Loading jobs…".
   - The first-start scrape can run before the AI service is ready. Jobs that fail to index are picked up by the next scheduled run, which re-indexes any jobs Chroma is missing. This reuses the backfill logic, so no manual backfill is needed in production.

## Deploy readiness

- `node-backend/Dockerfile` (multi-stage): build the frontend, then run Express with `dist` copied in.
- `embedding-service/Dockerfile`: CPU-only torch; the model is downloaded at build time, so startup doesn't fetch it.
- `docker-compose.yml`: `web` (Node), `ai` (FastAPI), `mongo`, with volumes for Mongo data and `chroma_data`, health checks, and env from `.env`.
- `.env.example` files list every variable.
- README: local dev, `docker compose up`, environment variables, and what a host needs (about 1 GB RAM for `ai`, plus persistent volumes).
- `start_dev_services.bat` is updated for the Vite dev server.

## Tests

- **Frontend (Vitest + Testing Library, `npm test` in `frontend/`):**
  - the upload flow: valid PDF, wrong type, too large, server error;
  - the sample-resume path;
  - results rendering, including HTML in job text showing as text and not markup;
  - expand/collapse;
  - LLM fallback notice;
  - save/unsave and restoring from localStorage, including corrupt storage;
  - sort;
  - filter changes triggering a re-match.

  The API is mocked at `fetch`.
- **Backend (`node:test`, existing setup):**
  - jobs stats;
  - the admin token on scrape (missing, wrong, right, and the feature being disabled);
  - `topK` validation and forwarding;
  - rate limit returning 429;
  - production static fallback not swallowing `/api` 404s;
  - the scheduler not overlapping runs.
- **Python additions:**
  - BM25 ranking;
  - RRF fusion (a known small example ranked by hand);
  - hybrid retrieval with filters, on the in-memory Chroma fixture;
  - BM25 index kept in sync on index and delete;
  - the LLM cache (hit, miss, expiry);
  - `/index/delete`;
  - the eval metric functions (hit rate, recall, MRR) on toy data.
- The existing 22 Node and 38 Python tests keep passing.

## Left to the builder

Exact type sizes and spacing values, component file layout within the structure above, copy wording (keep it short and plain), debounce timing, and how the progress steps are animated.
