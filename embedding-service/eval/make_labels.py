"""
Build eval/labels.json: for each test resume, the set of snapshot jobs that count as relevant.

Rule (see LABELING.md): a job is relevant to a resume if the job's title falls in one
of the resume's target role families (eval/families.py), plus any job ids listed
under "add" and minus any under "remove". Targets and overrides are written by hand
in TARGETS below; the relevant ids are generated so anyone can re-run and check them.

Usage (from embedding-service/):  python -m eval.make_labels
"""
import json
from pathlib import Path

from eval.families import job_family

HERE = Path(__file__).parent

# Jobs whose title keywords put them in a family they don't really belong to.
NOT_REALLY_DEVOPS = ["1138551", "1137155"]       # Cloud Alliances Director, Oracle Fusion Cloud Lead (business roles)
NOT_REALLY_DATA = ["1138544", "1137902", "1138502"]  # sales-ops / compensation analysts
NOT_REALLY_SOFTWARE = ["1137803"]                # Legal Engineering Counsel
NOT_REALLY_ML = ["1137690", "1134979"]           # operations/testing assistants on AI projects

TARGETS: dict[str, dict] = {
    "backend_python": {"families": ["backend", "software", "fullstack"], "remove": NOT_REALLY_SOFTWARE},
    "backend_go": {"families": ["backend", "software"], "remove": NOT_REALLY_SOFTWARE},
    "frontend_react": {"families": ["frontend", "fullstack"]},
    "fullstack_js": {"families": ["fullstack", "frontend", "backend", "software"], "remove": NOT_REALLY_SOFTWARE},
    "devops_sre": {"families": ["devops"], "remove": NOT_REALLY_DEVOPS},
    "data_engineer": {"families": ["data"], "remove": NOT_REALLY_DATA},
    "data_scientist": {"families": ["data", "ml"], "remove": NOT_REALLY_DATA + NOT_REALLY_ML},
    "ml_engineer": {"families": ["ml", "data"], "remove": NOT_REALLY_DATA + NOT_REALLY_ML},
    "mobile_ios": {"families": ["mobile"]},
    "product_designer": {"families": ["design"]},
    "product_manager": {"families": ["product"]},
    "marketing_growth": {"families": ["marketing"]},
    "sales_ae": {"families": ["sales"]},
    "solutions_engineer": {"families": ["solutions"]},
    "customer_success": {"families": ["support"]},
    "recruiter": {"families": ["people"]},
    "security_engineer": {"families": ["security"]},
    "technical_writer": {"families": ["writing"]},
    "project_manager": {"families": ["operations"]},
    "engineering_manager": {"families": ["software"], "remove": NOT_REALLY_SOFTWARE},
}


def build_labels(jobs: list[dict], targets: dict[str, dict]) -> dict[str, dict]:
    labels = {}
    for resume, spec in targets.items():
        families = set(spec["families"])
        relevant = {j["job_id"] for j in jobs if job_family(j["title"]) in families}
        relevant |= set(spec.get("add", []))
        relevant -= set(spec.get("remove", []))
        labels[resume] = {
            "families": sorted(families),
            "add": spec.get("add", []),
            "remove": spec.get("remove", []),
            "relevant": sorted(relevant),
        }
    return labels


def main() -> None:
    jobs = json.loads((HERE / "jobs_snapshot.json").read_text(encoding="utf-8"))["jobs"]
    labels = build_labels(jobs, TARGETS)
    empty = [name for name, entry in labels.items() if not entry["relevant"]]
    if empty:
        raise SystemExit(f"These resumes have no relevant jobs in the snapshot: {empty}")
    (HERE / "labels.json").write_text(json.dumps(labels, indent=1), encoding="utf-8")
    for name, entry in labels.items():
        print(f"{name:22s} {len(entry['relevant']):3d} relevant  ({', '.join(entry['families'])})")


if __name__ == "__main__":
    main()
