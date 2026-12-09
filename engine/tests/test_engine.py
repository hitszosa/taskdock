"""Unit tests for TaskDock config parser, generator, reconciler, and privacy guard."""

from __future__ import annotations

import contextlib
import email.message
import io
import json
import os
import tempfile
import unittest
import urllib.error
from pathlib import Path
from typing import Any, Dict, List, Optional
from unittest import mock

from engine.config import ConfigError, load_config, load_config_text
from engine.generate import (
    build_snapshot_from_raw,
    canonical_snapshot_hash,
    fetch_from_github,
    issue_to_task,
    main as generate_main,
    missing_sections,
    parse_sections,
)
from engine.github_client import (
    GitHubAPIError,
    GitHubClient,
    compute_retry_delay,
    parse_link_header,
    resolve_token,
)
from engine.pii_guard import check_filename, scan_text
from engine.reconcile import plan_reconciliation, reconcile_repo
from engine.schema_check import validate_snapshot
from engine.yaml_lite import YamlParseError, loads


class YamlLiteTest(unittest.TestCase):
    def test_parses_nested_dicts_lists_and_scalars(self):
        doc = """
        schema: 1 # version
        project:
          name: "TaskDock"
          accentColor: "#2563EB"
          enabled: true
          repos:
            - hitszosa/taskdock
            - kajimi16/other
        inline: ["a", "b,c", 42]
        """
        parsed = loads(doc)
        self.assertEqual(parsed["schema"], 1)
        self.assertEqual(parsed["project"]["name"], "TaskDock")
        self.assertTrue(parsed["project"]["enabled"])
        self.assertEqual(parsed["project"]["repos"], ["hitszosa/taskdock", "kajimi16/other"])
        self.assertEqual(parsed["inline"], ["a", "b,c", 42])

    def test_rejects_tabs_in_indentation(self):
        with self.assertRaises(YamlParseError):
            loads("a:\n\tb: 1\n")

    def test_preserves_utf8_in_double_quoted_strings(self):
        doc = 'tagline: "AI 时代 · 工作台"\nlabel: "状态: 可认领"\nescaped: "line1\\nline2"\n'
        parsed = loads(doc)
        self.assertEqual(parsed["tagline"], "AI 时代 · 工作台")
        self.assertEqual(parsed["label"], "状态: 可认领")
        self.assertEqual(parsed["escaped"], "line1\nline2")


