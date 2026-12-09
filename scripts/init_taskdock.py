#!/usr/bin/env python3
"""Zero-dependency Python 3 fallback CLI (init + GitHub bootstrap + doctor) for TaskDock."""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

DEFAULT_REF = "v0.3"
VALID_LOCALES = {"zh-CN", "en"}
VALID_MODES = {"full", "headless"}
VALID_SNAPSHOT_OUTPUTS = {"artifact", "branch", "both"}
BASE_WORKFLOW_SLOTS: list[dict[str, Any]] = [
    {
        "key": "claim",
        "canonical": ".github/workflows/taskdock-claim.yml",
        "reusable": "reusable-claim.yml",
        "custom_hint_re": None,
    },
    {
        "key": "stale",
        "canonical": ".github/workflows/taskdock-stale.yml",
        "reusable": "reusable-stale-claims.yml",
        "custom_hint_re": None,
    },
    {
        "key": "reconcile",
        "canonical": ".github/workflows/taskdock-reconcile.yml",
        "reusable": "reusable-reconcile.yml",
        "custom_hint_re": re.compile(r"reconcil", re.IGNORECASE),
    },
    {
        "key": "prHygiene",
        "canonical": ".github/workflows/taskdock-pr-hygiene.yml",
        "reusable": "reusable-pr-hygiene.yml",
        "custom_hint_re": re.compile(r"pr[-_]?hygiene|pii", re.IGNORECASE),
    },
]


def get_required_workflow_slots(cfg: dict[str, Any] | None) -> list[dict[str, Any]]:
    if cfg and cfg.get("mode") == "headless":
        custom_wf = (cfg.get("snapshot") or {}).get("customWorkflow") or ""
        if custom_wf:
            return [
                *BASE_WORKFLOW_SLOTS,
                {
                    "key": "snapshot",
                    "canonical": custom_wf,
                    "reusable": "",
                    "custom_hint_re": None,
                },
            ]
        return [
            *BASE_WORKFLOW_SLOTS,
            {
                "key": "snapshot",
                "canonical": ".github/workflows/taskdock-snapshot.yml",
                "reusable": "reusable-snapshot.yml",
                "custom_hint_re": None,
            },
        ]
    return [
        *BASE_WORKFLOW_SLOTS,
        {
            "key": "portal",
            "canonical": ".github/workflows/taskdock-portal.yml",
            "reusable": "reusable-portal-publish.yml",
            "custom_hint_re": None,
        },
    ]


def scan_workflow_files(target_dir: Path) -> list[dict[str, str]]:
    wf_dir = target_dir / ".github" / "workflows"
    if not wf_dir.is_dir():
        return []
    files: list[dict[str, str]] = []
    for entry in sorted(wf_dir.iterdir(), key=lambda p: p.name):
        if not entry.is_file():
            continue
        if not re.search(r"\.ya?ml$", entry.name, re.IGNORECASE):
            continue
        try:
            text = entry.read_text(encoding="utf-8", errors="replace")
        except OSError:
            text = ""
        files.append(
            {
                "name": entry.name,
                "relPath": f".github/workflows/{entry.name}",
                "text": text,
            }
        )
    return files


def find_workflow_for_slot(
    target_dir: Path,
    workflows: list[dict[str, str]],
    canonical_rel: str,
    reusable_name: str,
) -> dict[str, str] | None:
    if canonical_rel and (target_dir / canonical_rel).is_file():
        matched_text = next((w["text"] for w in workflows if w["relPath"] == canonical_rel), "")
        return {"path": canonical_rel, "kind": "canonical", "text": matched_text}
    if reusable_name:
        uses_re = re.compile(
            rf'^\s*uses:\s*["\']?[^#\r\n]*/{re.escape(reusable_name)}@',
            re.MULTILINE,
        )
        for wf in workflows:
            if uses_re.search(wf["text"]):
                return {"path": wf["relPath"], "kind": "reusable", "text": wf["text"]}
    return None


def detect_github_repo(target_dir: Path) -> str:
    try:
        out = subprocess.check_output(
            ["git", "-C", str(target_dir), "remote", "get-url", "origin"],
            stderr=subprocess.DEVNULL,
            text=True,
            encoding="utf-8",
            errors="replace",
        ).strip()
        match = re.search(r"github\.com[:/]([^/\s]+/[^/\s]+?)(?:\.git)?/?$", out)
        return match.group(1) if match else ""
    except Exception:
        return ""


def detect_default_branch(target_dir: Path) -> str:
    try:
        sym = subprocess.check_output(
            ["git", "-C", str(target_dir), "symbolic-ref", "--short", "refs/remotes/origin/HEAD"],
            stderr=subprocess.DEVNULL,
            text=True,
            encoding="utf-8",
            errors="replace",
        ).strip()
        clean = re.sub(r"^origin/", "", sym).strip()
        if clean and re.fullmatch(r"[A-Za-z0-9._/-]+", clean):
            return clean
    except Exception:
        pass
    try:
        head = subprocess.check_output(
            ["git", "-C", str(target_dir), "rev-parse", "--abbrev-ref", "HEAD"],
            stderr=subprocess.DEVNULL,
            text=True,
            encoding="utf-8",
            errors="replace",
        ).strip()
        if head and head != "HEAD" and re.fullmatch(r"[A-Za-z0-9._/-]+", head):
            return head
    except Exception:
        pass
    return "main"


def detect_project_defaults(target_dir: Path) -> dict[str, str]:
    detected = {"description": "", "verifyCmd": "", "defaultBranch": "main"}
    if not target_dir.is_dir():
        return detected
    detected["defaultBranch"] = detect_default_branch(target_dir)

    pkg_path = target_dir / "package.json"
    if pkg_path.is_file():
        try:
            pkg = json.loads(pkg_path.read_text(encoding="utf-8"))
            if isinstance(pkg.get("description"), str) and pkg["description"].strip():
                detected["description"] = pkg["description"].strip()
            scripts = pkg.get("scripts") if isinstance(pkg.get("scripts"), dict) else {}
            test_script = str(scripts.get("test") or "").strip()
            has_real_test = bool(test_script) and not re.search(r"no test specified", test_script, re.IGNORECASE)
            has_build = bool(str(scripts.get("build") or "").strip())
            if has_real_test and has_build:
                detected["verifyCmd"] = "npm test && npm run build"
            elif has_real_test:
                detected["verifyCmd"] = "npm test"
            elif has_build:
                detected["verifyCmd"] = "npm run build"
        except Exception:
            pass

    pyproject_path = target_dir / "pyproject.toml"
    if pyproject_path.is_file():
        try:
            text = pyproject_path.read_text(encoding="utf-8", errors="replace")
            if not detected["description"]:
                m = re.search(r'^\s*description\s*=\s*"([^"]+)"', text, re.MULTILINE) or re.search(
                    r"^\s*description\s*=\s*'([^']+)'", text, re.MULTILINE
                )
                if m and m.group(1).strip():
                    detected["description"] = m.group(1).strip()
            if not detected["verifyCmd"]:
                detected["verifyCmd"] = (
                    "pytest" if re.search(r"\bpytest\b", text, re.IGNORECASE) else "python3 -m unittest discover -v"
                )
        except Exception:
            pass

    cargo_path = target_dir / "Cargo.toml"
    if cargo_path.is_file():
        try:
            text = cargo_path.read_text(encoding="utf-8", errors="replace")
            if not detected["description"]:
                m = re.search(r'^\s*description\s*=\s*"([^"]+)"', text, re.MULTILINE)
                if m and m.group(1).strip():
                    detected["description"] = m.group(1).strip()
            if not detected["verifyCmd"]:
                detected["verifyCmd"] = "cargo test"
        except Exception:
            pass

    if not detected["verifyCmd"] and (target_dir / "go.mod").is_file():
        detected["verifyCmd"] = "go test ./..."

    return detected


def parse_raw_github_url(url: str) -> dict[str, str] | None:
    m = re.match(
        r"^https://raw\.githubusercontent\.com/([^/\s]+/[^/\s]+)/([^/\s]+)/(.+?)(?:[?#].*)?$",
        str(url or ""),
        re.IGNORECASE,
    )
    if not m:
        return None
    return {
        "repo": m.group(1),
        "ref": urllib.parse.unquote(m.group(2)),
        "filePath": m.group(3).lstrip("/"),
    }


def fetch_raw_snapshot_via_gh(raw_info: dict[str, str] | None) -> dict[str, Any] | None:
    if not raw_info or not raw_info.get("repo") or not raw_info.get("filePath") or not is_gh_available():
        return None
    encoded_path = "/".join(urllib.parse.quote(seg, safe="") for seg in raw_info["filePath"].split("/"))
    ref = urllib.parse.quote(raw_info.get("ref") or "main", safe="")
    endpoint = f"repos/{raw_info['repo']}/contents/{encoded_path}?ref={ref}"
    res = run_gh(["api", endpoint, "-H", "Accept: application/vnd.github.raw+json"])
    if res and res.returncode == 0:
        return {"ok": True, "status": 200, "text": res.stdout or ""}
    err_text = ((res.stderr or res.stdout) if res else "").strip()
    if re.search(r"\b404\b|Not Found", err_text, re.IGNORECASE):
        return {"ok": False, "status": 404, "error": err_text}
    return {"ok": False, "status": 0, "error": err_text}


def strip_yaml_scalar(raw: str) -> str:
    trimmed = raw.strip()
    if not trimmed:
        return ""
    if (
        (trimmed.startswith('"') and trimmed.endswith('"') and len(trimmed) >= 2)
        or (trimmed.startswith("'") and trimmed.endswith("'") and len(trimmed) >= 2)
    ):
        return trimmed[1:-1]
    return re.sub(r"\s+#.*$", "", trimmed).strip()


def parse_bool_scalar(raw: str) -> bool | None:
    low = str(raw or "").strip().lower()
    if low in ("true", "yes", "1"):
        return True
    if low in ("false", "no", "0"):
        return False
    return None


