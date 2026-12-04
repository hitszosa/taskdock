"""Zero-checkout Anti-Slop PR Guard engine for TaskDock (pull_request_target pure-API gate).

Security invariants:
  1. Never checks out or executes code from the PR head branch.
  2. Reads taskdock.yml and optional VOUCHED.td strictly from base.ref via GitHub API.
  3. Treats PR title, body, filenames, and branch names as inert untrusted data.
"""

from __future__ import annotations

import argparse
import base64
import fnmatch
import json
import os
import re
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from engine.config import ConfigError, load_config_text
from engine.generate import parse_entries, parse_sections, parse_verify_cmd
from engine.github_client import GitHubAPIError, GitHubClient, resolve_token
from engine.vouch import VouchRegistry, parse_vouched_td

PR_GUARD_MARKER = "<!-- taskdock-pr-guard -->"

_CLOSING_ISSUE_RE = re.compile(
    r"\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s*:?\s+"
    r"(?:(?:https://github\.com/(?P<url_repo>[\w.-]+/[\w.-]+)/issues/)"
    r"|(?:(?P<short_repo>[\w.-]+/[\w.-]+)?#))(?P<number>\d+)\b",
    re.IGNORECASE,
)

_NON_CLOSING_ISSUE_RE = re.compile(
    r"\b(?:refs?|part\s+of|relates?\s+to|see)\s*:?\s+"
    r"(?:(?:https://github\.com/(?P<url_repo>[\w.-]+/[\w.-]+)/issues/)"
    r"|(?:(?P<short_repo>[\w.-]+/[\w.-]+)?#))(?P<number>\d+)\b",
    re.IGNORECASE,
)

_VERIFICATION_HEADING_RE = re.compile(
    r"^#{1,4}\s+.*(?:verification|local\s+verification|testing|test\s+plan|本地验证|本地实测|验证证据|自测).*$",
    re.IGNORECASE,
)

_TEMPLATE_PLACEHOLDERS = {
    "...",
    "tbd",
    "todo",
    "n/a",
    "na",
    "none",
    "pass / fail",
    "pass/fail",
    "通过 / 失败",
    "通过/失败",
    "ok",
}

_ENTRY_PLACEHOLDERS = {
    "path/to/file",
    "path/to/entry_file",
    "path/to/your/file",
    "...",
    "_no response_",
}

_NEW_MARKER_RE = re.compile(r"\s*(?:\(new\)|\[new\]|（新建）|\(新建\))", re.IGNORECASE)
_BACKTICK_TOKEN_RE = re.compile(r"`([^`]+)`")
_TEST_FILE_RE = re.compile(
    r"(?:^|/)(?:tests?|__tests__|spec|specs|testdata|fixtures)/"
    r"|/src/(?:test|androidtest)/"
    r"|(?:^|/)test_[^/]+\.py$"
    r"|_test\.(?:py|go|rs|ts|tsx|js|jsx)$"
    r"|\.(?:test|spec)\.(?:ts|tsx|js|jsx|mjs|cjs)$"
    r"|Test\.(?:kt|java)$",
    re.IGNORECASE,
)
_DOC_FILE_RE = re.compile(r"(?:^docs/|\.md$)", re.IGNORECASE)
_TYPE_FILE_RE = re.compile(r"(?:\.d\.ts$|/types\.ts$|^types\.ts$)", re.IGNORECASE)


def sanitize_md_inline(text: str) -> str:
    """Escape backticks and neutralize @mentions when echoing untrusted text in Markdown."""
    cleaned = str(text or "").replace("`", "'").replace("@", "@\u200b").replace("\r", " ").replace("\n", " ")
    return cleaned.strip()


def strip_html_comments(text: str) -> str:
    return re.sub(r"<!--[\s\S]*?-->", "", text or "")


def normalize_rel_path(path: str) -> str:
    norm = str(path or "").strip().replace("\\", "/")
    while norm.startswith("./"):
        norm = norm[2:]
    return norm.lstrip("/")


def match_glob_path(path: str, pattern: str) -> bool:
    """Match a POSIX relative file path against a glob pattern supporting '*' and '**'."""
    norm_path = normalize_rel_path(path)
    norm_pat = normalize_rel_path(pattern)
    if not norm_pat:
        return False
    if norm_pat.endswith("/"):
        return norm_path.startswith(norm_pat)
    if "**" not in norm_pat and "*" not in norm_pat and "?" not in norm_pat:
        if norm_path == norm_pat:
            return True
        # Also allow bare directory entry without trailing slash
        if "." not in Path(norm_pat).name and norm_path.startswith(norm_pat + "/"):
            return True
        return False

    # Translate glob to regex safely supporting '**/' matching zero or more path segments
    escaped = re.escape(norm_pat)
    regex = escaped.replace(r"\*\*/", "(?:.*/)?").replace(r"\*\*", ".*").replace(r"\*", "[^/]*").replace(r"\?", "[^/]")
    return re.fullmatch(regex, norm_path) is not None


