# TaskDock CLI Reference

The TaskDock CLI (`cli/bin/taskdock.mjs`) requires **Node.js >= 18** and has **zero runtime dependencies**. Contributors and maintainers can run it directly in any terminal or inside AI coding agent workflows (`Claude Code`, `Cursor`, `Codex`, `Antigravity`).

```sh
# Run directly via npx from GitHub
npx github:hitszosa/taskdock <command> [options]

# Or locally inside a TaskDock checkout
node cli/bin/taskdock.mjs <command> [options]
```

---

## Commands Overview

| Command | Purpose |
|---|---|
| `taskdock init` | Scaffold `taskdock.yml` (auto-detecting description, verify command & default branch), reusable workflows (or `--minimal` 2-workflow profile), split 4-section Issue Form template, `AGENTS.md`, and optionally bootstrap GitHub labels/Pages/starter task |
| `taskdock sync` | Sync the Issue Form template (`tracks` dropdown + `agent.defaultVerifyCmd`) and optionally GitHub labels from `taskdock.yml` without touching workflows or GitHub Pages (warns on obsolete `track:*` labels) |
| `taskdock doctor` | Validate `taskdock.yml`, workflows (including custom filenames & `--minimal` setups), templates, `AGENTS.md`, `git remote`, GitHub labels/Pages, and live `community-data.json` schema v1 health (with `gh api` fallback when system proxy blocks `fetch`) |
| `taskdock list` | Fetch `community-data.json` and print a filtered table (or JSON) of tasks |
| `taskdock prompt <issue>` | Print the exact AI Agent Task Pack for an issue (matching the web portal and `<taskdock-board>`) |
| `taskdock claim <issue>` | Post a claim command via `gh issue comment` (or print fallback command & URL) |
| `taskdock seed --file <path>` | Bulk-validate and idempotently create structured 4-section `[Task]` issues from a JSON or Markdown file via `gh` |

### General Options
- `-v, --version`: Print the installed TaskDock CLI version (e.g. `0.3.4`) and exit with code `0`.
- `-h, --help`: Print CLI usage and options help.

---

## Snapshot Auto-Resolution (`--source`)

`list`, `prompt`, `claim`, and `doctor` load task metadata from `community-data.json` using the following resolution order:

1. Explicit `--source <url-or-file>`: accepts either a local file path or an `http://` / `https://` URL.
2. Configured local output path (`snapshot.outputPath` in `<dir>/taskdock.yml`) or `<dir>/portal/public/data/community-data.json`.
3. Configured `snapshot.publicUrl` in `<dir>/taskdock.yml`.
4. In `mode: headless` with `snapshot.branch`, constructs `https://raw.githubusercontent.com/<owner>/<repo>/<branch>/<outputPath>`.
5. Repository config: reads `project.repos[0]` (and optional `project.basePath`) from `<dir>/taskdock.yml` to construct `https://<owner>.github.io/<basePath>data/community-data.json`.
6. Git remote fallback: detects `owner/repo` from `git remote get-url origin` and constructs `https://<owner>.github.io/<repo>/data/community-data.json`.

---

## `taskdock init`

Bootstrap TaskDock configuration, GitHub Actions workflows, and (optionally) GitHub repository settings in one command.

```sh
taskdock init [options]
```