def read_taskdock_config(base_dir: Path) -> dict[str, Any] | None:
    yml_path = base_dir / "taskdock.yml"
    if not yml_path.is_file():
        return None
    text = yml_path.read_text(encoding="utf-8")
    result: dict[str, Any] = {
        "path": str(yml_path),
        "schema": None,
        "mode": "full",
        "snapshot": {
            "outputPath": "",
            "branch": "taskdock-data",
            "publicUrl": "",
            "customWorkflow": "",
        },
        "hasProjectSection": False,
        "name": "",
        "locale": "",
        "accentColor": "",
        "basePath": "",
        "repos": [],
        "primaryRepo": "",
        "claimCommands": [],
        "remindAfterDays": None,
        "releaseAfterDays": None,
        "labels": {
            "available": [],
            "claimed": [],
            "blocked": [],
            "goodFirst": [],
            "advanced": [],
            "bug": [],
        },
        "bugTriage": {
            "enabled": False,
            "targetLabel": "",
        },
        "prGuard": {
            "enabled": False,
            "mode": "warn",
        },
        "taskLint": {
            "enabled": False,
            "mode": "warn",
        },
        "guideFiles": [],
        "issueTemplate": "",
        "prTemplate": "",
        "defaultVerifyCmd": "",
        "tracks": [],
    }

    top_section = ""
    sub_section = ""
    sub_indent = -1
    nested_section = ""
    nested_indent = -1
    current_track: dict[str, Any] | None = None
    track_sub_section = ""
    track_sub_indent = -1

    for raw_line in text.splitlines():
        trimmed = raw_line.strip()
        if not trimmed or trimmed.startswith("#"):
            continue
        indent = len(raw_line) - len(raw_line.lstrip(" "))

        if indent == 0:
            match = re.match(r"^([A-Za-z0-9_-]+)\s*:(.*)$", trimmed)
            top_section = match.group(1) if match else ""
            sub_section = ""
            sub_indent = -1
            nested_section = ""
            nested_indent = -1
            current_track = None
            track_sub_section = ""
            track_sub_indent = -1

            if top_section == "schema" and match:
                val = strip_yaml_scalar(match.group(2))
                if val != "":
                    result["schema"] = val
            elif top_section == "mode" and match:
                val = strip_yaml_scalar(match.group(2)).lower()
                if val != "":
                    result["mode"] = val
            elif top_section == "project":
                result["hasProjectSection"] = True
            continue

        if top_section == "tracks":
            track_start = re.match(r"^-\s+key\s*:(.*)$", trimmed)
            if track_start:
                current_track = {"key": strip_yaml_scalar(track_start.group(1)), "labels": []}
                result["tracks"].append(current_track)
                track_sub_section = ""
                track_sub_indent = -1
                continue
            if trimmed == "-":
                current_track = {"key": "", "labels": []}
                result["tracks"].append(current_track)
                track_sub_section = ""
                track_sub_indent = -1
                continue
            if current_track is not None:
                if trimmed.startswith("- "):
                    item = strip_yaml_scalar(trimmed[2:])
                    if item and track_sub_section == "labels":
                        current_track["labels"].append(item)
                    continue
                kv = re.match(r"^([A-Za-z0-9_-]+)\s*:(.*)$", trimmed)
                if kv and (track_sub_indent == -1 or indent <= track_sub_indent):
                    track_sub_section = kv.group(1)
                    track_sub_indent = indent
                    val = strip_yaml_scalar(kv.group(2))
                    if track_sub_section == "key" and val:
                        current_track["key"] = val
            continue

        if trimmed.startswith("- "):
            item = strip_yaml_scalar(trimmed[2:])
            if not item:
                continue
            if top_section == "project" and sub_section == "repos":
                result["repos"].append(item)
                if not result["primaryRepo"]:
                    result["primaryRepo"] = item
            elif top_section == "governance" and sub_section == "claimCommands":
                result["claimCommands"].append(item)
            elif (
                top_section == "governance"
                and sub_section == "labels"
                and nested_section in result["labels"]
            ):
                result["labels"][nested_section].append(item)
            elif top_section == "agent" and sub_section == "guideFiles":
                result["guideFiles"].append(item)
            continue

        match = re.match(r"^([A-Za-z0-9_-]+)\s*:(.*)$", trimmed)
        if not match:
            continue
        key = match.group(1)
        val = strip_yaml_scalar(match.group(2))

        if sub_indent == -1 or indent <= sub_indent:
            sub_section = key
            sub_indent = indent
            nested_section = ""
            nested_indent = -1

            if top_section == "project":
                if key == "name" and val:
                    result["name"] = val
                elif key == "locale" and val:
                    result["locale"] = val
                elif key == "accentColor" and val:
                    result["accentColor"] = val
                elif key == "basePath" and val:
                    result["basePath"] = val
            elif top_section == "snapshot":
                if key == "outputPath" and val:
                    result["snapshot"]["outputPath"] = val
                elif key == "branch" and val:
                    result["snapshot"]["branch"] = val
                elif key == "publicUrl" and val:
                    result["snapshot"]["publicUrl"] = val
                elif key == "customWorkflow" and val:
                    result["snapshot"]["customWorkflow"] = val
            elif top_section == "governance":
                if key == "remindAfterDays" and val != "":
                    result["remindAfterDays"] = val
                elif key == "releaseAfterDays" and val != "":
                    result["releaseAfterDays"] = val
            elif top_section == "agent":
                if key == "prTemplate" and val:
                    result["prTemplate"] = val
                elif key == "issueTemplate" and val:
                    result["issueTemplate"] = val
                elif key == "defaultVerifyCmd" and val:
                    result["defaultVerifyCmd"] = val
        elif nested_indent == -1 or indent <= nested_indent:
            nested_section = key
            nested_indent = indent
            if top_section == "governance" and sub_section == "bugTriage":
                if key == "enabled" and val != "":
                    parsed_bool = parse_bool_scalar(val)
                    if parsed_bool is not None:
                        result["bugTriage"]["enabled"] = parsed_bool
                elif key == "targetLabel" and val:
                    result["bugTriage"]["targetLabel"] = val
            elif top_section == "governance" and sub_section == "prGuard":
                if key == "enabled" and val != "":
                    parsed_bool = parse_bool_scalar(val)
                    if parsed_bool is not None:
                        result["prGuard"]["enabled"] = parsed_bool
                elif key == "mode" and val:
                    result["prGuard"]["mode"] = val.lower()
            elif top_section == "governance" and sub_section == "taskLint":
                if key == "enabled" and val != "":
                    parsed_bool = parse_bool_scalar(val)
                    if parsed_bool is not None:
                        result["taskLint"]["enabled"] = parsed_bool
                elif key == "mode" and val:
                    result["taskLint"]["mode"] = val.lower()

    return result


def build_pages_data_url(repo: str, base_path: str = "") -> str:
    parts = repo.split("/")
    if len(parts) != 2 or not parts[0] or not parts[1]:
        return ""
    owner, repo_name = parts
    normalized = (base_path or "").strip()
    if not normalized:
        normalized = f"/{repo_name}/"
    else:
        if not normalized.startswith("/"):
            normalized = "/" + normalized
        if not normalized.endswith("/"):
            normalized = normalized + "/"
    return f"https://{owner.lower()}.github.io{normalized}data/community-data.json"


def build_raw_branch_data_url(repo: str, branch: str = "taskdock-data", output_path: str = "community-data.json") -> str:
    parts = repo.split("/")
    if len(parts) != 2 or not parts[0] or not parts[1]:
        return ""
    clean_path = (output_path or "community-data.json").lstrip("/")
    return f"https://raw.githubusercontent.com/{repo}/{branch}/{clean_path}"


def detect_snapshot_workflow_output(
    target_dir: Path, workflows: list[dict[str, str]] | None = None
) -> str:
    wf_list = workflows if workflows is not None else scan_workflow_files(target_dir)
    matched = find_workflow_for_slot(
        target_dir,
        wf_list,
        ".github/workflows/taskdock-snapshot.yml",
        "reusable-snapshot.yml",
    )
    if not matched:
        return ""
    try:
        text = matched["text"] or (target_dir / matched["path"]).read_text(encoding="utf-8")
        m = re.search(r'^\s*output:\s*["\']?(artifact|branch|both)["\']?', text, re.MULTILINE)
        return m.group(1) if m else "artifact"
    except OSError:
        return ""


def shell_quote(value: str) -> str:
    escaped = str(value).replace("\\", "\\\\").replace('"', '\\"')
    return f'"{escaped}"'


def collect_canonical_labels(cfg: dict[str, Any] | None) -> list[dict[str, Any]]:
    labels_cfg = (cfg or {}).get("labels") or {}
    raw_list: list[dict[str, Any]] = [
        {
            "name": (labels_cfg.get("available") or ["status: available"])[0],
            "color": "0E8A16",
            "description": "Task is open and ready to claim",
            "required": True,
        },
        {
            "name": (labels_cfg.get("claimed") or ["status: claimed"])[0],
            "color": "1D76DB",
            "description": "Task is currently claimed by a contributor",
            "required": True,
        },
        {
            "name": (labels_cfg.get("blocked") or ["status: blocked"])[0],
            "color": "D93F0B",
            "description": "Task is blocked or needs discussion",
            "required": True,
        },
        {
            "name": (labels_cfg.get("goodFirst") or ["good first issue"])[0],
            "color": "7057FF",
            "description": "Beginner-friendly community task",
            "required": False,
        },
        {
            "name": (labels_cfg.get("advanced") or ["difficulty: advanced"])[0],
            "color": "5319E7",
            "description": "Advanced task requiring deeper codebase context",
            "required": False,
        },
        {
            "name": (labels_cfg.get("bug") or ["bug"])[0],
            "color": "D73A4A",
            "description": "Bug report tracked by TaskDock",
            "required": False,
        },
    ]

    tracks = (cfg or {}).get("tracks") or []
    added_track = False
    for track in tracks:
        t_labels = track.get("labels") or []
        if t_labels:
            first_label = t_labels[0]
            raw_list.append(
                {
                    "name": first_label,
                    "color": "0075CA",
                    "description": f"TaskDock track: {track.get('key') or first_label}",
                    "required": False,
                }
            )
            added_track = True
    if not added_track:
        raw_list.append(
            {
                "name": "track: core",
                "color": "0075CA",
                "description": "TaskDock track: core",
                "required": False,
            }
        )

    deduped: list[dict[str, Any]] = []
    seen: set[str] = set()
    for item in raw_list:
        norm = item["name"].strip().lower()
        if not norm or norm in seen:
            continue
        seen.add(norm)
        deduped.append(item)
    return deduped


