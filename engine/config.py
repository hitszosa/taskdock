"""Load, normalize, and validate taskdock.yml configuration (schema v1)."""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
from pathlib import Path
from typing import Any, Dict, List

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from engine.yaml_lite import YamlParseError, loads


class ConfigError(ValueError):
    """Raised when taskdock.yml fails schema validation."""


DEFAULT_LABELS = {
    "available": ["status: available", "状态: 可认领", "help wanted", "good first issue"],
    "claimed": ["status: claimed", "状态: 开发中"],
    "blocked": ["status: blocked", "status: discussing", "状态: 阻塞", "状态: 待讨论"],
    "goodFirst": ["good first issue", "难度: 新手友好"],
    "advanced": ["difficulty: advanced", "难度: 进阶"],
    "bug": ["bug"],
    "ignore": ["duplicate", "invalid", "wontfix"],
}

DEFAULT_CLAIM_COMMANDS = ["/claim", "/认领", "/领"]
DEFAULT_UNCLAIM_COMMANDS = ["/unclaim", "/取消认领", "/释放", "/放弃"]
DEFAULT_BUG_TRIAGE_COMMANDS = ["/triage", "/转任务"]

DEFAULT_EXEMPT_LABELS = ["guard: exempt", "bypass-guard"]
DEFAULT_EXEMPT_BOTS = ["dependabot[bot]", "renovate[bot]", "github-actions[bot]"]
DEFAULT_SMALL_DOCS_PATHS = ["*.md", "docs/**", "LICENSE", ".github/ISSUE_TEMPLATE/**"]
DEFAULT_HIGH_RISK_PATHS = [
    ".github/workflows/**",
    "package-lock.json",
    "pnpm-lock.yaml",
    "yarn.lock",
    "poetry.lock",
    "Cargo.lock",
    "gradle/libs.versions.toml",
    "taskdock.yml",
    "VOUCHED.td",
    ".github/VOUCHED.td",
    "CODEOWNERS",
    "AGENTS.md",
    "engine/pii_guard.py",
    "scripts/verify_no_pii.py",
]

VALID_MODES = ("full", "headless")
VALID_GUARD_MODES = ("off", "warn", "enforce")
VALID_UNVOUCHED_POLICIES = ("warn", "require-claim", "block")
VALID_DENOUNCED_POLICIES = ("warn", "block", "close")


def _as_str_list(val: Any, default: List[str]) -> List[str]:
    if val is None:
        return list(default)
    if isinstance(val, str):
        return [val.strip()] if val.strip() else list(default)
    if isinstance(val, list):
        return [str(x).strip() for x in val if str(x).strip()]
    return list(default)


def _as_bool(val: Any, default: bool, field_name: str) -> bool:
    if val is None:
        return default
    if isinstance(val, bool):
        return val
    if isinstance(val, str):
        low = val.strip().lower()
        if low in ("true", "yes", "1"):
            return True
        if low in ("false", "no", "0"):
            return False
    raise ConfigError(f"{field_name!r} must be a boolean, got {val!r}")


def _as_non_neg_int(val: Any, default: int, field_name: str, *, minimum: int = 0) -> int:
    if val is None:
        return default
    if isinstance(val, bool):
        raise ConfigError(f"{field_name!r} must be an integer >= {minimum}, got {val!r}")
    try:
        num = int(val)
    except (TypeError, ValueError) as exc:
        raise ConfigError(f"{field_name!r} must be an integer >= {minimum}, got {val!r}") from exc
    if num < minimum:
        raise ConfigError(f"{field_name!r} must be >= {minimum}, got {num}")
    return num


def _as_mapping(val: Any, field_name: str) -> Dict[str, Any]:
    if val is None:
        return {}
    if isinstance(val, dict):
        return val
    raise ConfigError(f"{field_name!r} must be a mapping")