class ConfigTest(unittest.TestCase):
    def test_repo_root_config_is_valid(self):
        cfg = load_config(Path(__file__).resolve().parents[2] / "taskdock.yml")
        self.assertEqual(cfg["project"]["name"], "TaskDock")
        self.assertEqual(cfg["project"]["primaryRepo"], "hitszosa/taskdock")
        self.assertEqual(cfg["project"]["basePath"], "/taskdock/")
        self.assertEqual([t["key"] for t in cfg["tracks"]], ["engine", "portal", "cli"])

    def test_rejects_invalid_accent_color(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "taskdock.yml"
            p.write_text("schema: 1\nproject:\n  repos: [a/b]\n  accentColor: blue\n", encoding="utf-8")
            with self.assertRaises(ConfigError):
                load_config(p)

    def test_bug_triage_defaults_are_backwards_compatible(self):
        cfg = load_config(Path(__file__).resolve().parents[2] / "taskdock.yml")
        triage = cfg["governance"]["bugTriage"]
        self.assertFalse(triage["enabled"])
        self.assertEqual(triage["triggerLabels"], ["bug"])
        self.assertEqual(triage["triageCommands"], ["/triage", "/转任务"])
        self.assertEqual(triage["targetLabel"], "status: available")
        self.assertTrue(triage["includeInPortal"])

    def test_bug_triage_custom_config_and_validation(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "taskdock.yml"
            p.write_text(
                """
schema: 1
project:
  repos:
    - org/demo
governance:
  bugTriage:
    enabled: true
    triggerLabels:
      - bug
      - defect
    triageCommands:
      - /Triage
      - /转任务
    targetLabel: "status: triaged"
    includeInPortal: false
""",
                encoding="utf-8",
            )
            cfg = load_config(p)
            triage = cfg["governance"]["bugTriage"]
            self.assertTrue(triage["enabled"])
            self.assertEqual(triage["triggerLabels"], ["bug", "defect"])
            self.assertEqual(triage["triageCommands"], ["/triage", "/转任务"])
            self.assertEqual(triage["targetLabel"], "status: triaged")
            self.assertFalse(triage["includeInPortal"])

            # Explicit empty triggerLabels allows command-only triage
            p.write_text(
                "schema: 1\nproject:\n  repos: [org/demo]\ngovernance:\n  bugTriage:\n    enabled: true\n    triggerLabels: []\n",
                encoding="utf-8",
            )
            cfg_cmd_only = load_config(p)
            self.assertEqual(cfg_cmd_only["governance"]["bugTriage"]["triggerLabels"], [])

            # Invalid boolean raises ConfigError
            p.write_text(
                "schema: 1\nproject:\n  repos: [org/demo]\ngovernance:\n  bugTriage:\n    enabled: maybe\n",
                encoding="utf-8",
            )
            with self.assertRaises(ConfigError):
                load_config(p)

            # Empty targetLabel raises ConfigError
            p.write_text(
                'schema: 1\nproject:\n  repos: [org/demo]\ngovernance:\n  bugTriage:\n    targetLabel: "  "\n',
                encoding="utf-8",
            )
            with self.assertRaises(ConfigError):
                load_config(p)

            # Non-mapping bugTriage raises ConfigError
            p.write_text(
                "schema: 1\nproject:\n  repos: [org/demo]\ngovernance:\n  bugTriage: true\n",
                encoding="utf-8",
            )
            with self.assertRaises(ConfigError):
                load_config(p)


class GeneratorTest(unittest.TestCase):
    def setUp(self):
        self.cfg = load_config(Path(__file__).resolve().parents[2] / "taskdock.yml")

    def test_parses_english_and_chinese_4_section_protocol(self):
        en_body = """
### Goal
Support standalone mode cleanly.

### Entry Files
- `cli/bin/taskdock.mjs`
- docs/guide.md

### Checklist
- [ ] Works offline
- [x] Zero runtime deps

### Verify Command
```sh
node cli/test_cli.mjs
```
"""
        sec = parse_sections(en_body)
        self.assertIn("standalone mode", sec["goal"])
        task = issue_to_task(
            {
                "number": 12,
                "title": "[Task] Init CLI",
                "state": "open",
                "labels": [{"name": "status: available"}, {"name": "good first issue"}],
                "assignees": [],
                "body": en_body,
            },
            "hitszosa/taskdock",
            self.cfg,
        )
        self.assertIsNotNone(task)
        assert task is not None
        self.assertEqual(task["track"], "cli")
        self.assertEqual(task["difficulty"], "good-first")
        self.assertEqual(task["entries"], ["cli/bin/taskdock.mjs", "docs/guide.md"])
        self.assertEqual(task["checklist"], ["Works offline", "Zero runtime deps"])
        self.assertEqual(task["verifyCmd"], "node cli/test_cli.mjs")

    def test_contributor_badges_require_merged_prs_and_explicit_links(self):
        cfg = dict(self.cfg)
        cfg["project"] = dict(self.cfg["project"], repos=["org/a", "org/b"])
        issues_by_repo = {
            "org/a": [
                {"number": 1, "title": "[Task] Engine fix", "state": "closed", "labels": [{"name": "track: engine"}], "assignees": [], "body": ""},
            ],
            "org/b": [
                {"number": 2, "title": "[Task] Portal UI", "state": "closed", "labels": [{"name": "track: portal"}], "assignees": [], "body": ""},
            ],
        }
        prs_by_repo = {
            "org/a": [
                {"user": {"login": "alice", "type": "User"}, "merged_at": "2026-12-03T00:00:00Z", "body": "Closes #1"},
            ],
            "org/b": [
                {"user": {"login": "alice", "type": "User"}, "merged_at": "2026-12-03T01:00:00Z", "body": "Fixes #2"},
                {"user": {"login": "bob", "type": "User"}, "merged_at": None, "body": "Closes #2"},
            ],
        }
        snap = build_snapshot_from_raw(cfg, issues_by_repo, prs_by_repo, {})
        self.assertEqual(snap["metrics"]["done"], 2)
        alice = next(c for c in snap["contributors"] if c["login"] == "alice")
        self.assertEqual(alice["mergedPrs"], 2)
        self.assertEqual(alice["tracks"], ["engine", "portal"])
        self.assertEqual(alice["badges"], ["first-merge", "multi-track", "cross-repo"])
        self.assertFalse(any(c["login"] == "bob" for c in snap["contributors"]))

    def test_bug_triage_include_in_portal_toggle_and_custom_trigger(self):
        raw_bug = {
            "number": 21,
            "title": "[Bug] Crash when parsing empty config",
            "state": "open",
            "labels": [{"name": "bug"}],
            "assignees": [],
            "body": "Steps to reproduce: pass an empty file.",
        }
        custom_trigger_bug = {
            "number": 22,
            "title": "Regression in engine workflow",
            "state": "open",
            "labels": [{"name": "defect"}],
            "assignees": [],
            "body": "### Goal\nFix regression.\n",
        }
        triaged_bug = {
            "number": 23,
            "title": "[Bug] Memory spike in reconcile",
            "state": "open",
            "labels": [{"name": "bug"}, {"name": "status: triaged"}],
            "assignees": [],
            "body": "### Goal\nBound pagination memory.\n",
        }

        # Default config (includeInPortal=True) includes raw bugs with kind='bug'
        default_task = issue_to_task(raw_bug, "hitszosa/taskdock", self.cfg)
        self.assertIsNotNone(default_task)
        assert default_task is not None
        self.assertEqual(default_task["kind"], "bug")
        self.assertEqual(default_task["status"], "available")
        self.assertEqual(default_task["title"], "Crash when parsing empty config")

        # When includeInPortal=False, untriaged raw bugs stay off the portal board
        gated_cfg = dict(self.cfg)
        gated_cfg["governance"] = dict(
            self.cfg["governance"],
            bugTriage={
                "enabled": True,
                "triggerLabels": ["bug", "defect"],
                "triageCommands": ["/triage", "/转任务"],
                "targetLabel": "status: triaged",
                "includeInPortal": False,
            },
        )
        self.assertIsNone(issue_to_task(raw_bug, "hitszosa/taskdock", gated_cfg))
        self.assertIsNone(issue_to_task(custom_trigger_bug, "hitszosa/taskdock", gated_cfg))

        # Once triaged with targetLabel, the bug enters the portal snapshot as kind='bug'
        snap = build_snapshot_from_raw(
            gated_cfg,
            {"hitszosa/taskdock": [raw_bug, custom_trigger_bug, triaged_bug]},
            {},
            {},
        )
        self.assertEqual(snap["metrics"]["totalTasks"], 1)
        self.assertEqual(snap["tasks"][0]["number"], 23)
        self.assertEqual(snap["tasks"][0]["kind"], "bug")
        self.assertEqual(snap["tasks"][0]["status"], "available")
        self.assertTrue(snap["governance"]["bugTriage"]["enabled"])

        # Custom triggerLabels also classify as kind='bug' when includeInPortal=True
        open_trigger_cfg = dict(gated_cfg)
        open_trigger_cfg["governance"] = dict(
            gated_cfg["governance"],
            bugTriage=dict(gated_cfg["governance"]["bugTriage"], includeInPortal=True),
        )
        defect_task = issue_to_task(custom_trigger_bug, "hitszosa/taskdock", open_trigger_cfg)
        self.assertIsNotNone(defect_task)
        assert defect_task is not None
        self.assertEqual(defect_task["kind"], "bug")

    def test_missing_sections_detects_incomplete_bug_reports(self):
        self.assertEqual(missing_sections("App crashed!"), ["goal", "entries", "checklist", "verify"])
        partial = "### Goal\nFix crash\n\n### Entry Files\n<!-- todo -->\n\n### Checklist\n- [ ] Test\n"
        self.assertEqual(missing_sections(partial), ["entries", "verify"])
        complete_zh = """
### 背景与目标
修复空配置解析异常。

### 推荐入口
- `engine/config.py`

### 验收标准
- [ ] 单测覆盖空文件边界

### 验证命令
```sh
python3 -B -m unittest discover -s engine/tests -v
```
"""
        self.assertEqual(missing_sections(complete_zh), [])

    def test_infer_track_parses_issue_form_track_dropdown_and_reconciler_syncs_label(self):
        form_body = """
### Track / 所属赛道

track: portal

### Goal

Improve dark mode contrast on task cards.

### Entry Files

- `docs/design.md`

### Checklist

- [ ] Verify contrast ratio

### Verify Command

```sh
npm run build
```
"""
        issue_without_track_label = {
            "number": 41,
            "title": "[Task] Dark mode polish",
            "state": "open",
            "labels": [{"name": "status: available"}],
            "assignees": [],
            "body": form_body,
        }
        task = issue_to_task(issue_without_track_label, "hitszosa/taskdock", self.cfg)
        self.assertIsNotNone(task)
        assert task is not None
        self.assertEqual(task["track"], "portal")
        self.assertEqual(task["verifyCmd"], "npm run build")

        # Explicit GitHub track label still takes precedence over Issue Form dropdown
        issue_with_override_label = dict(
            issue_without_track_label,
            labels=[{"name": "status: available"}, {"name": "track: cli"}],
        )
        task_override = issue_to_task(issue_with_override_label, "hitszosa/taskdock", self.cfg)
        self.assertIsNotNone(task_override)
        assert task_override is not None
        self.assertEqual(task_override["track"], "cli")

        # `_No response_` dropdown value is ignored cleanly
        no_resp_issue = dict(
            issue_without_track_label,
            body="### Track / 所属赛道\n\n_No response_\n\n### Goal\nUpdate cli/bin/taskdock.mjs\n",
        )
        task_no_resp = issue_to_task(no_resp_issue, "hitszosa/taskdock", self.cfg)
        self.assertIsNotNone(task_no_resp)
        assert task_no_resp is not None
        self.assertEqual(task_no_resp["track"], "cli")

        # Reconciler automatically proposes adding the missing primary track label from Issue Form
        plan = plan_reconciliation(issue_without_track_label, self.cfg)
        self.assertIsNotNone(plan)
        assert plan is not None
        self.assertEqual(plan["addLabels"], ["track: portal"])
        self.assertEqual(plan["removeLabels"], [])

        # Once the track label exists, reconciler is idempotent
        already_labeled = dict(
            issue_without_track_label,
            labels=[{"name": "status: available"}, {"name": "track: portal"}],
        )
        self.assertIsNone(plan_reconciliation(already_labeled, self.cfg))


class ReconcilerAndPiiTest(unittest.TestCase):
    def setUp(self):
        self.cfg = load_config(Path(__file__).resolve().parents[2] / "taskdock.yml")

    def test_reconciler_plans_unclaimed_and_closed_cleanup(self):
        stale = plan_reconciliation(
            {"number": 3, "state": "open", "labels": [{"name": "status: claimed"}], "assignees": []},
            self.cfg,
        )
        self.assertEqual(stale["removeLabels"], ["status: claimed"])
        self.assertEqual(stale["addLabels"], ["status: available"])

        closed = plan_reconciliation(
            {"number": 4, "state": "closed", "labels": [{"name": "status: available"}], "assignees": []},
            self.cfg,
        )
        self.assertEqual(closed["removeLabels"], ["status: available"])
        self.assertEqual(closed["addLabels"], [])

    def test_reconciler_is_idempotent_with_triaged_bugs(self):
        # Open unassigned triaged bug needs no changes
        triaged_open = plan_reconciliation(
            {
                "number": 30,
                "state": "open",
                "labels": [{"name": "bug"}, {"name": "status: available"}],
                "assignees": [],
            },
            self.cfg,
        )
        self.assertIsNone(triaged_open)

        # Assigned triaged bug transitions cleanly to claimed while keeping 'bug'
        triaged_assigned = plan_reconciliation(
            {
                "number": 31,
                "state": "open",
                "labels": [{"name": "bug"}, {"name": "status: available"}],
                "assignees": [{"login": "alice"}],
            },
            self.cfg,
        )
        self.assertIsNotNone(triaged_assigned)
        assert triaged_assigned is not None
        self.assertEqual(triaged_assigned["removeLabels"], ["status: available"])
        self.assertEqual(triaged_assigned["addLabels"], ["status: claimed"])

        # Closed triaged bug strips 'status: available' while keeping 'bug'
        triaged_closed = plan_reconciliation(
            {
                "number": 32,
                "state": "closed",
                "labels": [{"name": "bug"}, {"name": "status: available"}],
                "assignees": [],
            },
            self.cfg,
        )
        self.assertIsNotNone(triaged_closed)
        assert triaged_closed is not None
        self.assertEqual(triaged_closed["removeLabels"], ["status: available"])
        self.assertEqual(triaged_closed["addLabels"], [])

    def test_pii_guard_blocks_sensitive_files_and_tokens(self):
        self.assertIsNotNone(check_filename("app/release.jks"))
        self.assertIsNotNone(check_filename(".env"))
        self.assertIsNone(check_filename("README.md"))
        hits = scan_text("notes.txt", "my key github_pat_1234567890abcdefghij", [])
        self.assertEqual(len(hits), 1)


def _make_headers(mapping: Optional[Dict[str, str]] = None) -> email.message.Message:
    msg = email.message.Message()
    for key, value in (mapping or {}).items():
        msg[key] = value
    return msg


class _FakeHTTPResponse:
    def __init__(
        self,
        body: Any = None,
        *,
        status: int = 200,
        headers: Optional[Dict[str, str]] = None,
    ) -> None:
        self.status = status
        self.code = status
        self.headers = _make_headers(headers)
        if body is None:
            self._raw = b""
        elif isinstance(body, (bytes, bytearray)):
            self._raw = bytes(body)
        elif isinstance(body, str):
            self._raw = body.encode("utf-8")
        else:
            self._raw = json.dumps(body).encode("utf-8")

    def read(self) -> bytes:
        return self._raw

    def __enter__(self) -> "_FakeHTTPResponse":
        return self

    def __exit__(self, exc_type, exc, tb) -> bool:
        return False


def _http_error(
    url: str,
    status: int,
    body: str = "",
    headers: Optional[Dict[str, str]] = None,
) -> urllib.error.HTTPError:
    return urllib.error.HTTPError(
        url=url,
        code=status,
        msg=f"HTTP {status}",
        hdrs=_make_headers(headers),
        fp=io.BytesIO(body.encode("utf-8")),
    )


class GitHubClientTest(unittest.TestCase):
    def setUp(self):
        self.cfg = load_config(Path(__file__).resolve().parents[2] / "taskdock.yml")

    def test_parse_link_header_handles_rfc8288_variants(self):
        header = (
            '<https://api.github.com/repos/a/b/issues?state=all&page=2>; rel="next", '
            '<https://api.github.com/repos/a/b/issues?state=all&page=5>; rel="last", '
            '<https://api.github.com/repos/a/b/issues?labels=bug,ui&page=1>; title="first, page"; rel=first'
        )
        parsed = parse_link_header(header)
        self.assertEqual(parsed["next"], "https://api.github.com/repos/a/b/issues?state=all&page=2")
        self.assertEqual(parsed["last"], "https://api.github.com/repos/a/b/issues?state=all&page=5")
        self.assertEqual(parsed["first"], "https://api.github.com/repos/a/b/issues?labels=bug,ui&page=1")
        self.assertEqual(parse_link_header(""), {})
        self.assertEqual(parse_link_header(None), {})

    def test_resolve_token_precedence_and_headers(self):
        with mock.patch.dict(os.environ, {"GITHUB_TOKEN": "tok-primary", "GH_TOKEN": "tok-fallback"}, clear=True):
            self.assertEqual(resolve_token(), "tok-primary")
            self.assertEqual(resolve_token(""), None)
            self.assertEqual(resolve_token("tok-explicit"), "tok-explicit")
        with mock.patch.dict(os.environ, {"GH_TOKEN": "tok-fallback"}, clear=True):
            self.assertEqual(resolve_token(), "tok-fallback")

        seen_headers: List[Dict[str, str]] = []

        def fake_opener(req, timeout=None):
            seen_headers.append({k.lower(): v for k, v in req.header_items()})
            return _FakeHTTPResponse({"ok": True})

        with mock.patch.dict(os.environ, {"GITHUB_TOKEN": "tok-env"}, clear=True):
            client = GitHubClient(opener=fake_opener, user_agent="taskdock-test/1.0")
            self.assertEqual(client.get("/repos/a/b"), {"ok": True})
            self.assertEqual(seen_headers[0]["authorization"], "Bearer tok-env")
            self.assertEqual(seen_headers[0]["accept"], "application/vnd.github+json")
            self.assertEqual(seen_headers[0]["user-agent"], "taskdock-test/1.0")

            # Cross-origin URL must not receive Authorization header
            self.assertEqual(client.get("https://example.org/other"), {"ok": True})
            self.assertNotIn("authorization", seen_headers[1])

    def test_get_paginated_follows_link_headers_and_enforces_max_pages_and_cycle_guard(self):
        pages = {
            "https://api.github.com/repos/org/demo/issues?state=all&per_page=2": (
                [{"number": 1}, {"number": 2}],
                '<https://api.github.com/repos/org/demo/issues?state=all&per_page=2&page=2>; rel="next"',
            ),
            "https://api.github.com/repos/org/demo/issues?state=all&per_page=2&page=2": (
                [{"number": 3}, {"number": 4}],
                '<https://api.github.com/repos/org/demo/issues?state=all&per_page=2&page=3>; rel="next"',
            ),
            "https://api.github.com/repos/org/demo/issues?state=all&per_page=2&page=3": (
                [{"number": 5}],
                '<https://api.github.com/repos/org/demo/issues?state=all&per_page=2&page=2>; rel="prev"',
            ),
        }
        requested: List[str] = []

        def fake_opener(req, timeout=None):
            requested.append(req.full_url)
            body, link = pages[req.full_url]
            return _FakeHTTPResponse(body, headers={"Link": link})

        client = GitHubClient(token="", opener=fake_opener)
        all_items = client.get_paginated("/repos/org/demo/issues", params={"state": "all", "per_page": 2})
        self.assertEqual([x["number"] for x in all_items], [1, 2, 3, 4, 5])
        self.assertEqual(len(requested), 3)

        # max_pages safety cap stops early
        capped = client.get_paginated("/repos/org/demo/issues", params={"state": "all", "per_page": 2}, max_pages=2)
        self.assertEqual([x["number"] for x in capped], [1, 2, 3, 4])

        # Cyclic Link header stops without infinite loop
        def cyclic_opener(req, timeout=None):
            return _FakeHTTPResponse(
                [{"number": 99}],
                headers={"Link": f'<{req.full_url}>; rel="next"'},
            )

        cyclic_client = GitHubClient(token="", opener=cyclic_opener)
        self.assertEqual(cyclic_client.get_paginated("/repos/org/demo/issues", max_pages=10), [{"number": 99}])

        # 204 No Content (e.g. empty repo contributors) returns empty list cleanly
        empty_client = GitHubClient(token="", opener=lambda req, timeout=None: _FakeHTTPResponse(None, status=204))
        self.assertEqual(empty_client.get_paginated("/repos/org/empty/contributors"), [])

    def test_retry_backoff_on_429_503_secondary_403_and_network_errors(self):
        sleeps: List[float] = []
        now = 1_700_000_000.0
        outcomes = [
            _http_error(
                "https://api.github.com/repos/org/demo/issues",
                429,
                body='{"message":"API rate limit exceeded"}',
                headers={"Retry-After": "4"},
            ),
            _http_error(
                "https://api.github.com/repos/org/demo/issues",
                503,
                body="Service Unavailable",
            ),
            urllib.error.URLError("temporary dns glitch"),
            _FakeHTTPResponse([{"number": 7}]),
        ]
        idx = {"i": 0}

        def fake_opener(req, timeout=None):
            outcome = outcomes[idx["i"]]
            idx["i"] += 1
            if isinstance(outcome, Exception):
                raise outcome
            return outcome

        client = GitHubClient(
            token="",
            max_retries=3,
            backoff_base=1.5,
            max_backoff=30.0,
            opener=fake_opener,
            sleep_fn=sleeps.append,
            time_fn=lambda: now,
        )
        data = client.get("/repos/org/demo/issues")
        self.assertEqual(data, [{"number": 7}])
        # Attempt 0: Retry-After=4 -> 4.0s; Attempt 1: 503 -> 1.5*(2^1)=3.0s; Attempt 2: URLError -> 1.5*(2^2)=6.0s
        self.assertEqual(sleeps, [4.0, 3.0, 6.0])

        # Secondary rate-limit 403 honoring X-RateLimit-Reset
        rl_sleeps: List[float] = []
        rl_calls = {"n": 0}

        def rl_opener(req, timeout=None):
            rl_calls["n"] += 1
            if rl_calls["n"] == 1:
                raise _http_error(
                    req.full_url,
                    403,
                    body='{"message":"You have exceeded a secondary rate limit"}',
                    headers={"X-RateLimit-Remaining": "0", "X-RateLimit-Reset": str(int(now + 12))},
                )
            return _FakeHTTPResponse({"recovered": True})

        rl_client = GitHubClient(
            token="",
            max_retries=2,
            max_backoff=60.0,
            opener=rl_opener,
            sleep_fn=rl_sleeps.append,
            time_fn=lambda: now,
        )
        self.assertEqual(rl_client.get("/repos/org/demo"), {"recovered": True})
        self.assertEqual(rl_sleeps, [12.0])

        # Non-rate-limit 403 and 404 fail fast with zero retries
        fail_sleeps: List[float] = []
        perm_calls = {"n": 0}

        def perm_403_opener(req, timeout=None):
            perm_calls["n"] += 1
            raise _http_error(req.full_url, 403, body='{"message":"Resource not accessible by integration"}')

        perm_client = GitHubClient(token="", max_retries=3, opener=perm_403_opener, sleep_fn=fail_sleeps.append)
        with self.assertRaises(GitHubAPIError) as ctx:
            perm_client.get("/repos/org/demo/issues")
        self.assertEqual(ctx.exception.status, 403)
        self.assertFalse(ctx.exception.is_rate_limit)
        self.assertEqual(perm_calls["n"], 1)
        self.assertEqual(fail_sleeps, [])

        # HTTP-date Retry-After and max_backoff clamping
        delay = compute_retry_delay(
            0,
            headers={"retry-after": "Fri, 04 Dec 2026 00:05:00 GMT"},
            now=1796342400.0,  # 2026-12-04T00:00:00Z -> 300s away
            max_backoff=45.0,
            rate_limited=True,
        )
        self.assertEqual(delay, 45.0)

    def test_etag_disk_cache_hits_304_preserves_pagination_and_has_no_side_effects_when_disabled(self):
        with tempfile.TemporaryDirectory() as tmp:
            cache_dir = Path(tmp) / "etag-cache"

            # Disabled cache_dir creates nothing
            no_cache_client = GitHubClient(
                token="",
                cache_dir=None,
                opener=lambda req, timeout=None: _FakeHTTPResponse([{"id": 1}], headers={"ETag": '"v1"'}),
            )
            self.assertEqual(no_cache_client.get("/repos/org/demo/issues"), [{"id": 1}])
            self.assertFalse(cache_dir.exists())

            # Enabled cache_dir: first pass populates ETag + Link, second pass gets 304 Not Modified
            p1_url = "https://api.github.com/repos/org/demo/issues?state=all&per_page=2"
            p2_url = "https://api.github.com/repos/org/demo/issues?state=all&per_page=2&page=2"
            seen_if_none_match: List[Optional[str]] = []

            def caching_opener(req, timeout=None):
                inm = req.get_header("If-none-match")
                seen_if_none_match.append(inm)
                if req.full_url == p1_url:
                    if inm == 'W/"etag-p1"':
                        # 304 intentionally omits Link header; client must reuse cached Link
                        raise _http_error(p1_url, 304)
                    return _FakeHTTPResponse(
                        [{"number": 1}, {"number": 2}],
                        headers={"ETag": 'W/"etag-p1"', "Link": f'<{p2_url}>; rel="next"'},
                    )
                if req.full_url == p2_url:
                    if inm == 'W/"etag-p2"':
                        raise _http_error(p2_url, 304)
                    return _FakeHTTPResponse(
                        [{"number": 3}],
                        headers={"ETag": 'W/"etag-p2"'},
                    )
                raise AssertionError(f"Unexpected URL: {req.full_url}")

            client = GitHubClient(token="", cache_dir=cache_dir, opener=caching_opener)
            first_pass = client.get_paginated("/repos/org/demo/issues", params={"state": "all", "per_page": 2})
            self.assertEqual([x["number"] for x in first_pass], [1, 2, 3])
            self.assertEqual(seen_if_none_match, [None, None])
            # Atomic writes leave no stray .tmp files
            cache_files = list(cache_dir.iterdir())
            self.assertEqual(len(cache_files), 2)
            self.assertTrue(all(f.suffix == ".json" for f in cache_files))

            # Second pass hits 304 on both pages and still traverses page 2!
            second_pass = client.get_paginated("/repos/org/demo/issues", params={"state": "all", "per_page": 2})
            self.assertEqual([x["number"] for x in second_pass], [1, 2, 3])
            self.assertEqual(seen_if_none_match, [None, None, 'W/"etag-p1"', 'W/"etag-p2"'])

            # Corrupt cache file degrades gracefully without crashing
            for cf in cache_files:
                cf.write_text("{corrupt json", encoding="utf-8")
            third_pass = client.get_paginated("/repos/org/demo/issues", params={"state": "all", "per_page": 2})
            self.assertEqual([x["number"] for x in third_pass], [1, 2, 3])

    def test_generator_paginates_issues_prs_and_contributors_and_supports_cache_dir_cli(self):
        repo = "hitszosa/taskdock"
        routes = {
            f"https://api.github.com/repos/{repo}/issues?state=all&per_page=100": (
                [
                    {
                        "number": 1,
                        "title": "[Task] Engine pagination",
                        "state": "closed",
                        "labels": [{"name": "track: engine"}],
                        "assignees": [],
                        "body": "### Goal\nPaginate everything.",
                    }
                ],
                f'<https://api.github.com/repos/{repo}/issues?state=all&per_page=100&page=2>; rel="next"',
                '"iss-1"',
            ),
            f"https://api.github.com/repos/{repo}/issues?state=all&per_page=100&page=2": (
                [
                    {
                        "number": 2,
                        "title": "[Task] Portal polish",
                        "state": "closed",
                        "labels": [{"name": "track: portal"}],
                        "assignees": [],
                        "body": "### Goal\nPolish UI.",
                    }
                ],
                "",
                '"iss-2"',
            ),
            f"https://api.github.com/repos/{repo}/pulls?state=closed&per_page=100": (
                [
                    {"user": {"login": "alice", "type": "User"}, "merged_at": "2026-12-01T00:00:00Z", "body": "Closes #1"},
                    {"user": {"login": "alice", "type": "User"}, "merged_at": "2026-12-01T01:00:00Z", "body": "Closes #1"},
                    {"user": {"login": "alice", "type": "User"}, "merged_at": "2026-12-01T02:00:00Z", "body": "Closes #1"},
                ],
                f'<https://api.github.com/repos/{repo}/pulls?state=closed&per_page=100&page=2>; rel="next"',
                '"pr-1"',
            ),
            f"https://api.github.com/repos/{repo}/pulls?state=closed&per_page=100&page=2": (
                [
                    {"user": {"login": "alice", "type": "User"}, "merged_at": "2026-12-02T00:00:00Z", "body": "Fixes #2"},
                    {"user": {"login": "alice", "type": "User"}, "merged_at": "2026-12-02T01:00:00Z", "body": "Resolves #2"},
                ],
                "",
                '"pr-2"',
            ),
            f"https://api.github.com/repos/{repo}/contributors?per_page=100": (
                [{"login": "alice", "type": "User", "contributions": 10}],
                f'<https://api.github.com/repos/{repo}/contributors?per_page=100&page=2>; rel="next"',
                '"con-1"',
            ),
            f"https://api.github.com/repos/{repo}/contributors?per_page=100&page=2": (
                [{"login": "carol", "type": "User", "contributions": 4}],
                "",
                '"con-2"',
            ),
        }

        def fake_urlopen(req, timeout=None):
            body, link, etag = routes[req.full_url]
            if req.get_header("If-none-match") == etag:
                raise _http_error(req.full_url, 304)
            hdrs = {"ETag": etag}
            if link:
                hdrs["Link"] = link
            return _FakeHTTPResponse(body, headers=hdrs)

        client = GitHubClient(token="", opener=fake_urlopen)
        snap = fetch_from_github(self.cfg, None, client=client)
        self.assertEqual(snap["metrics"]["totalTasks"], 2)
        self.assertEqual(snap["metrics"]["done"], 2)
        self.assertEqual(snap["metrics"]["contributors"], 2)
        alice = next(c for c in snap["contributors"] if c["login"] == "alice")
        self.assertEqual(alice["mergedPrs"], 5)
        self.assertEqual(alice["tracks"], ["engine", "portal"])
        self.assertEqual(alice["badges"], ["first-merge", "multi-track", "core-builder"])
        self.assertTrue(any(c["login"] == "carol" and c["commits"] == 4 for c in snap["contributors"]))

        # Verify CLI --cache-dir flag works end-to-end with mocked urlopen
        with tempfile.TemporaryDirectory() as tmp:
            out_json = Path(tmp) / "community-data.json"
            cache_dir = Path(tmp) / "cache"
            cfg_path = str(Path(__file__).resolve().parents[2] / "taskdock.yml")
            buf = io.StringIO()
            with mock.patch("urllib.request.urlopen", side_effect=fake_urlopen), contextlib.redirect_stdout(buf):
                rc1 = generate_main(["--config", cfg_path, "--output", str(out_json), "--cache-dir", str(cache_dir)])
                rc2 = generate_main(["--config", cfg_path, "--output", str(out_json), "--cache-dir", str(cache_dir)])
            self.assertEqual(rc1, 0)
            self.assertEqual(rc2, 0)
            self.assertIn("contributors=2", buf.getvalue())
            self.assertEqual(len(list(cache_dir.glob("*.json"))), 6)
            written = json.loads(out_json.read_text(encoding="utf-8"))
            self.assertEqual(written["metrics"]["contributors"], 2)

        # Retry exhaustion raises GitHubAPIError
        exhausted_sleeps: List[float] = []
        exhausted_client = GitHubClient(
            token="",
            max_retries=2,
            backoff_base=0.5,
            opener=lambda req, timeout=None: (_ for _ in ()).throw(_http_error(req.full_url, 502, "Bad Gateway")),
            sleep_fn=exhausted_sleeps.append,
        )
        with self.assertRaises(GitHubAPIError) as err_ctx:
            exhausted_client.get("/repos/org/demo/issues")
        self.assertEqual(err_ctx.exception.status, 502)
        self.assertEqual(exhausted_sleeps, [0.5, 1.0])

    def test_reconciler_paginates_via_link_and_handles_apply_with_idempotent_404_delete(self):
        repo = "hitszosa/taskdock"
        calls: List[tuple[str, str, Any]] = []

        def fake_opener(req, timeout=None):
            method = req.get_method()
            payload = json.loads(req.data.decode("utf-8")) if req.data else None
            calls.append((method, req.full_url, payload))
            if method == "GET" and req.full_url.endswith("/issues?state=all&per_page=100"):
                return _FakeHTTPResponse(
                    [{"number": 10, "state": "open", "labels": [{"name": "status: claimed"}], "assignees": []}],
                    headers={"Link": f'<https://api.github.com/repos/{repo}/issues?state=all&per_page=100&page=2>; rel="next"'},
                )
            if method == "GET" and req.full_url.endswith("page=2"):
                return _FakeHTTPResponse(
                    [{"number": 11, "state": "closed", "labels": [{"name": "status: available"}], "assignees": []}]
                )
            if method == "GET" and "/pulls?" in req.full_url:
                return _FakeHTTPResponse([])
            if method == "DELETE" and "/issues/10/labels/" in req.full_url:
                raise _http_error(req.full_url, 404, body='{"message":"Label does not exist"}')
            if method == "DELETE":
                return _FakeHTTPResponse(None, status=204)
            if method == "POST":
                return _FakeHTTPResponse([{"name": "status: available"}], status=200)
            raise AssertionError(f"Unexpected request: {method} {req.full_url}")

        client = GitHubClient(token="test-token", opener=fake_opener)
        plans = reconcile_repo(repo, self.cfg, "test-token", apply=True, client=client)
        self.assertEqual([p["number"] for p in plans], [10, 11])
        self.assertEqual(plans[0]["removeLabels"], ["status: claimed"])
        self.assertEqual(plans[0]["addLabels"], ["status: available"])
        self.assertEqual(plans[1]["removeLabels"], ["status: available"])
        self.assertEqual(plans[1]["addLabels"], [])
        self.assertEqual([c[0] for c in calls], ["GET", "GET", "GET", "DELETE", "POST", "DELETE"])
        self.assertEqual(calls[4][2], {"labels": ["status: available"]})

    def test_reconciler_auto_closes_open_issue_referenced_by_merged_pr(self):
        from engine.reconcile import extract_merged_pr_closures

        repo = "hitszosa/taskdock"
        prs = [
            {"number": 42, "merged_at": "2026-12-03T10:00:00Z", "title": "fix", "body": "Closes #15\nFixes other/repo#16"},
            {"number": 43, "merged_at": None, "title": "abandoned", "body": "Closes #17"},
            {"number": 44, "merged_at": "2026-12-03T11:00:00Z", "title": "Resolves #15", "body": "Also fixes https://github.com/hitszosa/taskdock/issues/18"},
        ]
        closures = extract_merged_pr_closures(prs, repo)
        self.assertEqual(closures, {15: [42, 44], 18: [44]})

        calls: List[tuple[str, str, Any]] = []

        def fake_opener(req, timeout=None):
            method = req.get_method()
            payload = json.loads(req.data.decode("utf-8")) if req.data else None
            calls.append((method, req.full_url, payload))
            if method == "GET" and "/issues?" in req.full_url:
                return _FakeHTTPResponse(
                    [
                        {
                            "number": 15,
                            "state": "open",
                            "labels": [{"name": "status: claimed"}],
                            "assignees": [{"login": "alice"}],
                        },
                        {
                            "number": 17,
                            "state": "open",
                            "labels": [{"name": "status: available"}],
                            "assignees": [],
                        },
                    ]
                )
            if method == "GET" and "/pulls?" in req.full_url:
                return _FakeHTTPResponse(prs)
            if method in ("DELETE", "PATCH", "POST"):
                return _FakeHTTPResponse({"ok": True}, status=200)
            raise AssertionError(f"Unexpected request: {method} {req.full_url}")

        client = GitHubClient(token="test-token", opener=fake_opener)
        plans = reconcile_repo(repo, self.cfg, "test-token", apply=True, client=client)
        self.assertEqual(len(plans), 1)
        self.assertEqual(plans[0]["number"], 15)
        self.assertTrue(plans[0]["closeIssue"])
        self.assertEqual(plans[0]["mergedPrs"], [42, 44])
        self.assertEqual(plans[0]["removeLabels"], ["status: claimed"])
        patch_calls = [c for c in calls if c[0] == "PATCH"]
        self.assertEqual(len(patch_calls), 1)
        self.assertEqual(patch_calls[0][2], {"state": "closed", "state_reason": "completed"})
        comment_calls = [c for c in calls if c[0] == "POST" and "/comments" in c[1]]
        self.assertEqual(len(comment_calls), 1)
        self.assertIn("#42", comment_calls[0][2]["body"])


class HeadlessAndSchemaV1Test(unittest.TestCase):
    def test_headless_config_defaults_and_validation(self):
        cfg = load_config_text(
            """schema: 1
mode: headless
snapshot:
  outputPath: data/community-data.json
  branch: taskdock-data
  publicUrl: https://example.org/data/community-data.json
project:
  name: CustomSite
  repos:
    - org/site
roadmap:
  - id: r1
    tag: "0.12"
    title: "Release 0.12"
    excludeBugs: true
    milestonePattern: "v?0\\.12\\.0"
privacy:
  skipPrefixes:
    - docs/evidence/
  inlineIgnoreMarker: pii-ok
agent:
  issueTemplate: .github/ISSUE_TEMPLATE/task.yml
"""
        )
        self.assertEqual(cfg["mode"], "headless")
        self.assertEqual(cfg["snapshot"]["outputPath"], "data/community-data.json")
        self.assertEqual(cfg["snapshot"]["publicUrl"], "https://example.org/data/community-data.json")
        self.assertTrue(cfg["roadmap"][0]["excludeBugs"])
        self.assertEqual(cfg["privacy"]["skipPrefixes"], ["docs/evidence/"])
        self.assertEqual(cfg["agent"]["issueTemplate"], ".github/ISSUE_TEMPLATE/task.yml")

        with self.assertRaises(ConfigError):
            load_config_text("schema: 1\nmode: invalid\nproject:\n  repos: [org/a]\n")
        with self.assertRaises(ConfigError):
            load_config_text("schema: 1\nsnapshot:\n  publicUrl: ftp://bad\nproject:\n  repos: [org/a]\n")

    def test_schema_v1_validates_repo_snapshot_and_tolerates_custom_extensions(self):
        repo_snap_path = Path(__file__).resolve().parents[2] / "portal" / "public" / "data" / "community-data.json"
        repo_snap = json.loads(repo_snap_path.read_text(encoding="utf-8"))
        self.assertEqual(validate_snapshot(repo_snap), [])

        # OH-MY-HITA style additive extensions remain 100% schema v1 compliant
        extended = dict(repo_snap)
        extended["latestRelease"] = {"version": "0.11.0"}
        extended["pluginCatalog"] = {"summary": {"total": 32}}
        self.assertEqual(validate_snapshot(extended), [])

        # Broken snapshot is rejected
        broken = dict(repo_snap, schema=2)
        self.assertTrue(len(validate_snapshot(broken)) > 0)

    def test_generator_filters_not_planned_no_response_supports_milestones_and_preserves_timestamp(self):
        cfg = load_config_text(
            """schema: 1
mode: headless
project:
  repos:
    - org/demo
tracks:
  - key: core
    labels: ["track: core"]
roadmap:
  - id: r12
    tag: "v0.12"
    title: "0.12 Closeout"
    excludeBugs: true
    milestonePattern: "v?0\\.12\\.0"
"""
        )
        issues = [
            {
                "number": 1,
                "title": "[Task] Real task",
                "state": "closed",
                "labels": [{"name": "track: core"}],
                "assignees": [],
                "milestone": {"title": "v0.12.0"},
                "body": "### Goal\nDone\n### Entry Files\n_No response_\n### Checklist\n- [x] Ok\n### Verify Command\n`pytest`\n",
            },
            {
                "number": 2,
                "title": "[Task] Cancelled",
                "state": "closed",
                "state_reason": "not_planned",
                "labels": [{"name": "track: core"}],
                "assignees": [],
                "body": "### Goal\nDrop\n",
            },
            {
                "number": 3,
                "title": "[Bug] Duplicate bug",
                "state": "open",
                "labels": [{"name": "bug"}, {"name": "duplicate"}],
                "assignees": [],
                "body": "dup",
            },
            {
                "number": 4,
                "title": "[Bug] Valid bug",
                "state": "open",
                "labels": [{"name": "bug"}],
                "assignees": [],
                "milestone": {"title": "v0.12.0"},
                "body": "### Goal\nFix crash\n",
            },
        ]
        snap = build_snapshot_from_raw(cfg, {"org/demo": issues}, {}, {})
        self.assertEqual(validate_snapshot(snap), [])
        self.assertEqual([t["number"] for t in snap["tasks"]], [1, 4])
        self.assertEqual(snap["tasks"][0]["milestone"], "v0.12.0")
        self.assertEqual(snap["tasks"][0]["entries"], [])
        # excludeBugs=true keeps bug #4 out of stage r12 denominator
        self.assertEqual((snap["stages"][0]["done"], snap["stages"][0]["total"]), (1, 1))

        # Preserve timestamp when unchanged
        with tempfile.TemporaryDirectory() as tmp:
            cfg_file = Path(tmp) / "taskdock.yml"
            cfg_file.write_text("schema: 1\nmode: headless\nproject:\n  repos: [org/demo]\n", encoding="utf-8")
            fixture_file = Path(tmp) / "fixture.json"
            fixture_file.write_text(json.dumps({"issuesByRepo": {"org/demo": [issues[0]]}}), encoding="utf-8")
            out_file = Path(tmp) / "community-data.json"
            gh_out = Path(tmp) / "gh_out.txt"

            rc1 = generate_main(
                [
                    "--config", str(cfg_file),
                    "--offline-fixture", str(fixture_file),
                    "--output", str(out_file),
                    "--validate-schema",
                    "--preserve-timestamp-if-unchanged",
                    "--github-output", str(gh_out),
                ]
            )
            self.assertEqual(rc1, 0)
            first_written = json.loads(out_file.read_text(encoding="utf-8"))
            first_written["generatedAt"] = "2026-01-01T00:00:00Z"
            out_file.write_text(json.dumps(first_written, indent=2) + "\n", encoding="utf-8")
            gh_out.write_text("", encoding="utf-8")

            rc2 = generate_main(
                [
                    "--config", str(cfg_file),
                    "--offline-fixture", str(fixture_file),
                    "--output", str(out_file),
                    "--validate-schema",
                    "--preserve-timestamp-if-unchanged",
                    "--github-output", str(gh_out),
                ]
            )
            self.assertEqual(rc2, 0)
            second_written = json.loads(out_file.read_text(encoding="utf-8"))
            self.assertEqual(second_written["generatedAt"], "2026-01-01T00:00:00Z")
            self.assertEqual(canonical_snapshot_hash(first_written), canonical_snapshot_hash(second_written))
            self.assertIn("changed=false", gh_out.read_text(encoding="utf-8"))

    def test_pii_guard_supports_skip_prefixes_and_inline_ignore_marker(self):
        fake_tok = "github_pat_" + "1234567890abcdefghij"
        self.assertEqual(
            scan_text("docs/evidence/sample.txt", fake_tok, [], skip_prefixes=["docs/evidence/"]),
            [],
        )
        self.assertEqual(
            scan_text("src/fixture.py", f"TOKEN = '{fake_tok}'  # pii-ok", [], inline_ignore_marker="pii-ok"),
            [],
        )
        self.assertEqual(
            len(scan_text("src/real.py", f"TOKEN = '{fake_tok}'", [], inline_ignore_marker="pii-ok")),
            1,
        )


if __name__ == "__main__":
    unittest.main()
