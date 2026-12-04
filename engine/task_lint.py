"""Agent-Ready Task Issue Linter for TaskDock (4-section protocol & default-branch Entry Files check)."""

from __future__ import annotations

import argparse
import base64
import difflib
import json
import os
import re
import sys
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Sequence, Set

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from engine.config import ConfigError, load_config_text
from engine.generate import missing_sections, parse_sections, parse_verify_cmd
from engine.github_client import GitHubAPIError, GitHubClient, resolve_token
from engine.pr_guard import extract_entry_specs, match_glob_path, normalize_rel_path, sanitize_md_inline

TASK_LINT_MARKER = "<!-- taskdock-task-lint -->"

_GOAL_PLACEHOLDERS = {
    "describe what should be implemented or fixed.",
    "describe why this task matters and what outcome is expected.",
    "简要描述复现现象、根因范围与预期修复效果。",
}

_VERIFY_PLACEHOLDERS = {
    "# test command",
    "# add local test/build command here",
    "# 在此填写本地测试/构建验证命令",
}


def _path_exists_in_tree(
    path: str,
    tree_files: Set[str],
    tree_dirs: Set[str],
) -> bool:
    norm = normalize_rel_path(path)
    if not norm:
        return False
    if norm.endswith("/"):
        trimmed = norm.rstrip("/")
        return trimmed in tree_dirs or any(f.startswith(norm) for f in tree_files)
    if "*" in norm or "?" in norm:
        return any(match_glob_path(f, norm) for f in tree_files)
    return norm in tree_files or norm in tree_dirs


def _suggest_similar_paths(missing_path: str, tree_files: Set[str], limit: int = 2) -> List[str]:
    norm = normalize_rel_path(missing_path)
    target_name = Path(norm).name
    same_name = sorted(f for f in tree_files if Path(f).name == target_name)
    if same_name:
        return same_name[:limit]
    return difflib.get_close_matches(norm, sorted(tree_files), n=limit, cutoff=0.6)


