"""Load, normalize, and validate taskdock.yml configuration (schema v1)."""

from __future__ import annotations

import argparse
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
}

DEFAULT_CLAIM_COMMANDS = ["/claim", "/认领", "/领"]
DEFAULT_UNCLAIM_COMMANDS = ["/unclaim", "/取消认领", "/释放", "/放弃"]
DEFAULT_BUG_TRIAGE_COMMANDS = ["/triage", "/转任务"]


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


def load_config(path: str | Path = "taskdock.yml") -> Dict[str, Any]:
    """Load taskdock.yml, normalize defaults, and validate required fields."""
    cfg_path = Path(path)
    if not cfg_path.is_file():
        raise ConfigError(f"Config file not found: {cfg_path}")

    try:
        raw = loads(cfg_path.read_text(encoding="utf-8"))
    except YamlParseError as exc:
        raise ConfigError(f"Invalid YAML in {cfg_path}: {exc}") from exc

    if not isinstance(raw, dict):
        raise ConfigError("Root of taskdock.yml must be a mapping")

    schema = raw.get("schema", 1)
    if schema != 1:
        raise ConfigError(f"Unsupported schema version: {schema!r} (expected 1)")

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

    accent = str(project.get("accentColor") or "#2563EB")
    if not re.fullmatch(r"#[0-9A-Fa-f]{6}", accent):
        raise ConfigError(f"Invalid project.accentColor hex color: {accent!r}")

    base_path = str(project.get("basePath") or f"/{default_name}/")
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

    gov_raw = raw.get("governance") if isinstance(raw.get("governance"), dict) else {}
    raw_labels = gov_raw.get("labels") if isinstance(gov_raw.get("labels"), dict) else {}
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

    raw_triage = gov_raw.get("bugTriage")
    if raw_triage is None:
        raw_triage = {}
    elif not isinstance(raw_triage, dict):
        raise ConfigError("'governance.bugTriage' must be a mapping")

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
    }

    agent_raw = raw.get("agent") if isinstance(raw.get("agent"), dict) else {}
    agent = {
        "guideFiles": _as_str_list(agent_raw.get("guideFiles"), ["AGENTS.md", "CONTRIBUTING.md"]),
        "prTemplate": str(agent_raw.get("prTemplate") or ".github/pull_request_template.md"),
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
        roadmap.append(
            {
                "id": str(stage["id"]),
                "tag": str(stage.get("tag") or stage["id"]),
                "title": stage.get("title") or stage["id"],
                "description": stage.get("description") or "",
                "status": str(stage.get("status") or "planned"),
                "tracks": _as_str_list(stage.get("tracks"), []),
            }
        )

    privacy_raw = raw.get("privacy") if isinstance(raw.get("privacy"), dict) else {}
    blocked_patterns = _as_str_list(privacy_raw.get("blockedPatterns"), [])
    for pat in blocked_patterns:
        try:
            re.compile(pat)
        except re.error as exc:
            raise ConfigError(f"Invalid regex in privacy.blockedPatterns: {pat!r}: {exc}") from exc

    return {
        "schema": 1,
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
        "privacy": {"blockedPatterns": blocked_patterns},
    }


def main(argv: List[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Validate taskdock.yml configuration")
    parser.add_argument("path", nargs="?", default="taskdock.yml", help="Path to taskdock.yml")
    parser.add_argument("--check", action="store_true", help="Exit 0 if valid, 1 otherwise")
    args = parser.parse_args(argv)
    try:
        cfg = load_config(args.path)
    except ConfigError as exc:
        print(f"taskdock config error: {exc}", file=sys.stderr)
        return 1
    if args.check:
        print(
            f"taskdock config OK: {cfg['project']['name']} "
            f"(repos={len(cfg['project']['repos'])}, tracks={len(cfg['tracks'])}, locale={cfg['project']['locale']})"
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
