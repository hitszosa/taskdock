"""Unit tests for TaskDock config parser, generator, reconciler, and privacy guard."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from engine.config import ConfigError, load_config
from engine.generate import build_snapshot_from_raw, issue_to_task, parse_sections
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

    def test_pii_guard_blocks_sensitive_files_and_tokens(self):
        self.assertIsNotNone(check_filename("app/release.jks"))
        self.assertIsNotNone(check_filename(".env"))
        self.assertIsNone(check_filename("README.md"))
        hits = scan_text("notes.txt", "my key github_pat_1234567890abcdefghij", [])
        self.assertEqual(len(hits), 1)


if __name__ == "__main__":
    unittest.main()