def evaluate_task_issue(
    *,
    issue: Dict[str, Any],
    cfg: Dict[str, Any],
    repo_files: Optional[Sequence[str]] = None,
    repo_dirs: Optional[Sequence[str]] = None,
    path_exists_fn: Optional[Callable[[str], bool]] = None,
) -> Dict[str, Any]:
    """Deterministically lint an issue for Agent-Ready 4-section completeness & valid Entry Files."""
    lint_cfg = cfg["governance"]["taskLint"]
    locale = cfg["project"].get("locale", "zh-CN")
    zh = locale == "zh-CN"

    if not lint_cfg.get("enabled", False) or lint_cfg.get("mode") == "off":
        return {"status": "skip", "reason": "disabled", "errors": [], "warnings": [], "comment": ""}

    if "pull_request" in issue or (issue.get("state") or "").lower() != "open":
        return {"status": "skip", "reason": "not_open_issue", "errors": [], "warnings": [], "comment": ""}

    labels = [lb.get("name", "") for lb in (issue.get("labels") or []) if lb.get("name")]
    label_set = {lb.lower() for lb in labels}
    raw_title = (issue.get("title") or "").strip()

    lint_labels = {lb.lower() for lb in (lint_cfg.get("lintLabels") or ["status: available"])}
    bug_labels = {lb.lower() for lb in cfg["governance"]["labels"].get("bug", ["bug"])}
    bug_triage_enabled = bool((cfg["governance"].get("bugTriage") or {}).get("enabled", False))

    has_lint_label = bool(label_set & lint_labels)
    has_task_prefix = raw_title.startswith(("[Task]", "[task]", "[任务]"))

    # Avoid fighting reusable-bug-triage.yml on untriaged raw bugs
    if (label_set & bug_labels) and bug_triage_enabled and not has_lint_label:
        return {"status": "skip", "reason": "untriaged_bug_deferred", "errors": [], "warnings": [], "comment": ""}

    if not has_lint_label and not has_task_prefix:
        return {"status": "skip", "reason": "not_a_task_issue", "errors": [], "warnings": [], "comment": ""}

    body = issue.get("body") or ""
    parsed = parse_sections(body)
    missing = missing_sections(body)

    errors: List[Dict[str, Any]] = []
    warnings: List[Dict[str, Any]] = []

    if missing:
        errors.append({"code": "missing_sections", "sections": missing})

    # Detect placeholder content still left in Goal / Verify
    goal_clean = re.sub(r"<!--.*?-->", "", parsed.get("goal", ""), flags=re.S).strip()
    if "goal" not in missing and goal_clean.lower() in _GOAL_PLACEHOLDERS:
        errors.append({"code": "placeholder_goal"})

    verify_cmd = parse_verify_cmd(parsed.get("verify", ""))
    if "verify" not in missing:
        non_comment_lines = [
            ln.strip() for ln in verify_cmd.splitlines() if ln.strip() and not ln.strip().startswith("#")
        ]
        if not non_comment_lines or verify_cmd.strip().lower() in _VERIFY_PLACEHOLDERS:
            errors.append({"code": "placeholder_verify"})

    # Entry Files path existence check
    entry_specs = extract_entry_specs(body)
    if "entries" not in missing and not entry_specs:
        errors.append({"code": "placeholder_entries"})

    check_paths = bool(lint_cfg.get("checkEntryPaths", True))
    tree_files = {normalize_rel_path(p) for p in (repo_files or []) if normalize_rel_path(p)}
    tree_dirs = {normalize_rel_path(p).rstrip("/") for p in (repo_dirs or []) if normalize_rel_path(p)}
    # Derive ancestor directories automatically from tree_files
    for fpath in list(tree_files):
        parts = fpath.split("/")
        for idx in range(1, len(parts)):
            tree_dirs.add("/".join(parts[:idx]))

    missing_paths: List[Dict[str, Any]] = []
    already_exists_new: List[str] = []

    if check_paths and entry_specs and (tree_files or path_exists_fn is not None):
        for spec in entry_specs:
            p = spec["path"]
            exists = (
                path_exists_fn(p)
                if path_exists_fn is not None
                else _path_exists_in_tree(p, tree_files, tree_dirs)
            )
            if spec["isNew"]:
                if exists:
                    already_exists_new.append(p)
                else:
                    parent = str(Path(p).parent).replace("\\", "/")
                    if parent not in ("", ".") and tree_dirs and parent not in tree_dirs:
                        # Check if at least top-level dir exists; warn only if completely unknown parent
                        top_dir = parent.split("/", 1)[0]
                        if top_dir not in tree_dirs:
                            warnings.append({"code": "new_entry_unknown_parent", "path": p, "parent": parent})
            elif not exists:
                suggestions = _suggest_similar_paths(p, tree_files) if tree_files else []
                missing_paths.append({"path": p, "suggestions": suggestions})

    if missing_paths:
        errors.append({"code": "missing_entry_paths", "paths": missing_paths})
    if already_exists_new:
        warnings.append({"code": "new_marker_already_exists", "paths": already_exists_new})

    # Good-first scope sanity advisory
    good_first_set = {lb.lower() for lb in cfg["governance"]["labels"].get("goodFirst", [])}
    max_gf = int(lint_cfg.get("maxGoodFirstEntries", 5))
    if (label_set & good_first_set) and len(entry_specs) > max_gf:
        warnings.append({"code": "good_first_too_broad", "count": len(entry_specs), "max": max_gf})

    status = "fail" if errors else ("warn" if warnings else "pass")
    mode = lint_cfg.get("mode", "warn")
    comment = render_task_lint_comment(
        status=status,
        mode=mode,
        zh=zh,
        errors=errors,
        warnings=warnings,
        allow_new_marker=lint_cfg.get("allowNewMarker", "(new)"),
    )
    return {
        "status": status,
        "mode": mode,
        "shouldFail": status == "fail" and mode == "enforce",
        "errors": errors,
        "warnings": warnings,
        "entrySpecs": entry_specs,
        "comment": comment,
    }