def _parse_pr_guard(raw_guard: Any) -> Dict[str, Any]:
    guard = _as_mapping(raw_guard, "governance.prGuard")
    enabled = _as_bool(guard.get("enabled"), False, "governance.prGuard.enabled")
    mode = str(guard.get("mode") or "warn").strip().lower()
    if mode not in VALID_GUARD_MODES:
        raise ConfigError(
            f"Unsupported governance.prGuard.mode: {mode!r} (use 'off', 'warn', or 'enforce')"
        )
    auto_close = _as_bool(guard.get("autoClose"), False, "governance.prGuard.autoClose")
    exempt_maintainers = _as_bool(
        guard.get("exemptMaintainers"), True, "governance.prGuard.exemptMaintainers"
    )
    exempt_labels = _as_str_list(guard.get("exemptLabels"), DEFAULT_EXEMPT_LABELS)
    exempt_bots = _as_str_list(guard.get("exemptBots"), DEFAULT_EXEMPT_BOTS)

    docs_raw = _as_mapping(guard.get("smallDocsExempt"), "governance.prGuard.smallDocsExempt")
    small_docs = {
        "enabled": _as_bool(
            docs_raw.get("enabled"), True, "governance.prGuard.smallDocsExempt.enabled"
        ),
        "paths": _as_str_list(docs_raw.get("paths"), DEFAULT_SMALL_DOCS_PATHS),
        "maxFiles": _as_non_neg_int(
            docs_raw.get("maxFiles"), 3, "governance.prGuard.smallDocsExempt.maxFiles", minimum=0
        ),
        "maxLines": _as_non_neg_int(
            docs_raw.get("maxLines"), 60, "governance.prGuard.smallDocsExempt.maxLines", minimum=0
        ),
    }

    claim_raw = _as_mapping(guard.get("claim"), "governance.prGuard.claim")
    claim_cfg = {
        "enabled": _as_bool(claim_raw.get("enabled"), True, "governance.prGuard.claim.enabled"),
        "requireLinkedIssue": _as_bool(
            claim_raw.get("requireLinkedIssue"),
            True,
            "governance.prGuard.claim.requireLinkedIssue",
        ),
        "allowNonClosingRefs": _as_bool(
            claim_raw.get("allowNonClosingRefs"),
            False,
            "governance.prGuard.claim.allowNonClosingRefs",
        ),
        "allowCommentGrace": _as_bool(
            claim_raw.get("allowCommentGrace"),
            True,
            "governance.prGuard.claim.allowCommentGrace",
        ),
    }

    scope_raw = _as_mapping(guard.get("scope"), "governance.prGuard.scope")
    scope_cfg = {
        "enabled": _as_bool(scope_raw.get("enabled"), True, "governance.prGuard.scope.enabled"),
        "allowCompanionTests": _as_bool(
            scope_raw.get("allowCompanionTests"),
            True,
            "governance.prGuard.scope.allowCompanionTests",
        ),
        "allowCompanionDocs": _as_bool(
            scope_raw.get("allowCompanionDocs"),
            True,
            "governance.prGuard.scope.allowCompanionDocs",
        ),
        "maxChangedFiles": _as_non_neg_int(
            scope_raw.get("maxChangedFiles"),
            30,
            "governance.prGuard.scope.maxChangedFiles",
            minimum=1,
        ),
        "driftWarnThreshold": _as_non_neg_int(
            scope_raw.get("driftWarnThreshold"),
            3,
            "governance.prGuard.scope.driftWarnThreshold",
            minimum=1,
        ),
        "highRiskPaths": _as_str_list(scope_raw.get("highRiskPaths"), DEFAULT_HIGH_RISK_PATHS),
    }

    ver_raw = _as_mapping(guard.get("verification"), "governance.prGuard.verification")
    ver_cfg = {
        "enabled": _as_bool(
            ver_raw.get("enabled"), True, "governance.prGuard.verification.enabled"
        ),
        "minEvidenceLength": _as_non_neg_int(
            ver_raw.get("minEvidenceLength"),
            20,
            "governance.prGuard.verification.minEvidenceLength",
            minimum=0,
        ),
        "requireCheckedBoxes": _as_bool(
            ver_raw.get("requireCheckedBoxes"),
            False,
            "governance.prGuard.verification.requireCheckedBoxes",
        ),
    }

    vouch_raw = _as_mapping(guard.get("vouch"), "governance.prGuard.vouch")
    vouch_enabled_raw = vouch_raw.get("enabled")
    if isinstance(vouch_enabled_raw, str) and vouch_enabled_raw.strip().lower() == "auto":
        vouch_enabled: Any = "auto"
    else:
        vouch_enabled = _as_bool(vouch_enabled_raw, False, "governance.prGuard.vouch.enabled")

    unvouched_policy = str(vouch_raw.get("unvouchedPolicy") or "require-claim").strip().lower()
    if unvouched_policy not in VALID_UNVOUCHED_POLICIES:
        raise ConfigError(
            f"Unsupported governance.prGuard.vouch.unvouchedPolicy: {unvouched_policy!r} "
            f"(use 'warn', 'require-claim', or 'block')"
        )
    denounced_policy = str(vouch_raw.get("denouncedPolicy") or "block").strip().lower()
    if denounced_policy not in VALID_DENOUNCED_POLICIES:
        raise ConfigError(
            f"Unsupported governance.prGuard.vouch.denouncedPolicy: {denounced_policy!r} "
            f"(use 'warn', 'block', or 'close')"
        )
    vouch_cfg = {
        "enabled": vouch_enabled,
        "file": str(vouch_raw.get("file") or ".github/VOUCHED.td").strip(),
        "unvouchedPolicy": unvouched_policy,
        "denouncedPolicy": denounced_policy,
    }

    return {
        "enabled": enabled,
        "mode": mode,
        "autoClose": auto_close,
        "exemptMaintainers": exempt_maintainers,
        "exemptLabels": exempt_labels,
        "exemptBots": exempt_bots,
        "smallDocsExempt": small_docs,
        "claim": claim_cfg,
        "scope": scope_cfg,
        "verification": ver_cfg,
        "vouch": vouch_cfg,
    }


