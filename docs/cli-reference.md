# TaskDock CLI Reference

The TaskDock CLI (`cli/bin/taskdock.mjs`) requires **Node.js >= 18** and has **zero runtime dependencies**. Contributors can run it directly in any terminal or inside AI coding agent workflows (`Claude Code`, `Cursor`, `Codex`, `Antigravity`).

```sh
# Run directly via npx from GitHub
npx github:kajimi16/taskdock <command> [options]

# Or locally inside a TaskDock checkout
node cli/bin/taskdock.mjs <command> [options]
```

---

## Commands Overview

| Command | Purpose |
|---|---|
| `taskdock init` | Scaffold `taskdock.yml`, thin reusable workflows, templates, `AGENTS.md`, and optionally bootstrap GitHub labels/Pages/starter task |
| `taskdock doctor` | Validate `taskdock.yml`, workflows, templates, `AGENTS.md`, `git remote`, GitHub labels/Pages, and live `community-data.json` schema v1 health |
| `taskdock list` | Fetch `community-data.json` and print a filtered table (or JSON) of tasks |
| `taskdock prompt <issue>` | Print the exact AI Agent Task Pack for an issue (matching the web portal) |
| `taskdock claim <issue>` | Post a claim command via `gh issue comment` (or print fallback command & URL) |

---

## Snapshot Auto-Resolution (`--source`)

`list`, `prompt`, `claim`, and `doctor` load task metadata from `community-data.json` using the following resolution order:

1. Explicit `--source <url-or-file>`: accepts either a local file path or an `http://` / `https://` URL.
2. Local build output: `<dir>/portal/public/data/community-data.json` (where `<dir>` defaults to `.`).
3. Repository config: reads `project.repos[0]` (and optional `project.basePath`) from `<dir>/taskdock.yml` to construct `https://<owner>.github.io/<repo>/data/community-data.json`.
4. Git remote fallback: detects `owner/repo` from `git remote get-url origin` and constructs `https://<owner>.github.io/<repo>/data/community-data.json`.

---

## `taskdock init`

Bootstrap TaskDock configuration, GitHub Actions workflows, and (optionally) GitHub repository settings in one command.

```sh
taskdock init [options]
```

### Options
- `--repo <owner/repo>`: GitHub repository slug (auto-detected from `git remote origin` if omitted).
- `--name <name>`: Project display name (defaults to repository name).
- `--locale <zh-CN|en>`: Default portal locale (default: `zh-CN`).
- `--accent <#RRGGBB>`: Brand accent hex color (default: `#2563EB`; optional in `--headless` mode).
- `--ref <git-ref>`: Reusable workflow ref to pin (default: `v0.1`).
- `--dir <path>`: Target directory (default: `.`).
- `--headless`: Initialize in `mode: headless` (scaffolds `.github/workflows/taskdock-snapshot.yml` instead of `taskdock-portal.yml`, adds `snapshot:` config, and preserves existing custom websites / GitHub Pages settings).
- `--snapshot-output <artifact|branch|both>`: Distribution mode for `taskdock-snapshot.yml` in headless mode (default: `artifact`).
- `--with-bug-triage`: Also scaffold `.github/workflows/taskdock-bug-triage.yml` (referencing `reusable-bug-triage.yml@<ref>`) and enable `governance.bugTriage.enabled: true` in `taskdock.yml`.
- `--with-pr-guard`: Also scaffold `.github/workflows/taskdock-pr-guard.yml` (zero-checkout `pull_request_target` Anti-Slop gate referencing `reusable-pr-guard.yml@<ref>`) and enable `governance.prGuard` in `warn` mode.
- `--with-task-lint`: Also scaffold `.github/workflows/taskdock-task-lint.yml` (referencing `reusable-task-lint.yml@<ref>`) and enable `governance.taskLint` in `warn` mode.
- `--github`: Bootstrap GitHub repository settings via `gh` CLI (or print exact fallback commands if `gh` is missing):
  - Idempotently creates/syncs canonical TaskDock labels (`status: available`, `status: claimed`, `status: blocked`, `good first issue`, `difficulty: advanced`, `bug`, plus `track:*` labels derived from `taskdock.yml`).
  - In `full` mode, enables or updates GitHub Pages with `build_type=workflow` (`GitHub Actions`) via `gh api`. In `--headless` mode, **skips GitHub Pages mutation** so existing site hosting is never overwritten.
