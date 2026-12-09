"""Config-driven GitHub Issue claim state reconciler for TaskDock."""

from __future__ import annotations

import argparse
import re
import sys
import urllib.parse
from pathlib import Path
from typing import Any, Dict, List, Optional

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from engine.config import load_config
from engine.generate import match_track_from_text, parse_track_section
from engine.github_client import DEFAULT_MAX_PAGES, GitHubAPIError, GitHubClient, resolve_token

_CLOSING_REF_RE = re.compile(
    r"\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s*:?\s+"
    r"(?:(?:https://github\.com/(?P<url_repo>[\w.-]+/[\w.-]+)/issues/)"
    r"|(?:(?P<short_repo>[\w.-]+/[\w.-]+)?#))(?P<number>\d+)\b",
    re.IGNORECASE,
)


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
        user_agent="taskdock-reconciler/0.2",
    )
    try:
        return gh.request(method, gh.repo_path(repo, path), payload=payload)
    except GitHubAPIError as exc:
        if exc.status == 404 and method.upper() == "DELETE":
            return None
        raise


def extract_merged_pr_closures(prs: List[Dict[str, Any]], repo: str) -> Dict[int, List[int]]:
    """Map issue number -> sorted merged PR numbers referencing it with a closing keyword."""
    closures: Dict[int, set[int]] = {}
    repo_low = repo.lower()
    for pr in prs or []:
        if not pr.get("merged_at"):
            continue
        pr_num = pr.get("number")
        if not isinstance(pr_num, int):
            continue
        haystack = f"{pr.get('title') or ''}\n{pr.get('body') or ''}"
        for match in _CLOSING_REF_RE.finditer(haystack):
            ref_repo = (match.group("url_repo") or match.group("short_repo") or repo).lower()
            if ref_repo != repo_low:
                continue
            issue_num = int(match.group("number"))
            closures.setdefault(issue_num, set()).add(pr_num)
    return {num: sorted(pr_nums) for num, pr_nums in closures.items()}


def plan_reconciliation(
    issue: Dict[str, Any],
    cfg: Dict[str, Any],
    *,
    merged_pr_numbers: Optional[List[int]] = None,
) -> Optional[Dict[str, Any]]:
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

    has_avail = [
        lb
        for lb in labels
        if lb.lower() in avail_set and lb.lower() not in {"good first issue", "help wanted"}
    ]
    has_claimed = [lb for lb in labels if lb.lower() in claimed_set]

    add_labels: List[str] = []
    remove_labels: List[str] = []
    close_issue = False
    merged_prs = sorted(set(merged_pr_numbers or []))
    reason = ""

    if state == "closed":
        remove_labels.extend(has_avail)
        remove_labels.extend(has_claimed)
        if remove_labels:
            reason = "closed issue retained open workflow label(s)"
    elif merged_prs:
        close_issue = True
        remove_labels.extend(has_avail)
        remove_labels.extend(has_claimed)
        refs = ", ".join(f"#{n}" for n in merged_prs)
        reason = f"open issue referenced by merged PR(s) {refs}"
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

        # Auto-sync missing track label from GitHub Issue Form `### Track` dropdown
        tracks = cfg.get("tracks") or []
        if tracks:
            label_set = {lb.lower() for lb in labels}
            has_track_label = any(
                str(cand).lower() in label_set
                for tr in tracks
                for cand in (tr.get("labels") or [])
            )
            if not has_track_label:
                form_track_val = parse_track_section(issue.get("body") or "")
                matched_track = match_track_from_text(form_track_val, tracks) if form_track_val else None
                track_labels = (matched_track or {}).get("labels") or []
                if track_labels:
                    primary_track_label = str(track_labels[0]).strip()
                    if primary_track_label and primary_track_label.lower() not in label_set:
                        add_labels.append(primary_track_label)
                        track_reason = f"synced missing track label '{primary_track_label}' from issue form"
                        reason = f"{reason}; {track_reason}" if reason else track_reason

    if not add_labels and not remove_labels and not close_issue:
        return None
    plan: Dict[str, Any] = {
        "number": issue["number"],
        "reason": reason,
        "addLabels": add_labels,
        "removeLabels": remove_labels,
    }
    if close_issue:
        plan["closeIssue"] = True
        plan["mergedPrs"] = merged_prs
    return plan


def apply_plan(
    repo: str,
    plan: Dict[str, Any],
    token: str,
    *,
    client: Optional[GitHubClient] = None,
    locale: str = "en",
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
    if plan.get("closeIssue"):
        api_request(
            repo,
            f"/issues/{num}",
            token,
            method="PATCH",
            payload={"state": "closed", "state_reason": "completed"},
            client=client,
        )
        refs = ", ".join(f"#{n}" for n in (plan.get("mergedPrs") or []))
        body = (
            f"🤖 检测到关联 PR（{refs}）已合入，TaskDock 状态自愈器已自动关闭此任务并清理进行中标签。"
            if locale == "zh-CN"
            else f"🤖 Detected merged PR(s) ({refs}) referencing this issue; TaskDock reconciler auto-closed it and cleared active status labels."
        )
        api_request(
            repo,
            f"/issues/{num}/comments",
            token,
            method="POST",
            payload={"body": body},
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
        user_agent="taskdock-reconciler/0.2",
    )
    issues = gh.get_paginated(
        gh.repo_path(repo, "/issues"),
        params={"state": "all", "per_page": 100},
        max_pages=max_pages,
    )
    closed_prs = gh.get_paginated(
        gh.repo_path(repo, "/pulls"),
        params={"state": "closed", "sort": "updated", "direction": "desc", "per_page": 100},
        max_pages=min(max_pages, 3),
    )
    merged_closures = extract_merged_pr_closures(closed_prs, repo)

    plans: List[Dict[str, Any]] = []
    effective_token = token or gh.token
    locale = cfg.get("project", {}).get("locale", "en")
    for issue in issues:
        issue_num = issue.get("number")
        merged_prs = merged_closures.get(issue_num) if isinstance(issue_num, int) else None
        plan = plan_reconciliation(issue, cfg, merged_pr_numbers=merged_prs)
        if plan:
            plans.append(plan)
            if apply:
                if not effective_token:
                    raise RuntimeError("GITHUB_TOKEN is required when running --apply")
                apply_plan(repo, plan, effective_token, client=gh, locale=locale)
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
        close_note = " [close]" if p.get("closeIssue") else ""
        print(f"  #{p['number']}:{close_note} +{p['addLabels']} -{p['removeLabels']} ({p['reason']})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