def _parse_task_lint(raw_lint: Any, labels: Dict[str, List[str]]) -> Dict[str, Any]:
    lint = _as_mapping(raw_lint, "governance.taskLint")
    enabled = _as_bool(lint.get("enabled"), False, "governance.taskLint.enabled")
    mode = str(lint.get("mode") or "warn").strip().lower()
    if mode not in VALID_GUARD_MODES:
        raise ConfigError(
            f"Unsupported governance.taskLint.mode: {mode!r} (use 'off', 'warn', or 'enforce')"
        )
    default_lint_labels = [
        lb
        for lb in labels.get("available", ["status: available"])
        if lb.lower() not in {"help wanted", "good first issue"}
    ] or ["status: available"]
    lint_labels = _as_str_list(lint.get("lintLabels"), default_lint_labels)
    check_paths = _as_bool(
        lint.get("checkEntryPaths"), True, "governance.taskLint.checkEntryPaths"
    )
    allow_new_marker = str(lint.get("allowNewMarker") or "(new)").strip() or "(new)"
    max_good_first = _as_non_neg_int(
        lint.get("maxGoodFirstEntries"),
        5,
        "governance.taskLint.maxGoodFirstEntries",
        minimum=1,
    )
    return {
        "enabled": enabled,
        "mode": mode,
        "lintLabels": lint_labels,
        "checkEntryPaths": check_paths,
        "allowNewMarker": allow_new_marker,
        "maxGoodFirstEntries": max_good_first,
    }


