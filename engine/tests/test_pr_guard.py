"""Unit tests for TaskDock Anti-Slop PR Guard and mitchellh/vouch VOUCHED.td integration."""

from __future__ import annotations

import base64
import email.message
import json
import unittest
from typing import Any, Dict, List, Optional

from engine.config import load_config_text
from engine.github_client import GitHubClient
from engine.pr_guard import (
    PR_GUARD_MARKER,
    evaluate_pr,
    evaluate_scope_drift,
    evaluate_verification_proof,
    extract_entry_specs,
    extract_linked_issues,
    run_pr_guard,
)
from engine.vouch import parse_vouched_td


def _make_cfg(extra_guard_yaml: str = "") -> Dict[str, Any]:
    yaml_text = f"""schema: 1
project:
  name: Demo
  locale: en
  repos:
    - org/demo
governance:
  prGuard:
    enabled: true
    mode: enforce
{extra_guard_yaml}
"""
    return load_config_text(yaml_text)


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


class VouchTest(unittest.TestCase):
    def test_parses_vouched_td_with_platforms_comments_and_denounced_precedence(self):
        td = """
# Community trust list
alice
github:Bob Trusted core contributor
gitlab:carol
-github:spammer3000 Repeated automated AI slop
-alice Revoked after abuse
"""
        reg = parse_vouched_td(td)
        self.assertEqual(reg.check("Bob"), ("vouched", "Trusted core contributor"))
        self.assertEqual(reg.check("@bob"), ("vouched", "Trusted core contributor"))
        self.assertEqual(reg.check("carol", platform="github"), ("unvouched", ""))
        self.assertEqual(reg.check("carol", platform="gitlab"), ("vouched", ""))
        self.assertEqual(reg.check("spammer3000"), ("denounced", "Repeated automated AI slop"))
        # Denounced takes precedence over vouched
        self.assertEqual(reg.check("alice"), ("denounced", "Revoked after abuse"))


