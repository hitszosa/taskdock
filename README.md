# TaskDock

[中文文档](./README.zh-CN.md) · [Live Dogfooding Portal](https://kajimi16.github.io/taskdock/) · [Embeddable `<taskdock-board>`](./docs/embed-board.md) · [Data Contract](./docs/data-contract.md) · [CLI Reference](./docs/cli-reference.md)

**AI-native open-source community workbench**: turn plain GitHub Issues into a zero-server task board where contributors pair with AI coding agents (`Claude Code`, `Cursor`, `Codex`, `Antigravity`), claim tasks without collisions, pass deterministic **Anti-Slop PR Guardrails**, and land clean PRs—at **$0 server cost and $0 LLM API cost**.

> Proven in production on [OH-MY-HITA](https://kajimi16.github.io/OH-MY-HITA/), where an external contributor picked up the workbench task packs on launch night and shipped **6 green cross-platform PRs in one evening**.

---

## Why TaskDock?

Most open-source repositories face two opposite problems in the AI era:
1. Good contributors (and their AI coding agents) don't know which files to touch, how to verify safely, or whether someone else already claimed an issue.
2. Maintainers are flooded by **AI slop PRs**—unclaimed drive-by PRs, scope drift into unrelated files/CI workflows, and untested boilerplate.

TaskDock solves both natively on GitHub Issues, GitHub Actions Reusable Workflows, and GitHub Pages (**zero servers, zero LLM keys**):

1. **Single-file Config (`taskdock.yml`)**: Declare tracks, bilingual copy (`zh-CN` / `en`), multi-repo aggregation, roadmap milestones, privacy rules, and guard policies.
2. **Bilingual Claim & Self-Healing Governance**: Comment `/claim` or `/认领` to self-assign; `/unclaim` or `/取消认领` to release; automatic stale nudges (7d), auto-release (10d), and label/closed-PR state reconciliation (`reconcile`).
3. **Anti-Slop PR Guardrails (`v0.2`)**:
   - **Zero-Checkout `reusable-pr-guard.yml`** (`pull_request_target` pure GitHub API—no Pwn Request risk): enforces **Claim-before-PR**, **Scope Drift & High-Risk Redlines** against Issue `Entry Files`, **Verification Proof** (rejects untouched PR template placeholders), and optional **`VOUCHED.td` (Trustdown)** explicit trust lists with `off | warn | enforce` rollout modes.
   - **Agent-Ready Task Lint (`reusable-task-lint.yml`)**: validates that open task Issues include all 4 sections and verifies `Entry Files` exist on the default branch (with `(new)` marker & fuzzy path suggestions).
   - **Sandboxed PR Hygiene (`reusable-pr-hygiene.yml`)**: Semantic PR titles + `gitleaks` + extensible `pii_guard.py`.
4. **First-Class Headless Mode (`mode: headless`) & Embeddable `<taskdock-board>` (`v0.3`)**: Already have a custom website or docs portal (OH-MY-HITA, VitePress, Docusaurus, Astro, Hugo)? Run `reusable-snapshot.yml` to publish [`community-data.v1.schema.json`](./docs/schema/community-data.v1.schema.json) without touching GitHub Pages—and optionally embed the zero-dependency Shadow DOM [`<taskdock-board>`](./docs/embed-board.md) component (~10.4 KB gzip, zero `innerHTML`) in one HTML line.
5. **Bilingual Portal + Zero-Dependency CLI**: Built-in `zh-CN` / `en` portal with AI Task Packs, milestone/Agent-Ready signals, and contributor badges—plus `taskdock init / doctor / list / prompt / claim` via Node >= 18 or Python 3.

---

## Quick Start (60 Seconds, Existing Repo)

### Full Mode (Governance + Built-in GitHub Pages Portal)
Using Node.js (>= 18):
```sh
npx github:kajimi16/taskdock init --with-pr-guard --with-task-lint --github --seed-starter
```
Or using zero-dependency Python 3:
```sh
curl -sSL https://raw.githubusercontent.com/kajimi16/taskdock/v0.3/scripts/init_taskdock.py -o init_taskdock.py
python3 init_taskdock.py --with-pr-guard --with-task-lint --github --seed-starter
```

### Headless Mode + One-Line `<taskdock-board>` Embed (Preserves Existing Site)
```sh
npx github:kajimi16/taskdock init --headless --snapshot-output branch --with-pr-guard --with-task-lint --github
```
Then drop `<taskdock-board>` into any VitePress, Docusaurus, Astro, or static HTML page ([full guide](./docs/embed-board.md)):
```html
<script type="module" src="https://kajimi16.github.io/taskdock/embed/taskdock-board.js"></script>
<taskdock-board
  src="https://raw.githubusercontent.com/<owner>/<repo>/taskdock-data/data/community-data.json"
  locale="auto"
  theme="auto"
></taskdock-board>
```

> Tip: Add `--with-bug-triage` to enable automatic bug-to-task triage, or `--dry-run` to preview exact `gh` commands before running them.

This generates:
- `taskdock.yml` (referencing reusable workflows pinned at `@v0.3`)
- Thin caller workflows in `.github/workflows/taskdock-*.yml`
- `.github/ISSUE_TEMPLATE/taskdock-task.yml`, `.github/pull_request_template.md`, `AGENTS.md`
- Canonical GitHub labels (and GitHub Pages in `full` mode; skipped automatically in `headless` mode)

### Commit, Push & Verify Health with `taskdock doctor`
```sh
npx github:kajimi16/taskdock doctor
```
`doctor` works for both fresh repos and existing repos with custom workflow filenames or custom `agent.issueTemplate`. See [CLI Reference](./docs/cli-reference.md) for all commands (`init`, `doctor`, `list`, `prompt`, `claim`).

---

## Development & Self-Hosting Check

```sh
python3 -B engine/config.py --check taskdock.yml
python3 -B engine/schema_check.py portal/public/data/community-data.json
python3 -B -m unittest discover -s engine/tests -v
node cli/test_cli.mjs
python3 -B engine/pii_guard.py --all --config taskdock.yml
cd portal && npm ci && VITE_BASE_PATH=/taskdock/ npm run build
cd .. && node board/build.mjs && node --test board/tests/board.test.mjs
```

MIT License · [LICENSE](./LICENSE)
