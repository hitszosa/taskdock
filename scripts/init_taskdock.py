#!/usr/bin/env python3
"""Zero-dependency Python 3 fallback initializer for TaskDock."""

from __future__ import annotations

import argparse
import re
import subprocess
import sys
from pathlib import Path

DEFAULT_REF = "v0.1"


def detect_github_repo(target_dir: Path) -> str:
    try:
        out = subprocess.check_output(
            ["git", "-C", str(target_dir), "remote", "get-url", "origin"],
            stderr=subprocess.DEVNULL,
            text=True,
        ).strip()
        match = re.search(r"github\.com[:/]([^/\s]+/[^/\s]+?)(?:\.git)?/?$", out)
        return match.group(1) if match else ""
    except Exception:
        return ""


def build_files(repo: str, name: str, locale: str, accent: str, ref: str) -> list[tuple[str, str]]:
    repo_short = repo.split("/")[1] if "/" in repo else "project"
    base_path = f"/{repo_short}/"

    taskdock_yml = f"""schema: 1

project:
  name: "{name}"
  tagline:
    zh-CN: "AI 时代开源社区协作工作台"
    en: "AI-native open-source community workbench"
  locale: {locale}
  accentColor: "{accent}"
  basePath: {base_path}
  repos:
    - {repo}
  links:
    docs: https://github.com/{repo}#readme
    discussions: https://github.com/{repo}/discussions
    releases: https://github.com/{repo}/releases

governance:
  claimCommands:
    - /claim
    - /认领
    - /领
  unclaimCommands:
    - /unclaim
    - /取消认领
    - /释放
    - /放弃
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

agent:
  guideFiles:
    - AGENTS.md
  prTemplate: .github/pull_request_template.md
  defaultVerifyCmd: ""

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
    uses: kajimi16/taskdock/.github/workflows/reusable-claim.yml@{ref}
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
    uses: kajimi16/taskdock/.github/workflows/reusable-stale-claims.yml@{ref}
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

jobs:
  reconcile:
    uses: kajimi16/taskdock/.github/workflows/reusable-reconcile.yml@{ref}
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
    uses: kajimi16/taskdock/.github/workflows/reusable-pr-hygiene.yml@{ref}
    with:
      taskdock_ref: {ref}
    secrets: inherit
"""

    wf_portal = f"""name: TaskDock Portal

on:
  push:
    branches: [ main ]
  pull_request:
    branches: [ main ]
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
    uses: kajimi16/taskdock/.github/workflows/reusable-portal-publish.yml@{ref}
    with:
      taskdock_ref: {ref}
      deploy: ${{{{ github.event_name != 'pull_request' }}}}
    secrets: inherit
"""

    issue_template = """name: "[Task] Community Task"
description: "Create a structured AI-friendly community task tracked by TaskDock"
title: "[Task] "
labels: ["status: available"]
body:
  - type: input
    id: track
    attributes:
      label: Track Label
      description: "Optional track label, e.g. track: core"
      placeholder: "track: core"
  - type: textarea
    id: goal
    attributes:
      label: Goal
      description: "Clear objective and acceptance criteria"
      value: |
        ### Goal
        Describe what should be implemented or fixed.

        ### Entry Files
        - path/to/file

        ### Checklist
        - [ ] Implement the change
        - [ ] Add or update tests

        ### Verify Command
        ```sh
        # test command
        ```
    validations:
      required: true
"""

    pr_template = """## Summary
- Closes #<issue-number>

## Verification
- Command run: `...`
- Result: pass / fail
"""

    agents_md = f"""# AGENTS.md — {name}

This repository uses **TaskDock** for community task coordination.

## Task Protocol
Every community task issue follows a 4-section Markdown format:
1. `### Goal` (or `### 目标`)
2. `### Entry Files` (or `### 入口文件`)
3. `### Checklist` (or `### 验收清单`)
4. `### Verify Command` (or `### 验证命令`)

## Contributor Workflow
1. Comment `/claim` (or `/认领`) on an available issue.
2. Keep changes strictly scoped to the issue Goal and Entry Files.
3. Run the Verify Command locally and paste the output in your PR (`Closes #<number>`).
4. Never commit `.env`, private keys, tokens, or personal files.
"""

    return [
        ("taskdock.yml", taskdock_yml),
        (".github/workflows/taskdock-claim.yml", wf_claim),
        (".github/workflows/taskdock-stale.yml", wf_stale),
        (".github/workflows/taskdock-reconcile.yml", wf_reconcile),
        (".github/workflows/taskdock-pr-hygiene.yml", wf_hygiene),
        (".github/workflows/taskdock-portal.yml", wf_portal),
        (".github/ISSUE_TEMPLATE/taskdock-task.yml", issue_template),
        (".github/pull_request_template.md", pr_template),
        ("AGENTS.md", agents_md),
    ]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Initialize TaskDock in a repository.")
    parser.add_argument("--repo", default="", help="GitHub owner/repo slug")
    parser.add_argument("--name", default="", help="Project display name")
    parser.add_argument("--locale", default="zh-CN", choices=["zh-CN", "en"], help="Default locale")
    parser.add_argument("--accent", default="#2563EB", help="Accent hex color (#RRGGBB)")
    parser.add_argument("--ref", default=DEFAULT_REF, help="TaskDock workflow ref")
    parser.add_argument("--dir", default=".", help="Target directory")
    parser.add_argument("-y", "--yes", action="store_true", help="Non-interactive mode")
    parser.add_argument("-f", "--force", action="store_true", help="Overwrite existing files")
    args = parser.parse_args(argv)

    target_dir = Path(args.dir).resolve()
    target_dir.mkdir(parents=True, exist_ok=True)

    repo = args.repo or detect_github_repo(target_dir) or "owner/project"
    if not re.match(r"^[^/\s]+/[^/\s]+$", repo):
        print(f"Error: Invalid --repo '{repo}', expected 'owner/repo'", file=sys.stderr)
        return 1
    if not re.match(r"^#[0-9a-fA-F]{6}$", args.accent):
        print(f"Error: Invalid --accent '{args.accent}', expected #RRGGBB", file=sys.stderr)
        return 1

    name = args.name or repo.split("/")[1]
    for rel_path, content in build_files(repo, name, args.locale, args.accent, args.ref):
        out_path = target_dir / rel_path
        if out_path.exists() and not args.force:
            print(f"[skip]  {rel_path} (already exists; pass --force to overwrite)")
            continue
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(content, encoding="utf-8")
        print(f"[write] {rel_path}")

    print(f"\nTaskDock initialized in {target_dir}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