def extract_entry_specs(issue_body: str) -> List[Dict[str, Any]]:
    """Extract normalized entry file patterns and '(new)' annotations from a 4-section issue body."""
    sections = parse_sections(issue_body or "")
    raw_lines = parse_entries(sections.get("entries", ""))
    specs: List[Dict[str, Any]] = []
    seen = set()

    for raw in raw_lines:
        is_new = bool(_NEW_MARKER_RE.search(raw))
        without_new = _NEW_MARKER_RE.sub("", raw).strip()

        candidates: List[str] = []
        backtick_hits = _BACKTICK_TOKEN_RE.findall(without_new)
        if backtick_hits:
            for hit in backtick_hits:
                tok = hit.strip()
                if tok and ("/" in tok or "." in tok) and " " not in tok:
                    candidates.append(tok)

        if not candidates:
            # Strip trailing parenthetical/prose explanations like "docs/a.md（说明）" or "app/more/ 或对应实现"
            head = re.split(r"\s*(?:[（(]|—|--|\s+或|\s+or\s+)", without_new, maxsplit=1)[0].strip()
            head = head.strip("`").strip()
            # Keep only leading path-like token if spaces remain
            if " " in head:
                first_tok = head.split()[0]
                if "/" in first_tok or "." in first_tok:
                    head = first_tok
            if head:
                candidates.append(head)

        for cand in candidates:
            norm = normalize_rel_path(cand)
            if not norm or norm.lower() in _ENTRY_PLACEHOLDERS:
                continue
            if norm not in seen:
                seen.add(norm)
                specs.append({"path": norm, "isNew": is_new, "raw": raw})

    return specs


def extract_linked_issues(
    pr_body: str,
    default_repo: str,
    *,
    allow_non_closing: bool = False,
) -> List[Dict[str, Any]]:
    """Extract deduplicated issue references from PR body (ignoring HTML comments)."""
    clean_body = strip_html_comments(pr_body or "")
    found: List[Dict[str, Any]] = []
    seen = set()

    def _collect(regex: re.Pattern[str], closing: bool) -> None:
        for match in regex.finditer(clean_body):
            repo = (match.group("url_repo") or match.group("short_repo") or default_repo).strip()
            num = int(match.group("number"))
            key = (repo.lower(), num)
            if key in seen:
                continue
            seen.add(key)
            found.append({"repo": repo, "number": num, "closing": closing})

    _collect(_CLOSING_ISSUE_RE, True)
    if allow_non_closing:
        _collect(_NON_CLOSING_ISSUE_RE, False)
    return found


def is_small_docs_pr(files: Sequence[Dict[str, Any]], docs_cfg: Dict[str, Any]) -> bool:
    """Return True only when ALL changed files are exempt docs and within file/line caps."""
    if not docs_cfg.get("enabled", True) or not files:
        return False
    max_files = int(docs_cfg.get("maxFiles", 3))
    max_lines = int(docs_cfg.get("maxLines", 60))
    patterns = docs_cfg.get("paths") or []
    if len(files) > max_files:
        return False
    total_lines = 0
    for item in files:
        fname = normalize_rel_path(item.get("filename") or "")
        if not fname or not any(match_glob_path(fname, pat) for pat in patterns):
            return False
        total_lines += int(item.get("additions") or 0) + int(item.get("deletions") or 0)
    return total_lines <= max_lines


def _is_companion_file(
    filename: str,
    entry_paths: Sequence[str],
    *,
    allow_tests: bool,
    allow_docs: bool,
) -> bool:
    norm = normalize_rel_path(filename)
    if allow_tests and _TEST_FILE_RE.search(norm):
        return True
    if _TYPE_FILE_RE.search(norm):
        file_top = norm.split("/", 1)[0]
        for entry in entry_paths:
            if entry.split("/", 1)[0] == file_top:
                return True
    if allow_docs and _DOC_FILE_RE.search(norm):
        return True
    return False


def evaluate_scope_drift(
    changed_files: Sequence[Dict[str, Any]],
    entry_specs: Sequence[Dict[str, Any]],
    scope_cfg: Dict[str, Any],
    *,
    is_good_first: bool = False,
) -> Dict[str, Any]:
    """Compare PR changed files against linked Issue Entry Files with anti-false-positive rules."""
    if not scope_cfg.get("enabled", True):
        return {"status": "skipped", "reason": "disabled", "highRisk": [], "drift": [], "inScope": [], "companion": []}

    entry_paths = [spec["path"] for spec in entry_specs]
    high_risk_pats = scope_cfg.get("highRiskPaths") or []
    allow_tests = bool(scope_cfg.get("allowCompanionTests", True))
    allow_docs = bool(scope_cfg.get("allowCompanionDocs", True))
    max_files = 8 if is_good_first else int(scope_cfg.get("maxChangedFiles", 30))
    drift_threshold = 2 if is_good_first else int(scope_cfg.get("driftWarnThreshold", 3))

    in_scope: List[str] = []
    companion: List[str] = []
    drift: List[str] = []
    high_risk: List[str] = []

    for f in changed_files:
        fname = normalize_rel_path(f.get("filename") or "")
        if not fname:
            continue
        direct_hit = any(match_glob_path(fname, ep) for ep in entry_paths)
        is_redline = any(match_glob_path(fname, hr) for hr in high_risk_pats)

        if is_redline and not direct_hit:
            high_risk.append(fname)
            continue

        if not entry_paths:
            # No explicit Entry Files declared: still flag high-risk redlines, skip ordinary drift
            continue

        if direct_hit:
            in_scope.append(fname)
        elif _is_companion_file(fname, entry_paths, allow_tests=allow_tests, allow_docs=allow_docs):
            companion.append(fname)
        else:
            drift.append(fname)

    too_many_files = len(changed_files) > max_files
    has_high_risk = len(high_risk) > 0
    has_drift = bool(entry_paths) and len(drift) >= drift_threshold

    if not entry_paths and not has_high_risk and not too_many_files:
        status = "skipped"
        reason = "no_entry_files"
    elif has_high_risk:
        status = "high_risk"
        reason = "high_risk_redline"
    elif too_many_files or has_drift:
        status = "drift"
        reason = "too_many_files" if too_many_files else "out_of_scope_files"
    else:
        status = "pass"
        reason = "ok"

    return {
        "status": status,
        "reason": reason,
        "totalFiles": len(changed_files),
        "maxFiles": max_files,
        "entryPaths": entry_paths,
        "inScope": in_scope,
        "companion": companion,
        "drift": drift,
        "highRisk": high_risk,
    }