- `--seed-starter` (alias `--seed-task`): Creates an initial structured 4-section `[Task]` issue on GitHub (idempotently skipping if already created; implies `--github`).
- `--dry-run`: Print the exact `gh` commands for `--github` / `--seed-starter` without executing any remote API calls.
- `-y, --yes`: Skip interactive prompts and use defaults.
- `-f, --force`: Overwrite existing files.

### Examples
```sh
# 60-second full bootstrap: local files + bug triage + GitHub labels & Pages + starter task
npx github:kajimi16/taskdock init --with-bug-triage --github --seed-starter

# Preview exact GitHub CLI commands without calling GitHub
npx github:kajimi16/taskdock init --repo owner/repo --github --seed-starter --dry-run --yes

# Python 3 zero-dependency fallback (same flags supported)
python3 scripts/init_taskdock.py --with-bug-triage --github --seed-starter --dry-run --yes
```

---

## `taskdock doctor`

Run end-to-end deployment diagnostics on a TaskDock repository with actionable `PASS` / `WARN` / `FAIL` status lines and standard exit codes (`0` when all checks pass or only warnings occur; `1` if any check fails).

```sh
taskdock doctor [--dir <path>] [--skip-remote] [--repo <owner/repo>] [--source <url|file>] [--json]
```

### Options
- `--dir <path>`: Target repository directory (default: `.`).
- `--skip-remote` (alias `--offline`): Run only local repository & config checks without invoking `gh` or making HTTP requests.
- `--repo <owner/repo>`: Override repository slug for remote label/Pages/snapshot checks.
- `--source <url|file>`: Override `community-data.json` URL or local file path to validate against schema v1.
- `--json`: Output a machine-readable JSON diagnostics report (`{ ok, targetDir, repo, skipRemote, summary, checks }`).

### Checks Performed
- **Local checks (always run)**:
  - `taskdock.yml` presence & schema validation (calls `engine/config.py --check` when available, otherwise runs built-in structural validation).
  - Required workflows in `.github/workflows/`: `taskdock-claim.yml`, `taskdock-stale.yml`, `taskdock-reconcile.yml`, `taskdock-pr-hygiene.yml`, plus `taskdock-portal.yml` (in `mode: full`) or `taskdock-snapshot.yml` / `snapshot.customWorkflow` (in `mode: headless`). Optional enabled workflows (`taskdock-bug-triage.yml`, `taskdock-pr-guard.yml`, `taskdock-task-lint.yml`) are verified when enabled in `taskdock.yml`.
  - `.github/ISSUE_TEMPLATE/taskdock-task.yml`, PR template, and `AGENTS.md` (plus extra `agent.guideFiles`).
  - `git remote get-url origin` detection and match against `taskdock.yml`.
  - Local `community-data.json` schema v1 check (`snapshot.outputPath`, `portal/public/data/community-data.json`, or `--source <file>`).
- **Remote checks (skipped with `--skip-remote` / `--offline`)**:
  - `gh auth status` authentication check.
  - Repository labels check against canonical labels derived from `taskdock.yml`.
  - GitHub Pages `build_type: workflow` verification via `gh api repos/<owner>/<repo>/pages` (automatically skipped with `PASS` in `mode: headless`).
  - Live `community-data.json` HTTP probe and schema v1 validation (resolving `--source`, `snapshot.publicUrl`, headless `taskdock-data` raw branch URL, or GitHub Pages URL).

