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
| `taskdock init` | Scaffold `taskdock.yml`, thin reusable workflows, issue/PR templates, and `AGENTS.md` |
| `taskdock list` | Fetch `community-data.json` and print a filtered table (or JSON) of tasks |
| `taskdock prompt <issue>` | Print the exact AI Agent Task Pack for an issue (matching the web portal) |
| `taskdock claim <issue>` | Post a claim command via `gh issue comment` (or print fallback command & URL) |

---

## Snapshot Auto-Resolution (`--source`)

`list`, `prompt`, and `claim` load task metadata from `community-data.json` using the following resolution order:

1. Explicit `--source <url-or-file>`: accepts either a local file path or an `http://` / `https://` URL.
2. Local build output: `<dir>/portal/public/data/community-data.json` (where `<dir>` defaults to `.`).
3. Repository config: reads `project.repos[0]` (and optional `project.basePath`) from `<dir>/taskdock.yml` to construct `https://<owner>.github.io/<repo>/data/community-data.json`.
4. Git remote fallback: detects `owner/repo` from `git remote get-url origin` and constructs `https://<owner>.github.io/<repo>/data/community-data.json`.

---

## `taskdock init`

Bootstrap TaskDock configuration and GitHub Actions workflows in a repository.

```sh
taskdock init [options]
```

### Options
- `--repo <owner/repo>`: GitHub repository slug (auto-detected from `git remote origin` if omitted).
- `--name <name>`: Project display name (defaults to repository name).
- `--locale <zh-CN|en>`: Default portal locale (default: `zh-CN`).
- `--accent <#RRGGBB>`: Brand accent hex color (default: `#2563EB`).
- `--ref <git-ref>`: Reusable workflow ref to pin (default: `v0.1`).
- `--dir <path>`: Target directory (default: `.`).
- `-y, --yes`: Skip interactive prompts and use defaults.
- `-f, --force`: Overwrite existing files.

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
