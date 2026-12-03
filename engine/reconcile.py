"""Config-driven GitHub Issue claim state reconciler for TaskDock."""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Optional

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from engine.config import load_config


def api_request(
    repo: str,
    path: str,
    token: Optional[str],
    method: str = "GET",
    payload: Any = None,
) -> Any:
    url = f"https://api.github.com/repos/{repo}{path}"
    data = None if payload is None else json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        method=method,
        headers={
            "Accept": "application/vnd.github+json",
            "User-Agent": "taskdock-reconciler/0.1",
            "X-GitHub-Api-Version": "2022-11-28",
        },
    )
    if data is not None:
        req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            raw = resp.read().decode("utf-8", errors="ignore")
            return json.loads(raw) if raw.strip() else None
    except urllib.error.HTTPError as exc:
        if exc.code == 404 and method == "DELETE":
            return None
        body = exc.read().decode("utf-8", errors="ignore")
        raise RuntimeError(f"GitHub API {exc.code} {method} {path}: {body[:200]}") from exc


def plan_reconciliation(issue: Dict[str, Any], cfg: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Compute state repair actions for a single issue without mutating GitHub."""
    if "pull_request" in issue:
        return None

    labels = [lb.get("name", "") for lb in (issue.get("labels") or []) if lb.get("name")]
    assignees = [a.get("login", "") for a in (issue.get("assignees") or []) if a.get("login")]
    state = issue.get("state", "open")

    gov_labels = cfg["governance"]["labels"]
    avail_names = gov_labels.get("available", ["status: available"])
    claimed_names = gov_labels.get("claimed", ["status: claimed"])
    primary_available = avail_names[0]
    primary_claimed = claimed_names[0]

    avail_set = {x.lower() for x in avail_names}
    claimed_set = {x.lower() for x in claimed_names}

    has_avail = [lb for lb in labels if lb.lower() in avail_set and lb.lower() not in {"good first issue", "help wanted"}]
    has_claimed = [lb for lb in labels if lb.lower() in claimed_set]

    add_labels: List[str] = []
    remove_labels: List[str] = []
    reason = ""

    if state == "closed":
        remove_labels.extend(has_avail)
        remove_labels.extend(has_claimed)
        if remove_labels:
            reason = "closed issue retained open workflow label(s)"
    else:
        if has_claimed and not assignees:
            remove_labels.extend(has_claimed)
            if not has_avail:
                add_labels.append(primary_available)
            reason = "claimed label present with no assignee"
        elif assignees and has_avail and not has_claimed:
            remove_labels.extend(has_avail)
            add_labels.append(primary_claimed)
            reason = "assignee present while still marked available"
        elif assignees and has_avail and has_claimed:
            remove_labels.extend(has_avail)
            reason = "both available and claimed labels present on assigned issue"

    if not add_labels and not remove_labels:
        return None
    return {
        "number": issue["number"],
        "reason": reason,
        "addLabels": add_labels,
        "removeLabels": remove_labels,
    }


def apply_plan(repo: str, plan: Dict[str, Any], token: str) -> None:
    num = plan["number"]
    for label in plan["removeLabels"]:
        encoded = urllib.parse.quote(label, safe="")
        api_request(repo, f"/issues/{num}/labels/{encoded}", token, method="DELETE")
    if plan["addLabels"]:
        api_request(repo, f"/issues/{num}/labels", token, method="POST", payload={"labels": plan["addLabels"]})


def reconcile_repo(repo: str, cfg: Dict[str, Any], token: Optional[str], apply: bool) -> List[Dict[str, Any]]:
    issues: List[Dict[str, Any]] = []
    page = 1
    while True:
        batch = api_request(repo, f"/issues?state=all&per_page=100&page={page}", token) or []
        if not batch:
            break
        issues.extend(batch)
        if len(batch) < 100:
            break
        page += 1

    plans: List[Dict[str, Any]] = []
    for issue in issues:
        plan = plan_reconciliation(issue, cfg)
        if plan:
            plans.append(plan)
            if apply:
                if not token:
                    raise RuntimeError("GITHUB_TOKEN is required when running --apply")
                apply_plan(repo, plan, token)
    return plans


def main(argv: List[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Reconcile TaskDock issue claim labels")
    parser.add_argument("--config", default="taskdock.yml", help="Path to taskdock.yml")
    parser.add_argument("--repo", default="", help="Override repository owner/repo")
    parser.add_argument("--apply", action="store_true", help="Apply label updates (default is dry-run)")
    args = parser.parse_args(argv)

    cfg = load_config(args.config)
    repo = args.repo or cfg["project"]["primaryRepo"]
    token = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN")
    plans = reconcile_repo(repo, cfg, token, apply=args.apply)

    mode = "APPLIED" if args.apply else "DRY-RUN"
    print(f"taskdock reconcile ({mode}) on {repo}: {len(plans)} issue(s) adjusted")
    for p in plans:
        print(f"  #{p['number']}: +{p['addLabels']} -{p['removeLabels']} ({p['reason']})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