### Examples
```sh
# Full local + GitHub + live portal health check
taskdock doctor

# Offline / CI check with JSON report
taskdock doctor --dir . --skip-remote --json

# Python 3 zero-dependency fallback (supports both `doctor` subcommand and `--doctor` flag)
python3 scripts/init_taskdock.py doctor --dir . --skip-remote
python3 scripts/init_taskdock.py --doctor --dir . --skip-remote --json
```

---

## `taskdock list`

List tasks from `community-data.json` with optional filters.

```sh
taskdock list [--source <url-or-file>] [--track <key>] [--status <available|claimed|blocked|done|all>] [--good-first] [--json]
```

### Options
- `--source <url-or-file>`: Local path or HTTP(S) URL to `community-data.json`.
- `--track <key>`: Filter by track key (case-insensitive, e.g. `cli`, `engine`, `portal`).
- `--status <status>`: Filter by status: `available` (default), `claimed`, `blocked`, `done`, or `all`.
- `--good-first`: Show only tasks with `difficulty: "good-first"`.
- `--json`: Output the filtered array of `CommunityTask` objects as formatted JSON.
- `--dir <path>`: Base directory for local auto-resolution (default: `.`).

### Examples
```sh
# List available tasks from the current repository
taskdock list

# Filter beginner-friendly CLI tasks as JSON
taskdock list --track cli --good-first --json

# Inspect all tasks from a remote GitHub Pages snapshot
taskdock list --source https://kajimi16.github.io/taskdock/data/community-data.json --status all
```

---

## `taskdock prompt <issue-number>`

Generate the AI Agent Task Pack for `<issue-number>` (accepts `2` or `#2`). Output is written cleanly to stdout with no extra banner so it can be piped directly to a clipboard tool or AI agent.

```sh
taskdock prompt <issue-number> [--source <url-or-file>] [--locale <zh-CN|en>] [--mode <pure|cli>]
```

### Options
- `--source <url-or-file>`: Local path or HTTP(S) URL to `community-data.json`.
- `--locale <zh-CN|en>`: Prompt language (defaults to `project.locale` in the snapshot, or `zh-CN`).
- `--mode <pure|cli>`:
  - `pure` (default): Prints goal, guidelines, entry files, checklist, verify command, and PR instructions.
  - `cli`: Prepends step `0` with the exact `gh issue comment` claim command.
- `--repo <owner/repo>`: Disambiguate when a multi-repo snapshot contains the same issue number in more than one repository.
- `--cmd <command>`: Override the claim command shown in `cli` mode (defaults to `governance.claimCommands[0]` or `/claim`).
- `--dir <path>`: Base directory for local auto-resolution (default: `.`).

### Examples
```sh
# Print English AI task pack with claim command prepended
taskdock prompt 2 --locale en --mode cli

# Copy Chinese task pack to clipboard (macOS)
taskdock prompt 2 --locale zh-CN | pbcopy
```

---

## `taskdock claim <issue-number>`

Post the configured claim command to GitHub Issue `<issue-number>` using the GitHub CLI (`gh`). When `--dry-run` is passed or `gh` is not installed in `PATH`, prints the exact `gh issue comment` command and direct browser issue URL instead.

```sh
taskdock claim <issue-number> [--repo <owner/repo>] [--source <url-or-file>] [--cmd </claim>] [--dry-run]
```

### Options
- `--repo <owner/repo>`: Target repository slug (auto-resolved from `--source`, local snapshot, `taskdock.yml`, or `git remote origin` if omitted).
- `--source <url-or-file>`: Local path or HTTP(S) URL to `community-data.json`.
- `--cmd <command>`: Claim command comment body (defaults to `governance.claimCommands[0]` or `/claim`).
- `--dry-run`: Print the exact command and issue URL without posting a comment.
- `--dir <path>`: Base directory for local auto-resolution (default: `.`).

### Examples
```sh
# Preview the claim command without posting
taskdock claim 2 --dry-run

# Claim an issue using an alternate command
taskdock claim 2 --repo kajimi16/taskdock --cmd /认领
```
