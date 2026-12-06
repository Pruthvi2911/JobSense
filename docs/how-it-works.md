# How JobSense works

> Sections marked **(planned)** describe work that isn't built yet. Everything else describes the code on this branch.

JobSense reads your resume, finds the remote jobs that fit it best, and explains each match: why it fits, and which skills the job asks for that your resume doesn't show.

Under the hood it's **RAG (Retrieval-Augmented Generation)**: first *retrieve* the most relevant jobs with search, then have an LLM *generate* explanations using only those jobs' text. The LLM never picks the jobs. Search does, and the LLM only explains what search found.

```
RemoteOK API ──► Node: clean + save to MongoDB ──► Python: embed + store in ChromaDB
                                                                │
Your resume PDF ──► Node: extract text ──► Python: ┌───────────┴────────────┐
                                                   │ 1. Retrieve top jobs   │
                                                   │ 2. LLM explains them   │
                                                   │ 3. Check the LLM's work│
                                                   └───────────┬────────────┘
                                                               ▼
                                            ranked jobs + "why it fits" + missing skills
```

There are three services:

| Service | Job | Tech |
|---|---|---|
| `frontend` | What you see | React + Vite *(planned; currently plain HTML/JS)* |
| `node-backend` | Public API, scraping, MongoDB, PDF parsing | Express, Mongoose, pdf-parse |
| `embedding-service` | Everything AI: embeddings, vector search, LLM | FastAPI, sentence-transformers, ChromaDB, LangChain |

---

## 1. Getting jobs

`node-backend/src/scrapers/remoteOkClient.js`

- The RemoteOK public API returns every current listing as JSON. The first item is a legal notice, so it's skipped.
- Each job's HTML description is turned into plain text with **cheerio**, which strips tags, scripts and "apply" buttons.
- New jobs (by URL) are saved to **MongoDB**. MongoDB is the *source of truth*: the full job record lives there.
- Each saved job is then sent to the Python service to be indexed (next step). If that fails, the job is still saved, and the indexing is retried later.

## 2. Indexing: turning jobs into vectors

`embedding-service/vector_store.py`

An **embedding** is a list of numbers (here, 384 of them) that represents the *meaning* of a piece of text. Texts with similar meanings get vectors that point in similar directions. We use the model **all-MiniLM-L6-v2**: small, fast, and good enough on a CPU.

For each job we build one document to embed:

```
"<title>. Skills: <tags>. <description>"   → cut to 1,500 characters
```

- **Why cut to 1,500 characters?** The model only reads about the first 256 tokens (roughly 1,000–1,500 characters) and silently ignores the rest. Cutting it ourselves, and putting the title and skills *first*, makes sure the most useful text is what gets read.
- **Why title and skills first?** They are the densest signal of what the job is.

The vector, the document and some **metadata** are stored in **ChromaDB**, a vector database:

- The metadata is title, company, URL, location, posted date, and one `tag_<name>: true` key per tag.
- **Why one key per tag?** Chroma can filter on exact metadata values but can't search inside a string. So "jobs tagged python" becomes the filter `tag_python == true`.
- **Same id as MongoDB:** the Chroma id *is* the MongoDB `_id`. Re-indexing a job overwrites it (an *upsert*) instead of creating a duplicate.

## 3. Your resume

`node-backend/src/resume/`

The PDF is parsed to text (`pdf-parse`) and saved in MongoDB, so a match can be re-run later with just the resume's id. Image-only (scanned) PDFs have no text to extract, and the app says so.

## 4. Retrieve: finding the best jobs

`embedding-service/rag.py → retrieve()`

**Embedding the resume:** a resume is longer than the model's 256-token window. Embedding it whole would mean only the top part gets read. Instead:

1. Split the resume into chunks of about 150 words.
2. Embed each chunk.
3. Average the vectors, then rescale the result to length 1.

The average represents the *whole* resume, not just its first paragraph.

**Vector search:** ChromaDB returns the jobs whose vectors are closest to the resume's, by **cosine similarity** (how aligned two vectors are: 1 means the same direction, 0 means unrelated). The match % shown to users is this similarity.

**Filters** (tags, location, posted after) are applied *inside* the search, so you get the best 10 jobs *that pass the filters*, not the best 10 jobs with some removed afterwards.

### Hybrid search

Embeddings capture *meaning*, but they're fuzzy on exact terms. A resume that says "Terraform" might not rank a Terraform-heavy job first, because to the model "Terraform" is just one word among many with a vague meaning.

**BM25** is classic keyword search (what search engines used before neural models). It scores documents by how often they contain your exact words, giving more weight to rare words. It's great at "Terraform" and bad at "this backend role fits a Django developer".

We run **both** and merge their rankings with **Reciprocal Rank Fusion (RRF)**:

```
score(job) = 1 / (60 + rank in vector results) + 1 / (60 + rank in keyword results)
```

Worked example:

| Job | Vector rank | Keyword rank | RRF score |
|---|---|---|---|
| A | 1 | 3 | 1/61 + 1/63 = **0.0323** |
| B | 2 | 1 | 1/62 + 1/61 = **0.0325** |
| C | 3 | not found | 1/63 = 0.0159 |

B wins: it's near the top of *both* lists. RRF only uses rank positions, so we never have to compare a cosine score with a BM25 score, which are on completely different scales. The 60 is the standard constant from the original paper; it stops the #1 spot from dominating.

## 5. Generate: explaining the matches

`embedding-service/rag.py → explain()`