def build_starter_issue(repo: str, locale: str, canonical_labels: list[dict[str, Any]]) -> dict[str, Any]:
    available_label = canonical_labels[0]["name"] if canonical_labels else "status: available"
    good_first_label = next(
        (l["name"] for l in canonical_labels if l["name"].lower() == "good first issue"),
        "good first issue",
    )
    track_label = next(
        (l["name"] for l in canonical_labels if l["name"].lower().startswith("track:")),
        "track: core",
    )
    labels = list(dict.fromkeys([available_label, good_first_label, track_label]))

    if locale == "zh-CN":
        return {
            "title": "[Task] 完善 TaskDock 赛道配置与项目协作指南",
            "labels": labels,
            "body": f"""### Goal
根据 {repo} 的实际代码结构，定制 `taskdock.yml` 中的项目简介、赛道（`tracks`）与路线图（`roadmap`），并补充 `AGENTS.md` 中的模块边界与本地验证命令。

### Entry Files
- `taskdock.yml`
- `AGENTS.md`

### Checklist
- [ ] 更新 `taskdock.yml` 中的 `project.tagline`、`tracks` 与 `roadmap`
- [ ] 在 `AGENTS.md` 中补充本仓库的目录结构与测试命令
- [ ] 运行本地配置与环境体检命令确认全部通过

### Verify Command
```sh
npx github:hitszosa/taskdock doctor --skip-remote
```
""",
        }

    return {
        "title": "[Task] Customize TaskDock tracks and contributor guide",
        "labels": labels,
        "body": f"""### Goal
Customize `taskdock.yml` (`project.tagline`, `tracks`, and `roadmap`) and `AGENTS.md` to match the real module boundaries and test commands of {repo}.

### Entry Files
- `taskdock.yml`
- `AGENTS.md`

### Checklist
- [ ] Update `project.tagline`, `tracks`, and `roadmap` in `taskdock.yml`
- [ ] Document repository layout and verification steps in `AGENTS.md`
- [ ] Run local TaskDock doctor diagnostics and confirm all checks pass

### Verify Command
```sh
npx github:hitszosa/taskdock doctor --skip-remote
```
""",
    }


def _gh_cmd(args: list[str]) -> list[str]:
    custom = os.environ.get("TASKDOCK_GH_BIN", "").strip()
    if custom:
        if custom.lower().endswith(".py"):
            return [sys.executable, "-B", custom, *args]
        return [custom, *args]
    return ["gh", *args]