def evaluate_verification_proof(
    pr_body: str,
    ver_cfg: Dict[str, Any],
    *,
    expected_verify_cmd: str = "",
) -> Dict[str, Any]:
    """Check whether PR body provides non-placeholder local verification proof."""
    if not ver_cfg.get("enabled", True):
        return {"status": "skipped", "reason": "disabled"}

    clean = strip_html_comments(pr_body or "")
    lines = clean.splitlines()
    ver_lines: List[str] = []
    in_section = False
    found_section = False

    for raw in lines:
        stripped = raw.strip()
        if re.match(r"^#{1,4}\s+", stripped):
            if _VERIFICATION_HEADING_RE.match(stripped):
                in_section = True
                found_section = True
                continue
            if in_section:
                break
        elif in_section:
            ver_lines.append(raw)

    section_text = "\n".join(ver_lines).strip() if found_section else clean.strip()

    # Strip boilerplate prompt labels from TaskDock & OH-MY-HITA PR templates
    filtered_lines: List[str] = []
    checked_boxes = 0
    unchecked_boxes = 0
    for raw in section_text.splitlines():
        s = raw.strip()
        if not s or s.startswith("```"):
            continue
        if re.match(r"^-\s*\[[xX]\]", s):
            checked_boxes += 1
        elif re.match(r"^-\s*\[\s\]", s):
            unchecked_boxes += 1
        if s.startswith("#") and ("例如" in s or "example" in s.lower() or "test command" in s.lower()):
            continue
        # Remove template field prefix like "- Command run:" or "- Observed results:"
        cleaned = re.sub(
            r"^[-*•]\s*(?:\[[ xX]\]\s*)?"
            r"(?:command(?:\(s\))?\s*(?:run|executed[^:]*)|observed\s+results?|result|privacy\s+check[^:]*|运行命令与结果|界面/功能实测说明或截图)\s*[:：]\s*",
            "",
            s,
            flags=re.IGNORECASE,
        ).strip()
        cleaned_no_ticks = cleaned.strip("`").strip()
        if not cleaned_no_ticks or cleaned_no_ticks.lower() in _TEMPLATE_PLACEHOLDERS:
            continue
        filtered_lines.append(cleaned)

    effective_text = "\n".join(filtered_lines).strip()
    min_len = int(ver_cfg.get("minEvidenceLength", 20))
    require_checked = bool(ver_cfg.get("requireCheckedBoxes", False))

    if not found_section and len(effective_text) < min_len:
        return {
            "status": "fail",
            "reason": "missing_verification_section",
            "effectiveLength": len(effective_text),
            "matchesIssueCmd": False,
        }
    if len(effective_text) < min_len:
        return {
            "status": "fail",
            "reason": "placeholder_or_too_short",
            "effectiveLength": len(effective_text),
            "matchesIssueCmd": False,
        }
    if require_checked and unchecked_boxes > 0 and checked_boxes == 0:
        return {
            "status": "fail",
            "reason": "unchecked_verification_boxes",
            "effectiveLength": len(effective_text),
            "matchesIssueCmd": False,
        }

    # Advisory check: did the contributor mention a key token from the Issue's Verify Command?
    matches_issue_cmd = True
    if expected_verify_cmd.strip():
        first_cmd = next(
            (ln.strip() for ln in expected_verify_cmd.splitlines() if ln.strip() and not ln.strip().startswith("#")),
            "",
        )
        tokens = [tok for tok in re.split(r"\s+", first_cmd) if len(tok) >= 4 and not tok.startswith("-")]
        if tokens:
            low_body = clean.lower()
            matches_issue_cmd = any(tok.lower() in low_body for tok in tokens[:4])

    return {
        "status": "pass",
        "reason": "ok",
        "effectiveLength": len(effective_text),
        "matchesIssueCmd": matches_issue_cmd,
    }


def _check_comment_claim_grace(
    comments: Sequence[Dict[str, Any]],
    author: str,
    claim_cmds: Sequence[str],
    unclaim_cmds: Sequence[str],
) -> bool:
    """Return True if author posted a claim command on the issue with no subsequent unclaim."""
    low_author = author.lower()
    claim_set = {c.lower() for c in claim_cmds}
    unclaim_set = {c.lower() for c in unclaim_cmds}
    claimed = False
    for comment in comments:
        user = (comment.get("user") or {}).get("login") or ""
        if user.lower() != low_author:
            continue
        body = (comment.get("body") or "").strip()
        first = (body.split()[0].lower() if body.split() else "")
        if first in claim_set:
            claimed = True
        elif first in unclaim_set:
            claimed = False
    return claimed


