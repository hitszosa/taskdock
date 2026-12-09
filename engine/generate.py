"""Config-driven GitHub snapshot generator producing community-data.json (schema v1)."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from engine.config import load_config
from engine.github_client import DEFAULT_MAX_PAGES, GitHubClient, resolve_token
from engine.schema_check import validate_snapshot

DEFAULT_OUTPUT = os.path.join("portal", "public", "data", "community-data.json")

_LINKED_TASK_RE = re.compile(
    r"\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s*:?\s+"
    r"(?:(?:https://github\.com/(?P<url_repo>[\w.-]+/[\w.-]+)/issues/)"
    r"|(?:(?P<short_repo>[\w.-]+/[\w.-]+)?#))(?P<number>\d+)\b",
    re.IGNORECASE,
)

# 4-section human-readable Markdown headings (supports zh-CN and English)
_GOAL_HEADINGS = ("背景与目标", "任务背景与目标", "背景", "目标", "goal", "background", "objective", "context")
_ENTRY_HEADINGS = ("推荐入口", "推荐入口文件", "入口文件", "涉及范围与入口文件", "files", "entry files", "entrypoints", "entries")
_CHECKLIST_HEADINGS = ("验收标准", "验收清单", "完成定义", "checklist", "acceptance criteria", "definition of done", "dod")
_VERIFY_HEADINGS = ("验证命令", "本地验证命令", "本地验证方式", "测试命令", "verify", "verification", "test command", "commands")
_TRACK_HEADINGS = ("所属赛道", "赛道", "track")

_NO_RESPONSE_RE = re.compile(r"^\s*_No response_\s*$", re.IGNORECASE)


def api_get(repo: str, path: str, token: Optional[str]) -> Any:
    client = GitHubClient(token="" if token is None else token, user_agent="taskdock-generator/0.2")
    return client.get(client.repo_path(repo, path))


def _strip_no_response(text: str) -> str:
    cleaned_lines = [ln for ln in (text or "").splitlines() if not _NO_RESPONSE_RE.match(ln)]
    return "\n".join(cleaned_lines).strip()


def parse_sections(body: str) -> Dict[str, str]:
    """Extract normalized 4 sections from a Markdown issue body."""
    sections: Dict[str, List[str]] = {"goal": [], "entries": [], "checklist": [], "verify": []}
    current: Optional[str] = None
    in_code_fence = False
    for raw in (body or "").splitlines():
        line = raw.strip()
        if line.startswith("```"):
            in_code_fence = not in_code_fence
            if current:
                sections[current].append(raw)
            continue
        if not in_code_fence:
            heading_match = re.match(r"^#{1,4}\s+(.+?)\s*$", line)
            if heading_match:
                title = heading_match.group(1).strip().rstrip("：:").lower()
                if any(k in title for k in _GOAL_HEADINGS):
                    current = "goal"
                    continue
                if any(k in title for k in _ENTRY_HEADINGS):
                    current = "entries"
                    continue
                if any(k in title for k in _CHECKLIST_HEADINGS):
                    current = "checklist"
                    continue
                if any(k in title for k in _VERIFY_HEADINGS):
                    current = "verify"
                    continue
                current = None
                continue
        if current:
            sections[current].append(raw)
    return {k: _strip_no_response("\n".join(v)) for k, v in sections.items()}


def missing_sections(body: str) -> List[str]:
    """Return ordered names of missing or empty TaskDock 4-section headings."""
    parsed = parse_sections(body)
    missing: List[str] = []
    for key in ("goal", "entries", "checklist", "verify"):
        cleaned = re.sub(r"<!--.*?-->", "", parsed.get(key, ""), flags=re.S).strip()
        cleaned = _strip_no_response(cleaned)
        if not cleaned:
            missing.append(key)
    return missing


def parse_entries(raw: str) -> List[str]:
    entries: List[str] = []
    for line in (raw or "").splitlines():
        cleaned = re.sub(r"^[-*•]\s*", "", line.strip())
        if not cleaned or cleaned.startswith("<!--") or _NO_RESPONSE_RE.match(cleaned):
            continue
        cleaned = re.sub(r"^`([^`]+)`$", r"\1", cleaned)
        entries.append(cleaned)
    return entries


def parse_checklist(raw: str) -> List[str]:
    items: List[str] = []
    for line in (raw or "").splitlines():
        cleaned = re.sub(r"^[-*•]\s*(\[[ xX]\])?\s*", "", line.strip())
        if cleaned and not cleaned.startswith("<!--") and not _NO_RESPONSE_RE.match(cleaned):
            items.append(cleaned)
    return items


def parse_verify_cmd(raw: str) -> str:
    text = _strip_no_response(raw or "")
    if not text:
        return ""
    fence = re.search(r"```(?:[a-zA-Z0-9_-]+)?\s*\n(.*?)\n```", text, re.S)
    if fence:
        return fence.group(1).strip()
    inline = re.search(r"`([^`]+)`", text)
    if inline:
        return inline.group(1).strip()
    return "\n".join(ln for ln in text.splitlines() if ln.strip() and not ln.strip().startswith("<!--")).strip()


def parse_track_section(body: str) -> str:
    """Extract selected track value from an Issue Form `### Track / 所属赛道` section."""
    collected: List[str] = []
    in_track = False
    in_code_fence = False
    for raw in (body or "").splitlines():
        line = raw.strip()
        if line.startswith("```"):
            in_code_fence = not in_code_fence
            continue
        if not in_code_fence:
            heading_match = re.match(r"^#{1,4}\s+(.+?)\s*$", line)
            if heading_match:
                title = heading_match.group(1).strip().rstrip("：:").lower()
                if any(k in title for k in _TRACK_HEADINGS):
                    in_track = True
                    continue
                if in_track:
                    break
                continue
        if in_track:
            collected.append(raw)
    cleaned = _strip_no_response(re.sub(r"<!--.*?-->", "", "\n".join(collected), flags=re.S))
    for line in cleaned.splitlines():
        candidate = re.sub(r"^[-*•]\s*", "", line.strip())
        candidate = re.sub(r"^`([^`]+)`$", r"\1", candidate).strip()
        if candidate:
            return candidate
    return ""


def match_track_from_text(value: str, tracks: List[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    """Match a track dropdown/body value against track keys, labels, or localized display names."""
    norm = (value or "").strip().lower()
    if not norm or not tracks:
        return None
    stripped_prefix = re.sub(r"^(?:track|赛道)\s*[:：]\s*", "", norm).strip()
    for tr in tracks:
        key_low = str(tr.get("key") or "").strip().lower()
        if key_low and norm in {key_low, f"track: {key_low}", f"track:{key_low}"} or (
            stripped_prefix and stripped_prefix == key_low
        ):
            return tr
        for cand in tr.get("labels", []):
            cand_low = str(cand).strip().lower()
            if not cand_low:
                continue
            cand_stripped = re.sub(r"^(?:track|赛道)\s*[:：]\s*", "", cand_low).strip()
            if norm == cand_low or (stripped_prefix and stripped_prefix == cand_stripped):
                return tr
        lbl = tr.get("label")
        if isinstance(lbl, dict):
            for text_val in lbl.values():
                if str(text_val).strip().lower() == norm:
                    return tr
        elif isinstance(lbl, str) and lbl.strip().lower() == norm:
            return tr
    return None


def infer_track(labels: List[str], title: str, body: str, tracks: List[Dict[str, Any]]) -> str:
    label_set = {lb.lower() for lb in labels}
    for tr in tracks:
        for cand in tr.get("labels", []):
            if cand.lower() in label_set:
                return tr["key"]
    form_track_val = parse_track_section(body)
    if form_track_val:
        matched = match_track_from_text(form_track_val, tracks)
        if matched:
            return matched["key"]
    haystack = f"{title}\n{body}".lower()
    for tr in tracks:
        for kw in tr.get("keywords", []):
            if kw.lower() in haystack:
                return tr["key"]
    return tracks[0]["key"] if tracks else "general"


def infer_difficulty(labels: List[str], gov_labels: Dict[str, List[str]]) -> str:
    label_set = {lb.lower() for lb in labels}
    for cand in gov_labels.get("goodFirst", []):
        if cand.lower() in label_set:
            return "good-first"
    for cand in gov_labels.get("advanced", []):
        if cand.lower() in label_set:
            return "advanced"
    return "standard"


def infer_status(state: str, labels: List[str], assignees: List[str], gov_labels: Dict[str, List[str]]) -> str:
    if state == "closed":
        return "done"
    label_set = {lb.lower() for lb in labels}
    if any(cand.lower() in label_set for cand in gov_labels.get("blocked", [])):
        return "blocked"
    if assignees or any(cand.lower() in label_set for cand in gov_labels.get("claimed", [])):
        return "claimed"
    return "available"


def issue_to_task(
    issue: Dict[str, Any],
    repo: str,
    cfg: Dict[str, Any],
) -> Optional[Dict[str, Any]]:
    if "pull_request" in issue:
        return None
    raw_title = (issue.get("title") or "").strip()
    labels = [lb.get("name", "") for lb in (issue.get("labels") or []) if lb.get("name")]
    assignees_raw = issue.get("assignees") or []
    assignees = [a.get("login", "") for a in assignees_raw if a.get("login")]
    state = issue.get("state", "open")

    gov_labels = cfg["governance"]["labels"]
    label_set = {lb.lower() for lb in labels}

    # Skip explicitly ignored or not_planned closed issues so invalid/duplicate issues never pollute board or done metrics
    ignore_label_set = {lb.lower() for lb in gov_labels.get("ignore", ["duplicate", "invalid", "wontfix"])}
    if label_set & ignore_label_set:
        return None
    if state == "closed" and (issue.get("state_reason") or "").lower() == "not_planned":
        return None

    bug_triage = cfg["governance"].get("bugTriage") or {}
    include_bugs_in_portal = bool(bug_triage.get("includeInPortal", True))
    triage_target_label = str(bug_triage.get("targetLabel") or "").strip().lower()
    triage_trigger_labels = bug_triage.get("triggerLabels") or []

    bug_label_set = {b.lower() for b in gov_labels.get("bug", ["bug"])} | {
        b.lower() for b in triage_trigger_labels
    }
    is_bug = any(lb in bug_label_set for lb in label_set) or raw_title.lower().startswith("[bug]")

    # Keep community board focused on tasks, triaged bugs, or explicitly labeled issues.
    # When governance.bugTriage.includeInPortal is false, untriaged raw bugs stay off the
    # board until promoted via targetLabel / status / track / assignee / [Task] signal.
    has_explicit_task_signal = (
        raw_title.startswith(("[Task]", "[task]", "[任务]"))
        or (bool(triage_target_label) and triage_target_label in label_set)
        or any(
            cand.lower() in label_set
            for group in ("available", "claimed", "blocked", "goodFirst", "advanced")
            for cand in gov_labels.get(group, [])
        )
        or any(
            cand.lower() in label_set
            for tr in cfg["tracks"]
            for cand in tr.get("labels", [])
        )
        or bool(assignees)
    )
    has_task_signal = has_explicit_task_signal or (is_bug and include_bugs_in_portal)
    if not has_task_signal:
        return None

    clean_title = re.sub(r"^\[(Task|task|任务|Bug|bug)\]\s*:?\s*", "", raw_title).strip() or raw_title
    body = issue.get("body") or ""
    parsed = parse_sections(body)
    goal = parsed["goal"] or _strip_no_response("\n".join(body.splitlines()[:6]))
    summary = next((ln.strip() for ln in goal.splitlines() if ln.strip()), clean_title)[:220]
    entries = parse_entries(parsed["entries"])
    checklist = parse_checklist(parsed["checklist"])
    verify_cmd = parse_verify_cmd(parsed["verify"]) or cfg["agent"].get("defaultVerifyCmd", "")

    track = infer_track(labels, clean_title, body, cfg["tracks"])
    difficulty = infer_difficulty(labels, gov_labels)
    status = infer_status(state, labels, assignees, gov_labels)
    milestone_obj = issue.get("milestone")
    milestone_title = (
        milestone_obj.get("title")
        if isinstance(milestone_obj, dict) and milestone_obj.get("title")
        else None
    )

    return {
        "number": issue["number"],
        "repo": repo,
        "repoShort": repo.split("/")[-1],
        "kind": "bug" if is_bug else "task",
        "title": clean_title,
        "rawTitle": raw_title,
        "url": issue.get("html_url", f"https://github.com/{repo}/issues/{issue['number']}"),
        "commentUrl": issue.get("html_url", f"https://github.com/{repo}/issues/{issue['number']}") + "#new_comment_field",
        "state": state,
        "status": status,
        "track": track,
        "difficulty": difficulty,
        "milestone": milestone_title,
        "summary": summary,
        "goal": goal,
        "entries": entries,
        "checklist": checklist,
        "verifyCmd": verify_cmd,
        "labels": labels,
        "assignees": [
            {
                "login": a.get("login", ""),
                "avatarUrl": a.get("avatar_url", ""),
                "url": a.get("html_url", f"https://github.com/{a.get('login', '')}"),
            }
            for a in assignees_raw
            if a.get("login")
        ],
        "comments": issue.get("comments", 0),
        "createdAt": issue.get("created_at", ""),
        "updatedAt": issue.get("updated_at", ""),
    }


def merged_pr_context(
    pr: Dict[str, Any],
    tasks_by_key: Dict[Tuple[str, int], Dict[str, Any]],
    default_repo: str,
) -> Tuple[set[str], set[str]]:
    base_repo = (((pr.get("base") or {}).get("repo") or {}).get("full_name") or default_repo).lower()
    tracks: set[str] = set()
    repos: set[str] = set()
    for m in _LINKED_TASK_RE.finditer(pr.get("body") or ""):
        repo = (m.group("url_repo") or m.group("short_repo") or base_repo).lower()
        task = tasks_by_key.get((repo, int(m.group("number"))))
        if task:
            repos.add(repo)
            if task.get("track"):
                tracks.add(task["track"])
    if not repos:
        repos.add(base_repo)
    return tracks, repos


def compute_badges(merged_prs: int, tracks: set[str], repos: set[str]) -> List[str]:
    badges: List[str] = []
    if merged_prs >= 1:
        badges.append("first-merge")
    if len(tracks) >= 2:
        badges.append("multi-track")
    if len(repos) >= 2:
        badges.append("cross-repo")
    if merged_prs >= 5:
        badges.append("core-builder")
    return badges


def merge_contributors(
    raw_contribs: List[Dict[str, Any]],
    closed_prs: List[Dict[str, Any]],
    tasks: List[Dict[str, Any]],
    default_repo: str,
) -> List[Dict[str, Any]]:
    merged_by_user: Dict[str, int] = {}
    profiles: Dict[str, Dict[str, str]] = {}
    tracks_by_user: Dict[str, set[str]] = {}
    repos_by_user: Dict[str, set[str]] = {}
    tasks_by_key = {(t.get("repo", default_repo).lower(), t["number"]): t for t in tasks}

    for pr in closed_prs:
        user = pr.get("user") or {}
        login = user.get("login")
        if not pr.get("merged_at") or not login or user.get("type") == "Bot":
            continue
        merged_by_user[login] = merged_by_user.get(login, 0) + 1
        linked_tracks, linked_repos = merged_pr_context(pr, tasks_by_key, default_repo)
        tracks_by_user.setdefault(login, set()).update(linked_tracks)
        repos_by_user.setdefault(login, set()).update(linked_repos)
        profiles.setdefault(
            login,
            {
                "avatarUrl": user.get("avatar_url", ""),
                "url": user.get("html_url", f"https://github.com/{login}"),
            },
        )

    contributors: List[Dict[str, Any]] = []
    seen = set()
    for c in raw_contribs:
        login = c.get("login")
        if not login or c.get("type") == "Bot" or login in seen:
            continue
        seen.add(login)
        merged = merged_by_user.get(login, 0)
        u_tracks = tracks_by_user.get(login, set())
        u_repos = repos_by_user.get(login, set())
        contributors.append(
            {
                "login": login,
                "avatarUrl": c.get("avatar_url", ""),
                "url": c.get("html_url", f"https://github.com/{login}"),
                "commits": c.get("contributions", 0),
                "mergedPrs": merged,
                "tracks": sorted(u_tracks),
                "badges": compute_badges(merged, u_tracks, u_repos),
            }
        )

    for login in sorted(set(merged_by_user) - seen):
        merged = merged_by_user[login]
        u_tracks = tracks_by_user.get(login, set())
        u_repos = repos_by_user.get(login, set())
        prof = profiles.get(login, {})
        contributors.append(
            {
                "login": login,
                "avatarUrl": prof.get("avatarUrl", ""),
                "url": prof.get("url", f"https://github.com/{login}"),
                "commits": 0,
                "mergedPrs": merged,
                "tracks": sorted(u_tracks),
                "badges": compute_badges(merged, u_tracks, u_repos),
            }
        )

    contributors.sort(key=lambda x: (-x["mergedPrs"], -x["commits"], x["login"].lower()))
    return contributors


def compute_stages(cfg: Dict[str, Any], tasks: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    stages: List[Dict[str, Any]] = []
    for st in cfg.get("roadmap", []):
        st_tracks = set(st.get("tracks") or [])
        exclude_bugs = bool(st.get("excludeBugs", False))
        milestone_pat = st.get("milestonePattern") or ""
        milestone_re = re.compile(milestone_pat) if milestone_pat else None

        subset = []
        for t in tasks:
            if exclude_bugs and t.get("kind") == "bug":
                continue
            if st_tracks and t["track"] not in st_tracks:
                continue
            if milestone_re is not None and not milestone_re.search(t.get("milestone") or ""):
                continue
            subset.append(t)

        done = sum(1 for t in subset if t["status"] == "done")
        stages.append(
            {
                "id": st["id"],
                "tag": st["tag"],
                "title": st["title"],
                "description": st["description"],
                "status": st["status"],
                "tracks": sorted(st_tracks),
                "done": done,
                "total": len(subset),
            }
        )
    return stages


def canonical_snapshot_hash(snapshot: Dict[str, Any]) -> str:
    """Compute a deterministic SHA-256 hash of snapshot content ignoring volatile generatedAt."""
    stable = {k: v for k, v in snapshot.items() if k != "generatedAt"}
    encoded = json.dumps(stable, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def build_snapshot_from_raw(
    cfg: Dict[str, Any],
    issues_by_repo: Dict[str, List[Dict[str, Any]]],
    prs_by_repo: Dict[str, List[Dict[str, Any]]],
    contribs_by_repo: Dict[str, List[Dict[str, Any]]],
) -> Dict[str, Any]:
    primary_repo = cfg["project"]["primaryRepo"]
    tasks: List[Dict[str, Any]] = []
    all_closed_prs: List[Dict[str, Any]] = []
    merged_contribs: Dict[str, Dict[str, Any]] = {}

    for repo in cfg["project"]["repos"]:
        for it in issues_by_repo.get(repo, []):
            task = issue_to_task(it, repo, cfg)
            if task is not None:
                tasks.append(task)
        for pr in prs_by_repo.get(repo, []):
            pr_copy = dict(pr)
            pr_copy.setdefault("base", {"repo": {"full_name": repo}})
            all_closed_prs.append(pr_copy)
        for c in contribs_by_repo.get(repo, []):
            login = c.get("login")
            if not login or c.get("type") == "Bot":
                continue
            if login not in merged_contribs:
                merged_contribs[login] = dict(c)
            else:
                merged_contribs[login]["contributions"] = (
                    merged_contribs[login].get("contributions", 0) + c.get("contributions", 0)
                )

    repo_order = {r: i for i, r in enumerate(cfg["project"]["repos"])}
    tasks.sort(key=lambda t: (repo_order.get(t["repo"], 999), t["number"]))

    raw_contribs = sorted(merged_contribs.values(), key=lambda c: -c.get("contributions", 0))
    contributors = merge_contributors(raw_contribs, all_closed_prs, tasks, primary_repo)

    tracks_summary = []
    for tr in cfg["tracks"]:
        subset = [t for t in tasks if t["track"] == tr["key"]]
        tracks_summary.append(
            {
                "key": tr["key"],
                "label": tr["label"],
                "description": tr["description"],
                "total": len(subset),
                "available": sum(1 for t in subset if t["status"] == "available"),
                "claimed": sum(1 for t in subset if t["status"] == "claimed"),
                "done": sum(1 for t in subset if t["status"] == "done"),
            }
        )

    return {
        "schema": 1,
        "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "project": cfg["project"],
        "governance": cfg["governance"],
        "agent": cfg["agent"],
        "metrics": {
            "totalTasks": len(tasks),
            "available": sum(1 for t in tasks if t["status"] == "available"),
            "claimed": sum(1 for t in tasks if t["status"] == "claimed"),
            "blocked": sum(1 for t in tasks if t["status"] == "blocked"),
            "done": sum(1 for t in tasks if t["status"] == "done"),
            "contributors": len(contributors),
        },
        "tracks": tracks_summary,
        "stages": compute_stages(cfg, tasks),
        "tasks": tasks,
        "contributors": contributors,
    }


def fetch_from_github(
    cfg: Dict[str, Any],
    token: Optional[str],
    *,
    cache_dir: Optional[str | Path] = None,
    client: Optional[GitHubClient] = None,
    max_pages: int = DEFAULT_MAX_PAGES,
) -> Dict[str, Any]:
    primary_repo = cfg["project"]["primaryRepo"]
    gh = client or GitHubClient(
        token="" if token is None else token,
        user_agent="taskdock-generator/0.2",
        cache_dir=cache_dir,
    )
    issues_by_repo: Dict[str, List[Dict[str, Any]]] = {}
    prs_by_repo: Dict[str, List[Dict[str, Any]]] = {}
    contribs_by_repo: Dict[str, List[Dict[str, Any]]] = {}

    for repo in cfg["project"]["repos"]:
        try:
            issues_by_repo[repo] = gh.get_paginated(
                gh.repo_path(repo, "/issues"),
                params={"state": "all", "per_page": 100},
                max_pages=max_pages,
            )
        except Exception as exc:
            if repo == primary_repo:
                raise
            print(f"WARN: skip {repo} issues: {exc}", file=sys.stderr)
            continue

        try:
            prs_by_repo[repo] = gh.get_paginated(
                gh.repo_path(repo, "/pulls"),
                params={"state": "closed", "per_page": 100},
                max_pages=max_pages,
            )
        except Exception as exc:
            print(f"WARN: skip {repo} pulls: {exc}", file=sys.stderr)
            prs_by_repo[repo] = []
        try:
            contribs_by_repo[repo] = gh.get_paginated(
                gh.repo_path(repo, "/contributors"),
                params={"per_page": 100},
                max_pages=max_pages,
            )
        except Exception as exc:
            print(f"WARN: skip {repo} contributors: {exc}", file=sys.stderr)
            contribs_by_repo[repo] = []

    return build_snapshot_from_raw(cfg, issues_by_repo, prs_by_repo, contribs_by_repo)


def main(argv: List[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Generate TaskDock community-data.json snapshot")
    parser.add_argument("--config", default="taskdock.yml", help="Path to taskdock.yml")
    parser.add_argument("--output", default="", help="Output JSON path (defaults to snapshot.outputPath in config)")
    parser.add_argument("--offline-fixture", default="", help="Optional offline JSON fixture path")
    parser.add_argument("--cache-dir", default="", help="Optional directory for GitHub API ETag cache")
    parser.add_argument(
        "--preserve-timestamp-if-unchanged",
        action="store_true",
        help="Compare canonical content hash against existing --output file and keep generatedAt when unchanged",
    )
    parser.add_argument(
        "--validate-schema",
        action="store_true",
        help="Validate generated snapshot against docs/schema/community-data.v1.schema.json",
    )
    parser.add_argument("--github-output", default="", help="Optional GITHUB_OUTPUT path to export sha256/changed/metrics")
    args = parser.parse_args(argv)

    cfg = load_config(args.config)
    output_arg = args.output or (cfg.get("snapshot") or {}).get("outputPath") or DEFAULT_OUTPUT

    if args.offline_fixture:
        fixture = json.loads(Path(args.offline_fixture).read_text(encoding="utf-8"))
        snapshot = build_snapshot_from_raw(
            cfg,
            fixture.get("issuesByRepo", {}),
            fixture.get("prsByRepo", {}),
            fixture.get("contribsByRepo", {}),
        )
    else:
        token = resolve_token()
        snapshot = fetch_from_github(cfg, token, cache_dir=args.cache_dir or None)

    if args.validate_schema:
        schema_errors = validate_snapshot(snapshot)
        if schema_errors:
            print("taskdock generate: schema validation FAILED:", file=sys.stderr)
            for err in schema_errors[:20]:
                print(f"  - {err}", file=sys.stderr)
            return 1

    out_path = Path(output_arg)
    new_hash = canonical_snapshot_hash(snapshot)
    changed = True

    if args.preserve_timestamp_if_unchanged and out_path.is_file():
        try:
            existing = json.loads(out_path.read_text(encoding="utf-8"))
            if isinstance(existing, dict) and canonical_snapshot_hash(existing) == new_hash:
                if existing.get("generatedAt"):
                    snapshot["generatedAt"] = existing["generatedAt"]
                changed = False
        except (OSError, ValueError):
            changed = True

    if changed or not out_path.is_file():
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(snapshot, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    m = snapshot["metrics"]
    if args.github_output:
        with open(args.github_output, "a", encoding="utf-8") as fp:
            fp.write(f"sha256={new_hash}\n")
            fp.write(f"changed={'true' if changed else 'false'}\n")
            fp.write(f"metrics_total={m['totalTasks']}\n")
            fp.write(f"metrics_available={m['available']}\n")

    status_tag = "unchanged" if not changed else "wrote"
    print(
        f"taskdock generate: {status_tag} {out_path} "
        f"(tasks={m['totalTasks']}, available={m['available']}, claimed={m['claimed']}, "
        f"contributors={m['contributors']}, sha256={new_hash[:12]})"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
