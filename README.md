<div align="center">

# TaskDock

### AI-Native Open-Source Community Workbench — Zero Servers, Zero LLM Cost

[![TaskDock CI](https://img.shields.io/github/actions/workflow/status/hitszosa/taskdock/ci.yml?branch=main&label=CI&style=flat-square)](https://github.com/hitszosa/taskdock/actions/workflows/ci.yml)
[![Latest Tag](https://img.shields.io/github/v/tag/hitszosa/taskdock?label=version&color=2563EB&style=flat-square)](https://github.com/hitszosa/taskdock/tags)
[![Zero Cost](https://img.shields.io/badge/Server_%26_LLM_Cost-%240-10B981?style=flat-square)](#why-taskdock)
[![Embed Size](https://img.shields.io/badge/%3Ctaskdock--board%3E-10.4_KB_gzip-7C3AED?style=flat-square)](./docs/embed-board.md)
[![License: MIT](https://img.shields.io/github/license/hitszosa/taskdock?style=flat-square)](./LICENSE)

[中文文档](./README.zh-CN.md) · [Live Portal](https://hitszosa.github.io/taskdock/) · [`<taskdock-board>` Embed](./docs/embed-board.md) · [Data Contract](./docs/data-contract.md) · [CLI Reference](./docs/cli-reference.md) · [Bug Triage](./docs/bug-triage.md)

</div>

---

**TaskDock** turns plain GitHub Issues into a complete **BYO-Agent** open-source collaboration workbench. Contributors bring their own AI coding agent (`Claude Code`, `Cursor`, `Codex`, `Antigravity`), claim tasks without collisions, copy a structured **AI Agent Task Pack**, verify locally, and pass deterministic **Anti-Slop PR Guardrails**—powered 100% by GitHub Issues, Reusable Workflows, and GitHub Pages.

> [!TIP]
> **Proven in production** on [OH-MY-HITA](https://kajimi16.github.io/OH-MY-HITA/): on launch night, an external contributor picked up the structured AI Task Packs and landed **6 green cross-platform PRs in one evening**.

---

## How It Works

```mermaid
flowchart LR
    A["4-Section Task Issue<br/>Goal · Entry Files · Checklist · Verify"] --> B["Agent-Ready Task Lint<br/>Git Tree path check + (new)"]
    B --> C{"Frontend / Distribution"}
    C -->|mode: full| C1["Built-in Bilingual Portal<br/>GitHub Pages"]
    C -->|mode: headless| C2["reusable-snapshot.yml<br/>Artifact or taskdock-data branch"]
    C2 --> C3["&lt;taskdock-board&gt; (10.4 KB gzip)<br/>or Custom Website"]
    C1 & C3 --> D["Contributor + BYO AI Agent<br/>/claim + Copy AI Task Pack"]
    D --> E["Dual-Layer PR Defense<br/>Zero-Checkout PR Guard + Sandboxed Hygiene"]
    E --> F["Clean Merge<br/>Reconciler Auto-Close + Contributor Badges"]
```

---

## Why TaskDock?

In the AI coding era, open-source repositories hit two opposite bottlenecks:
1. **Good contributors (and their agents)** lack structured entry files, clear checklists, and collision-free claiming.
2. **Maintainers get flooded by AI slop PRs**—unclaimed drive-by PRs, scope drift into unrelated files/CI workflows, and untouched verification templates.

TaskDock solves both with **zero servers, zero databases, and zero LLM API keys**:

| Pillar | What You Get |
|---|---|
| **Single-File Config** | One [`taskdock.yml`](./taskdock.yml) defines tracks, bilingual copy (`zh-CN` / `en`), multi-repo aggregation, roadmap milestones, privacy rules, and guard policies. |
| **Collision-Free Claiming & Self-Healing** | Bilingual `/claim` (`/认领`, `/领`) and `/unclaim` (`/取消认领`) with zero-checkout fast response (~3s), 7-day nudges, 10-day auto-release, label repair, and **merged-PR auto-close** (`reconcile`). |
| **Anti-Slop PR Guardrails** | Zero-checkout `pull_request_target` **PR Guard** (Claim-before-PR, Scope Drift & High-Risk Redlines, Verification Proof, optional `VOUCHED.td`), **Agent-Ready Task Lint**, and sandboxed **PR Hygiene** (Semantic PR + `gitleaks` + `pii_guard.py`). |
| **Headless Mode + `<taskdock-board>`** | Preserve your existing website/Pages with `mode: headless` + versioned [`community-data.v1.schema.json`](./docs/schema/community-data.v1.schema.json), or embed the zero-dependency Shadow DOM [`<taskdock-board>`](./docs/embed-board.md) in 1 line of HTML. |
| **Zero-Dependency CLI & Portal** | Built-in bilingual portal with `milestone` & `Agent-Ready` signals, plus `taskdock init / doctor / list / prompt / claim` (Node >= 18 and Python 3 stdlib fallback). |

---

## Choose Your Integration Mode

| Mode | Best For | GitHub Pages | Snapshot Output | UI Layer |
|---|---|---|---|---|
| **`mode: full`** (Default) | Repos wanting a turnkey community portal | Managed by TaskDock (`build_type=workflow`) | Bundled into portal | Built-in bilingual React portal |
| **`mode: headless` + `<taskdock-board>`** | VitePress, Docusaurus, Astro, Hugo, or static docs sites | **Untouched** | `taskdock-data` branch (CORS-ready) | 1-line Shadow DOM Web Component (~10.4 KB gzip) |
| **`mode: headless` (Data Only)** | Custom sites with bespoke UI (e.g. [OH-MY-HITA](https://kajimi16.github.io/OH-MY-HITA/)) | **Untouched** | Workflow Artifact or branch | Your own frontend consuming `community-data.json` v1 |

---

## Anti-Slop Security & Defense Architecture

TaskDock strictly separates **untrusted code scanning** from **privileged PR governance** to eliminate *Pwn Request* vulnerabilities:

| Workflow | Trigger & Checkout Boundary | Deterministic Checks |
|---|---|---|
| [`reusable-pr-guard.yml`](./.github/workflows/reusable-pr-guard.yml) | `pull_request_target` · **Zero caller checkout** (pure GitHub API; reads `taskdock.yml` & `VOUCHED.td` strictly from `base.ref`) | **Claim-before-PR** (with hijack check & comment grace) · **Scope Drift** vs Issue `Entry Files` (+ companion test/doc allowance & high-risk redlines) · **Verification Proof** (rejects template placeholders) · Optional **`VOUCHED.td`** Trustdown list · `off \| warn \| enforce` rollout |
| [`reusable-task-lint.yml`](./.github/workflows/reusable-task-lint.yml) | `issues` · **Zero caller checkout** (Git Tree API) | Checks 4-section completeness (`Goal / Entry Files / Checklist / Verify Command`) · Verifies `Entry Files` exist on default branch (supports `(new)` marker & fuzzy path suggestions) · In-place sticky comment |
| [`reusable-pr-hygiene.yml`](./.github/workflows/reusable-pr-hygiene.yml) | `pull_request` · **Read-only sandbox** | Semantic PR title validation (customizable `pr_types`) · `gitleaks` secret scan · Extensible `pii_guard.py` (`blockedPatterns`, `skipPrefixes`, `inlineIgnoreMarker`) |

---

## Quick Start (60 Seconds)

### Option A: Full Mode (Governance + Built-in Portal)
```sh
npx github:hitszosa/taskdock init --with-pr-guard --with-task-lint --github --seed-starter
```

<details>
<summary>Using zero-dependency Python 3 instead of Node.js</summary>

```sh
curl -sSL https://raw.githubusercontent.com/hitszosa/taskdock/v0.3/scripts/init_taskdock.py -o init_taskdock.py
python3 init_taskdock.py --with-pr-guard --with-task-lint --github --seed-starter
```

</details>

### Option B: Headless Mode + One-Line `<taskdock-board>` Embed
```sh
npx github:hitszosa/taskdock init --headless --snapshot-output branch --with-pr-guard --with-task-lint --github
```

Drop into any HTML, VitePress, Docusaurus, Astro, or Hugo page ([full embed & theming guide](./docs/embed-board.md)):
```html
<script type="module" src="https://hitszosa.github.io/taskdock/embed/taskdock-board.js"></script>
<taskdock-board
  src="https://raw.githubusercontent.com/<owner>/<repo>/taskdock-data/data/community-data.json"
  locale="auto"
  theme="auto"
></taskdock-board>
```

> [!NOTE]
> - Want a minimal footprint on an existing repo? Pass `--minimal` to scaffold only the **2 core workflows** (`claim` + `snapshot`/`portal`), and add governance workflows later.
> - After editing `tracks` or `agent.defaultVerifyCmd` in `taskdock.yml`, run `npx github:hitszosa/taskdock sync --github` to safely refresh the Issue Form template and GitHub labels (never touches workflows or Pages, and hints about obsolete `track:*` labels).
> - Add `--with-bug-triage` for automatic bug-to-task promotion, or `--dry-run` for a completely side-effect-free preview.

### Verify Health with `taskdock doctor`
```sh
npx github:hitszosa/taskdock doctor
```
`doctor` works for both greenfield repos and existing repos with custom workflow filenames (`reusable-*.yml` reference detection) or custom `agent.issueTemplate`.

### Everyday Contributor CLI
```sh
npx github:hitszosa/taskdock list --status available --good-first
npx github:hitszosa/taskdock prompt 12 --locale en --mode cli
npx github:hitszosa/taskdock claim 12
```

---

## Reusable Workflows Catalog (`@v0.3`)

| Workflow | Purpose | Permissions Needed |
|---|---|---|
| `reusable-claim.yml` | Bilingual `/claim` & `/unclaim` handler (zero-checkout, ~3s) | `contents: read`, `issues: write` |
| `reusable-stale-claims.yml` | Scheduled 7d reminder & 10d auto-release (zero-checkout) | `contents: read`, `issues: write`, `pull-requests: read` |
| `reusable-reconcile.yml` | Self-heals drifted claim labels & auto-closes issues from merged PRs | `contents: read`, `issues: write`, `pull-requests: read` |
| `reusable-pr-hygiene.yml` | Semantic PR titles + `gitleaks` + `pii_guard.py` (sandboxed) | `contents: read`, `pull-requests: read` |
| `reusable-pr-guard.yml` | Anti-Slop zero-checkout PR Gate (Claim / Scope / Proof / Vouch) | `contents: read`, `issues: write`, `pull-requests: write` |
| `reusable-task-lint.yml` | Agent-Ready 4-section & default-branch Entry Files validator | `contents: read`, `issues: write` |
| `reusable-bug-triage.yml` | Optional bug-to-task triage (`/triage`, `/转任务`) | `contents: read`, `issues: write` |
| `reusable-portal-publish.yml` | Generates `community-data.json` (ETag cached) + deploys Pages portal | `contents: read`, `pages: write`, `id-token: write` |
| `reusable-snapshot.yml` | Headless schema-v1 snapshot publisher (`artifact` \| `branch` \| `both`) | `contents: read` (or `contents: write` for `branch`) |

---

## 4-Section Human & AI Task Protocol

<details>
<summary>Click to view the standardized Issue format parsed by TaskDock</summary>

````markdown
### Goal
Explain why this task matters and the exact expected behavior.

### Entry Files
- `engine/config.py`
- `engine/tests/test_engine.py`
- `docs/new-guide.md` (new)

### Checklist
- [ ] Implement the requested behavior strictly within scope
- [ ] Add unit tests covering happy paths and edge cases

### Verify Command
```sh
python3 -B -m unittest discover -s engine/tests -v
```
````

</details>

---

## Roadmap

| Release | Status | Highlights |
|---|---|---|
| **v0.1** | ✅ Shipped | `taskdock.yml` schema v1, 5 core reusable workflows, bilingual React portal, zero-dependency CLI & Python fallback |
| **v0.2** | ✅ Shipped | Anti-Slop zero-checkout PR Guard (`VOUCHED.td`, Scope Drift, Verification Proof), Agent-Ready Task Lint, Headless Mode (`reusable-snapshot.yml`), JSON Schema v1, legacy-repo `doctor`, reconciler merged-PR auto-close |
| **v0.3** | ✅ Shipped | Zero-dependency Shadow DOM [`<taskdock-board>`](./docs/embed-board.md) Web Component (~10.4 KB gzip, zero `innerHTML`, live hosted on GitHub Pages with CORS `*`), VitePress / Docusaurus / Astro recipes |

---

## Documentation & Development

- **Docs**: [Embeddable `<taskdock-board>`](./docs/embed-board.md) · [Data Contract & Schema v1](./docs/data-contract.md) · [CLI Reference](./docs/cli-reference.md) · [Bug Triage](./docs/bug-triage.md) · [AI Agent Guidelines](./AGENTS.md)
- **Local Verification**:
  ```sh
  python3 -B engine/config.py --check taskdock.yml
  python3 -B engine/schema_check.py portal/public/data/community-data.json
  python3 -B -m unittest discover -s engine/tests -v
  node cli/test_cli.mjs
  python3 -B engine/pii_guard.py --all --config taskdock.yml
  cd portal && npm ci && VITE_BASE_PATH=/taskdock/ npm run build
  cd .. && node board/build.mjs && node --test board/tests/board.test.mjs
  ```

<div align="center">

MIT License · [LICENSE](./LICENSE) · [Contributing](./CONTRIBUTING.md)

</div>