def render_task_lint_comment(
    *,
    status: str,
    mode: str,
    zh: bool,
    errors: Sequence[Dict[str, Any]],
    warnings: Sequence[Dict[str, Any]],
    allow_new_marker: str = "(new)",
) -> str:
    if status == "pass":
        return (
            f"{TASK_LINT_MARKER}\n"
            + (
                "✅ **TaskDock Task Lint 通过**：四段式任务规格完整且入口路径核验通过，可直接供贡献者与 AI Coding Agent 认领。"
                if zh
                else "✅ **TaskDock Task Lint Passed**: 4-section task spec is complete and all entry paths verified — ready for contributors and AI coding agents."
            )
        )

    icon = "⚠️" if mode != "enforce" or status == "warn" else "❌"
    header = (
        f"### {icon} TaskDock 任务规格体检（Agent-Ready Task Lint）"
        if zh
        else f"### {icon} TaskDock Agent-Ready Task Lint"
    )
    lines = [TASK_LINT_MARKER, header, ""]

    sec_names_zh = {
        "goal": "`### Goal / 背景与目标`",
        "entries": "`### Entry Files / 推荐入口文件`",
        "checklist": "`### Checklist / 验收标准`",
        "verify": "`### Verify Command / 本地验证命令`",
    }
    sec_names_en = {
        "goal": "`### Goal`",
        "entries": "`### Entry Files`",
        "checklist": "`### Checklist`",
        "verify": "`### Verify Command`",
    }

    for err in errors:
        code = err["code"]
        if code == "missing_sections":
            sec_list = ", ".join((sec_names_zh if zh else sec_names_en)[s] for s in err["sections"])
            lines.append(
                f"- ❌ 缺少或留空的四段式小节：{sec_list}"
                if zh
                else f"- ❌ Missing or empty 4-section heading(s): {sec_list}"
            )
        elif code == "placeholder_goal":
            lines.append(
                "- ❌ `Goal` 小节仍为模板默认占位文本，请补充具体背景与预期结果。"
                if zh
                else "- ❌ `Goal` section still contains template placeholder text."
            )
        elif code == "placeholder_entries":
            lines.append(
                "- ❌ `Entry Files` 仅包含占位符（如 `path/to/file`），请填写实际仓库路径。"
                if zh
                else "- ❌ `Entry Files` only contains placeholder paths (e.g. `path/to/file`)."
            )
        elif code == "placeholder_verify":
            lines.append(
                "- ❌ `Verify Command` 未填写可执行命令（仅注释或占位符）。"
                if zh
                else "- ❌ `Verify Command` has no runnable command (placeholder/comment only)."
            )
        elif code == "missing_entry_paths":
            for item in err["paths"]:
                p = sanitize_md_inline(item["path"])
                sug = item.get("suggestions") or []
                sug_text = (
                    f"（相近路径：{', '.join(f'`{sanitize_md_inline(s)}`' for s in sug)}）"
                    if (zh and sug)
                    else (f" (did you mean: {', '.join(f'`{sanitize_md_inline(s)}`' for s in sug)}?)" if sug else "")
                )
                lines.append(
                    f"- ❌ 默认分支未找到入口路径 `{p}`{sug_text}；若为待新建文件，请在行尾标注 `{allow_new_marker}`。"
                    if zh
                    else f"- ❌ Entry path `{p}` not found on default branch{sug_text}. Append `{allow_new_marker}` if this file will be newly created."
                )

    for warn in warnings:
        code = warn["code"]
        if code == "new_marker_already_exists":
            plist = ", ".join(f"`{sanitize_md_inline(p)}`" for p in warn["paths"])
            lines.append(
                f"- ⚠️ 标记了 `{allow_new_marker}` 的路径在默认分支已存在：{plist}"
                if zh
                else f"- ⚠️ Path(s) marked `{allow_new_marker}` already exist on default branch: {plist}"
            )
        elif code == "new_entry_unknown_parent":
            lines.append(
                f"- ⚠️ 新建路径 `{sanitize_md_inline(warn['path'])}` 的父目录 `{sanitize_md_inline(warn['parent'])}` 尚未存在，请确认路径拼写。"
                if zh
                else f"- ⚠️ Parent directory `{sanitize_md_inline(warn['parent'])}` for new path `{sanitize_md_inline(warn['path'])}` does not exist yet."
            )
        elif code == "good_first_too_broad":
            lines.append(
                f"- ⚠️ 当前标记为新手友好，但列出了 {warn['count']} 个入口路径（建议 ≤ {warn['max']} 个以控制改动面）。"
                if zh
                else f"- ⚠️ Marked as good-first-issue with {warn['count']} entry paths (recommended <= {warn['max']})."
            )

    lines.append("")
    lines.append(
        "_编辑 Issue 正文补全后，此评论将自动更新。_"
        if zh
        else "_Edit the issue body to fix these items; this comment updates automatically._"
    )
    return "\n".join(lines)


def _fetch_default_branch_tree(
    gh: GitHubClient, repo: str, default_branch: str
) -> tuple[List[str], List[str], bool]:
    try:
        data = gh.get(
            gh.repo_path(repo, f"/git/trees/{default_branch}"),
            params={"recursive": "1"},
            use_cache=False,
        )
    except GitHubAPIError:
        return ([], [], True)
    if not isinstance(data, dict):
        return ([], [], True)
    files: List[str] = []
    dirs: List[str] = []
    for node in data.get("tree") or []:
        path = node.get("path") or ""
        ntype = node.get("type") or ""
        if ntype == "blob":
            files.append(path)
        elif ntype == "tree":
            dirs.append(path)
    return (files, dirs, bool(data.get("truncated", False)))