def evaluate_pr(
    *,
    pr: Dict[str, Any],
    repo: str,
    cfg: Dict[str, Any],
    changed_files: Sequence[Dict[str, Any]],
    linked_issues: Optional[Dict[Tuple[str, int], Dict[str, Any]]] = None,
    issue_comments: Optional[Dict[Tuple[str, int], List[Dict[str, Any]]]] = None,
    vouch_registry: Optional[VouchRegistry] = None,
    is_collaborator: bool = False,
) -> Dict[str, Any]:
    """Pure deterministic evaluation of Anti-Slop PR Guard rules."""
    guard_cfg = cfg["governance"]["prGuard"]
    locale = cfg["project"].get("locale", "zh-CN")
    zh = locale == "zh-CN"

    if not guard_cfg.get("enabled", False) or guard_cfg.get("mode") == "off":
        return {
            "verdict": "skip",
            "mode": guard_cfg.get("mode", "off"),
            "shouldFail": False,
            "shouldClose": False,
            "exempt": True,
            "exemptReason": "disabled",
            "checks": {},
            "comment": "",
        }

    mode = guard_cfg.get("mode", "warn")
    is_draft = bool(pr.get("draft", False))
    user = pr.get("user") or {}
    author = (user.get("login") or "").strip()
    user_type = user.get("type") or "User"
    assoc = (pr.get("author_association") or "NONE").upper()
    pr_labels = [lb.get("name", "") for lb in (pr.get("labels") or []) if lb.get("name")]
    pr_body = pr.get("body") or ""

    # 1. Vouch lookup (evaluated early so denounced actors cannot bypass via docs exemption)
    vouch_cfg = guard_cfg.get("vouch") or {}
    vouch_enabled = vouch_cfg.get("enabled", False)
    vouch_active = (vouch_enabled is True) or (vouch_enabled == "auto" and vouch_registry is not None)
    vouch_status = "disabled"
    vouch_reason = ""
    if vouch_active:
        reg = vouch_registry or VouchRegistry()
        vouch_status, vouch_reason = reg.check(author)

    # Maintainer / Bot / Explicit Label exemptions
    exempt_bots = {b.lower() for b in (guard_cfg.get("exemptBots") or [])}
    exempt_labels = {lb.lower() for lb in (guard_cfg.get("exemptLabels") or [])}
    is_maintainer = (
        bool(guard_cfg.get("exemptMaintainers", True))
        and (assoc in {"OWNER", "MEMBER", "COLLABORATOR"} or is_collaborator)
    )
    is_bot = user_type == "Bot" or author.lower() in exempt_bots
    has_exempt_label = any(lb.lower() in exempt_labels for lb in pr_labels)

    if is_maintainer or is_bot or has_exempt_label:
        reason = "maintainer" if is_maintainer else ("bot" if is_bot else "exempt_label")
        return {
            "verdict": "pass",
            "mode": mode,
            "shouldFail": False,
            "shouldClose": False,
            "exempt": True,
            "exemptReason": reason,
            "checks": {"vouch": {"status": vouch_status, "reason": vouch_reason}},
            "comment": "",
        }

    # Denounced user short-circuit
    if vouch_active and vouch_status == "denounced":
        denounced_policy = vouch_cfg.get("denouncedPolicy", "block")
        should_close = denounced_policy == "close" and not is_draft
        should_fail = denounced_policy in {"block", "close"} or mode == "enforce"
        comment = render_guard_comment(
            pr=pr,
            verdict="block",
            mode=mode,
            zh=zh,
            vouch_res={"status": "denounced", "reason": vouch_reason, "policy": denounced_policy},
            claim_res=None,
            scope_res=None,
            ver_res=None,
            is_draft=is_draft,
        )
        return {
            "verdict": "block",
            "mode": mode,
            "shouldFail": should_fail,
            "shouldClose": should_close,
            "exempt": False,
            "exemptReason": "",
            "checks": {"vouch": {"status": "denounced", "reason": vouch_reason, "policy": denounced_policy}},
            "comment": comment,
        }

    # Small docs PR exemption (checked against high-risk redlines too!)
    if is_small_docs_pr(changed_files, guard_cfg.get("smallDocsExempt") or {}):
        high_risk_pats = (guard_cfg.get("scope") or {}).get("highRiskPaths") or []
        touches_redline = any(
            any(match_glob_path(f.get("filename") or "", hr) for hr in high_risk_pats)
            for f in changed_files
        )
        if not touches_redline:
            return {
                "verdict": "pass",
                "mode": mode,
                "shouldFail": False,
                "shouldClose": False,
                "exempt": True,
                "exemptReason": "small_docs_pr",
                "checks": {"vouch": {"status": vouch_status, "reason": vouch_reason}},
                "comment": "",
            }

    # 2. Claim-before-PR check
    claim_cfg = guard_cfg.get("claim") or {}
    refs = extract_linked_issues(
        pr_body,
        repo,
        allow_non_closing=bool(claim_cfg.get("allowNonClosingRefs", False)),
    )
    issues_map = {(k[0].lower(), k[1]): v for k, v in (linked_issues or {}).items()}
    comments_map = {(k[0].lower(), k[1]): v for k, v in (issue_comments or {}).items()}
    blocked_label_set = {lb.lower() for lb in cfg["governance"]["labels"].get("blocked", [])}
    good_first_set = {lb.lower() for lb in cfg["governance"]["labels"].get("goodFirst", [])}

    primary_issue: Optional[Dict[str, Any]] = None
    primary_ref: Optional[Dict[str, Any]] = refs[0] if refs else None
    claim_res: Dict[str, Any] = {"status": "skipped", "reason": "disabled", "refs": refs}

    if claim_cfg.get("enabled", True):
        if not refs:
            if claim_cfg.get("requireLinkedIssue", True) and not (vouch_active and vouch_status == "vouched"):
                claim_res = {"status": "fail", "reason": "missing_linked_issue", "refs": []}
            else:
                claim_res = {"status": "warn" if claim_cfg.get("requireLinkedIssue", True) else "pass", "reason": "no_linked_issue", "refs": []}
        else:
            ref = refs[0]
            key = (ref["repo"].lower(), ref["number"])
            issue = issues_map.get(key)
            if issue is None:
                claim_res = {"status": "fail", "reason": "issue_not_found", "ref": ref, "refs": refs}
            elif "pull_request" in issue:
                claim_res = {"status": "fail", "reason": "linked_target_is_pr", "ref": ref, "refs": refs}
            elif (issue.get("state") or "").lower() != "open":
                claim_res = {"status": "fail", "reason": "linked_issue_closed", "ref": ref, "refs": refs}
            else:
                primary_issue = issue
                issue_labels = [lb.get("name", "") for lb in (issue.get("labels") or []) if lb.get("name")]
                assignees = [a.get("login", "") for a in (issue.get("assignees") or []) if a.get("login")]
                low_assignees = [a.lower() for a in assignees]

                if any(lb.lower() in blocked_label_set for lb in issue_labels):
                    claim_res = {"status": "fail", "reason": "linked_issue_blocked", "ref": ref, "refs": refs}
                elif author.lower() in low_assignees:
                    claim_res = {"status": "pass", "reason": "assigned_to_author", "ref": ref, "refs": refs}
                elif assignees:
                    # Claim Collision / Hijack — NEVER bypassed even for vouched users
                    claim_res = {
                        "status": "hijack",
                        "reason": "claimed_by_other",
                        "holders": assignees,
                        "ref": ref,
                        "refs": refs,
                    }
                else:
                    # Unassigned open issue: check comment grace or vouched fast-track
                    grace_ok = False
                    if claim_cfg.get("allowCommentGrace", True):
                        grace_ok = _check_comment_claim_grace(
                            comments_map.get(key, []),
                            author,
                            cfg["governance"]["claimCommands"],
                            cfg["governance"]["unclaimCommands"],
                        )
                    if grace_ok:
                        claim_res = {"status": "pass", "reason": "comment_claim_grace", "ref": ref, "refs": refs}
                    elif vouch_active and vouch_status == "vouched":
                        claim_res = {"status": "pass", "reason": "vouched_fast_track", "ref": ref, "refs": refs}
                    else:
                        claim_res = {"status": "fail", "reason": "not_claimed", "ref": ref, "refs": refs}
    elif primary_ref is not None:
        primary_issue = issues_map.get((primary_ref["repo"].lower(), primary_ref["number"]))

    # 3. Scope Drift check
    entry_specs: List[Dict[str, Any]] = []
    expected_verify_cmd = ""
    is_good_first = False
    if primary_issue is not None:
        issue_body = primary_issue.get("body") or ""
        entry_specs = extract_entry_specs(issue_body)
        expected_verify_cmd = parse_verify_cmd(parse_sections(issue_body).get("verify", ""))
        issue_labels = [lb.get("name", "") for lb in (primary_issue.get("labels") or []) if lb.get("name")]
        is_good_first = any(lb.lower() in good_first_set for lb in issue_labels)

    scope_res = evaluate_scope_drift(
        changed_files,
        entry_specs,
        guard_cfg.get("scope") or {},
        is_good_first=is_good_first,
    )

    # 4. Verification Proof check
    ver_res = evaluate_verification_proof(
        pr_body,
        guard_cfg.get("verification") or {},
        expected_verify_cmd=expected_verify_cmd,
    )

    # 5. Aggregate verdict & Vouch policy interaction
    vouch_res: Dict[str, Any] = {"status": vouch_status, "reason": vouch_reason}
    hard_issues = []
    soft_warnings = []

    if vouch_active and vouch_status == "unvouched":
        unvouched_policy = vouch_cfg.get("unvouchedPolicy", "require-claim")
        vouch_res["policy"] = unvouched_policy
        if unvouched_policy == "block":
            hard_issues.append("unvouched_blocked")
        elif unvouched_policy == "warn":
            soft_warnings.append("unvouched_contributor")

    if claim_res["status"] in {"fail", "hijack"}:
        hard_issues.append(f"claim:{claim_res['reason']}")
    elif claim_res["status"] == "warn":
        soft_warnings.append(f"claim:{claim_res['reason']}")

    if scope_res["status"] == "high_risk":
        hard_issues.append("scope:high_risk_redline")
    elif scope_res["status"] == "drift":
        soft_warnings.append(f"scope:{scope_res['reason']}")

    if ver_res["status"] == "fail":
        hard_issues.append(f"verification:{ver_res['reason']}")
    elif ver_res["status"] == "pass" and not ver_res.get("matchesIssueCmd", True):
        soft_warnings.append("verification:verify_cmd_not_referenced")

    if hard_issues:
        verdict = "block" if mode == "enforce" else "warn"
    elif soft_warnings:
        verdict = "warn"
    else:
        verdict = "pass"

    # Draft PRs never fail-close automatically
    should_fail = (verdict == "block") and not is_draft
    should_close = (
        should_fail
        and bool(guard_cfg.get("autoClose", False))
        and ("unvouched_blocked" in hard_issues or claim_res["status"] in {"fail", "hijack"})
    )

    comment = render_guard_comment(
        pr=pr,
        verdict=verdict,
        mode=mode,
        zh=zh,
        vouch_res=vouch_res,
        claim_res=claim_res,
        scope_res=scope_res,
        ver_res=ver_res,
        is_draft=is_draft,
    )

    return {
        "verdict": verdict,
        "mode": mode,
        "shouldFail": should_fail,
        "shouldClose": should_close,
        "exempt": False,
        "exemptReason": "",
        "hardIssues": hard_issues,
        "softWarnings": soft_warnings,
        "checks": {
            "vouch": vouch_res,
            "claim": claim_res,
            "scope": scope_res,
            "verification": ver_res,
        },
        "comment": comment,
    }