### Options
- `--repo <owner/repo>`: GitHub repository slug (auto-detected from `taskdock.yml` or `git remote origin` if omitted).
- `--name <name>`: Project display name (defaults to repository name).
- `--locale <zh-CN|en>`: Default portal locale (default: `zh-CN`).
- `--accent <#RRGGBB>`: Brand accent hex color (default: `#2563EB`; optional in `--headless` mode).
- `--ref <git-ref>`: Reusable workflow ref to pin (default: `v0.3`).
- `--dir <path>`: Target directory (default: `.`).
- `--headless`: Initialize in `mode: headless` (scaffolds `.github/workflows/taskdock-snapshot.yml` instead of `taskdock-portal.yml`, adds `snapshot:` config with auto-populated `publicUrl` for `branch`/`both`, and preserves existing custom websites / GitHub Pages settings). Re-running `init` on an existing headless repo automatically inherits `mode: headless`.
- `--minimal`: Minimal workflow footprint — scaffolds only the **2 core workflows** (`taskdock-claim.yml` + `taskdock-portal.yml` or `taskdock-snapshot.yml`), omitting `stale`, `reconcile`, and `pr-hygiene` (still passes `taskdock doctor` with a single informational `WARN`).
- `--snapshot-output <artifact|branch|both>`: Distribution mode for `taskdock-snapshot.yml` in headless mode (default: `artifact`). When `branch` or `both` is selected, auto-populates `snapshot.publicUrl` and prints a ready-to-paste `<taskdock-board>` embed snippet.
- `--with-bug-triage`: Also scaffold `.github/workflows/taskdock-bug-triage.yml` (referencing `reusable-bug-triage.yml@<ref>`) and enable `governance.bugTriage.enabled: true` in `taskdock.yml`.
- `--with-pr-guard`: Also scaffold `.github/workflows/taskdock-pr-guard.yml` (zero-checkout `pull_request_target` Anti-Slop gate referencing `reusable-pr-guard.yml@<ref>`) and enable `governance.prGuard` in `warn` mode.
- `--with-task-lint`: Also scaffold `.github/workflows/taskdock-task-lint.yml` (referencing `reusable-task-lint.yml@<ref>`) and enable `governance.taskLint` in `warn` mode.
- `--sync-templates` (alias `--sync-template`): Refresh `.github/ISSUE_TEMPLATE/taskdock-task.yml` (or configured `agent.issueTemplate`) so its `Track` dropdown and `Verify Command` stay synced with `taskdock.yml`, without overwriting `taskdock.yml`, `AGENTS.md`, or workflows (or use the dedicated `taskdock sync` subcommand).
- `--github`: Bootstrap GitHub repository settings via `gh` CLI (or print exact fallback commands if `gh` is missing):
  - Idempotently creates/syncs canonical TaskDock labels (`status: available`, `status: claimed`, `status: blocked`, `good first issue`, `difficulty: advanced`, `bug`, plus `track:*` labels derived from `taskdock.yml`) and prints cleanup hints for any obsolete remote `track:*` labels.
  - In `full` mode, enables or updates GitHub Pages with `build_type=workflow` (`GitHub Actions`) via `gh api`. In `--headless` mode, **skips GitHub Pages mutation** so existing site hosting is never overwritten.
- `--seed-starter` (alias `--seed-task`): Creates an initial structured 4-section `[Task]` issue on GitHub (idempotently skipping if already created; implies `--github`).
- `--dry-run`: **Fully side-effect free preview** — prints planned local file actions (`would write` / `would skip` / `would update`) and exact `gh` commands without writing any local files or executing remote API calls.
- `-y, --yes`: Skip interactive prompts and use defaults.
- `-f, --force`: Overwrite existing files.

### Examples
```sh
# 60-second full bootstrap: local files + Anti-Slop guardrails + GitHub labels & Pages + starter task
npx github:hitszosa/taskdock init --with-pr-guard --with-task-lint --github --seed-starter

# Headless mode with CORS-ready data branch + <taskdock-board> embed snippet
npx github:hitszosa/taskdock init --headless --snapshot-output branch --with-pr-guard --with-task-lint --github

# Headless minimal onboarding (only 2 core workflows: claim + snapshot)
npx github:hitszosa/taskdock init --headless --minimal --snapshot-output branch --github

# After editing custom tracks or defaultVerifyCmd in taskdock.yml, sync template + GitHub labels safely
npx github:hitszosa/taskdock sync --github

# Side-effect free preview (writes zero local files and runs zero remote gh calls)
npx github:hitszosa/taskdock init --repo owner/repo --github --seed-starter --dry-run --yes

# Python 3 zero-dependency fallback (same flags & subcommands supported)
python3 scripts/init_taskdock.py --with-pr-guard --with-task-lint --github --dry-run --yes
python3 scripts/init_taskdock.py sync --github --dry-run
```

---

## `taskdock sync`

Safely sync your Issue Form template (`tracks` dropdown + `agent.defaultVerifyCmd`) and optionally GitHub labels after editing `taskdock.yml`. Unlike `init`, `sync` never touches workflows, `taskdock.yml`, `AGENTS.md`, or GitHub Pages settings, and prints cleanup hints if obsolete `track:*` labels remain on GitHub.

```sh
taskdock sync [--dir <path>] [--repo <owner/repo>] [--github] [--dry-run]
```

### Options
- `--dir <path>`: Target repository directory (default: `.`).
- `--repo <owner/repo>`: Override repository slug for GitHub label sync.
- `--github`: Sync canonical labels via `gh label create --force` (skipping Pages) and warn about obsolete remote `track:*` labels.
- `--dry-run`: Preview template and label sync actions without writing local files or calling GitHub.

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
- `--json`: Output a machine-readable JSON diagnostics report (`{ ok, mode, targetDir, repo, skipRemote, summary, checks }`).

### Checks Performed
- **Local checks (always run)**:
  - `taskdock.yml` presence & schema validation (calls `engine/config.py --check` when available, otherwise runs built-in structural validation).
  - Required workflows in `.github/workflows/`: matches either canonical `taskdock-*.yml` filenames **or** any existing workflow referencing the corresponding `reusable-*.yml` (e.g. `issue-claim.yml` calling `reusable-claim.yml`). In `mode: headless`, existing custom `reconcile`/`pr-hygiene` workflows are reported as `WARN` rather than `FAIL`.
  - Issue template (`agent.issueTemplate`, default `.github/ISSUE_TEMPLATE/taskdock-task.yml`), PR template, and `AGENTS.md` (plus extra `agent.guideFiles`).
  - `git remote get-url origin` detection and match against `taskdock.yml`.
  - Local `community-data.json` schema v1 check (`snapshot.outputPath`, `portal/public/data/community-data.json`, or `--source <file>`).