def run_task_lint(
    *,
    event_payload: Dict[str, Any],
    repo: str,
    config_path: str,
    token: Optional[str],
    apply: bool,
    client: Optional[GitHubClient] = None,
) -> Dict[str, Any]:
    issue = event_payload.get("issue")
    if not isinstance(issue, dict):
        raise ValueError("Event payload does not contain 'issue'")

    gh = client or GitHubClient(token="" if token is None else token, user_agent="taskdock-task-lint/0.2")
    default_branch = ((event_payload.get("repository") or {}).get("default_branch") or "main").strip()

    try:
        raw_cfg = gh.get(
            gh.repo_path(repo, f"/contents/{config_path}"),
            params={"ref": default_branch},
            use_cache=False,
        )
        cfg_text = base64.b64decode(raw_cfg["content"]).decode("utf-8", errors="replace")
    except GitHubAPIError as exc:
        if exc.status == 404:
            return {"status": "skip", "reason": "config_not_found", "shouldFail": False}
        raise

    cfg = load_config_text(cfg_text, source=f"{repo}@{default_branch}:{config_path}")
    lint_cfg = cfg["governance"]["taskLint"]
    if not lint_cfg.get("enabled", False) or lint_cfg.get("mode") == "off":
        return {"status": "skip", "reason": "disabled", "shouldFail": False}

    files: List[str] = []
    dirs: List[str] = []
    truncated = False
    path_exists_fn: Optional[Callable[[str], bool]] = None

    if lint_cfg.get("checkEntryPaths", True):
        files, dirs, truncated = _fetch_default_branch_tree(gh, repo, default_branch)
        if truncated:
            def _api_exists(p: str) -> bool:
                clean_p = normalize_rel_path(p).rstrip("/")
                if "*" in clean_p or "?" in clean_p:
                    return True
                try:
                    gh.get(gh.repo_path(repo, f"/contents/{clean_p}"), params={"ref": default_branch}, use_cache=False)
                    return True
                except GitHubAPIError as exc:
                    if exc.status == 404:
                        return False
                    raise
            path_exists_fn = _api_exists

    result = evaluate_task_issue(
        issue=issue,
        cfg=cfg,
        repo_files=files,
        repo_dirs=dirs,
        path_exists_fn=path_exists_fn,
    )

    if apply and result["status"] != "skip":
        issue_num = int(issue["number"])
        comments = gh.get_paginated(
            gh.repo_path(repo, f"/issues/{issue_num}/comments"),
            params={"per_page": 100},
            use_cache=False,
        )
        existing = next((c for c in reversed(comments) if TASK_LINT_MARKER in (c.get("body") or "")), None)
        body = result.get("comment") or ""
        if existing:
            if (existing.get("body") or "").strip() != body.strip():
                gh.request("PATCH", gh.repo_path(repo, f"/issues/comments/{existing['id']}"), payload={"body": body})
        elif result["status"] in {"fail", "warn"} and body.strip():
            gh.request("POST", gh.repo_path(repo, f"/issues/{issue_num}/comments"), payload={"body": body})

    return result


def main(argv: List[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="TaskDock Agent-Ready Task Issue Linter")
    parser.add_argument("--event-path", default=os.environ.get("GITHUB_EVENT_PATH", ""), help="Path to GitHub event JSON")
    parser.add_argument("--repo", default=os.environ.get("GITHUB_REPOSITORY", ""), help="Repository owner/repo")
    parser.add_argument("--config", default="taskdock.yml", help="Config path on default branch")
    parser.add_argument("--apply", action="store_true", help="Upsert sticky lint comment on the issue")
    parser.add_argument("--json", action="store_true", help="Print structured lint result as JSON")
    args = parser.parse_args(argv)

    if not args.event_path or not Path(args.event_path).is_file():
        print("task_lint error: --event-path is required and must exist", file=sys.stderr)
        return 1
    if not args.repo:
        print("task_lint error: --repo or GITHUB_REPOSITORY is required", file=sys.stderr)
        return 1

    payload = json.loads(Path(args.event_path).read_text(encoding="utf-8"))
    token = resolve_token()
    try:
        result = run_task_lint(
            event_payload=payload,
            repo=args.repo,
            config_path=args.config,
            token=token,
            apply=args.apply,
        )
    except ConfigError as exc:
        print(f"task_lint config error: {exc}", file=sys.stderr)
        return 1

    if args.json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        print(
            f"taskdock task_lint: status={result.get('status')} "
            f"errors={len(result.get('errors') or [])} warnings={len(result.get('warnings') or [])}"
        )
    return 1 if result.get("shouldFail") else 0


if __name__ == "__main__":
    sys.exit(main())