def render_guard_comment(
    *,
    pr: Dict[str, Any],
    verdict: str,
    mode: str,
    zh: bool,
    vouch_res: Optional[Dict[str, Any]],
    claim_res: Optional[Dict[str, Any]],
    scope_res: Optional[Dict[str, Any]],
    ver_res: Optional[Dict[str, Any]],
    is_draft: bool,
) -> str:
    """Render a concise, bilingual sticky Markdown report for the PR."""
    icon = "✅" if verdict == "pass" else ("🛑" if verdict == "block" else "⚠️")
    title = (
        f"### {icon} TaskDock Anti-Slop Guard ({mode})"
        if not zh
        else f"### {icon} TaskDock 反垃圾 PR 守卫报告（`{mode}` 模式）"
    )
    lines = [PR_GUARD_MARKER, title, ""]
    if is_draft:
        lines.append(
            "> 📝 Draft PR detected — running in advisory mode."
            if not zh
            else "> 📝 当前为 Draft PR，仅提供预览提醒，不会阻断或自动关闭。"
        )
        lines.append("")

    if vouch_res and vouch_res.get("status") == "denounced":
        reason_text = f" ({sanitize_md_inline(vouch_res['reason'])})" if vouch_res.get("reason") else ""
        lines.append(
            f"- **Vouch Trust**: ❌ Contributor is listed as denounced in `VOUCHED.td`{reason_text}."
            if not zh
            else f"- **信任名单（VOUCHED.td）**：❌ 当前账号已被列入拒绝名单{reason_text}。"
        )
        return "\n".join(lines)

    # Claim row
    if claim_res and claim_res.get("status") != "skipped":
        st = claim_res["status"]
        rsn = claim_res.get("reason", "")
        if st == "pass":
            lines.append(
                f"- **Claim-before-PR**: ✅ Passed (`{rsn}`)"
                if not zh
                else f"- **认领门禁（Claim-before-PR）**：✅ 通过（`{rsn}`）"
            )
        elif st == "hijack":
            holders = ", ".join(f"`{sanitize_md_inline(h)}`" for h in claim_res.get("holders", []))
            ref_num = (claim_res.get("ref") or {}).get("number")
            lines.append(
                f"- **Claim-before-PR**: ❌ Issue #{ref_num} is currently claimed by {holders}. Please avoid duplicate work."
                if not zh
                else f"- **认领门禁（Claim-before-PR）**：❌ 关联任务 #{ref_num} 当前正由 {holders} 认领开发中，请避免撞车重复提交。"
            )
        else:
            ref_num = (claim_res.get("ref") or {}).get("number")
            hint = (
                f"Include `Closes #<issue>` and comment `/claim` on the issue first."
                if not ref_num
                else f"Comment `/claim` on #{ref_num} before submitting (reason: `{rsn}`)."
            )
            hint_zh = (
                f"请在 PR 正文写明 `Closes #<任务号>` 并先在任务下评论 `/claim` 或 `/认领`。"
                if not ref_num
                else f"请先在任务 #{ref_num} 下评论 `/claim` 或 `/认领`（原因：`{rsn}`）。"
            )
            lines.append(
                f"- **Claim-before-PR**: ❌ {hint}"
                if not zh
                else f"- **认领门禁（Claim-before-PR）**：❌ {hint_zh}"
            )

    # Scope Drift row
    if scope_res and scope_res.get("status") != "skipped":
        st = scope_res["status"]
        if st == "pass":
            lines.append(
                f"- **Scope Drift**: ✅ In scope ({scope_res['totalFiles']} file(s) changed)"
                if not zh
                else f"- **改动边界（Scope Drift）**：✅ 符合任务入口范围（共改动 {scope_res['totalFiles']} 个文件）"
            )
        elif st == "high_risk":
            hr_list = ", ".join(f"`{sanitize_md_inline(p)}`" for p in scope_res.get("highRisk", [])[:8])
            lines.append(
                f"- **Scope Drift**: 🚨 **[HIGH RISK]** Touches sensitive path(s) not listed in Issue Entry Files: {hr_list}"
                if not zh
                else f"- **改动边界（Scope Drift）**：🚨 **【高危红线越界】** 修改了未在任务入口声明的敏感文件：{hr_list}"
            )
        else:
            drift_list = ", ".join(f"`{sanitize_md_inline(p)}`" for p in scope_res.get("drift", [])[:8])
            lines.append(
                f"- **Scope Drift**: ⚠️ {len(scope_res.get('drift', []))} out-of-scope file(s) ({scope_res['totalFiles']} total): {drift_list}"
                if not zh
                else f"- **改动边界（Scope Drift）**：⚠️ 检测到 {len(scope_res.get('drift', []))} 个超出入口声明的文件（共 {scope_res['totalFiles']} 个）：{drift_list}"
            )

    # Verification Proof row
    if ver_res and ver_res.get("status") != "skipped":
        if ver_res["status"] == "pass":
            note = ""
            if not ver_res.get("matchesIssueCmd", True):
                note = (
                    " (tip: include output from the issue's Verify Command)"
                    if not zh
                    else "（提示：建议补充任务中指定的验证命令输出）"
                )
            lines.append(
                f"- **Verification Proof**: ✅ Provided{note}"
                if not zh
                else f"- **本地验证证据**：✅ 已填写{note}"
            )
        else:
            lines.append(
                f"- **Verification Proof**: ❌ Missing or placeholder-only verification section (`{ver_res.get('reason')}`). Please paste the actual command and observed output."
                if not zh
                else f"- **本地验证证据**：❌ 验证段落缺失或仍为默认占位符（`{ver_res.get('reason')}`），请补充实际运行的验证命令与结果输出。"
            )

    # Vouch status row (when active)
    if vouch_res and vouch_res.get("status") not in (None, "disabled"):
        vst = vouch_res["status"]
        if vst == "vouched":
            lines.append("- **Vouch (`VOUCHED.td`)**: ✅ Vouched contributor" if not zh else "- **信任名单（`VOUCHED.td`）**：✅ 已背书可信贡献者")
        elif vst == "unvouched":
            pol = vouch_res.get("policy", "require-claim")
            icon_v = "❌" if pol == "block" else "ℹ️"
            lines.append(
                f"- **Vouch (`VOUCHED.td`)**: {icon_v} Unvouched contributor (policy: `{pol}`)"
                if not zh
                else f"- **信任名单（`VOUCHED.td`）**：{icon_v} 未在 `VOUCHED.td` 列表中（当前策略：`{pol}`）"
            )

    return "\n".join(lines)