def load_config_text(text: str, source: str = "<memory>") -> Dict[str, Any]:
    """Parse, normalize defaults, and validate YAML text of taskdock.yml."""
    try:
        raw = loads(text)
    except YamlParseError as exc:
        raise ConfigError(f"Invalid YAML in {source}: {exc}") from exc

    if not isinstance(raw, dict):
        raise ConfigError("Root of taskdock.yml must be a mapping")

    schema = raw.get("schema", 1)
    if schema != 1:
        raise ConfigError(f"Unsupported schema version: {schema!r} (expected 1)")

    mode = str(raw.get("mode") or "full").strip().lower()
    if mode not in VALID_MODES:
        raise ConfigError(f"Unsupported mode: {mode!r} (use 'full' or 'headless')")

    snapshot_raw = _as_mapping(raw.get("snapshot"), "snapshot")
    default_output_path = (
        "data/community-data.json"
        if mode == "headless"
        else "portal/public/data/community-data.json"
    )
    snapshot_output_path = str(snapshot_raw.get("outputPath") or default_output_path).strip()
    snapshot_branch = str(snapshot_raw.get("branch") or "taskdock-data").strip()
    snapshot_public_url = str(snapshot_raw.get("publicUrl") or "").strip()
    if snapshot_public_url and not re.match(r"^https?://", snapshot_public_url, re.IGNORECASE):
        raise ConfigError(
            f"Invalid snapshot.publicUrl: {snapshot_public_url!r} (expected http:// or https:// URL)"
        )
    snapshot_custom_wf = str(snapshot_raw.get("customWorkflow") or "").strip()
    snapshot = {
        "outputPath": snapshot_output_path,
        "branch": snapshot_branch,
        "publicUrl": snapshot_public_url,
        "customWorkflow": snapshot_custom_wf,
    }

    project = raw.get("project")
    if not isinstance(project, dict):
        raise ConfigError("'project' section is required")

    repos = _as_str_list(project.get("repos"), [])
    if not repos:
        env_repo = os.environ.get("GITHUB_REPOSITORY", "").strip()
        if env_repo:
            repos = [env_repo]
    if not repos:
        raise ConfigError("'project.repos' must contain at least one 'owner/repo' entry")

    for slug in repos:
        if not re.fullmatch(r"[\w.-]+/[\w.-]+", slug):
            raise ConfigError(f"Invalid repository slug in project.repos: {slug!r}")

    primary_repo = repos[0]
    default_name = primary_repo.split("/")[-1]
    locale = str(project.get("locale") or "zh-CN")
    if locale not in ("zh-CN", "en"):
        raise ConfigError(f"Unsupported project.locale: {locale!r} (use 'zh-CN' or 'en')")

    raw_accent = project.get("accentColor")
    if raw_accent is None or str(raw_accent).strip() == "":
        accent = "#2563EB"
    else:
        accent = str(raw_accent).strip()
        if not re.fullmatch(r"#[0-9A-Fa-f]{6}", accent):
            raise ConfigError(f"Invalid project.accentColor hex color: {accent!r}")

    raw_base_path = project.get("basePath")
    base_path = str(raw_base_path or f"/{default_name}/")
    if not base_path.startswith("/"):
        base_path = "/" + base_path
    if not base_path.endswith("/"):
        base_path = base_path + "/"

    links_raw = project.get("links") if isinstance(project.get("links"), dict) else {}
    links = {
        "docs": str(links_raw.get("docs") or f"https://github.com/{primary_repo}#readme"),
        "discussions": str(
            links_raw.get("discussions") or f"https://github.com/{primary_repo}/discussions"
        ),
        "releases": str(
            links_raw.get("releases") or f"https://github.com/{primary_repo}/releases"
        ),
    }

    gov_raw = _as_mapping(raw.get("governance"), "governance")
    raw_labels = _as_mapping(gov_raw.get("labels"), "governance.labels")
    labels = {
        key: _as_str_list(raw_labels.get(key), default_vals)
        for key, default_vals in DEFAULT_LABELS.items()
    }

    remind_days = int(gov_raw.get("remindAfterDays", 7))
    release_days = int(gov_raw.get("releaseAfterDays", 10))
    if remind_days < 1 or release_days <= remind_days:
        raise ConfigError(
            "governance.releaseAfterDays must be strictly greater than remindAfterDays (>= 1)"
        )

    raw_triage = _as_mapping(gov_raw.get("bugTriage"), "governance.bugTriage")
    triage_enabled = _as_bool(raw_triage.get("enabled"), False, "governance.bugTriage.enabled")
    triage_include_in_portal = _as_bool(
        raw_triage.get("includeInPortal"), True, "governance.bugTriage.includeInPortal"
    )
    triage_trigger_labels = _as_str_list(raw_triage.get("triggerLabels"), labels["bug"])
    triage_commands = [
        c.lower()
        for c in _as_str_list(raw_triage.get("triageCommands"), DEFAULT_BUG_TRIAGE_COMMANDS)
    ]
    default_target_label = labels["available"][0] if labels["available"] else "status: available"
    raw_target_label = raw_triage.get("targetLabel")
    if raw_target_label is None:
        triage_target_label = default_target_label
    elif isinstance(raw_target_label, str) and raw_target_label.strip():
        triage_target_label = raw_target_label.strip()
    else:
        raise ConfigError("'governance.bugTriage.targetLabel' must be a non-empty string")

    bug_triage = {
        "enabled": triage_enabled,
        "triggerLabels": triage_trigger_labels,
        "triageCommands": triage_commands,
        "targetLabel": triage_target_label,
        "includeInPortal": triage_include_in_portal,
    }

    pr_guard = _parse_pr_guard(gov_raw.get("prGuard"))
    task_lint = _parse_task_lint(gov_raw.get("taskLint"), labels)

    governance = {
        "claimCommands": [
            c.lower() for c in _as_str_list(gov_raw.get("claimCommands"), DEFAULT_CLAIM_COMMANDS)
        ],
        "unclaimCommands": [
            c.lower()
            for c in _as_str_list(gov_raw.get("unclaimCommands"), DEFAULT_UNCLAIM_COMMANDS)
        ],
        "remindAfterDays": remind_days,
        "releaseAfterDays": release_days,
        "labels": labels,
        "bugTriage": bug_triage,
        "prGuard": pr_guard,
        "taskLint": task_lint,
    }

    agent_raw = raw.get("agent") if isinstance(raw.get("agent"), dict) else {}
    agent = {
        "guideFiles": _as_str_list(agent_raw.get("guideFiles"), ["AGENTS.md", "CONTRIBUTING.md"]),
        "issueTemplate": str(
            agent_raw.get("issueTemplate") or ".github/ISSUE_TEMPLATE/taskdock-task.yml"
        ).strip(),
        "prTemplate": str(
            agent_raw.get("prTemplate") or ".github/pull_request_template.md"
        ).strip(),
        "defaultVerifyCmd": str(agent_raw.get("defaultVerifyCmd") or ""),
    }

    tracks_raw = raw.get("tracks")
    if not isinstance(tracks_raw, list) or not tracks_raw:
        tracks_raw = [
            {
                "key": "general",
                "label": {"zh-CN": "通用任务", "en": "General"},
                "description": {"zh-CN": "社区共建任务", "en": "Community tasks"},
                "labels": [],
                "keywords": [],
            }
        ]

    tracks: List[Dict[str, Any]] = []
    seen_track_keys = set()
    for idx, entry in enumerate(tracks_raw):
        if not isinstance(entry, dict) or not entry.get("key"):
            raise ConfigError(f"tracks[{idx}] must be a mapping with a non-empty 'key'")
        tkey = str(entry["key"]).strip()
        if tkey in seen_track_keys:
            raise ConfigError(f"Duplicate track key: {tkey!r}")
        seen_track_keys.add(tkey)
        tracks.append(
            {
                "key": tkey,
                "label": entry.get("label") or tkey,
                "description": entry.get("description") or "",
                "labels": _as_str_list(entry.get("labels"), []),
                "keywords": _as_str_list(entry.get("keywords"), []),
            }
        )

    roadmap_raw = raw.get("roadmap") if isinstance(raw.get("roadmap"), list) else []
    roadmap: List[Dict[str, Any]] = []
    for idx, stage in enumerate(roadmap_raw):
        if not isinstance(stage, dict) or not stage.get("id"):
            raise ConfigError(f"roadmap[{idx}] must define 'id'")
        milestone_pattern = str(stage.get("milestonePattern") or "").strip()
        if milestone_pattern:
            try:
                re.compile(milestone_pattern)
            except re.error as exc:
                raise ConfigError(
                    f"Invalid regex in roadmap[{idx}].milestonePattern: {milestone_pattern!r}: {exc}"
                ) from exc
        roadmap.append(
            {
                "id": str(stage["id"]),
                "tag": str(stage.get("tag") or stage["id"]),
                "title": stage.get("title") or stage["id"],
                "description": stage.get("description") or "",
                "status": str(stage.get("status") or "planned"),
                "tracks": _as_str_list(stage.get("tracks"), []),
                "excludeBugs": _as_bool(
                    stage.get("excludeBugs"), False, f"roadmap[{idx}].excludeBugs"
                ),
                "milestonePattern": milestone_pattern,
            }
        )

    privacy_raw = _as_mapping(raw.get("privacy"), "privacy")
    blocked_patterns = _as_str_list(privacy_raw.get("blockedPatterns"), [])
    for pat in blocked_patterns:
        try:
            re.compile(pat)
        except re.error as exc:
            raise ConfigError(f"Invalid regex in privacy.blockedPatterns: {pat!r}: {exc}") from exc
    skip_prefixes = [
        p.replace("\\", "/").lstrip("./")
        for p in _as_str_list(privacy_raw.get("skipPrefixes"), [])
    ]
    raw_marker = privacy_raw.get("inlineIgnoreMarker")
    if raw_marker is None:
        inline_ignore_marker = "pii-ok"
    else:
        inline_ignore_marker = str(raw_marker).strip()

    return {
        "schema": 1,
        "mode": mode,
        "snapshot": snapshot,
        "project": {
            "name": str(project.get("name") or default_name),
            "tagline": project.get("tagline")
            or {
                "zh-CN": "AI 时代开源社区协作工作台",
                "en": "AI-native open-source community workbench",
            },
            "locale": locale,
            "accentColor": accent,
            "basePath": base_path,
            "logo": project.get("logo") or None,
            "repos": repos,
            "primaryRepo": primary_repo,
            "links": links,
        },
        "governance": governance,
        "agent": agent,
        "tracks": tracks,
        "roadmap": roadmap,
        "privacy": {
            "blockedPatterns": blocked_patterns,
            "skipPrefixes": skip_prefixes,
            "inlineIgnoreMarker": inline_ignore_marker,
        },
    }


