# AGENTS.md — AI Coding Agent Guidelines for TaskDock

Welcome! If you are an AI coding agent working on a TaskDock issue, follow these rules strictly:

1. **Architecture & Boundaries**
   - `engine/` must stay **100% Python stdlib zero-dependency** (runs directly on vanilla GitHub Actions `python3`).
   - `cli/` must stay **100% zero runtime dependencies** on Node >= 18 (`scripts/init_taskdock.py` stays Python stdlib zero-dependency).
   - `portal/` reads config exclusively via `community-data.json` (`project`, `governance`, `agent`, `tracks`, `stages`, `tasks`, `contributors`) with full `zh-CN` / `en` localization.
   - `board/` (`<taskdock-board>` Web Component) must stay **0 runtime dependencies**, **0 `innerHTML`**, strictly validate external URLs (`http:`/`https:`), and remain `<= 12 KB` gzip.
   - `.github/workflows/reusable-*.yml` must remain self-contained and parameterized by `config_path` and `taskdock_ref` for external callers.

2. **Before Submitting a PR**
   - Run relevant local checks from repository root:
     ```sh
     python3 -B engine/config.py --check taskdock.yml
     python3 -B -m unittest discover -s engine/tests -v
     node cli/test_cli.mjs
     python3 -B engine/pii_guard.py --all --config taskdock.yml
     ```
   - If touching `portal/`, run:
     ```sh
     cd portal && npx tsc --noEmit && VITE_BASE_PATH=/taskdock/ npm run build
     ```
   - If touching `board/`, run:
     ```sh
     node board/build.mjs && node --test board/tests/board.test.mjs
     ```
   - Never commit `.env`, signing keys, credentials, or personal PII.
   - Use Semantic PR title prefixes (`feat:`, `fix:`, `docs:`, `ci:`, `chore:`, etc.) and include `Closes #<issue_number>` in the PR body.
