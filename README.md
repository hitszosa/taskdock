# TaskDock

[中文文档](./README.zh-CN.md) · [Live Dogfooding Portal](https://kajimi16.github.io/taskdock/) · [Data Contract](./docs/data-contract.md)

**AI-native open-source community workbench**: turn plain GitHub Issues into a zero-server task board where contributors pair with AI coding agents (`Claude Code`, `Cursor`, `Codex`, `Antigravity`), claim tasks without collisions, verify locally, and land clean PRs.

> Proven in production on [OH-MY-HITA](https://kajimi16.github.io/OH-MY-HITA/), where an external contributor picked up the workbench task packs on launch night and shipped **6 green cross-platform PRs in one evening**.

---

## Why TaskDock?

Most open-source repositories only offer raw GitHub Issues plus a long `CONTRIBUTING.md`. First-time contributors (and their AI coding agents) don't know which files to touch, how to test safely, or whether someone else is already working on an issue.

TaskDock adds **zero servers** and **zero database hosting**—everything runs natively on GitHub Issues, GitHub Actions Reusable Workflows, and GitHub Pages:

1. **Single-file Config (`taskdock.yml`)**: Declare brand colors, bilingual tracks (`zh-CN` / `en`), multi-repo aggregation, roadmap stages, and AI guide files.
2. **Bilingual Claim & Governance Workflows**: Comment `/claim` or `/认领` to self-assign; `/unclaim` or `/取消认领` to release; automatic stale nudges (7d), auto-release (10d), and label state self-healing.
3. **4-Section Human & AI Task Protocol**: Issues naturally parse into `Goal`, `Entry Files`, `Checklist`, and `Verify Command`—rendered on the portal and copied in one click as an AI Agent Task Pack.
4. **PR Hygiene & Privacy Guardrails**: Enforce Semantic PR titles, run `gitleaks`, and block sensitive files/campus/user PII automatically.
5. **Bilingual Editorial Portal (`zh-CN` / `en`)**: Config-driven task board, roadmap progress, contributor badge wall (`first-merge`, `multi-track`, `cross-repo`, `core-builder`), plus an open [`community-data.json`](./docs/data-contract.md) contract if you bring your own custom site.

---

## Quick Start (60 Seconds, Existing Repo)

### 1. Bootstrap config, workflows & GitHub settings in one command
Using Node.js (>= 18):
```sh
npx github:kajimi16/taskdock init --github --seed-starter
```
Or using zero-dependency Python 3:
```sh
curl -sSL https://raw.githubusercontent.com/kajimi16/taskdock/v0.1/scripts/init_taskdock.py -o init_taskdock.py
python3 init_taskdock.py --github --seed-starter
```

> Tip: Add `--with-bug-triage` to also enable the optional bug-to-task triage workflow, or `--dry-run` to preview the exact `gh` commands before running them.

This generates:
- `taskdock.yml`
- Thin caller workflows in `.github/workflows/taskdock-*.yml` referencing `kajimi16/taskdock/.github/workflows/reusable-*.yml@v0.1`
- `.github/ISSUE_TEMPLATE/taskdock-task.yml`, `.github/pull_request_template.md`, `AGENTS.md`
- Canonical GitHub labels (`status:*`, `good first issue`, `difficulty: advanced`, `track:*`, `bug`), GitHub Pages (`GitHub Actions` build type), and an optional starter 4-section `[Task]` issue via `gh`.

### 2. Commit, Push & Verify Health with `taskdock doctor`
Commit and push the generated files, then run end-to-end diagnostics:
```sh
npx github:kajimi16/taskdock doctor
```
See [CLI Reference](./docs/cli-reference.md) for all flags (`--skip-remote`, `--json`, `list`, `prompt`, `claim`).

---

## Development & Self-Hosting Check

```sh
python3 -B engine/config.py --check taskdock.yml
python3 -B -m unittest discover -s engine/tests -v
node cli/test_cli.mjs
python3 -B engine/pii_guard.py --all --config taskdock.yml
cd portal && npm ci && VITE_BASE_PATH=/taskdock/ npm run build
```

MIT License · [LICENSE](./LICENSE)