def _fetch_base_file_text(gh: GitHubClient, repo: str, path: str, base_ref: str) -> Optional[str]:
    try:
        data = gh.get(gh.repo_path(repo, f"/contents/{path}"), params={"ref": base_ref}, use_cache=False)
    except GitHubAPIError as exc:
        if exc.status == 404:
            return None
        raise
    if not isinstance(data, dict) or not data.get("content"):
        return None
    return base64.b64decode(data["content"]).decode("utf-8", errors="replace")


def _upsert_sticky_comment(
    gh: GitHubClient,
    repo: str,
    pr_number: int,
    marker: str,
    body: str,
    *,
    only_update_existing: bool = False,
) -> None:
    comments = gh.get_paginated(
        gh.repo_path(repo, f"/issues/{pr_number}/comments"),
        params={"per_page": 100},
        use_cache=False,
    )
    existing = next((c for c in reversed(comments) if marker in (c.get("body") or "")), None)
    if existing:
        if (existing.get("body") or "").strip() != body.strip():
            gh.request("PATCH", gh.repo_path(repo, f"/issues/comments/{existing['id']}"), payload={"body": body})
    elif not only_update_existing and body.strip():
        gh.request("POST", gh.repo_path(repo, f"/issues/{pr_number}/comments"), payload={"body": body})


