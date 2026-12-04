"""Config-driven GitHub Issue claim state reconciler for TaskDock."""

from __future__ import annotations

import argparse
import sys
import urllib.parse
from pathlib import Path
from typing import Any, Dict, List, Optional

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from engine.config import load_config
from engine.github_client import DEFAULT_MAX_PAGES, GitHubAPIError, GitHubClient, resolve_token


def api_request(
    repo: str,
    path: str,
    token: Optional[str],
    method: str = "GET",
    payload: Any = None,
    *,
    client: Optional[GitHubClient] = None,
) -> Any:
    gh = client or GitHubClient(
        token="" if token is None else token,
        user_agent="taskdock-reconciler/0.1",
    )
    try:
        return gh.request(method, gh.repo_path(repo, path), payload=payload)
    except GitHubAPIError as exc:
        if exc.status == 404 and method.upper() == "DELETE":
            return None
        raise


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


def apply_plan(
    repo: str,
    plan: Dict[str, Any],
    token: str,
    *,
    client: Optional[GitHubClient] = None,
) -> None:
    num = plan["number"]
    for label in plan["removeLabels"]:
        encoded = urllib.parse.quote(label, safe="")
        api_request(repo, f"/issues/{num}/labels/{encoded}", token, method="DELETE", client=client)
    if plan["addLabels"]:
        api_request(
            repo,
            f"/issues/{num}/labels",
            token,
            method="POST",
            payload={"labels": plan["addLabels"]},
            client=client,
        )


def reconcile_repo(
    repo: str,
    cfg: Dict[str, Any],
    token: Optional[str],
    apply: bool,
    *,
    client: Optional[GitHubClient] = None,
    max_pages: int = DEFAULT_MAX_PAGES,
) -> List[Dict[str, Any]]:
    gh = client or GitHubClient(
        token="" if token is None else token,
        user_agent="taskdock-reconciler/0.1",
    )
    issues = gh.get_paginated(
        gh.repo_path(repo, "/issues"),
        params={"state": "all", "per_page": 100},
        max_pages=max_pages,
    )

    plans: List[Dict[str, Any]] = []
    effective_token = token or gh.token
    for issue in issues:
        plan = plan_reconciliation(issue, cfg)
        if plan:
            plans.append(plan)
            if apply:
                if not effective_token:
                    raise RuntimeError("GITHUB_TOKEN is required when running --apply")
                apply_plan(repo, plan, effective_token, client=gh)
    return plans


def main(argv: List[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Reconcile TaskDock issue claim labels")
    parser.add_argument("--config", default="taskdock.yml", help="Path to taskdock.yml")
    parser.add_argument("--repo", default="", help="Override repository owner/repo")
    parser.add_argument("--apply", action="store_true", help="Apply label updates (default is dry-run)")
    args = parser.parse_args(argv)

    cfg = load_config(args.config)
    repo = args.repo or cfg["project"]["primaryRepo"]
    token = resolve_token()
    plans = reconcile_repo(repo, cfg, token, apply=args.apply)

    mode = "APPLIED" if args.apply else "DRY-RUN"
    print(f"taskdock reconcile ({mode}) on {repo}: {len(plans)} issue(s) adjusted")
    for p in plans:
        print(f"  #{p['number']}: +{p['addLabels']} -{p['removeLabels']} ({p['reason']})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