- **Remote checks (skipped with `--skip-remote` / `--offline`)**:
  - `gh auth status` authentication check.
  - Repository labels check against canonical labels derived from `taskdock.yml`.
  - GitHub Pages `build_type: workflow` verification via `gh api repos/<owner>/<repo>/pages` (automatically skipped with `PASS` in `mode: headless`).
  - Live `community-data.json` HTTP probe and schema v1 validation (automatically falls back to `gh api repos/<owner>/<repo>/contents/<path>?ref=<branch>` when direct `fetch()` fails behind a system proxy).

### Examples
```sh
# Full local + GitHub + live portal health check
taskdock doctor

# Offline / CI check with JSON report
taskdock doctor --dir . --skip-remote --json

# Python 3 zero-dependency fallback (supports both `doctor` subcommand and `--doctor` flag)
python3 scripts/init_taskdock.py doctor --dir . --skip-remote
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

---

## `taskdock prompt <issue-number>`

Generate the AI Agent Task Pack for `<issue-number>` (accepts `2` or `#2`). Output is written cleanly to stdout with no extra banner so it can be piped directly to a clipboard tool or AI agent; multi-line `Verify Command` blocks are uniformly indented.

```sh
taskdock prompt <issue-number> [--source <url-or-file>] [--locale <zh-CN|en>] [--mode <pure|cli>]
```

### Options
- `--source <url-or-file>`: Local path or HTTP(S) URL to `community-data.json`.
- `--locale <zh-CN|en>`: Prompt language (defaults to `project.locale` in the snapshot, or `zh-CN`).
- `--mode <pure|cli>`:
  - `pure` (default): Prints goal, guidelines, entry files (with Anti-Slop scope rules), checklist, verify command, and PR verification proof instructions.
  - `cli`: Prepends step `0` with the exact `gh issue comment` claim command.
- `--repo <owner/repo>`: Disambiguate when a multi-repo snapshot contains the same issue number in more than one repository.
- `--cmd <command>`: Override the claim command shown in `cli` mode (defaults to `governance.claimCommands[0]` or `/claim`).
- `--dir <path>`: Base directory for local auto-resolution (default: `.`).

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

---

## `taskdock seed --file <path>`

Cold-start bulk importer for creating multiple structured 4-section `[Task]` issues cleanly, with built-in 4-section pre-validation, automatic track label mapping from `taskdock.yml`, duplicate title skipping (idempotent), and configurable throttling (`--delay`) to keep GitHub Actions calm.

```sh
taskdock seed --file <tasks.json|tasks.md> [--repo <owner/repo>] [--delay <ms>] [--dry-run] [--dir <path>]
```

### Options
- `--file <path>`: Path to a `.json` or `.md` batch task file (required).
- `--repo <owner/repo>`: Target repository slug (auto-resolved from `taskdock.yml` or `git remote origin`).
- `--delay <ms>`: Delay in milliseconds between issue creations (default: `1500`).
- `--dry-run`: Validate every task and preview exact `gh issue create` commands without calling GitHub.
- `--dir <path>`: Repository directory for auto-resolving `taskdock.yml` and `git remote` (default: `.`).

### Supported Formats

#### JSON (`tasks.json`)
```json
[
  {
    "title": "Add dark mode contrast tests",
    "track": "portal",
    "difficulty": "good-first",
    "milestone": "v0.4",
    "goal": "Ensure dark mode contrast passes WCAG AA across task cards.",
    "entries": ["portal/src/index.css", "portal/src/components/TaskBoard.tsx"],
    "checklist": ["Verify contrast ratio >= 4.5:1", "Build portal cleanly"],
    "verifyCmd": "cd portal && npm run build"
  }
]
```

#### Markdown (`tasks.md`, tasks separated by `---`)
````markdown
# [Task] Add dark mode contrast tests
track: portal
difficulty: good-first
milestone: v0.4

### Goal
Ensure dark mode contrast passes WCAG AA across task cards.

### Entry Files
- `portal/src/index.css`
- `portal/src/components/TaskBoard.tsx`

### Checklist
- [ ] Verify contrast ratio >= 4.5:1
- [ ] Build portal cleanly

### Verify Command
```sh
cd portal && npm run build
```
````

### Examples
```sh
# Validate and preview all tasks before creating anything on GitHub
npx github:hitszosa/taskdock seed --file tasks.json --dry-run

# Create tasks idempotently with a 2-second interval between issues
npx github:hitszosa/taskdock seed --file tasks.md --delay 2000
```