def run_pr_guard(
    *,
    event_payload: Dict[str, Any],
    repo: str,
    config_path: str,
    token: Optional[str],
    apply: bool,
    client: Optional[GitHubClient] = None,
) -> Dict[str, Any]:
    """Execute PR Guard purely via GitHub REST API against base.ref configuration."""
    pr = event_payload.get("pull_request")
    if not isinstance(pr, dict):
        raise ValueError("Event payload does not contain 'pull_request'")

    gh = client or GitHubClient(token="" if token is None else token, user_agent="taskdock-pr-guard/0.2")
    pr_number = int(pr["number"])
    base_ref = ((pr.get("base") or {}).get("ref") or "main").strip()

    cfg_text = _fetch_base_file_text(gh, repo, config_path, base_ref)
    if not cfg_text:
        return {"verdict": "skip", "shouldFail": False, "shouldClose": False, "reason": "config_not_found"}

    cfg = load_config_text(cfg_text, source=f"{repo}@{base_ref}:{config_path}")
    guard_cfg = cfg["governance"]["prGuard"]
    if not guard_cfg.get("enabled", False) or guard_cfg.get("mode") == "off":
        return {"verdict": "skip", "shouldFail": False, "shouldClose": False, "reason": "disabled"}

    # Check collaborator permission fallback if author_association is NONE/FIRST_TIMER/CONTRIBUTOR
    author = ((pr.get("user") or {}).get("login") or "").strip()
    is_collab = False
    if author and (pr.get("author_association") or "").upper() not in {"OWNER", "MEMBER", "COLLABORATOR"}:
        try:
            perm = gh.get(gh.repo_path(repo, f"/collaborators/{author}/permission"), use_cache=False)
            is_collab = (perm or {}).get("permission") in {"admin", "maintain", "write"}
        except GitHubAPIError:
            is_collab = False

    # Load optional VOUCHED.td strictly from base_ref
    vouch_registry: Optional[VouchRegistry] = None
    vouch_cfg = guard_cfg.get("vouch") or {}
    if vouch_cfg.get("enabled") in (True, "auto"):
        vouch_file = vouch_cfg.get("file") or ".github/VOUCHED.td"
        vouch_text = _fetch_base_file_text(gh, repo, vouch_file, base_ref)
        if vouch_text is None and vouch_file != "VOUCHED.td":
            vouch_text = _fetch_base_file_text(gh, repo, "VOUCHED.td", base_ref)
        if vouch_text is not None:
            vouch_registry = parse_vouched_td(vouch_text)

    changed_files = gh.get_paginated(
        gh.repo_path(repo, f"/pulls/{pr_number}/files"),
        params={"per_page": 100},
        use_cache=False,
    )

    refs = extract_linked_issues(
        pr.get("body") or "",
        repo,
        allow_non_closing=bool((guard_cfg.get("claim") or {}).get("allowNonClosingRefs", False)),
    )
    linked_issues: Dict[Tuple[str, int], Dict[str, Any]] = {}
    issue_comments: Dict[Tuple[str, int], List[Dict[str, Any]]] = {}

    for ref in refs[:3]:
        ref_repo = ref["repo"]
        ref_num = ref["number"]
        try:
            issue_obj = gh.get(gh.repo_path(ref_repo, f"/issues/{ref_num}"), use_cache=False)
            if isinstance(issue_obj, dict):
                linked_issues[(ref_repo.lower(), ref_num)] = issue_obj
                if not (issue_obj.get("assignees") or []) and (guard_cfg.get("claim") or {}).get("allowCommentGrace", True):
                    issue_comments[(ref_repo.lower(), ref_num)] = gh.get_paginated(
                        gh.repo_path(ref_repo, f"/issues/{ref_num}/comments"),
                        params={"per_page": 100},
                        use_cache=False,
                    )
        except GitHubAPIError as exc:
            if exc.status != 404:
                raise

    result = evaluate_pr(
        pr=pr,
        repo=repo,
        cfg=cfg,
        changed_files=changed_files,
        linked_issues=linked_issues,
        issue_comments=issue_comments,
        vouch_registry=vouch_registry,
        is_collaborator=is_collab,
    )

    if apply and not result.get("exempt"):
        comment_body = result.get("comment") or ""
        only_update = result["verdict"] == "pass"
        _upsert_sticky_comment(gh, repo, pr_number, PR_GUARD_MARKER, comment_body, only_update_existing=only_update)
        if result.get("shouldClose"):
            gh.request("PATCH", gh.repo_path(repo, f"/pulls/{pr_number}"), payload={"state": "closed"})

    return result