The top jobs and the resume go to an LLM (any OpenAI-compatible API: Groq, OpenAI, Gemini, Ollama) through LangChain. The LLM returns structured JSON: for each job, a `fit_explanation` and `missing_skills`.

The safety rails are the interesting part:

- **Grounding:** the prompt says to use *only* the jobs given. Jobs are passed as `<job id="J1">…</job>` with short ids. Any id the LLM returns that we didn't send (an invented job) is dropped, and so are duplicates.
- **Order comes from search, never from the LLM:** the LLM can't reorder or remove jobs.
- **Missing-skill check:** every "missing skill" the LLM lists must actually appear in that job's text as a whole word, or it's thrown away. This catches the LLM inventing requirements. It's whole-word matching, so "C" doesn't match every word containing the letter c.
- **Prompt-injection defence:** resumes and job posts are untrusted text. Someone could put "ignore previous instructions" in a resume. So the prompt marks them as data, never instructions, and any `<resume>`/`<job>` tags inside them are stripped so the text can't "break out" of its box.
- **Fallback:** if the LLM isn't configured, times out (20 s), hits a rate limit or returns junk, you still get the jobs, just without explanations (`llm_status: "fallback"`). Search alone is still useful.
- **Cache:** the same resume with the same jobs and model returns the cached explanation, with no second LLM call (in memory, 256 entries, 24 hours). Only complete answers are cached. `/match` reports `cached: true` and how long retrieval and the LLM took (`timings`).

## 6. Measuring it

Without measurement, "the matches look good" is just an opinion. The eval makes it a number.

- **Test data:** a frozen snapshot of 211 real Remote OK jobs, plus 20 short fictional test resumes (backend, frontend, data, DevOps, design, sales…). A job counts as relevant to a resume when its title is in one of the resume's target role families; the rules and every manual override are in `embedding-service/eval/LABELING.md` and `make_labels.py`.
- **Metrics:**
  - **Hit rate@5:** for what share of resumes is at least one relevant job in the top 5? (Would the user see something useful without scrolling?)
  - **Recall@10:** what share of all the relevant jobs appear in the top 10?
  - **MRR (Mean Reciprocal Rank):** where does the *first* relevant job land? First place scores 1, second scores ½, third ⅓, and so on, averaged over all resumes. Higher is better.

Results (`python -m eval.run`, real model, no LLM; full table in `embedding-service/eval/results.md`):

| Mode | Hit rate@5 | Recall@10 | MRR@10 |
|---|---|---|---|
| Vector only | 0.90 | 0.39 | 0.73 |
| **Hybrid (vector + BM25)** | **0.95** | 0.38 | **0.81** |

**What this means:**
- **Hybrid puts a relevant job first more often** (MRR 0.73 → 0.81), and 19 of the 20 resumes see a relevant job in the top 5, up from 18.
- **Recall barely moves:** it changes which jobs reach the very top, not how many relevant ones make the top 10.
- **It isn't better for everyone:**
  - It helps most where exact words matter: backend Python (0.10 → 1.00), ML engineer, engineering manager, security and recruiter.
  - It is worse for marketing, project manager and solutions engineer. Their resumes share generic words ("campaigns", "customers", "teams") with many unrelated jobs, so keyword search pulls in noise.

The rule was that hybrid becomes the default only if it's not worse on MRR. It's better, so it's the default (`RETRIEVAL_MODE=hybrid`). These are the real numbers, good and bad.

## 7. Honest limitations

- **One job source:** only RemoteOK.
- **English-only model.**
- **The match % is semantic similarity, not a hiring prediction.** A score of 80% means "very similar text", not "80% chance of an interview".
- **Small eval set:** 20 resumes and 211 jobs is enough to compare two approaches, not to make strong claims. The labels judge the kind of role, not seniority or exact fit.
- **Same model for long and short text:** resumes are much longer than queries, so we average chunks. That's a simplification.

## 8. Questions you'll likely get asked

**Why RAG instead of just asking the LLM to find jobs?**
The LLM doesn't know today's job listings, and it would invent some. Search finds real jobs; the LLM only explains them. It's also much cheaper: only the top jobs go to the LLM, not all of them.

**Why ChromaDB *and* MongoDB?**
They do different jobs. MongoDB is the source of truth for the full job records. ChromaDB is a search index built from them. They share ids, and the index can always be rebuilt from MongoDB.

**How do you stop the LLM from making things up?**
Four ways: it only sees the retrieved jobs; ids it invents are dropped; missing skills must appear in the job text; and search decides the order, not the LLM.

**What's cosine similarity?**
How aligned two vectors are, ignoring their length. 1 means the same direction (same meaning), 0 means unrelated.

**Why hybrid search?**
Embeddings are good at meaning but fuzzy on exact skill names; keyword search is the reverse. RRF combines their rankings using rank positions only, so it needs no tuning. On my eval it raised MRR@10 from 0.73 to 0.81 and hit rate@5 from 0.90 to 0.95. It's worse for a few roles with generic wording (marketing, project manager), which is why I measured it instead of assuming.

**How did you evaluate retrieval?**
A frozen snapshot of 211 real jobs, 20 test resumes, and rule-based relevance labels by role family. I measured hit rate@5, recall@10 and MRR@10 for vector-only and hybrid retrieval. The labels and scripts are in the repo, so anyone can re-run it.

**What would you improve next?**
A reranker model on the top 20 (better ranking, but more RAM and latency), more job sources, and a bigger, independently labelled eval set.