class PrGuardRulesTest(unittest.TestCase):
    def test_extracts_entry_specs_from_english_and_chinese_real_world_issues(self):
        body = """
### 推荐入口文件 / Entry Files
- `docs/plans/2026-11-20-customization-gaps.md`（第 7 节问题记录）
- `docs/schema/community-data.v1.schema.json` (new)
- app/src/main/java/com/example/more/ 或对应更多页 UI 实现
- `path/to/file`
"""
        specs = extract_entry_specs(body)
        self.assertEqual(
            [(s["path"], s["isNew"]) for s in specs],
            [
                ("docs/plans/2026-11-20-customization-gaps.md", False),
                ("docs/schema/community-data.v1.schema.json", True),
                ("app/src/main/java/com/example/more/", False),
            ],
        )

    def test_extracts_linked_issues_ignoring_html_comments(self):
        body = """
<!-- Closes #999 -->
Closes: #12
Fixes org/other#34
"""
        refs = extract_linked_issues(body, "org/demo")
        self.assertEqual(
            refs,
            [
                {"repo": "org/demo", "number": 12, "closing": True},
                {"repo": "org/other", "number": 34, "closing": True},
            ],
        )

    def test_scope_drift_allows_companion_tests_and_flags_high_risk_redlines(self):
        cfg = _make_cfg()
        scope_cfg = cfg["governance"]["prGuard"]["scope"]
        entries = extract_entry_specs("### Entry Files\n- `engine/config.py`\n")

        # Companion test + docs pass cleanly
        clean = evaluate_scope_drift(
            [
                {"filename": "engine/config.py"},
                {"filename": "engine/tests/test_config.py"},
                {"filename": "docs/guide.md"},
            ],
            entries,
            scope_cfg,
        )
        self.assertEqual(clean["status"], "pass")

        # Touching workflow file not listed in Entry Files triggers HIGH RISK
        redline = evaluate_scope_drift(
            [
                {"filename": "engine/config.py"},
                {"filename": ".github/workflows/ci.yml"},
            ],
            entries,
            scope_cfg,
        )
        self.assertEqual(redline["status"], "high_risk")
        self.assertEqual(redline["highRisk"], [".github/workflows/ci.yml"])

        # Explicitly declaring .github/workflows/ in Entry Files allows it
        declared_wf = extract_entry_specs("### Entry Files\n- `.github/workflows/`\n")
        allowed_wf = evaluate_scope_drift(
            [{"filename": ".github/workflows/ci.yml"}],
            declared_wf,
            scope_cfg,
        )
        self.assertEqual(allowed_wf["status"], "pass")

        # Good-first tighter drift threshold catches 2 unrelated files
        drift_gf = evaluate_scope_drift(
            [
                {"filename": "engine/config.py"},
                {"filename": "cli/bin/a.mjs"},
                {"filename": "portal/src/App.tsx"},
            ],
            entries,
            scope_cfg,
            is_good_first=True,
        )
        self.assertEqual(drift_gf["status"], "drift")

    def test_verification_proof_rejects_placeholders_and_accepts_real_output(self):
        ver_cfg = _make_cfg()["governance"]["prGuard"]["verification"]

        placeholder_body = """
## Summary
Closes #1

## Verification
- Command run: `...`
- Result: pass / fail
"""
        self.assertEqual(evaluate_verification_proof(placeholder_body, ver_cfg)["status"], "fail")

        real_body = """
## Summary
Closes #1

## Local Verification
- Command(s) executed after final edit: `python3 -B -m unittest discover -s engine/tests -v`
- Observed results: Ran 25 tests in 0.14s - OK (0 failures)
"""
        res = evaluate_verification_proof(
            real_body,
            ver_cfg,
            expected_verify_cmd="python3 -B -m unittest discover -s engine/tests -v",
        )
        self.assertEqual(res["status"], "pass")
        self.assertTrue(res["matchesIssueCmd"])

    def test_claim_hijack_comment_grace_exemptions_and_vouch(self):
        cfg = _make_cfg(
            """    vouch:
      enabled: true
      unvouchedPolicy: require-claim
      denouncedPolicy: close"""
        )
        reg = parse_vouched_td("trusted_dev\n-slop_bot Spam PRs\n")
        issue_body = "### Goal\nFix bug\n### Entry Files\n- `engine/config.py`\n### Checklist\n- [ ] Test\n### Verify Command\n`pytest`\n"
        good_pr_body = "Closes #5\n\n## Verification\n- Command run: `pytest -q`\n- Result: 12 passed in 0.2s\n"
        files = [{"filename": "engine/config.py", "additions": 10, "deletions": 2}]

        # 1. Denounced contributor is blocked and marked for close
        denounced = evaluate_pr(
            pr={"number": 10, "user": {"login": "slop_bot"}, "author_association": "NONE", "body": good_pr_body},
            repo="org/demo",
            cfg=cfg,
            changed_files=files,
            vouch_registry=reg,
        )
        self.assertEqual(denounced["verdict"], "block")
        self.assertTrue(denounced["shouldClose"])

        # 2. Vouched contributor fast-tracks unassigned open issue
        vouched_ok = evaluate_pr(
            pr={"number": 11, "user": {"login": "trusted_dev"}, "author_association": "NONE", "body": good_pr_body},
            repo="org/demo",
            cfg=cfg,
            changed_files=files,
            linked_issues={("org/demo", 5): {"number": 5, "state": "open", "body": issue_body, "assignees": [], "labels": []}},
            vouch_registry=reg,
        )
        self.assertEqual(vouched_ok["verdict"], "pass")
        self.assertFalse(vouched_ok["shouldFail"])

        # 3. Even a vouched contributor CANNOT hijack someone else's claimed issue
        hijack = evaluate_pr(
            pr={"number": 12, "user": {"login": "trusted_dev"}, "author_association": "NONE", "body": good_pr_body},
            repo="org/demo",
            cfg=cfg,
            changed_files=files,
            linked_issues={
                ("org/demo", 5): {
                    "number": 5,
                    "state": "open",
                    "body": issue_body,
                    "assignees": [{"login": "alice"}],
                    "labels": [{"name": "status: claimed"}],
                }
            },
            vouch_registry=reg,
        )
        self.assertEqual(hijack["verdict"], "block")
        self.assertEqual(hijack["checks"]["claim"]["status"], "hijack")

        # 4. Unvouched contributor passes with comment-grace claim when assignee webhook lagged
        grace_ok = evaluate_pr(
            pr={"number": 13, "user": {"login": "newbie"}, "author_association": "FIRST_TIMER", "body": good_pr_body},
            repo="org/demo",
            cfg=cfg,
            changed_files=files,
            linked_issues={("org/demo", 5): {"number": 5, "state": "open", "body": issue_body, "assignees": [], "labels": []}},
            issue_comments={("org/demo", 5): [{"user": {"login": "newbie"}, "body": "/claim"}]},
            vouch_registry=reg,
        )
        self.assertEqual(grace_ok["verdict"], "pass")
        self.assertEqual(grace_ok["checks"]["claim"]["reason"], "comment_claim_grace")

        # 5. Small docs PR exempted, unless touching high-risk AGENTS.md
        docs_ok = evaluate_pr(
            pr={"number": 14, "user": {"login": "newbie"}, "author_association": "NONE", "body": "Fix typo"},
            repo="org/demo",
            cfg=cfg,
            changed_files=[{"filename": "docs/guide.md", "additions": 2, "deletions": 2}],
            vouch_registry=reg,
        )
        self.assertTrue(docs_ok["exempt"])
        self.assertEqual(docs_ok["exemptReason"], "small_docs_pr")

        agents_not_exempt = evaluate_pr(
            pr={"number": 15, "user": {"login": "newbie"}, "author_association": "NONE", "body": "Edit rules"},
            repo="org/demo",
            cfg=cfg,
            changed_files=[{"filename": "AGENTS.md", "additions": 2, "deletions": 1}],
            vouch_registry=reg,
        )
        self.assertFalse(agents_not_exempt["exempt"])
        self.assertEqual(agents_not_exempt["verdict"], "block")

    def test_run_pr_guard_reads_config_strictly_from_base_ref_and_upserts_comment(self):
        cfg_yaml = "schema: 1\nproject:\n  repos: [org/demo]\ngovernance:\n  prGuard:\n    enabled: true\n    mode: warn\n"
        cfg_b64 = base64.b64encode(cfg_yaml.encode("utf-8")).decode("ascii")
        requested_urls: List[str] = []
        posted_comments: List[Dict[str, Any]] = []

        def fake_opener(req, timeout=None):
            url = req.full_url
            method = req.get_method()
            requested_urls.append(f"{method} {url}")
            if "/contents/taskdock.yml" in url:
                self.assertIn("ref=main", url)
                return _FakeResp({"content": cfg_b64})
            if "/collaborators/" in url:
                return _FakeResp({"permission": "read"})
            if "/pulls/77/files" in url:
                return _FakeResp([{"filename": "engine/config.py", "additions": 5, "deletions": 1}])
            if method == "GET" and "/issues/77/comments" in url:
                return _FakeResp([])
            if method == "POST" and "/issues/77/comments" in url:
                posted_comments.append(json.loads(req.data.decode("utf-8")))
                return _FakeResp({"id": 501}, status=201)
            raise AssertionError(f"Unexpected call: {method} {url}")

        client = GitHubClient(token="tok", opener=fake_opener)
        event = {
            "pull_request": {
                "number": 77,
                "draft": False,
                "author_association": "NONE",
                "user": {"login": "driveby", "type": "User"},
                "base": {"ref": "main"},
                "head": {"ref": "evil-fork-branch"},
                "body": "Quick AI tweak",
                "labels": [],
            }
        }
        res = run_pr_guard(
            event_payload=event,
            repo="org/demo",
            config_path="taskdock.yml",
            token="tok",
            apply=True,
            client=client,
        )
        self.assertEqual(res["verdict"], "warn")
        self.assertFalse(res["shouldFail"])
        self.assertEqual(len(posted_comments), 1)
        self.assertIn(PR_GUARD_MARKER, posted_comments[0]["body"])
        self.assertFalse(any("evil-fork-branch" in u for u in requested_urls))


if __name__ == "__main__":
    unittest.main()