def is_gh_available() -> bool:
    try:
        res = subprocess.run(_gh_cmd(["--version"]), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return res.returncode == 0
    except OSError:
        return False


def run_gh(args: list[str]) -> subprocess.CompletedProcess[str] | None:
    try:
        return subprocess.run(
            _gh_cmd(args),
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
    except OSError:
        return None


def print_github_plan(
    prefix: str,
    repo: str,
    canonical_labels: list[dict[str, Any]],
    starter_issue: dict[str, Any] | None,
    headless: bool = False,
) -> None:
    print(f"\n{prefix} GitHub bootstrap commands for {repo}:")
    print("  # 1. Idempotently create/sync TaskDock labels:")
    for label in canonical_labels:
        print(
            f"  gh label create {shell_quote(label['name'])} --repo {repo} "
            f"--color {label['color']} --description {shell_quote(label['description'])} --force"
        )
    if headless:
        print("  # 2. GitHub Pages setup skipped (mode: headless — existing site hosting preserved).")
    else:
        print("  # 2. Enable GitHub Pages with GitHub Actions workflow build type:")
        print(f"  gh api repos/{repo}/pages -X POST -f build_type=workflow")
        print(
            f"  #    (If Pages is already enabled, switch build_type via: "
            f"gh api repos/{repo}/pages -X PUT -f build_type=workflow)"
        )
    if starter_issue:
        label_flags = " ".join(f"--label {shell_quote(l)}" for l in starter_issue["labels"])
        print("  # 3. Seed starter 4-section [Task] issue:")
        print(
            f"  gh issue create --repo {repo} --title {shell_quote(starter_issue['title'])} "
            f"{label_flags} --body-file -"
        )
        print(f"  #    Title: {starter_issue['title']}")
        print(f"  #    Labels: {', '.join(starter_issue['labels'])}")
        print("  #    Sections: ### Goal, ### Entry Files, ### Checklist, ### Verify Command")


def find_obsolete_track_labels(
    remote_label_names: list[str],
    canonical_labels: list[dict[str, Any]],
    cfg: dict[str, Any] | None,
) -> list[str]:
    configured = {l["name"].strip().lower() for l in canonical_labels}
    for tr in (cfg or {}).get("tracks") or []:
        for lb in tr.get("labels") or []:
            clean = str(lb or "").strip().lower()
            if clean:
                configured.add(clean)
    obsolete: list[str] = []
    for name in remote_label_names or []:
        clean = str(name or "").strip()
        low = clean.lower()
        if not clean or low in configured:
            continue
        if re.match(r"^(?:track\s*[:/]|赛道\s*[:：])", low):
            obsolete.append(clean)
    return obsolete


def run_github_bootstrap(
    repo: str,
    target_dir: Path,
    locale: str,
    seed_starter: bool,
    dry_run: bool,
    headless: bool = False,
    skip_pages: bool = False,
) -> tuple[bool, int]:
    cfg = read_taskdock_config(target_dir)
    is_headless = bool(headless or (cfg and cfg.get("mode") == "headless"))
    should_skip_pages = bool(skip_pages or is_headless)
    canonical_labels = collect_canonical_labels(cfg)
    starter_issue = build_starter_issue(repo, locale, canonical_labels) if seed_starter else None

    if dry_run:
        print_github_plan("[dry-run]", repo, canonical_labels, starter_issue, headless=should_skip_pages)
        print("[dry-run] No remote GitHub API calls were executed.")
        return (False, 0)

    if not is_gh_available():
        print("\nGitHub CLI (gh) is not installed or not in PATH. Skipping remote GitHub bootstrap.")
        print_github_plan("[fallback]", repo, canonical_labels, starter_issue, headless=should_skip_pages)
        print("\nOr configure manually in GitHub Settings:")
        print(f"  Labels: https://github.com/{repo}/settings/labels")
        if not should_skip_pages:
            print(f"  Pages:  https://github.com/{repo}/settings/pages (Source -> GitHub Actions)")
        return (False, 0)

    auth_res = run_gh(["auth", "status"])
    if not auth_res or auth_res.returncode != 0:
        details = ((auth_res.stderr or auth_res.stdout) if auth_res else "").strip()
        print_github_plan("[fallback]", repo, canonical_labels, starter_issue, headless=should_skip_pages)
        print(
            f"Error: GitHub CLI (gh) is not authenticated. Run 'gh auth login' and retry."
            f"{chr(10) + details if details else ''}",
            file=sys.stderr,
        )
        return (False, 1)

    print(f"\nBootstrapping GitHub repository {repo} via gh...")

    for label in canonical_labels:
        res = run_gh(
            [
                "label",
                "create",
                label["name"],
                "--repo",
                repo,
                "--color",
                label["color"],
                "--description",
                label["description"],
                "--force",
            ]
        )
        if not res or res.returncode != 0:
            err_text = (res.stderr if res else "failed to execute gh").strip()
            print(f"[warn]  label \"{label['name']}\": {err_text}", file=sys.stderr)
        else:
            print(f"[label] synced \"{label['name']}\" (#{label['color']})")

    remote_labels_res = run_gh(["label", "list", "--repo", repo, "--limit", "200", "--json", "name"])
    if remote_labels_res and remote_labels_res.returncode == 0:
        try:
            parsed_labels = json.loads(remote_labels_res.stdout or "[]")
            if isinstance(parsed_labels, list):
                obsolete_tracks = find_obsolete_track_labels(
                    [str(item.get("name") or "") for item in parsed_labels if isinstance(item, dict)],
                    canonical_labels,
                    cfg,
                )
                if obsolete_tracks:
                    joined = ", ".join(f'"{lb}"' for lb in obsolete_tracks)
                    print(f"[hint]  Found obsolete track label(s) on GitHub not in taskdock.yml: {joined}")
                    for old_label in obsolete_tracks:
                        print(f"        Remove if unused: gh label delete {shell_quote(old_label)} --repo {repo} --yes")
        except json.JSONDecodeError:
            pass

    if should_skip_pages:
        print(
            "[skip]  GitHub Pages bootstrap skipped (sync mode only updates templates & labels)"
            if (skip_pages and not is_headless)
            else "[skip]  GitHub Pages bootstrap skipped (mode: headless — existing site hosting preserved)"
        )
    else:
        pages_get = run_gh(["api", f"repos/{repo}/pages"])
        if pages_get and pages_get.returncode == 0:
            try:
                existing = json.loads(pages_get.stdout or "{}")
            except json.JSONDecodeError:
                existing = {}
            if existing.get("build_type") == "workflow":
                print(
                    f"[pages] already configured with build_type=workflow "
                    f"({existing.get('html_url') or repo})"
                )
            else:
                pages_put = run_gh(["api", f"repos/{repo}/pages", "-X", "PUT", "-f", "build_type=workflow"])
                if pages_put and pages_put.returncode == 0:
                    print("[pages] updated GitHub Pages to build_type=workflow")
                else:
                    err_text = (pages_put.stderr if pages_put else "failed to execute gh").strip()
                    print(f"[warn]  Could not update GitHub Pages via API: {err_text}", file=sys.stderr)
                    print(
                        f"        Recovery: open https://github.com/{repo}/settings/pages "
                        'and set Source to "GitHub Actions".',
                        file=sys.stderr,
                    )
        else:
            pages_post = run_gh(["api", f"repos/{repo}/pages", "-X", "POST", "-f", "build_type=workflow"])
            if pages_post and pages_post.returncode == 0:
                print("[pages] enabled GitHub Pages with build_type=workflow")
            else:
                err_text = (pages_post.stderr if pages_post else "failed to execute gh").strip()
                print(f"[warn]  Could not enable GitHub Pages via API: {err_text}", file=sys.stderr)
                print(
                    f"        Recovery: open https://github.com/{repo}/settings/pages "
                    'and set Source to "GitHub Actions".',
                    file=sys.stderr,
                )

    if starter_issue:
        existing_issue = None
        list_res = run_gh(
            ["issue", "list", "--repo", repo, "--state", "all", "--limit", "50", "--json", "number,title"]
        )
        if list_res and list_res.returncode == 0:
            try:
                issues = json.loads(list_res.stdout or "[]")
                if isinstance(issues, list):
                    existing_issue = next(
                        (
                            item
                            for item in issues
                            if str(item.get("title", "")).strip().lower()
                            == starter_issue["title"].lower()
                        ),
                        None,
                    )
            except json.JSONDecodeError:
                existing_issue = None

        if existing_issue:
            print(
                f"[skip]  Starter task already exists "
                f"(#{existing_issue.get('number')}: {existing_issue.get('title')})"
            )
        else:
            create_args = ["issue", "create", "--repo", repo, "--title", starter_issue["title"]]
            for lbl in starter_issue["labels"]:
                create_args.extend(["--label", lbl])
            create_args.extend(["--body", starter_issue["body"]])
            seed_res = run_gh(create_args)
            if seed_res and seed_res.returncode == 0:
                print(f"[seed]  Created starter task: {(seed_res.stdout or '').strip() or starter_issue['title']}")
            else:
                err_text = (seed_res.stderr if seed_res else "failed to execute gh").strip()
                print(f"[warn]  Could not create starter task: {err_text}", file=sys.stderr)

    return (True, 0)


def validate_config_builtin(cfg: dict[str, Any]) -> list[str]:
    errors: list[str] = []
    if cfg.get("schema") is not None and str(cfg.get("schema")) != "1":
        errors.append(f"Unsupported schema version \"{cfg.get('schema')}\" (expected 1)")
    mode = cfg.get("mode") or "full"
    if mode not in VALID_MODES:
        errors.append(f'Unsupported mode "{mode}" (expected "full" or "headless")')
    public_url = (cfg.get("snapshot") or {}).get("publicUrl") or ""
    if public_url and not re.match(r"^https?://", public_url, re.IGNORECASE):
        errors.append(f'Invalid snapshot.publicUrl "{public_url}" (expected http:// or https://)')
    if not cfg.get("hasProjectSection"):
        errors.append("Missing 'project' section")
    repos = cfg.get("repos") or []
    if not repos:
        errors.append("'project.repos' must contain at least one 'owner/repo' entry")
    else:
        for slug in repos:
            if not re.fullmatch(r"[\w.-]+/[\w.-]+", slug):
                errors.append(f'Invalid repository slug in project.repos: "{slug}"')
    locale = cfg.get("locale") or ""
    if locale and locale not in VALID_LOCALES:
        errors.append(f'Unsupported project.locale "{locale}" (expected "zh-CN" or "en")')
    accent = cfg.get("accentColor") or ""
    if accent and not re.fullmatch(r"#[0-9A-Fa-f]{6}", accent):
        errors.append(f'Invalid project.accentColor "{accent}" (expected #RRGGBB)')
    if cfg.get("remindAfterDays") is not None or cfg.get("releaseAfterDays") is not None:
        try:
            remind = int(cfg["remindAfterDays"]) if cfg.get("remindAfterDays") is not None else 7
            release = int(cfg["releaseAfterDays"]) if cfg.get("releaseAfterDays") is not None else 10
            if remind < 1 or release <= remind:
                errors.append(
                    "governance.releaseAfterDays must be strictly greater than remindAfterDays (>= 1)"
                )
        except ValueError:
            errors.append(
                "governance.remindAfterDays and releaseAfterDays must be integers"
            )
    return errors


def validate_snapshot_object(data: Any) -> str:
    if not isinstance(data, dict):
        return "Snapshot root must be a JSON object"
    if data.get("schema") != 1:
        return f'Unsupported snapshot schema "{data.get("schema")}" (expected 1)'
    if not isinstance(data.get("project"), dict):
        return 'Snapshot missing "project" metadata object'
    if not isinstance(data.get("tasks"), list):
        return 'Snapshot missing "tasks" array'
    if "metrics" in data and not isinstance(data.get("metrics"), dict):
        return 'Snapshot "metrics" must be an object'
    if "tracks" in data and not isinstance(data.get("tracks"), list):
        return 'Snapshot "tracks" must be an array'
    if "contributors" in data and not isinstance(data.get("contributors"), list):
        return 'Snapshot "contributors" must be an array'
    return ""


def run_doctor(
    target_dir: Path,
    skip_remote: bool,
    repo_override: str,
    source_override: str,
    as_json: bool,
) -> int:
    if repo_override and not re.match(r"^[^/\s]+/[^/\s]+$", repo_override):
        print(f"Error: Invalid --repo '{repo_override}', expected 'owner/repo'", file=sys.stderr)
        return 1

    checks: list[dict[str, str]] = []

    def add_check(check_id: str, status: str, message: str, hint: str = "") -> None:
        entry = {"id": check_id, "status": status, "message": message}
        if hint:
            entry["hint"] = hint
        checks.append(entry)

    # 1. Validate taskdock.yml
    config_path = target_dir / "taskdock.yml"
    cfg: dict[str, Any] | None = None
    if not config_path.is_file():
        add_check(
            "config.file",
            "FAIL",
            "taskdock.yml not found",
            'Run "taskdock init" to scaffold taskdock.yml and workflows.',
        )
    else:
        cfg = read_taskdock_config(target_dir)
        engine_cfg = target_dir / "engine" / "config.py"
        if engine_cfg.is_file():
            res = subprocess.run(
                [sys.executable, "-B", str(engine_cfg), "--check", str(config_path)],
                cwd=str(target_dir),
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
            )
            if res.returncode == 0:
                add_check(
                    "config.schema",
                    "PASS",
                    f"taskdock.yml validated via engine/config.py ({(res.stdout or 'OK').strip()})",
                )
            else:
                err_msg = (res.stderr or res.stdout or f"exit {res.returncode}").strip()
                add_check(
                    "config.schema",
                    "FAIL",
                    f"taskdock.yml failed validation: {err_msg}",
                    "Fix taskdock.yml syntax or required fields (project.repos, locale, accentColor).",
                )
        else:
            errors = validate_config_builtin(cfg or {})
            if not errors:
                add_check(
                    "config.schema",
                    "PASS",
                    f"taskdock.yml is valid (repo={(cfg or {}).get('primaryRepo')}, tracks={len((cfg or {}).get('tracks') or [])})",
                )
            else:
                add_check(
                    "config.schema",
                    "FAIL",
                    f"taskdock.yml invalid: {'; '.join(errors)}",
                    "Fix the reported fields in taskdock.yml.",
                )

    repo_mode = "headless" if (cfg and cfg.get("mode") == "headless") else "full"

    # 2. Verify required TaskDock workflows (mode-aware, supports custom filenames & --minimal profile)
    scanned_workflows = scan_workflow_files(target_dir)
    required_slots = get_required_workflow_slots(cfg)
    core_keys = {"claim", "portal", "snapshot"}
    missing_core: list[str] = []
    missing_optional: list[str] = []
    reusable_aliases: list[str] = []
    custom_headless_matches: list[str] = []

    for slot in required_slots:
        matched = find_workflow_for_slot(
            target_dir, scanned_workflows, slot["canonical"], slot["reusable"]
        )
        if matched:
            if matched["kind"] == "reusable" and matched["path"] != slot["canonical"]:
                reusable_aliases.append(f"{slot['key']} -> {matched['path']}")
            continue
        custom_re = slot.get("custom_hint_re")
        if repo_mode == "headless" and custom_re is not None:
            custom_wf = next((wf for wf in scanned_workflows if custom_re.search(wf["name"])), None)
            if custom_wf:
                custom_headless_matches.append(f"{slot['key']} -> {custom_wf['relPath']}")
                continue
        if slot["key"] in core_keys:
            missing_core.append(slot["canonical"])
        else:
            missing_optional.append(slot["canonical"])

    if missing_core:
        all_missing = [*missing_core, *missing_optional]
        add_check(
            "workflows.required",
            "FAIL",
            f"Missing required workflow(s): {', '.join(all_missing)}",
            'Run "taskdock init --headless" to generate missing .github/workflows/taskdock-*.yml files (or reference TaskDock reusable-*.yml / set snapshot.customWorkflow in taskdock.yml).'
            if repo_mode == "headless"
            else 'Run "taskdock init" to generate missing .github/workflows/taskdock-*.yml files.',
        )
    elif missing_optional:
        add_check(
            "workflows.required",
            "WARN",
            f"Minimal workflow setup active (core workflows present; optional governance workflow(s) not installed: {', '.join(missing_optional)})",
            'Optional: run "taskdock init --headless" without --minimal to add stale-claims, reconciler, and PR hygiene workflows.'
            if repo_mode == "headless"
            else 'Optional: run "taskdock init" without --minimal to add stale-claims, reconciler, and PR hygiene workflows.',
        )
    elif custom_headless_matches:
        alias_note = f"; reusable callers: {', '.join(reusable_aliases)}" if reusable_aliases else ""
        add_check(
            "workflows.required",
            "WARN",
            f"All {len(required_slots)} workflow slots covered (mode: {repo_mode}; custom workflow(s): {', '.join(custom_headless_matches)}{alias_note})",
            "Custom workflows are supported in headless mode; migrate them to TaskDock reusable-*.yml whenever ready.",
        )
    else:
        alias_note = f"; matched via reusable refs: {', '.join(reusable_aliases)}" if reusable_aliases else ""
        add_check(
            "workflows.required",
            "PASS",
            f"All {len(required_slots)} required TaskDock workflows found (mode: {repo_mode}{alias_note})",
        )

    # 2b. Optional governance workflow checks
    if cfg and cfg.get("bugTriage", {}).get("enabled"):
        bug_wf = ".github/workflows/taskdock-bug-triage.yml"
        matched = find_workflow_for_slot(target_dir, scanned_workflows, bug_wf, "reusable-bug-triage.yml")
        if matched:
            add_check("workflows.bugTriage", "PASS", f"{matched['path']} found (governance.bugTriage enabled)")
        else:
            add_check(
                "workflows.bugTriage",
                "WARN",
                f"governance.bugTriage.enabled is true but {bug_wf} is missing",
                'Run "taskdock init --with-bug-triage" to scaffold the bug triage caller workflow.',
            )
    if cfg and cfg.get("prGuard", {}).get("enabled"):
        guard_wf = ".github/workflows/taskdock-pr-guard.yml"
        matched = find_workflow_for_slot(target_dir, scanned_workflows, guard_wf, "reusable-pr-guard.yml")
        if matched:
            add_check(
                "workflows.prGuard",
                "PASS",
                f"{matched['path']} found (governance.prGuard enabled, mode={cfg['prGuard'].get('mode', 'warn')})",
            )
        else:
            add_check(
                "workflows.prGuard",
                "WARN",
                f"governance.prGuard.enabled is true but {guard_wf} is missing",
                'Run "taskdock init --with-pr-guard" to scaffold the zero-checkout PR guard workflow.',
            )
    if cfg and cfg.get("taskLint", {}).get("enabled"):
        lint_wf = ".github/workflows/taskdock-task-lint.yml"
        matched = find_workflow_for_slot(target_dir, scanned_workflows, lint_wf, "reusable-task-lint.yml")
        if matched:
            add_check(
                "workflows.taskLint",
                "PASS",
                f"{matched['path']} found (governance.taskLint enabled, mode={cfg['taskLint'].get('mode', 'warn')})",
            )
        else:
            add_check(
                "workflows.taskLint",
                "WARN",
                f"governance.taskLint.enabled is true but {lint_wf} is missing",
                'Run "taskdock init --with-task-lint" to scaffold the agent-ready task lint workflow.',
            )

    # 3. Verify Issue template (configurable via agent.issueTemplate)
    issue_tpl = (cfg or {}).get("issueTemplate") or ".github/ISSUE_TEMPLATE/taskdock-task.yml"
    if (target_dir / issue_tpl).is_file():
        add_check("templates.issue", "PASS", f"{issue_tpl} found")
    else:
        add_check(
            "templates.issue",
            "FAIL",
            f"Missing {issue_tpl}",
            'Run "taskdock init" to scaffold the structured 4-section TaskDock issue template, or set agent.issueTemplate in taskdock.yml.',
        )

    # 4. Verify PR template
    pr_tpl = (cfg or {}).get("prTemplate") or ".github/pull_request_template.md"
    if (target_dir / pr_tpl).is_file():
        add_check("templates.pr", "PASS", f"{pr_tpl} found")
    else:
        add_check(
            "templates.pr",
            "WARN",
            f"PR template not found: {pr_tpl}",
            'Run "taskdock init" to create .github/pull_request_template.md.',
        )

    # 5. Verify AGENTS.md & extra guide files
    if not (target_dir / "AGENTS.md").is_file():
        add_check(
            "agent.guides",
            "FAIL",
            "Missing AGENTS.md",
            'Run "taskdock init" to create AGENTS.md for contributor and AI agent instructions.',
        )
    else:
        extra_guides = [g for g in ((cfg or {}).get("guideFiles") or []) if g != "AGENTS.md"]
        missing_extra = [g for g in extra_guides if not (target_dir / g).is_file()]
        if missing_extra:
            add_check(
                "agent.guides",
                "WARN",
                f"AGENTS.md found, but extra agent.guideFiles missing: {', '.join(missing_extra)}",
                "Create the listed guide files or remove them from agent.guideFiles in taskdock.yml.",
            )
        else:
            add_check(
                "agent.guides",
                "PASS",
                f"Agent guide file(s) found: {', '.join(['AGENTS.md', *extra_guides])}",
            )

    # 6. Verify git remote origin
    git_repo = detect_github_repo(target_dir)
    if git_repo:
        cfg_repos = (cfg or {}).get("repos") or []
        if cfg_repos and not any(r.lower() == git_repo.lower() for r in cfg_repos):
            add_check(
                "git.remote",
                "WARN",
                f"git origin ({git_repo}) is not listed in taskdock.yml project.repos ({', '.join(cfg_repos)})",
                "Ensure project.repos in taskdock.yml matches your GitHub repository slug.",
            )
        else:
            add_check("git.remote", "PASS", f"git origin remote points to GitHub repo {git_repo}")
    else:
        add_check(
            "git.remote",
            "WARN",
            'No GitHub "origin" git remote detected',
            "Add a GitHub origin remote (git remote add origin https://github.com/<owner>/<repo>.git) or pass --repo.",
        )

    resolved_repo = repo_override or (cfg or {}).get("primaryRepo") or git_repo or ""

    # 7. Local snapshot validation
    source_is_url = bool(source_override and re.match(r"^https?://", source_override, re.IGNORECASE))
    configured_out = (cfg or {}).get("snapshot", {}).get("outputPath") or ""
    configured_local = (target_dir / configured_out) if configured_out else None
    local_portal_data = target_dir / "portal" / "public" / "data" / "community-data.json"
    local_snapshot: Path | None = None
    if source_override and not source_is_url:
        local_snapshot = Path(source_override).resolve()
    elif configured_local is not None and configured_local.is_file():
        local_snapshot = configured_local
    elif local_portal_data.is_file():
        local_snapshot = local_portal_data

    if local_snapshot is not None:
        if not local_snapshot.is_file():
            add_check("snapshot.local", "FAIL", f"Local snapshot file not found: {local_snapshot}")
        else:
            try:
                parsed = json.loads(local_snapshot.read_text(encoding="utf-8"))
                err = validate_snapshot_object(parsed)
                if err:
                    if (
                        repo_mode == "headless"
                        and (cfg or {}).get("snapshot", {}).get("customWorkflow")
                        and not source_override
                        and isinstance(parsed, dict)
                        and "schema" not in parsed
                        and isinstance(parsed.get("tasks"), list)
                    ):
                        add_check(
                            "snapshot.local",
                            "WARN",
                            f"Legacy custom headless snapshot at {local_snapshot} lacks schema: 1 ({len(parsed['tasks'])} tasks)",
                            "Switch snapshot generation to reusable-snapshot.yml or emit schema: 1 to pass strict schema validation.",
                        )
                    else:
                        add_check("snapshot.local", "FAIL", f"Invalid local snapshot ({local_snapshot}): {err}")
                else:
                    add_check(
                        "snapshot.local",
                        "PASS",
                        f"Local community-data.json schema v1 valid ({len(parsed['tasks'])} tasks)",
                    )
            except Exception as exc:
                add_check("snapshot.local", "FAIL", f"Invalid JSON in {local_snapshot}: {exc}")

    # 8. Remote checks (unless --skip-remote / --offline)
    if not skip_remote:
        gh_ready = False
        if not is_gh_available():
            add_check(
                "remote.ghAuth",
                "WARN",
                "GitHub CLI (gh) is not installed or not in PATH; skipping remote label & Pages checks",
                "Install GitHub CLI (https://cli.github.com/) or run with --skip-remote.",
            )
        else:
            auth_res = run_gh(["auth", "status"])
            if auth_res and auth_res.returncode == 0:
                gh_ready = True
                add_check("remote.ghAuth", "PASS", "GitHub CLI (gh) is authenticated")
            else:
                err_text = ((auth_res.stderr or auth_res.stdout) if auth_res else "").strip()
                first_line = err_text.splitlines()[0] if err_text else ""
                add_check(
                    "remote.ghAuth",
                    "FAIL",
                    f"GitHub CLI (gh) is not authenticated{': ' + first_line if first_line else ''}",
                    'Run "gh auth login" to authenticate.',
                )

        if gh_ready and resolved_repo:
            labels_res = run_gh(
                ["label", "list", "--repo", resolved_repo, "--limit", "200", "--json", "name"]
            )
            if labels_res and labels_res.returncode == 0:
                try:
                    existing = json.loads(labels_res.stdout or "[]")
                    existing_set = {
                        str(l.get("name", "")).lower() for l in existing if isinstance(l, dict)
                    }
                    canonical = collect_canonical_labels(cfg)
                    missing_req = [
                        l["name"]
                        for l in canonical
                        if l["required"] and l["name"].lower() not in existing_set
                    ]
                    missing_opt = [
                        l["name"]
                        for l in canonical
                        if not l["required"] and l["name"].lower() not in existing_set
                    ]
                    if missing_req:
                        all_missing = [*missing_req, *missing_opt]
                        add_check(
                            "remote.labels",
                            "FAIL",
                            f"Missing required TaskDock labels on {resolved_repo}: {', '.join(all_missing)}",
                            f'Run "taskdock init --github --repo {resolved_repo}" to sync canonical labels.',
                        )
                    elif missing_opt:
                        add_check(
                            "remote.labels",
                            "WARN",
                            f"Core status labels present on {resolved_repo}, missing recommended label(s): {', '.join(missing_opt)}",
                            f'Run "taskdock init --github --repo {resolved_repo}" to sync all labels.',
                        )
                    else:
                        add_check(
                            "remote.labels",
                            "PASS",
                            f"All {len(canonical)} canonical TaskDock labels exist on {resolved_repo}",
                        )
                except Exception as exc:
                    add_check(
                        "remote.labels",
                        "WARN",
                        f"Could not parse labels response for {resolved_repo}: {exc}",
                    )
            else:
                err_text = (labels_res.stderr if labels_res else "gh failed").strip()
                add_check("remote.labels", "WARN", f"Could not inspect labels on {resolved_repo}: {err_text}")

            if repo_mode == "headless":
                add_check(
                    "remote.pages",
                    "PASS",
                    "Skipped GitHub Pages build_type=workflow check (mode: headless — existing site hosting preserved)",
                )
            else:
                pages_res = run_gh(["api", f"repos/{resolved_repo}/pages"])
                if pages_res and pages_res.returncode == 0:
                    try:
                        pages_data = json.loads(pages_res.stdout or "{}")
                        if pages_data.get("build_type") == "workflow":
                            add_check(
                                "remote.pages",
                                "PASS",
                                f"GitHub Pages enabled with build_type=workflow ({pages_data.get('html_url') or resolved_repo})",
                            )
                        else:
                            add_check(
                                "remote.pages",
                                "FAIL",
                                f"GitHub Pages build_type is \"{pages_data.get('build_type') or 'unknown'}\", expected \"workflow\"",
                                f'Run "taskdock init --github --repo {resolved_repo}" or switch Settings -> Pages -> Source to "GitHub Actions".',
                            )
                    except Exception as exc:
                        add_check("remote.pages", "WARN", f"Could not parse GitHub Pages API response: {exc}")
                else:
                    err_text = ((pages_res.stderr or pages_res.stdout) if pages_res else "").strip()
                    if re.search(r"\b404\b|Not Found", err_text, re.IGNORECASE):
                        add_check(
                            "remote.pages",
                            "FAIL",
                            f"GitHub Pages is not enabled on {resolved_repo}",
                            f'Run "taskdock init --github --repo {resolved_repo}" or enable GitHub Pages (GitHub Actions) in Settings -> Pages.',
                        )
                    else:
                        first_line = err_text.splitlines()[0] if err_text else "gh api error"
                        add_check(
                            "remote.pages",
                            "WARN",
                            f"Could not verify GitHub Pages status on {resolved_repo}: {first_line}",
                        )
        elif gh_ready and not resolved_repo:
            add_check(
                "remote.repo",
                "WARN",
                "Could not determine repository slug for remote GitHub checks",
                "Pass --repo <owner/repo> or configure project.repos in taskdock.yml.",
            )

        snap_cfg = (cfg or {}).get("snapshot") or {}
        snapshot_wf_output = (
            detect_snapshot_workflow_output(target_dir, scanned_workflows)
            if repo_mode == "headless"
            else ""
        )
        if source_is_url:
            snapshot_url = source_override
        elif snap_cfg.get("publicUrl"):
            snapshot_url = snap_cfg["publicUrl"]
        elif repo_mode == "headless":
            if resolved_repo and snapshot_wf_output in ("branch", "both"):
                snapshot_url = build_raw_branch_data_url(
                    resolved_repo,
                    snap_cfg.get("branch") or "taskdock-data",
                    snap_cfg.get("outputPath") or "community-data.json",
                )
            else:
                snapshot_url = ""
        elif resolved_repo:
            snapshot_url = build_pages_data_url(resolved_repo, (cfg or {}).get("basePath", ""))
        else:
            snapshot_url = ""

        if snapshot_url:
            def _validate_fetched_snapshot(raw_body: str, via_note: str = "") -> None:
                try:
                    parsed = json.loads(raw_body)
                except json.JSONDecodeError as exc:
                    add_check("remote.snapshot", "FAIL", f"Invalid JSON at {snapshot_url}: {exc}")
                    return
                err = validate_snapshot_object(parsed)
                if err:
                    add_check(
                        "remote.snapshot",
                        "FAIL",
                        f"Invalid community-data.json at {snapshot_url}: {err}",
                    )
                else:
                    add_check(
                        "remote.snapshot",
                        "PASS",
                        f"Live community-data.json schema v1 healthy ({len(parsed['tasks'])} tasks) at {snapshot_url}{via_note}",
                    )

            try:
                req = urllib.request.Request(snapshot_url, headers={"Accept": "application/json"})
                with urllib.request.urlopen(req, timeout=8) as resp:
                    body = resp.read().decode("utf-8", errors="replace")
                _validate_fetched_snapshot(body)
            except urllib.error.HTTPError as exc:
                add_check(
                    "remote.snapshot",
                    "WARN",
                    f"Live community-data.json unreachable (HTTP {exc.code}) at {snapshot_url}",
                    'Run the "TaskDock Headless Snapshot" workflow or configure snapshot.publicUrl in taskdock.yml.'
                    if repo_mode == "headless"
                    else 'Trigger the "TaskDock Portal" workflow after enabling GitHub Pages.',
                )
            except Exception as exc:
                raw_info = parse_raw_github_url(snapshot_url) or (
                    {
                        "repo": resolved_repo,
                        "ref": snap_cfg.get("branch") or "taskdock-data",
                        "filePath": (snap_cfg.get("outputPath") or "community-data.json").lstrip("/"),
                    }
                    if (repo_mode == "headless" and resolved_repo and snapshot_wf_output in ("branch", "both"))
                    else None
                )
                gh_fallback = fetch_raw_snapshot_via_gh(raw_info) if (raw_info and gh_ready) else None
                if gh_fallback and gh_fallback.get("ok"):
                    _validate_fetched_snapshot(gh_fallback["text"], " (via gh api fallback)")
                elif gh_fallback and gh_fallback.get("status") == 404:
                    add_check(
                        "remote.snapshot",
                        "WARN",
                        f"Live community-data.json unreachable (HTTP 404 via gh api) at {snapshot_url}",
                        'Run the "TaskDock Headless Snapshot" workflow or configure snapshot.publicUrl in taskdock.yml.'
                        if repo_mode == "headless"
                        else 'Trigger the "TaskDock Portal" workflow after enabling GitHub Pages.',
                    )
                else:
                    add_check(
                        "remote.snapshot",
                        "WARN",
                        f"Could not fetch live community-data.json at {snapshot_url}: {exc}",
                        "Check network/proxy settings (e.g. HTTPS_PROXY), ensure gh is authenticated, or run with --skip-remote.",
                    )
        elif repo_mode == "headless":
            add_check(
                "remote.snapshot",
                "PASS",
                "Headless artifact-only snapshot mode (no public HTTP endpoint configured; pass --source <url|file> or set snapshot.publicUrl to probe)",
            )

    summary = {
        "pass": sum(1 for c in checks if c["status"] == "PASS"),
        "warn": sum(1 for c in checks if c["status"] == "WARN"),
        "fail": sum(1 for c in checks if c["status"] == "FAIL"),
    }
    ok = summary["fail"] == 0

    if as_json:
        print(
            json.dumps(
                {
                    "ok": ok,
                    "mode": repo_mode,
                    "targetDir": str(target_dir),
                    "repo": resolved_repo or None,
                    "skipRemote": skip_remote,
                    "summary": summary,
                    "checks": checks,
                },
                indent=2,
                ensure_ascii=False,
            )
        )
    else:
        suffix = ", remote checks skipped" if skip_remote else ""
        print(f"TaskDock Doctor ({target_dir}{suffix})\n")
        for check in checks:
            print(f"[{check['status']}] {check['id']}: {check['message']}")
            if check.get("hint"):
                print(f"       hint: {check['hint']}")
        print(
            f"\nSummary: {summary['pass']} passed, {summary['warn']} warning(s), {summary['fail']} failed."
        )

    return 0 if ok else 1


def build_issue_template_content(
    existing_cfg: dict[str, Any] | None,
    fallback_verify_cmd: str = "",
) -> tuple[str, str]:
    primary_avail_label = (
        ((existing_cfg or {}).get("labels") or {}).get("available") or ["status: available"]
    )[0]
    track_options: list[str] = []
    seen_track_opts: set[str] = set()
    for tr in (existing_cfg or {}).get("tracks") or []:
        t_labels = tr.get("labels") or []
        opt = str((t_labels[0] if t_labels else tr.get("key")) or "").strip()
        if opt and opt.lower() not in seen_track_opts:
            seen_track_opts.add(opt.lower())
            track_options.append(opt)
    if not track_options:
        track_options.append("track: core")
    track_options_yaml = "\n".join(f"        - {json.dumps(opt, ensure_ascii=False)}" for opt in track_options)
    issue_template_path = (existing_cfg or {}).get("issueTemplate") or ".github/ISSUE_TEMPLATE/taskdock-task.yml"
    verify_cmd = str((existing_cfg or {}).get("defaultVerifyCmd") or fallback_verify_cmd or "# test command").strip()
    verify_lines = "\n".join(f"        {ln}" for ln in verify_cmd.splitlines())

    issue_template = f"""name: "[Task] Community Task"
description: "Create a structured AI-friendly community task tracked by TaskDock"
title: "[Task] "
labels: [{json.dumps(primary_avail_label, ensure_ascii=False)}]
body:
  - type: dropdown
    id: track
    attributes:
      label: "Track / 所属赛道"
      description: "Synced from tracks in taskdock.yml"
      options:
{track_options_yaml}
    validations:
      required: false
  - type: textarea
    id: goal
    attributes:
      label: Goal
      description: "Clear objective and expected outcome"
      placeholder: "Describe what should be implemented or fixed."
    validations:
      required: true
  - type: textarea
    id: entries
    attributes:
      label: Entry Files
      description: "Key files or directories contributors and AI agents should read/edit first"
      value: |
        - path/to/file
    validations:
      required: true
  - type: textarea
    id: checklist
    attributes:
      label: Checklist
      description: "Concrete acceptance criteria"
      value: |
        - [ ] Implement the change
        - [ ] Add or update tests
    validations:
      required: true
  - type: textarea
    id: verify
    attributes:
      label: Verify Command
      description: "Local verification command (synced from agent.defaultVerifyCmd in taskdock.yml)"
      value: |
        ```sh
{verify_lines}
        ```
    validations:
      required: true
"""
    return (issue_template_path, issue_template)


def build_files(
    repo: str,
    name: str,
    locale: str,
    accent: str,
    ref: str,
    with_bug_triage: bool = False,
    headless: bool = False,
    minimal: bool = False,
    snapshot_output: str = "artifact",
    default_branch: str = "main",
    description: str = "",
    default_verify_cmd: str = "",
    with_pr_guard: bool = False,
    with_task_lint: bool = False,
    existing_cfg: dict[str, Any] | None = None,
) -> tuple[list[tuple[str, str]], str]:
    repo_short = repo.split("/")[1] if "/" in repo else "project"
    base_path = f"/{repo_short}/"
    detected_desc = (description or "").strip()
    verify_cmd_clean = (default_verify_cmd or "").strip()
    tagline_zh = detected_desc or f"{name} 开源社区任务与协作工作台"
    tagline_en = detected_desc or f"{name} open-source community tasks & collaboration"
    claim_cmds = ["/认领", "/claim", "/领"] if locale == "zh-CN" else ["/claim", "/认领", "/领"]
    unclaim_cmds = (
        ["/取消认领", "/unclaim", "/释放", "/放弃"]
        if locale == "zh-CN"
        else ["/unclaim", "/取消认领", "/释放", "/放弃"]
    )
    claim_cmds_yaml = "\n".join(f"    - {c}" for c in claim_cmds)
    unclaim_cmds_yaml = "\n".join(f"    - {c}" for c in unclaim_cmds)
    snapshot_public_url = (
        build_raw_branch_data_url(repo, "taskdock-data", "data/community-data.json")
        if (headless and snapshot_output in ("branch", "both"))
        else ""
    )

    bug_triage_yaml = (
        """  bugTriage:
    enabled: true
    triggerLabels:
      - "bug"
    triageCommands:
      - /triage
      - /转任务
    targetLabel: "status: available"
    includeInPortal: true
"""
        if with_bug_triage
        else ""
    )
    pr_guard_yaml = (
        """  prGuard:
    enabled: true
    mode: warn
    autoClose: false
    exemptMaintainers: true
"""
        if with_pr_guard
        else ""
    )
    task_lint_yaml = (
        """  taskLint:
    enabled: true
    mode: warn
    checkEntryPaths: true
    allowNewMarker: "(new)"
"""
        if with_task_lint
        else ""
    )
    mode_and_snapshot_yaml = (
        f"""mode: headless

snapshot:
  outputPath: data/community-data.json
  branch: taskdock-data
  publicUrl: {json.dumps(snapshot_public_url, ensure_ascii=False)}

"""
        if headless
        else ""
    )
    portal_style_yaml = (
        ""
        if headless
        else f"""  accentColor: "{accent}"
  basePath: {base_path}
"""
    )

    taskdock_yml = f"""schema: 1

{mode_and_snapshot_yaml}project:
  name: {json.dumps(name, ensure_ascii=False)}
  tagline:
    zh-CN: {json.dumps(tagline_zh, ensure_ascii=False)}
    en: {json.dumps(tagline_en, ensure_ascii=False)}
  locale: {locale}
{portal_style_yaml}  repos:
    - {repo}
  links:
    docs: https://github.com/{repo}#readme
    discussions: https://github.com/{repo}/discussions
    releases: https://github.com/{repo}/releases

governance:
  claimCommands:
{claim_cmds_yaml}
  unclaimCommands:
{unclaim_cmds_yaml}
  remindAfterDays: 7
  releaseAfterDays: 10
  labels:
    available:
      - "status: available"
      - "状态: 可认领"
      - "help wanted"
      - "good first issue"
    claimed:
      - "status: claimed"
      - "状态: 开发中"
    blocked:
      - "status: blocked"
      - "status: discussing"
      - "状态: 阻塞"
      - "状态: 待讨论"
    goodFirst:
      - "good first issue"
      - "难度: 新手友好"
    advanced:
      - "difficulty: advanced"
      - "难度: 进阶"
    bug:
      - "bug"
{bug_triage_yaml}{pr_guard_yaml}{task_lint_yaml}
agent:
  guideFiles:
    - AGENTS.md
  prTemplate: .github/pull_request_template.md
  defaultVerifyCmd: {json.dumps(verify_cmd_clean, ensure_ascii=False)}

tracks:
  - key: core
    label:
      zh-CN: "核心功能"
      en: "Core"
    description:
      zh-CN: "核心模块实现与测试"
      en: "Core implementation and tests"
    labels:
      - "track: core"
    keywords:
      - "src/"

roadmap:
  - id: v0-1
    tag: v0.1
    title:
      zh-CN: "社区协作启动"
      en: "Community Workbench Launch"
    description:
      zh-CN: "基于 TaskDock 的透明任务大厅、认领自动化与 AI 上下文包"
      en: "Transparent task board, claim automation, and AI context packs"
    status: active
    tracks:
      - core
"""

    wf_claim = f"""name: TaskDock Claim Helper

on:
  issue_comment:
    types: [ created ]

permissions:
  contents: read
  issues: write

jobs:
  claim:
    uses: hitszosa/taskdock/.github/workflows/reusable-claim.yml@{ref}
    secrets: inherit
"""

    wf_stale = f"""name: TaskDock Stale Claims

on:
  schedule:
    - cron: '0 2 * * *'
  workflow_dispatch:

permissions:
  contents: read
  issues: write
  pull-requests: read

jobs:
  stale:
    uses: hitszosa/taskdock/.github/workflows/reusable-stale-claims.yml@{ref}
    secrets: inherit
"""

    wf_reconcile = f"""name: TaskDock Reconciler

on:
  issues:
    types: [ assigned, unassigned, labeled, unlabeled, closed, reopened ]
  schedule:
    - cron: '17 */6 * * *'
  workflow_dispatch:

permissions:
  contents: read
  issues: write
  pull-requests: read

jobs:
  reconcile:
    uses: hitszosa/taskdock/.github/workflows/reusable-reconcile.yml@{ref}
    with:
      taskdock_ref: {ref}
    secrets: inherit
"""

    wf_hygiene = f"""name: TaskDock PR Hygiene

on:
  pull_request:
    types: [ opened, edited, synchronize, reopened ]

permissions:
  contents: read
  pull-requests: read

jobs:
  hygiene:
    uses: hitszosa/taskdock/.github/workflows/reusable-pr-hygiene.yml@{ref}
    with:
      taskdock_ref: {ref}
    secrets: inherit
"""

    wf_portal = f"""name: TaskDock Portal

on:
  push:
    branches: [ {default_branch} ]
  pull_request:
    branches: [ {default_branch} ]
  issues:
    types: [ opened, edited, closed, reopened, labeled, unlabeled, assigned, unassigned ]
  schedule:
    - cron: '0 */6 * * *'
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write
  issues: read
  pull-requests: read

jobs:
  portal:
    uses: hitszosa/taskdock/.github/workflows/reusable-portal-publish.yml@{ref}
    with:
      taskdock_ref: {ref}
      deploy: ${{{{ github.event_name != 'pull_request' }}}}
    secrets: inherit
"""

    wf_bug_triage = f"""name: TaskDock Bug Triage

on:
  issues:
    types: [ opened, labeled ]
  issue_comment:
    types: [ created ]

permissions:
  contents: read
  issues: write

jobs:
  bug-triage:
    uses: hitszosa/taskdock/.github/workflows/reusable-bug-triage.yml@{ref}
    with:
      config_path: taskdock.yml
"""

    issue_template_path, issue_template = build_issue_template_content(existing_cfg, verify_cmd_clean)

    pr_template = """## Summary
- Closes #<issue-number>

## Verification
- Command run: `...`
- Result: pass / fail
"""

    verify_inline = f" (`{verify_cmd_clean}`)" if verify_cmd_clean else ""
    agents_md = f"""# AGENTS.md — {name}

This repository uses **TaskDock** for community task coordination.

## Task Protocol
Every community task issue follows a 4-section Markdown format:
1. `### Goal` (or `### 目标`)
2. `### Entry Files` (or `### 入口文件`)
3. `### Checklist` (or `### 验收清单`)
4. `### Verify Command` (or `### 验证命令`)

## Contributor Workflow
1. Comment `{claim_cmds[0]}` (or `{claim_cmds[1]}`) on an available issue.
2. Keep changes strictly scoped to the issue Goal and Entry Files.
3. Run the Verify Command locally{verify_inline} and paste the output in your PR (`Closes #<number>`).
4. Never commit `.env`, private keys, tokens, or personal files.
"""

    snapshot_contents_perm = "read" if snapshot_output == "artifact" else "write"
    snapshot_cancel = "true" if snapshot_output == "artifact" else "false"
    wf_snapshot = f"""name: TaskDock Headless Snapshot

on:
  push:
    branches: [ {default_branch} ]
    paths:
      - 'taskdock.yml'
      - '.github/workflows/taskdock-snapshot.yml'
  issues:
    types: [ opened, edited, closed, reopened, labeled, unlabeled, assigned, unassigned ]
  schedule:
    - cron: '0 */6 * * *'
  workflow_dispatch:

permissions:
  contents: {snapshot_contents_perm}
  issues: read
  pull-requests: read

concurrency:
  group: taskdock-snapshot-${{{{ github.repository }}}}
  cancel-in-progress: {snapshot_cancel}

jobs:
  snapshot:
    uses: hitszosa/taskdock/.github/workflows/reusable-snapshot.yml@{ref}
    with:
      taskdock_ref: {ref}
      output: {snapshot_output}
      output_path: data/community-data.json
      branch: taskdock-data
    secrets: inherit
"""

    wf_pr_guard = f"""name: TaskDock PR Guard

on:
  pull_request_target:
    types: [ opened, edited, synchronize, reopened, ready_for_review, labeled, unlabeled ]

permissions:
  contents: read
  pull-requests: write
  issues: write

jobs:
  guard:
    uses: hitszosa/taskdock/.github/workflows/reusable-pr-guard.yml@{ref}
    with:
      config_path: taskdock.yml
      taskdock_ref: {ref}
    secrets: inherit
"""

    wf_task_lint = f"""name: TaskDock Task Lint

on:
  issues:
    types: [ opened, edited, labeled, reopened ]

permissions:
  contents: read
  issues: write

jobs:
  lint:
    uses: hitszosa/taskdock/.github/workflows/reusable-task-lint.yml@{ref}
    with:
      config_path: taskdock.yml
      taskdock_ref: {ref}
    secrets: inherit
"""

    files: list[tuple[str, str]] = [
        ("taskdock.yml", taskdock_yml),
        (".github/workflows/taskdock-claim.yml", wf_claim),
    ]
    if not minimal:
        files.extend(
            [
                (".github/workflows/taskdock-stale.yml", wf_stale),
                (".github/workflows/taskdock-reconcile.yml", wf_reconcile),
                (".github/workflows/taskdock-pr-hygiene.yml", wf_hygiene),
            ]
        )
    files.append(
        (".github/workflows/taskdock-snapshot.yml", wf_snapshot)
        if headless
        else (".github/workflows/taskdock-portal.yml", wf_portal)
    )
    if with_bug_triage:
        files.append((".github/workflows/taskdock-bug-triage.yml", wf_bug_triage))
    if with_pr_guard:
        files.append((".github/workflows/taskdock-pr-guard.yml", wf_pr_guard))
    if with_task_lint:
        files.append((".github/workflows/taskdock-task-lint.yml", wf_task_lint))
    files.extend(
        [
            (issue_template_path, issue_template),
            (".github/pull_request_template.md", pr_template),
            ("AGENTS.md", agents_md),
        ]
    )
    return (files, issue_template_path)


def run_sync(
    target_dir: Path,
    repo_override: str = "",
    sync_github: bool = False,
    dry_run: bool = False,
) -> int:
    existing_cfg = read_taskdock_config(target_dir) if target_dir.is_dir() else None
    if not existing_cfg:
        print(f'Error: taskdock.yml not found in {target_dir}. Run "init_taskdock.py init" first.', file=sys.stderr)
        return 1
    repo = repo_override or existing_cfg.get("primaryRepo") or detect_github_repo(target_dir)
    if sync_github and (not repo or not re.match(r"^[^/\s]+/[^/\s]+$", repo)):
        print(
            f"Error: Could not determine valid GitHub repo '{repo}'. Pass --repo owner/repo.",
            file=sys.stderr,
        )
        return 1
    locale = existing_cfg.get("locale") or "zh-CN"
    issue_template_path, issue_template = build_issue_template_content(existing_cfg)
    out_path = target_dir / issue_template_path
    exists = out_path.exists()

    if dry_run:
        print(f"[dry-run] would {'update' if exists else 'write'} {issue_template_path}")
    else:
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(issue_template, encoding="utf-8")
        print(f"[sync]  {issue_template_path}" if exists else f"[write] {issue_template_path}")

    if sync_github:
        _, rc = run_github_bootstrap(
            repo=repo,
            target_dir=target_dir,
            locale=locale,
            seed_starter=False,
            dry_run=dry_run,
            headless=existing_cfg.get("mode") == "headless",
            skip_pages=True,
        )
        if rc != 0:
            return rc

    if dry_run:
        print(f"\n[dry-run] Sync preview complete for {target_dir}. No local files were written.")
    else:
        print(f"\nTaskDock sync complete ({existing_cfg.get('mode', 'full')} mode) in {target_dir}")
    return 0


def main(argv: list[str] | None = None) -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    if hasattr(sys.stderr, "reconfigure"):
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")

    raw_args = list(sys.argv[1:] if argv is None else argv)
    subcommand = ""
    if raw_args and raw_args[0] in ("init", "sync", "doctor"):
        subcommand = raw_args.pop(0)

    parser = argparse.ArgumentParser(
        description="Initialize TaskDock in a repository, sync templates/labels, or run doctor diagnostics."
    )
    parser.add_argument("--doctor", action="store_true", help="Run TaskDock doctor diagnostics")
    parser.add_argument("--repo", default="", help="GitHub owner/repo slug")
    parser.add_argument("--name", default="", help="Project display name")
    parser.add_argument("--locale", default="", choices=["", "zh-CN", "en"], help="Default locale")
    parser.add_argument("--accent", default="#2563EB", help="Accent hex color (#RRGGBB)")
    parser.add_argument("--ref", default=DEFAULT_REF, help="TaskDock workflow ref")
    parser.add_argument("--dir", default=".", help="Target directory")
    parser.add_argument(
        "--headless",
        action="store_true",
        help="Initialize in headless mode (reusable-snapshot.yml, preserves existing site/Pages)",
    )
    parser.add_argument(
        "--minimal",
        action="store_true",
        help="Scaffold only the 2 core workflows (claim + portal/snapshot)",
    )
    parser.add_argument(
        "--snapshot-output",
        default="",
        choices=["", "artifact", "branch", "both"],
        help="Headless snapshot distribution mode (default: artifact)",
    )
    parser.add_argument(
        "--with-bug-triage",
        action="store_true",
        help="Also scaffold taskdock-bug-triage.yml and enable governance.bugTriage",
    )
    parser.add_argument(
        "--with-pr-guard",
        action="store_true",
        help="Also scaffold taskdock-pr-guard.yml and enable governance.prGuard",
    )
    parser.add_argument(
        "--with-task-lint",
        action="store_true",
        help="Also scaffold taskdock-task-lint.yml and enable governance.taskLint",
    )
    parser.add_argument(
        "--sync-templates",
        "--sync-template",
        dest="sync_templates",
        action="store_true",
        help="Refresh the Issue Form template (tracks + defaultVerifyCmd) from taskdock.yml",
    )
    parser.add_argument(
        "--github",
        action="store_true",
        help="Bootstrap GitHub labels (and Pages in full mode) via gh CLI",
    )
    parser.add_argument(
        "--seed-starter",
        "--seed-task",
        dest="seed_starter",
        action="store_true",
        help="Seed a first structured 4-section [Task] issue via gh",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Preview planned local file writes and GitHub commands without mutating disk or remote",
    )
    parser.add_argument(
        "--skip-remote",
        "--offline",
        dest="skip_remote",
        action="store_true",
        help="Skip remote gh / GitHub API / live snapshot checks in doctor mode",
    )
    parser.add_argument("--source", default="", help="Override community-data.json URL or file for doctor")
    parser.add_argument("--json", action="store_true", help="Output doctor diagnostics as JSON")
    parser.add_argument("-y", "--yes", action="store_true", help="Non-interactive mode")
    parser.add_argument("-f", "--force", action="store_true", help="Overwrite existing files")
    args = parser.parse_args(raw_args)

    target_dir = Path(args.dir).resolve()

    if subcommand == "doctor" or args.doctor:
        return run_doctor(
            target_dir=target_dir,
            skip_remote=args.skip_remote,
            repo_override=args.repo,
            source_override=args.source,
            as_json=args.json,
        )

    if subcommand == "sync":
        return run_sync(
            target_dir=target_dir,
            repo_override=args.repo,
            sync_github=args.github,
            dry_run=args.dry_run,
        )

    existing_cfg = read_taskdock_config(target_dir) if target_dir.is_dir() else None
    detected = detect_project_defaults(target_dir)
    effective_headless = bool(args.headless or (existing_cfg and existing_cfg.get("mode") == "headless"))
    snapshot_output = args.snapshot_output or (
        (
            detect_snapshot_workflow_output(target_dir)
            or ("branch" if ((existing_cfg or {}).get("snapshot") or {}).get("publicUrl") else "artifact")
        )
        if (effective_headless and existing_cfg)
        else "artifact"
    )
    locale = args.locale or (existing_cfg or {}).get("locale") or "zh-CN"

    repo = (
        args.repo
        or (existing_cfg or {}).get("primaryRepo")
        or (detect_github_repo(target_dir) if target_dir.is_dir() else "")
        or "owner/project"
    )
    if not re.match(r"^[^/\s]+/[^/\s]+$", repo):
        print(f"Error: Invalid --repo '{repo}', expected 'owner/repo'", file=sys.stderr)
        return 1
    if not effective_headless and not re.match(r"^#[0-9a-fA-F]{6}$", args.accent):
        print(f"Error: Invalid --accent '{args.accent}', expected #RRGGBB", file=sys.stderr)
        return 1

    name = args.name or (existing_cfg or {}).get("name") or repo.split("/")[1]
    files, issue_template_path = build_files(
        repo,
        name,
        locale,
        args.accent,
        args.ref,
        with_bug_triage=args.with_bug_triage,
        headless=effective_headless,
        minimal=args.minimal,
        snapshot_output=snapshot_output,
        default_branch=detected["defaultBranch"],
        description=detected["description"],
        default_verify_cmd=detected["verifyCmd"],
        with_pr_guard=args.with_pr_guard,
        with_task_lint=args.with_task_lint,
        existing_cfg=existing_cfg,
    )

    if not args.dry_run:
        target_dir.mkdir(parents=True, exist_ok=True)

    for rel_path, content in files:
        out_path = target_dir / rel_path
        exists = out_path.exists()
        is_syncable_tpl = rel_path == issue_template_path
        should_overwrite = bool(args.force or (args.sync_templates and is_syncable_tpl))

        if args.dry_run:
            if exists and not should_overwrite:
                print(f"[dry-run] would skip {rel_path} (already exists)")
            elif exists:
                print(f"[dry-run] would update {rel_path}")
            else:
                print(f"[dry-run] would write {rel_path}")
            continue

        if exists and not should_overwrite:
            print(f"[skip]  {rel_path} (already exists; pass --force to overwrite)")
            if is_syncable_tpl and existing_cfg and existing_cfg.get("tracks"):
                try:
                    current_text = out_path.read_text(encoding="utf-8")
                    if current_text.replace("\r\n", "\n").strip() != content.replace("\r\n", "\n").strip():
                        print(
                            f'[hint]  {rel_path} differs from taskdock.yml; run "init_taskdock.py sync" (or "--sync-templates") to refresh it.'
                        )
                except OSError:
                    pass
            continue
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(content, encoding="utf-8")
        print(f"[sync]  {rel_path}" if (exists and args.sync_templates and not args.force) else f"[write] {rel_path}")

    if args.github or args.seed_starter:
        _, rc = run_github_bootstrap(
            repo=repo,
            target_dir=target_dir,
            locale=locale,
            seed_starter=args.seed_starter,
            dry_run=args.dry_run,
            headless=effective_headless,
        )
        if rc != 0:
            return rc

    if args.dry_run:
        print(f"\n[dry-run] Preview complete for {target_dir}. No local files were written.")
        return 0

    mode_desc = f"{'headless' if effective_headless else 'full'}{', minimal' if args.minimal else ''}"
    print(f"\nTaskDock initialized ({mode_desc} mode) in {target_dir}")
    if effective_headless and snapshot_output in ("branch", "both"):
        raw_url = build_raw_branch_data_url(repo, "taskdock-data", "data/community-data.json")
        print("\nEmbed <taskdock-board> into any HTML / VitePress / Docusaurus / Astro page:")
        print('  <script type="module" src="https://hitszosa.github.io/taskdock/embed/taskdock-board.js"></script>')
        print(f'  <taskdock-board src="{raw_url}" locale="auto" theme="auto"></taskdock-board>')
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
