# Optional Bug-to-Task Triage Workflow

TaskDock provides an opt-in reusable workflow (`.github/workflows/reusable-bug-triage.yml`) that turns incoming GitHub bug reports into claimable TaskDock tasks using `GITHUB_TOKEN` only—with zero external servers and zero checkout overhead.

## How It Works

When enabled in `taskdock.yml`, `reusable-bug-triage.yml` listens to:

1. **Label triggers** (`issues` `labeled` / `opened`): fires when an issue receives any label listed in `governance.bugTriage.triggerLabels` (defaults to `governance.labels.bug`, i.e., `["bug"]`).
2. **Comment command triggers** (`issue_comment` `created`): fires when a repository maintainer or collaborator with triage/write permission comments a command listed in `governance.bugTriage.triageCommands` (defaults to `["/triage", "/转任务"]`).

When triggered on an open, unblocked, unassigned issue:

- **Idempotent labeling**: adds `governance.bugTriage.targetLabel` (defaults to the primary available label, `"status: available"`) only if not already present.
- **4-section protocol check**: inspects the issue body for the 4 TaskDock headings (`Goal` / `背景与目标`, `Entry Files` / `推荐入口`, `Checklist` / `验收标准`, `Verify Command` / `验证命令`).
- **Deduplicated template reminder**: if any of the 4 sections are missing or empty, posts a single localized (`zh-CN` / `en`) comment with a copy-pasteable 4-section template tagged with `<!-- taskdock-bug-triage-reminder -->`. Repeated labeling or `/triage` commands will never duplicate comments or cause workflow loops.

## Configuration (`taskdock.yml`)

`governance.bugTriage` is optional and 100% backwards-compatible with TaskDock schema v1. If omitted, it defaults to disabled (`enabled: false`) while preserving existing portal bug visibility (`includeInPortal: true`).

```yaml
governance:
  bugTriage:
    enabled: true
    triggerLabels:
      - "bug"
    triageCommands:
      - /triage
      - /转任务
    targetLabel: "status: available"
    includeInPortal: true
```

### Field Reference

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `enabled` | `boolean` | `false` | Opt-in switch. When `false`, `reusable-bug-triage.yml` exits cleanly without modifying issues. |
| `triggerLabels` | `string[]` | `governance.labels.bug` (`["bug"]`) | Issue labels that automatically trigger triage. Set to `[]` for command-only triage (`/triage`). |
| `triageCommands` | `string[]` | `["/triage", "/转任务"]` | Slash commands (case-insensitive) that allow maintainers/triage collaborators to manually promote an issue. |
| `targetLabel` | `string` | Primary `governance.labels.available` (`"status: available"`) | Label added when a bug is triaged into a claimable task. Should be included in `governance.labels.available` so `reusable-claim.yml` and `reusable-reconcile.yml` recognize it. |
| `includeInPortal` | `boolean` | `true` | When `true`, all bug-labeled issues appear on the portal task board (`kind: "bug"`). When `false`, raw untriaged bugs stay off the portal board until promoted with `targetLabel` (or another explicit task/status/track/assignee signal). |

## Caller Workflow Setup

Add `.github/workflows/taskdock-bug-triage.yml` in your repository:

```yaml
name: TaskDock Bug Triage

on:
  issues:
    types: [ labeled ]
  issue_comment:
    types: [ created ]

permissions:
  contents: read
  issues: write

jobs:
  bug-triage:
    uses: hitszosa/taskdock/.github/workflows/reusable-bug-triage.yml@main
    with:
      config_path: taskdock.yml
```

> Tip: If you also want newly opened issues that already carry a `bug` label (e.g., from an Issue Form) to be triaged automatically, use `types: [ opened, labeled ]` under `on.issues`.

## Idempotency & Compatibility with `reusable-reconcile.yml`

`reusable-bug-triage.yml` is designed to work alongside `reusable-claim.yml` and `reusable-reconcile.yml` without label thrashing or infinite loops:

- **No self-trigger loops**: adding `targetLabel` (e.g., `status: available`) does not re-trigger triage because `labeled` events only act when the added label matches `triggerLabels` and differs from `targetLabel`.
- **Safe with active claims**: issues that already have assignees or a `claimed` label (`status: claimed`) are never re-labeled as `status: available`.
- **Safe with blocked / closed issues**: closed issues and issues with a `blocked` / `discussing` label are skipped so `reusable-reconcile.yml` never fights the triage workflow.
- **Zero duplicate comments**: HTML markers (`<!-- taskdock-bug-triage-reminder -->` and `<!-- taskdock-bug-triage-ready -->`) guarantee comments are posted at most once per issue.
