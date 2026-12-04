"""Unit tests for TaskDock Agent-Ready Task Issue Linter."""

from __future__ import annotations

import base64
import email.message
import json
import unittest
from typing import Any, Dict, List

from engine.config import load_config_text
from engine.github_client import GitHubClient
from engine.task_lint import TASK_LINT_MARKER, evaluate_task_issue, run_task_lint


def _make_lint_cfg(extra: str = "") -> Dict[str, Any]:
    return load_config_text(
        f"""schema: 1
project:
  name: Demo
  locale: en
  repos:
    - org/demo
governance:
  bugTriage:
    enabled: true
  taskLint:
    enabled: true
    mode: warn
{extra}
"""
    )


class _FakeResp:
    def __init__(self, body: Any = None, status: int = 200) -> None:
        self.status = status
        self.code = status
        self.headers = email.message.Message()
        self._raw = b"" if body is None else json.dumps(body).encode("utf-8")

    def read(self) -> bytes:
        return self._raw

    def __enter__(self) -> "_FakeResp":
        return self

    def __exit__(self, *args: Any) -> bool:
        return False


class TaskLintTest(unittest.TestCase):
    def test_passes_complete_task_with_existing_and_new_paths(self):
        cfg = _make_lint_cfg()
        body = """
### Goal
Add schema v1 validator.

### Entry Files
- `engine/config.py`
- `engine/schema_check.py` (new)
- `engine/tests/`

### Checklist
- [ ] Implement validator
- [ ] Add tests

### Verify Command
```sh
python3 -B -m unittest discover -s engine/tests -v
```
"""
        res = evaluate_task_issue(
            issue={
                "number": 10,
                "state": "open",
                "title": "[Task] Schema validator",
                "labels": [{"name": "status: available"}],
                "body": body,
            },
            cfg=cfg,
            repo_files=["engine/config.py", "engine/tests/test_engine.py"],
        )
        self.assertEqual(res["status"], "pass")
        self.assertEqual(res["errors"], [])
        self.assertEqual(res["warnings"], [])

    def test_flags_missing_paths_placeholders_and_suggests_close_match(self):
        cfg = _make_lint_cfg("    mode: enforce\n")
        body = """
### Goal
Describe what should be implemented or fixed.

### Entry Files
- `engine/confg.py`
- `engine/config.py` (new)

### Checklist
_No response_

### Verify Command
```sh
# test command
```
"""
        res = evaluate_task_issue(
            issue={
                "number": 11,
                "state": "open",
                "title": "[Task] Broken spec",
                "labels": [{"name": "status: available"}],
                "body": body,
            },
            cfg=cfg,
            repo_files=["engine/config.py", "engine/generate.py"],
        )
        self.assertEqual(res["status"], "fail")
        self.assertTrue(res["shouldFail"])
        err_codes = [e["code"] for e in res["errors"]]
        self.assertIn("missing_sections", err_codes)
        self.assertIn("placeholder_goal", err_codes)
        self.assertIn("placeholder_verify", err_codes)
        self.assertIn("missing_entry_paths", err_codes)
        missing_item = next(e for e in res["errors"] if e["code"] == "missing_entry_paths")["paths"][0]
        self.assertEqual(missing_item["path"], "engine/confg.py")
        self.assertIn("engine/config.py", missing_item["suggestions"])
        warn_codes = [w["code"] for w in res["warnings"]]
        self.assertIn("new_marker_already_exists", warn_codes)

    def test_skips_untriaged_raw_bug_when_bug_triage_enabled(self):
        cfg = _make_lint_cfg()
        res = evaluate_task_issue(
            issue={
                "number": 12,
                "state": "open",
                "title": "[Bug] Crash",
                "labels": [{"name": "bug"}],
                "body": "App crashed",
            },
            cfg=cfg,
            repo_files=["engine/config.py"],
        )
        self.assertEqual(res["status"], "skip")
        self.assertEqual(res["reason"], "untriaged_bug_deferred")

    def test_run_task_lint_upserts_and_updates_sticky_comment_in_place(self):
        cfg_yaml = "schema: 1\nproject:\n  locale: en\n  repos: [org/demo]\ngovernance:\n  taskLint:\n    enabled: true\n    mode: warn\n"
        cfg_b64 = base64.b64encode(cfg_yaml.encode("utf-8")).decode("ascii")
        patched: List[Dict[str, Any]] = []

        def fake_opener(req, timeout=None):
            url = req.full_url
            method = req.get_method()
            if "/contents/taskdock.yml" in url:
                return _FakeResp({"content": cfg_b64})
            if "/git/trees/main" in url:
                return _FakeResp({"truncated": False, "tree": [{"path": "engine/config.py", "type": "blob"}]})
            if method == "GET" and "/issues/20/comments" in url:
                return _FakeResp([{"id": 88, "body": f"{TASK_LINT_MARKER}\nold warning"}])
            if method == "PATCH" and "/issues/comments/88" in url:
                patched.append(json.loads(req.data.decode("utf-8")))
                return _FakeResp({"id": 88})
            raise AssertionError(f"Unexpected call: {method} {url}")

        client = GitHubClient(token="tok", opener=fake_opener)
        event = {
            "repository": {"default_branch": "main"},
            "issue": {
                "number": 20,
                "state": "open",
                "title": "[Task] Fixed spec",
                "labels": [{"name": "status: available"}],
                "body": "### Goal\nGood goal.\n### Entry Files\n- `engine/config.py`\n### Checklist\n- [ ] Done\n### Verify Command\n`pytest`\n",
            },
        }
        res = run_task_lint(
            event_payload=event,
            repo="org/demo",
            config_path="taskdock.yml",
            token="tok",
            apply=True,
            client=client,
        )
        self.assertEqual(res["status"], "pass")
        self.assertEqual(len(patched), 1)
        self.assertIn(TASK_LINT_MARKER, patched[0]["body"])
        self.assertIn("Passed", patched[0]["body"])


if __name__ == "__main__":
    unittest.main()
