# How the eval is labelled

The eval asks one question: **for a given resume, does retrieval put the right *kind* of job near the top?**

## Data

- **`jobs_snapshot.json`:** 211 real job listings from [Remote OK](https://remoteok.com), frozen on 2026-12-06 by `python -m eval.fetch_snapshot`.
  - It merges the main feed with the `dev`, `backend`, `devops`, `design`, `data`, `engineer`, `javascript` and `python` tag feeds, because the main feed alone is mostly sales roles.
  - Each job keeps its original URL. Descriptions are cut to 1,500 characters, the same cut-off the live index uses.
- **`resumes/*.txt`:** 20 short fictional resumes, one per role. They are written in plain language, not stuffed with job-ad keywords, so the eval doesn't unfairly favour keyword search.

## Rule

1. Every job gets a **role family** from its title, using the keyword rules in `families.py`, such as `backend`, `devops`, `design` or `sales`. The rules are checked top to bottom and the first match wins.
2. Every resume has **target families**, written by hand in `make_labels.py` (`TARGETS`). For example, `backend_python` targets `backend`, `fullstack` and generic `software` roles.
3. A job is **relevant** to a resume if its family is one of the resume's targets.
4. **Overrides:** titles that the keyword rules misfile are removed by id. Each one is listed and commented in `make_labels.py`. Examples:
   - "Cloud Alliances Director" isn't a DevOps job.
   - Sales-ops analysts aren't data jobs.

`python -m eval.make_labels` regenerates `labels.json` from these rules, so anyone can check or change a label.

## Metrics (`metrics.py`)

- **Hit rate@5:** the share of resumes with at least one relevant job in the top 5.
- **Recall@10:** the average share of each resume's relevant jobs that appear in the top 10.
- **MRR@10:** the average of 1 / (rank of the first relevant job). First place scores 1, second ½, and so on; none in the top 10 scores 0.

## Honest limits

- **The labels are about role, not fit.** A senior backend job counts as relevant to a junior backend resume. The eval checks that the system finds the right kind of job, not the perfect one.
- **Titles only.** The labels don't read descriptions, so a mislabelled title is a mislabelled job. The overrides fix the cases we spotted, not every one.
- **One person** wrote the resumes, the rules and the overrides. That's good enough to compare two retrieval methods on the same data, but it isn't an independent benchmark.
- **Small:** 20 resumes and 211 jobs. A difference of one or two resumes moves the averages noticeably.
- **Recall@10 is low by design** for broad roles: a resume with 31 relevant jobs can show at most 10 of them in the top 10.
