"""
Classify a job into a role family from its title, using plain keyword rules.

The eval's relevance labels come from these families (see LABELING.md): a job is
relevant to a test resume when its family is one of the resume's target families.
Rules are checked top to bottom and the first match wins, so more specific roles
(full stack, ML) come before broader ones (frontend, data, software).
"""
import re

RULES: list[tuple[str, list[str]]] = [
    ("fullstack", [r"full[\s-]?stack"]),
    # Non-software engineering disciplines, so "Civil Engineer" isn't counted as software.
    ("other_engineering", [r"civil", r"structural", r"transmission", r"electrical", r"mechanical", r"chemical", r"hardware"]),
    # Pre-sales technical roles.
    ("solutions", [r"solutions? (architect|engineer)", r"solution engineering", r"sales engineer", r"technical consultant"]),
    # Product, security and marketing come before ML/data so "Product Manager AI",
    # "Threat Intelligence Analyst" and "AI Marketer" land in their real family.
    ("product", [r"product manager", r"product owner", r"\bpm\b", r"head of product", r"product lead"]),
    ("security", [r"security", r"\bsecops\b", r"penetration", r"appsec", r"threat", r"cyber", r"\bgrc\b"]),
    ("marketing", [r"market(ing|er)", r"\bseo\b", r"growth", r"social media", r"brand", r"\bppc\b", r"demand gen"]),
    ("ml", [r"applied scientist", r"research scientist", r"machine learning", r"\bml\b", r"\bai\b", r"\bllm", r"deep learning", r"\bnlp\b", r"computer vision"]),
    ("data", [r"\bdata\b", r"analytics", r"\banalyst\b", r"scientist", r"\bbi\b", r"business intelligence", r"\bdbt\b"]),
    ("devops", [r"devops", r"devsecops", r"\bsre\b", r"site reliability", r"platform engineer", r"infrastructure", r"\bcloud\b", r"kubernetes"]),
    ("qa", [r"\bqa\b", r"quality assurance", r"quality engineer", r"\btest(ing)?\b", r"\bsdet\b", r"automation engineer"]),
    ("mobile", [r"\bios\b", r"android", r"mobile", r"react native", r"flutter", r"swift", r"kotlin"]),
    ("frontend", [r"front[\s-]?end", r"\bui (engineer|developer)", r"\breact\b", r"vue", r"angular", r"web developer"]),
    ("backend", [r"back[\s-]?end", r"\bapi\b", r"python", r"golang", r"\bgo\b", r"\bjava\b", r"ruby", r"rails", r"\bphp\b",
                 r"node", r"\.net", r"\bc#", r"django", r"elixir", r"\brust\b", r"scala", r"laravel"]),
    ("design", [r"design", r"\bux\b", r"\bui\b", r"illustrat"]),
    ("sales", [r"sales", r"account executive", r"business development", r"\bbdr\b", r"\bsdr\b", r"account manager",
               r"partnerships"]),
    ("support", [r"support", r"customer success", r"customer service", r"customer experience", r"client success", r"\bcx\b", r"helpdesk"]),
    ("writing", [r"writer", r"copywrit", r"editor", r"\bcontent\b", r"technical writ"]),
    ("finance", [r"accountant", r"accounting", r"finance", r"bookkeep", r"controller", r"payroll"]),
    ("people", [r"recruit", r"talent", r"\bhr\b", r"human resources", r"people"]),
    ("operations", [r"operations", r"project manager", r"executive assistant", r"virtual assistant", r"office"]),
    ("software", [r"software", r"engineer", r"developer", r"programmer"]),
]

_COMPILED = [(family, [re.compile(p) for p in patterns]) for family, patterns in RULES]


def job_family(title: str) -> str:
    t = (title or "").lower()
    for family, patterns in _COMPILED:
        if any(p.search(t) for p in patterns):
            return family
    return "other"
