"""Configurable privacy & secret hygiene scanner for TaskDock repositories."""

from __future__ import annotations

import argparse
import re
import subprocess
import sys
from pathlib import Path
from typing import Dict, List, Optional, Pattern, Tuple

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from engine.config import ConfigError, load_config

BLOCKED_FILENAMES = {
    ".env",
    ".env.local",
    ".env.production",
    "local.properties",
    "id_rsa",
    "id_ed25519",
    "credentials.json",
    "service-account.json",
}

BLOCKED_EXTENSIONS = {".jks", ".keystore", ".p12", ".pfx", ".pem"}

BUILTIN_SECRET_PATTERNS: List[Tuple[str, Pattern[str]]] = [
    ("GitHub classic token", re.compile(r"gh[pousr]_[A-Za-z0-9]{20,}")),
    ("GitHub fine-grained token", re.compile(r"github_pat_[A-Za-z0-9_]{20,}")),
    ("Private key PEM block", re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----")),
    ("AWS access key", re.compile(r"\bAKIA[0-9A-Z]{16}\b")),
]

IGNORED_PATHS = {"engine/pii_guard.py", "engine/tests/test_engine.py"}


def check_filename(rel_path: str) -> Optional[str]:
    norm = rel_path.replace("\\", "/")
    p = Path(norm)
    if p.name in BLOCKED_FILENAMES:
        return f"blocked sensitive filename: {norm}"
    if p.suffix.lower() in BLOCKED_EXTENSIONS:
        return f"blocked sensitive extension: {norm}"
    return None


def scan_text(
    rel_path: str,
    text: str,
    custom_patterns: List[Pattern[str]],
) -> List[str]:
    norm = rel_path.replace("\\", "/")
    if norm in IGNORED_PATHS:
        return []
    violations: List[str] = []
    for lineno, line in enumerate(text.splitlines(), start=1):
        for label, pat in BUILTIN_SECRET_PATTERNS:
            if pat.search(line):
                violations.append(f"{norm}:{lineno}: matched {label}")
        for pat in custom_patterns:
            if pat.search(line):
                violations.append(f"{norm}:{lineno}: matched privacy.blockedPatterns ({pat.pattern})")
    return violations


def load_custom_patterns(config_path: str) -> List[Pattern[str]]:
    if not config_path or not Path(config_path).is_file():
        return []
    try:
        cfg = load_config(config_path)
    except ConfigError:
        return []
    return [re.compile(p) for p in cfg.get("privacy", {}).get("blockedPatterns", [])]


def git_files(args: List[str]) -> List[str]:
    out = subprocess.check_output(["git", *args], text=True, encoding="utf-8", errors="replace")
    return [ln.strip() for ln in out.splitlines() if ln.strip()]


def main(argv: List[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="TaskDock privacy and secret hygiene guard")
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--staged", action="store_true", help="Scan staged files")
    mode.add_argument("--diff-range", help="Scan changed lines/files in git range BASE...HEAD")
    mode.add_argument("--all", action="store_true", help="Scan all tracked + non-ignored files")
    parser.add_argument("--config", default="taskdock.yml", help="Optional taskdock.yml path")
    args = parser.parse_args(argv)

    custom_patterns = load_custom_patterns(args.config)
    violations: List[str] = []

    if args.staged:
        files = git_files(["diff", "--cached", "--name-only", "--diff-filter=ACM"])
        for rel in files:
            fn_err = check_filename(rel)
            if fn_err:
                violations.append(fn_err)
                continue
            p = Path(rel)
            if p.is_file():
                violations.extend(scan_text(rel, p.read_text(encoding="utf-8", errors="ignore"), custom_patterns))
    elif args.diff_range:
        files = git_files(["diff", "--name-only", "--diff-filter=ACM", args.diff_range])
        for rel in files:
            fn_err = check_filename(rel)
            if fn_err:
                violations.append(fn_err)
        diff = subprocess.check_output(
            ["git", "diff", "-U0", args.diff_range],
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        cur_file = ""
        for line in diff.splitlines():
            if line.startswith("+++ b/"):
                cur_file = line[6:]
            elif line.startswith("+") and not line.startswith("+++") and cur_file:
                violations.extend(scan_text(cur_file, line[1:], custom_patterns))
    else:
        for p in Path(".").rglob("*"):
            if not p.is_file():
                continue
            rel = p.as_posix()
            if any(part in p.parts for part in (".git", "node_modules", "__pycache__", "dist", ".tmp")):
                continue
            fn_err = check_filename(rel)
            if fn_err:
                violations.append(fn_err)
                continue
            if p.suffix.lower() in {".png", ".jpg", ".jpeg", ".gif", ".ico", ".woff", ".woff2", ".zip"}:
                continue
            violations.extend(scan_text(rel, p.read_text(encoding="utf-8", errors="ignore"), custom_patterns))

    if violations:
        print("pii_guard FAILED:", file=sys.stderr)
        for v in violations:
            print(f"  - {v}", file=sys.stderr)
        return 1
    print("pii_guard: OK (no sensitive files or leaks detected)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