def load_config(path: str | Path = "taskdock.yml") -> Dict[str, Any]:
    """Load taskdock.yml from disk, normalize defaults, and validate required fields."""
    cfg_path = Path(path)
    if not cfg_path.is_file():
        raise ConfigError(f"Config file not found: {cfg_path}")
    return load_config_text(cfg_path.read_text(encoding="utf-8"), source=str(cfg_path))


def main(argv: List[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Validate taskdock.yml configuration")
    parser.add_argument("path", nargs="?", default="taskdock.yml", help="Path to taskdock.yml (or '-' for stdin)")
    parser.add_argument("--check", action="store_true", help="Exit 0 if valid, 1 otherwise")
    parser.add_argument("--dump-json", action="store_true", help="Print normalized configuration as JSON")
    args = parser.parse_args(argv)
    try:
        if args.path == "-":
            cfg = load_config_text(sys.stdin.read(), source="<stdin>")
        else:
            cfg = load_config(args.path)
    except ConfigError as exc:
        print(f"taskdock config error: {exc}", file=sys.stderr)
        return 1
    if args.dump_json:
        print(json.dumps(cfg, ensure_ascii=False, indent=2))
        return 0
    if args.check:
        print(
            f"taskdock config OK: {cfg['project']['name']} "
            f"(mode={cfg['mode']}, repos={len(cfg['project']['repos'])}, "
            f"tracks={len(cfg['tracks'])}, locale={cfg['project']['locale']})"
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
