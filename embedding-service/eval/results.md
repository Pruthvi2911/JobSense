# Retrieval eval results

211 Remote OK jobs (frozen snapshot), 20 test resumes, top 10 retrieved, no LLM.
Labels: see LABELING.md. Re-run with `python -m eval.run`.

| Mode | Hit rate@5 | Recall@10 | MRR@10 |
|---|---|---|---|
| vector | 0.90 | 0.39 | 0.73 |
| hybrid | 0.95 | 0.38 | 0.81 |

## MRR@10 per resume

| Resume | Relevant jobs | vector | hybrid |
|---|---|---|---|
| backend_go | 26 | 0.25 | 0.25 |
| backend_python | 27 | 0.10 | 1.00 |
| customer_success | 3 | 1.00 | 1.00 |
| data_engineer | 7 | 1.00 | 1.00 |
| data_scientist | 13 | 1.00 | 1.00 |
| devops_sre | 12 | 1.00 | 1.00 |
| engineering_manager | 20 | 0.33 | 1.00 |
| frontend_react | 5 | 1.00 | 1.00 |
| fullstack_js | 31 | 1.00 | 1.00 |
| marketing_growth | 13 | 1.00 | 0.33 |
| ml_engineer | 13 | 0.25 | 1.00 |
| mobile_ios | 3 | 1.00 | 1.00 |
| product_designer | 6 | 1.00 | 1.00 |
| product_manager | 12 | 1.00 | 1.00 |
| project_manager | 7 | 1.00 | 0.12 |
| recruiter | 6 | 0.50 | 1.00 |
| sales_ae | 31 | 1.00 | 1.00 |
| security_engineer | 11 | 0.50 | 1.00 |
| solutions_engineer | 10 | 0.50 | 0.20 |
| technical_writer | 4 | 0.11 | 0.20 |