def main(argv: List[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="TaskDock Zero-Checkout Anti-Slop PR Guard")
    parser.add_argument("--event-path", default=os.environ.get("GITHUB_EVENT_PATH", ""), help="Path to GitHub event JSON")
    parser.add_argument("--repo", default=os.environ.get("GITHUB_REPOSITORY", ""), help="Repository owner/repo")
    parser.add_argument("--config", default="taskdock.yml", help="Config path on base branch")
    parser.add_argument("--apply", action="store_true", help="Post/update sticky comment (and close PR if configured)")
    parser.add_argument("--json", action="store_true", help="Print structured evaluation result as JSON")
    args = parser.parse_args(argv)

    if not args.event_path or not Path(args.event_path).is_file():
        print("pr_guard error: --event-path is required and must exist", file=sys.stderr)
        return 1
    if not args.repo:
        print("pr_guard error: --repo or GITHUB_REPOSITORY is required", file=sys.stderr)
        return 1

    payload = json.loads(Path(args.event_path).read_text(encoding="utf-8"))
    token = resolve_token()
    try:
        result = run_pr_guard(
            event_payload=payload,
            repo=args.repo,
            config_path=args.config,
            token=token,
            apply=args.apply,
        )
    except ConfigError as exc:
        print(f"pr_guard config error: {exc}", file=sys.stderr)
        return 1

    if args.json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        print(
            f"taskdock pr_guard: verdict={result.get('verdict')} "
            f"mode={result.get('mode')} shouldFail={result.get('shouldFail')} "
            f"exempt={result.get('exempt', False)}"
        )
    return 1 if result.get("shouldFail") else 0


if __name__ == "__main__":
    sys.exit(main())
