"""Unit tests for TaskDock config parser, generator, reconciler, and privacy guard."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from engine.config import ConfigError, load_config
from engine.generate import build_snapshot_from_raw, issue_to_task, missing_sections, parse_sections
from engine.pii_guard import check_filename, scan_text
from engine.reconcile import plan_reconciliation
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
            - kajimi16/taskdock
            - kajimi16/other
        inline: ["a", "b,c", 42]
        """
        parsed = loads(doc)
        self.assertEqual(parsed["schema"], 1)
        self.assertEqual(parsed["project"]["name"], "TaskDock")
        self.assertTrue(parsed["project"]["enabled"])
        self.assertEqual(parsed["project"]["repos"], ["kajimi16/taskdock", "kajimi16/other"])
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
        self.assertEqual(cfg["project"]["primaryRepo"], "kajimi16/taskdock")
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
            "kajimi16/taskdock",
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
        default_task = issue_to_task(raw_bug, "kajimi16/taskdock", self.cfg)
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
        self.assertIsNone(issue_to_task(raw_bug, "kajimi16/taskdock", gated_cfg))
        self.assertIsNone(issue_to_task(custom_trigger_bug, "kajimi16/taskdock", gated_cfg))

        # Once triaged with targetLabel, the bug enters the portal snapshot as kind='bug'
        snap = build_snapshot_from_raw(
            gated_cfg,
            {"kajimi16/taskdock": [raw_bug, custom_trigger_bug, triaged_bug]},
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
        defect_task = issue_to_task(custom_trigger_bug, "kajimi16/taskdock", open_trigger_cfg)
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


if __name__ == "__main__":
    unittest.main()
