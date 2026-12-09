import assert from 'node:assert/strict'
import { execFile, execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const cliBin = path.join(rootDir, 'cli', 'bin', 'taskdock.mjs')
const pyInit = path.join(rootDir, 'scripts', 'init_taskdock.py')
const configChecker = path.join(rootDir, 'engine', 'config.py')

function runCli(args, options = {}) {
  return execFileSync(process.execPath, [cliBin, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    ...options,
  })
}

function runCliRaw(args, options = {}) {
  return spawnSync(process.execPath, [cliBin, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    ...options,
  })
}

function buildFixtureSnapshot() {
  return {
    schema: 1,
    generatedAt: '2026-12-03T18:00:00Z',
    project: {
      name: 'TaskDock',
      tagline: {
        'zh-CN': 'AI 时代开源社区协作工作台',
        en: 'AI-native open-source community workbench',
      },
      locale: 'zh-CN',
      accentColor: '#2563EB',
      basePath: '/taskdock/',
      logo: null,
      repos: ['hitszosa/taskdock'],
      primaryRepo: 'hitszosa/taskdock',
      links: {
        docs: 'https://github.com/hitszosa/taskdock#readme',
        discussions: 'https://github.com/hitszosa/taskdock/discussions',
        releases: 'https://github.com/hitszosa/taskdock/releases',
      },
    },
    governance: {
      claimCommands: ['/claim', '/认领'],
      unclaimCommands: ['/unclaim', '/取消认领'],
      remindAfterDays: 7,
      releaseAfterDays: 10,
    },
    agent: {
      guideFiles: ['AGENTS.md', 'CONTRIBUTING.md'],
      prTemplate: '.github/pull_request_template.md',
      defaultVerifyCmd: 'python3 -B -m unittest discover -s engine/tests -v',
    },
    metrics: {
      totalTasks: 5,
      available: 2,
      claimed: 1,
      blocked: 1,
      done: 1,
      contributors: 1,
    },
    tracks: [],
    stages: [],
    tasks: [
      {
        number: 2,
        repo: 'hitszosa/taskdock',
        repoShort: 'taskdock',
        kind: 'task',
        title: 'Standalone CLI for listing, claiming and generating AI task packs',
        rawTitle: '[Task] Standalone CLI for listing, claiming and generating AI task packs',
        url: 'https://github.com/hitszosa/taskdock/issues/2',
        commentUrl: 'https://github.com/hitszosa/taskdock/issues/2#new_comment_field',
        state: 'open',
        status: 'available',
        track: 'cli',
        difficulty: 'good-first',
        summary: 'Extend CLI with list, prompt, and claim commands.',
        goal: 'Extend cli/bin/taskdock.mjs with list, prompt, and claim subcommands.',
        entries: ['cli/bin/taskdock.mjs', 'cli/test_cli.mjs'],
        checklist: ['Implement list command', 'Implement prompt and claim commands'],
        verifyCmd: 'node cli/test_cli.mjs',
        labels: ['good first issue', 'status: available', 'track: cli'],
        assignees: [],
        comments: 0,
        createdAt: '2026-12-03T10:00:00Z',
        updatedAt: '2026-12-03T10:00:00Z',
      },
      {
        number: 3,
        repo: 'hitszosa/taskdock',
        repoShort: 'taskdock',
        kind: 'task',
        title: 'Add reusable bug triage workflow',
        rawTitle: '[Task] Add reusable bug triage workflow',
        url: 'https://github.com/hitszosa/taskdock/issues/3',
        commentUrl: 'https://github.com/hitszosa/taskdock/issues/3#new_comment_field',
        state: 'open',
        status: 'claimed',
        track: 'engine',
        difficulty: 'standard',
        summary: 'Automate bug-to-task triage.',
        goal: 'Automate bug triage in engine.',
        entries: ['engine/triage.py'],
        checklist: ['Add unit tests'],
        verifyCmd: '',
        labels: ['status: claimed', 'track: engine'],
        assignees: [{ login: 'alice', avatarUrl: '', url: 'https://github.com/alice' }],
        comments: 1,
        createdAt: '2026-12-03T11:00:00Z',
        updatedAt: '2026-12-03T11:30:00Z',
      },
      {
        number: 4,
        repo: 'hitszosa/taskdock',
        repoShort: 'taskdock',
        kind: 'task',
        title: 'Multi-org token federation discussion',
        rawTitle: '[Task] Multi-org token federation discussion',
        url: 'https://github.com/hitszosa/taskdock/issues/4',
        commentUrl: 'https://github.com/hitszosa/taskdock/issues/4#new_comment_field',
        state: 'open',
        status: 'blocked',
        track: 'engine',
        difficulty: 'advanced',
        summary: 'Design cross-org permissions.',
        goal: 'Evaluate GitHub App options.',
        entries: [],
        checklist: [],
        verifyCmd: '',
        labels: ['status: blocked', 'track: engine', 'difficulty: advanced'],
        assignees: [],
        comments: 3,
        createdAt: '2026-12-03T12:00:00Z',
        updatedAt: '2026-12-03T12:30:00Z',
      },
      {
        number: 5,
        repo: 'hitszosa/taskdock',
        repoShort: 'taskdock',
        kind: 'bug',
        title: 'Toast message overflows on narrow viewports',
        rawTitle: '[Bug] Toast message overflows on narrow viewports',
        url: 'https://github.com/hitszosa/taskdock/issues/5',
        commentUrl: 'https://github.com/hitszosa/taskdock/issues/5#new_comment_field',
        state: 'open',
        status: 'available',
        track: 'portal',
        difficulty: 'standard',
        summary: 'Long toast text wraps poorly on mobile screens.',
        goal: '',
        entries: [],
        checklist: [],
        verifyCmd: '',
        labels: ['bug', 'status: available', 'track: portal'],
        assignees: [],
        comments: 0,
        createdAt: '2026-12-03T13:00:00Z',
        updatedAt: '2026-12-03T13:00:00Z',
      },
      {
        number: 6,
        repo: 'hitszosa/taskdock',
        repoShort: 'taskdock',
        kind: 'task',
        title: 'Bootstrap portal scaffolding',
        rawTitle: '[Task] Bootstrap portal scaffolding',
        url: 'https://github.com/hitszosa/taskdock/issues/6',
        commentUrl: 'https://github.com/hitszosa/taskdock/issues/6#new_comment_field',
        state: 'closed',
        status: 'done',
        track: 'portal',
        difficulty: 'good-first',
        summary: 'Initial static portal.',
        goal: 'Build static portal.',
        entries: ['portal/src/App.tsx'],
        checklist: ['Build passes'],
        verifyCmd: 'npm run build',
        labels: ['track: portal', 'good first issue'],
        assignees: [],
        comments: 2,
        createdAt: '2026-12-01T10:00:00Z',
        updatedAt: '2026-12-02T10:00:00Z',
      },
    ],
    contributors: [],
  }
}

async function runTests() {
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'taskdock-cli-test-'))

  try {
    // 1. Existing init tests (Node CLI + idempotent skip + Python fallback)
    const nodeOut = path.join(tmpBase, 'node-repo')
    runCli(['init', '--repo', 'acme/demo-app', '--name', 'DemoApp', '--locale', 'en', '--dir', nodeOut, '--yes'])

    const expectedFiles = [
      'taskdock.yml',
      '.github/workflows/taskdock-claim.yml',
      '.github/workflows/taskdock-stale.yml',
      '.github/workflows/taskdock-reconcile.yml',
      '.github/workflows/taskdock-pr-hygiene.yml',
      '.github/workflows/taskdock-portal.yml',
      '.github/ISSUE_TEMPLATE/taskdock-task.yml',
      '.github/pull_request_template.md',
      'AGENTS.md',
    ]

    for (const rel of expectedFiles) {
      assert.ok(fs.existsSync(path.join(nodeOut, rel)), `Node CLI missing ${rel}`)
    }

    const checkOut = execFileSync('python', ['-B', configChecker, '--check', path.join(nodeOut, 'taskdock.yml')], {
      cwd: rootDir,
      encoding: 'utf8',
    })
    assert.match(checkOut, /DemoApp/)

    const skipOut = runCli(['init', '--repo', 'acme/demo-app', '--dir', nodeOut, '--yes'])
    assert.match(skipOut, /\[skip\]\s+taskdock\.yml/)

    const pyOut = path.join(tmpBase, 'py-repo')
    execFileSync(
      'python',
      ['-B', pyInit, '--repo', 'acme/py-app', '--name', 'PyApp', '--locale', 'zh-CN', '--dir', pyOut, '--yes'],
      { stdio: 'pipe' },
    )
    for (const rel of expectedFiles) {
      assert.ok(fs.existsSync(path.join(pyOut, rel)), `Python init missing ${rel}`)
    }

    const pyCheckOut = execFileSync('python', ['-B', configChecker, '--check', path.join(pyOut, 'taskdock.yml')], {
      cwd: rootDir,
      encoding: 'utf8',
    })
    assert.match(pyCheckOut, /PyApp/)

    // 2. Fixture setup for list / prompt / claim
    const fixture = buildFixtureSnapshot()
    const fixturePath = path.join(tmpBase, 'community-data.json')
    fs.writeFileSync(fixturePath, JSON.stringify(fixture, null, 2), 'utf8')

    // Local portal auto-resolve directory
    const autoRepoDir = path.join(tmpBase, 'auto-repo')
    const autoPortalDataDir = path.join(autoRepoDir, 'portal', 'public', 'data')
    fs.mkdirSync(autoPortalDataDir, { recursive: true })
    fs.writeFileSync(path.join(autoPortalDataDir, 'community-data.json'), JSON.stringify(fixture), 'utf8')

    // 3. Test `taskdock list`
    const listDefaultOut = runCli(['list', '--source', fixturePath])
    assert.match(listDefaultOut, /TaskDock Tasks \(status=available\)/)
    assert.match(listDefaultOut, /#2\s+available\s+cli\s+good-first\s+task\s+Standalone CLI/)
    assert.match(listDefaultOut, /#5\s+available\s+portal\s+standard\s+bug\s+Toast message/)
    assert.doesNotMatch(listDefaultOut, /#3\s+claimed/)
    assert.doesNotMatch(listDefaultOut, /#4\s+blocked/)
    assert.doesNotMatch(listDefaultOut, /#6\s+done/)

    const listAllJson = JSON.parse(runCli(['list', '--source', fixturePath, '--status', 'all', '--json']))
    assert.equal(listAllJson.length, 5)
    assert.deepEqual(
      listAllJson.map((t) => t.number),
      [2, 3, 4, 5, 6],
    )

    const listClaimedJson = JSON.parse(runCli(['list', '--source', fixturePath, '--status', 'claimed', '--json']))
    assert.equal(listClaimedJson.length, 1)
    assert.equal(listClaimedJson[0].number, 3)

    const listTrackJson = JSON.parse(runCli(['list', '--source', fixturePath, '--track', 'cli', '--json']))
    assert.equal(listTrackJson.length, 1)
    assert.equal(listTrackJson[0].number, 2)

    const listGoodFirstJson = JSON.parse(runCli(['list', '--source', fixturePath, '--good-first', '--json']))
    assert.equal(listGoodFirstJson.length, 1)
    assert.equal(listGoodFirstJson[0].number, 2)

    const listEmptyOut = runCli(['list', '--source', fixturePath, '--track', 'engine', '--good-first'])
    assert.match(listEmptyOut, /No tasks found/)

    // Auto-resolve local portal/public/data/community-data.json via --dir
    const autoResolvedJson = JSON.parse(runCli(['list', '--dir', autoRepoDir, '--json']))
    assert.deepEqual(
      autoResolvedJson.map((t) => t.number),
      [2, 5],
    )

    // Offline HTTP fetch test via loopback server (must run child async so server event loop stays active)
    const server = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(fixture))
    })
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    try {
      const addr = server.address()
      const httpUrl = `http://127.0.0.1:${addr.port}/data/community-data.json`
      const { stdout: httpOut } = await execFileAsync(
        process.execPath,
        [cliBin, 'list', '--source', httpUrl, '--status', 'done', '--json'],
        { encoding: 'utf8' },
      )
      const httpListJson = JSON.parse(httpOut)
      assert.equal(httpListJson.length, 1)
      assert.equal(httpListJson[0].number, 6)
    } finally {
      await new Promise((resolve) => server.close(resolve))
    }

    // 4. Test `taskdock prompt` (exact parity with portal/src/utils/agentPrompt.ts)
    const promptZhPure = runCli(['prompt', '2', '--source', fixturePath, '--locale', 'zh-CN', '--mode', 'pure']).trimEnd()
    const expectedZhPure = [
      '请帮我完成 hitszosa/taskdock 的社区任务 #2：Standalone CLI for listing, claiming and generating AI task packs',
      '',
      '背景与目标：',
      'Extend cli/bin/taskdock.mjs with list, prompt, and claim subcommands.',
      '',
      '执行规范：',
      '1. 先阅读仓库根目录规范文档（AGENTS.md, CONTRIBUTING.md），遵守架构边界与隐私脱敏红线。',
      '2. 推荐入口文件（请严格围绕以下范围修改，避免顺手改动无关文件、CI 工作流或 lockfile）：\n   - cli/bin/taskdock.mjs\n   - cli/test_cli.mjs',
      '3. 验收标准：\n   - [ ] Implement list command\n   - [ ] Implement prompt and claim commands',
      '4. 本地验证命令（修改完成后必须真实运行）：\n   node cli/test_cli.mjs',
      '5. 完成后按 .github/pull_request_template.md 填写中文说明，在 PR 正文写上 Closes #2，并粘贴上述本地验证命令的真实输出（勿留占位符）。',
    ].join('\n')
    assert.equal(promptZhPure, expectedZhPure)

    const promptZhCli = runCli(['prompt', '2', '--source', fixturePath, '--locale', 'zh-CN', '--mode', 'cli']).trimEnd()
    assert.ok(
      promptZhCli.includes(
        '0. 先认领任务防撞车：gh issue comment 2 --repo hitszosa/taskdock --body "/claim"',
      ),
    )
    assert.ok(promptZhCli.includes('1. 先阅读仓库根目录规范文档（AGENTS.md, CONTRIBUTING.md）'))

    const promptEnPure = runCli(['prompt', '2', '--source', fixturePath, '--locale', 'en', '--mode', 'pure']).trimEnd()
    const expectedEnPure = [
      'Please complete task #2 in hitszosa/taskdock: Standalone CLI for listing, claiming and generating AI task packs',
      '',
      'Goal & Context:',
      'Extend cli/bin/taskdock.mjs with list, prompt, and claim subcommands.',
      '',
      'Instructions:',
      '1. Read repository guidelines (AGENTS.md, CONTRIBUTING.md) first and respect module boundaries & privacy rules.',
      '2. Recommended entry files (keep edits strictly scoped here; avoid touching unrelated files, CI workflows, or lockfiles):\n   - cli/bin/taskdock.mjs\n   - cli/test_cli.mjs',
      '3. Acceptance checklist:\n   - [ ] Implement list command\n   - [ ] Implement prompt and claim commands',
      '4. Local verification command (run after your final edit):\n   node cli/test_cli.mjs',
      '5. Fill in .github/pull_request_template.md, include "Closes #2", and paste real local verification output (no placeholders) in your PR description.',
    ].join('\n')
    assert.equal(promptEnPure, expectedEnPure)

    // Bug issue with fallback entries, checklist, defaultVerifyCmd, summary fallback, and cli mode in en
    const promptEnBugCli = runCli(['prompt', '#5', '--source', fixturePath, '--locale', 'en', '--mode', 'cli']).trimEnd()
    const expectedEnBugCli = [
      'Please fix bug issue #5 in hitszosa/taskdock: Toast message overflows on narrow viewports',
      '',
      'Goal & Context:',
      'Long toast text wraps poorly on mobile screens.',
      '',
      'Instructions:',
      '0. Claim the issue first: gh issue comment 5 --repo hitszosa/taskdock --body "/claim"',
      '1. Read repository guidelines (AGENTS.md, CONTRIBUTING.md) first and respect module boundaries & privacy rules.',
      '2. Recommended entry files (keep edits strictly scoped here; avoid touching unrelated files, CI workflows, or lockfiles):\n   - Search the relevant module directory first',
      '3. Acceptance checklist:\n   - [ ] Implement the goal and add matching unit tests',
      '4. Local verification command (run after your final edit):\n   python3 -B -m unittest discover -s engine/tests -v',
      '5. Fill in .github/pull_request_template.md, include "Closes #5", and paste real local verification output (no placeholders) in your PR description.',
    ].join('\n')
    assert.equal(promptEnBugCli, expectedEnBugCli)

    // 5. Test `taskdock claim`
    const claimDryOut = runCli(['claim', '2', '--source', fixturePath, '--dry-run'])
    assert.match(claimDryOut, /Issue URL:\s+https:\/\/github\.com\/hitszosa\/taskdock\/issues\/2/)
    assert.match(claimDryOut, /Command:\s+gh issue comment 2 --repo hitszosa\/taskdock --body "\/claim"/)
    assert.match(claimDryOut, /\[dry-run\]/)

    const claimOverrideOut = runCli([
      'claim',
      '#2',
      '--repo',
      'acme/custom-repo',
      '--cmd',
      '/认领',
      '--dry-run',
    ])
    assert.match(claimOverrideOut, /Issue URL:\s+https:\/\/github\.com\/acme\/custom-repo\/issues\/2/)
    assert.match(claimOverrideOut, /Command:\s+gh issue comment 2 --repo acme\/custom-repo --body "\/认领"/)

    // Fallback when `gh` is absent from PATH
    const claimNoGhRes = runCliRaw(['claim', '2', '--source', fixturePath], {
      env: { ...process.env, PATH: '', Path: '' },
    })
    assert.equal(claimNoGhRes.status, 0, `Expected exit 0 when gh absent, stderr: ${claimNoGhRes.stderr}`)
    assert.match(claimNoGhRes.stdout, /GitHub CLI \(gh\) is not installed or not in PATH/)
    assert.match(claimNoGhRes.stdout, /gh issue comment 2 --repo hitszosa\/taskdock --body "\/claim"/)
    assert.match(claimNoGhRes.stdout, /https:\/\/github\.com\/hitszosa\/taskdock\/issues\/2/)

    // Auto-resolve repo & claim command from taskdock.yml via --dir (no local community-data.json)
    const claimFromYmlOut = runCli(['claim', '7', '--dir', nodeOut, '--dry-run'])
    assert.match(claimFromYmlOut, /Issue URL:\s+https:\/\/github\.com\/acme\/demo-app\/issues\/7/)
    assert.match(claimFromYmlOut, /Command:\s+gh issue comment 7 --repo acme\/demo-app --body "\/claim"/)

    // Multi-repo list (shows REPO column) and prompt disambiguation via --repo
    const multiFixture = buildFixtureSnapshot()
    multiFixture.tasks.push({
      ...multiFixture.tasks[0],
      repo: 'acme/other-repo',
      repoShort: 'other-repo',
      url: 'https://github.com/acme/other-repo/issues/2',
      title: 'Other repo task #2',
    })
    const multiPath = path.join(tmpBase, 'multi-data.json')
    fs.writeFileSync(multiPath, JSON.stringify(multiFixture, null, 2), 'utf8')

    const multiListOut = runCli(['list', '--source', multiPath])
    assert.match(multiListOut, /\bREPO\b/)
    assert.match(multiListOut, /other-repo/)

    const ambiguousPrompt = runCliRaw(['prompt', '2', '--source', multiPath])
    assert.notEqual(ambiguousPrompt.status, 0)
    assert.match(ambiguousPrompt.stderr, /Multiple repositories contain issue #2/)

    const disambiguatedPrompt = runCli(['prompt', '2', '--source', multiPath, '--repo', 'acme/other-repo', '--locale', 'en'])
    assert.match(disambiguatedPrompt, /Please complete task #2 in acme\/other-repo: Other repo task #2/)

    // 6. Error handling checks
    const badStatus = runCliRaw(['list', '--source', fixturePath, '--status', 'invalid'])
    assert.notEqual(badStatus.status, 0)
    assert.match(badStatus.stderr, /Invalid --status/)

    const missingIssue = runCliRaw(['prompt', '999', '--source', fixturePath])
    assert.notEqual(missingIssue.status, 0)
    assert.match(missingIssue.stderr, /Issue #999.*not found/)

    const badMode = runCliRaw(['prompt', '2', '--source', fixturePath, '--mode', 'unknown'])
    assert.notEqual(badMode.status, 0)
    assert.match(badMode.stderr, /Invalid --mode/)

    // 7. Test `init --with-bug-triage` (Node CLI + engine/config.py validation)
    const triageOutDir = path.join(tmpBase, 'triage-repo')
    runCli([
      'init',
      '--repo',
      'acme/triage-app',
      '--name',
      'TriageApp',
      '--locale',
      'en',
      '--ref',
      'v0.2',
      '--with-bug-triage',
      '--dir',
      triageOutDir,
      '--yes',
    ])
    const triageWfPath = path.join(triageOutDir, '.github', 'workflows', 'taskdock-bug-triage.yml')
    assert.ok(fs.existsSync(triageWfPath), 'Missing taskdock-bug-triage.yml with --with-bug-triage')
    const triageWfText = fs.readFileSync(triageWfPath, 'utf8')
    assert.match(triageWfText, /reusable-bug-triage\.yml@v0\.2/)
    const triageYmlText = fs.readFileSync(path.join(triageOutDir, 'taskdock.yml'), 'utf8')
    assert.match(triageYmlText, /bugTriage:\s*\r?\n\s+enabled:\s*true/)
    const triageCheckOut = execFileSync('python', ['-B', configChecker, '--check', path.join(triageOutDir, 'taskdock.yml')], {
      cwd: rootDir,
      encoding: 'utf8',
    })
    assert.match(triageCheckOut, /TriageApp/)

    // 8. Test `init --github --dry-run` (fully side-effect free: zero local files, zero remote gh) + `--seed-starter` / `--seed-task` + missing `gh` fallback
    const bootOutDir = path.join(tmpBase, 'boot-repo')
    const bootDryOut = runCli([
      'init',
      '--repo',
      'acme/boot-app',
      '--locale',
      'en',
      '--dir',
      bootOutDir,
      '--github',
      '--seed-starter',
      '--dry-run',
      '--yes',
    ])
    assert.ok(!fs.existsSync(bootOutDir), 'init --dry-run must NOT create target dir or write local files')
    assert.match(bootDryOut, /\[dry-run\] would write taskdock\.yml/)
    assert.match(bootDryOut, /\[dry-run\] GitHub bootstrap commands for acme\/boot-app/)
    for (const label of [
      'status: available',
      'status: claimed',
      'status: blocked',
      'good first issue',
      'difficulty: advanced',
      'bug',
      'track: core',
    ]) {
      assert.ok(
        bootDryOut.includes(`gh label create "${label}" --repo acme/boot-app`),
        `Expected label command for ${label} in dry-run output`,
      )
    }
    assert.match(bootDryOut, /gh api repos\/acme\/boot-app\/pages -X POST -f build_type=workflow/)
    assert.match(bootDryOut, /gh issue create --repo acme\/boot-app/)
    assert.match(bootDryOut, /### Goal, ### Entry Files, ### Checklist, ### Verify Command/)
    assert.match(bootDryOut, /No remote GitHub API calls were executed/)
    assert.match(bootDryOut, /No local files were written/)

    // Alias `--seed-task`
    const bootAliasOut = runCli([
      'init',
      '--repo',
      'acme/boot-app',
      '--dir',
      bootOutDir,
      '--github',
      '--seed-task',
      '--dry-run',
      '--yes',
    ])
    assert.match(bootAliasOut, /gh issue create --repo acme\/boot-app/)

    // Missing `gh` fallback for `init --github`
    const bootNoGhRes = runCliRaw(
      ['init', '--repo', 'acme/boot-app', '--dir', bootOutDir, '--github', '--yes'],
      { env: { ...process.env, PATH: '', Path: '' } },
    )
    assert.equal(bootNoGhRes.status, 0, `Expected exit 0 when gh missing, stderr: ${bootNoGhRes.stderr}`)
    assert.match(bootNoGhRes.stdout, /GitHub CLI \(gh\) is not installed or not in PATH/)
    assert.match(bootNoGhRes.stdout, /https:\/\/github\.com\/acme\/boot-app\/settings\/pages/)

    // 9. Test `taskdock doctor --skip-remote` / `--offline` (passing, git remote, bug-triage warn, failing, invalid config)
    const doctorPassOut = runCli(['doctor', '--dir', nodeOut, '--skip-remote'])
    assert.match(doctorPassOut, /\[PASS\] config\.schema:/)
    assert.match(doctorPassOut, /\[PASS\] workflows\.required:/)
    assert.match(doctorPassOut, /\[PASS\] templates\.issue:/)
    assert.match(doctorPassOut, /\[PASS\] agent\.guides:/)
    assert.match(doctorPassOut, /0 failed\./)

    const doctorPassJson = JSON.parse(runCli(['doctor', '--dir', nodeOut, '--offline', '--json']))
    assert.equal(doctorPassJson.ok, true)
    assert.equal(doctorPassJson.skipRemote, true)
    assert.equal(doctorPassJson.summary.fail, 0)
    assert.equal(doctorPassJson.repo, 'acme/demo-app')

    // With matching git remote origin -> git.remote check becomes PASS
    execFileSync('git', ['init', '-q', nodeOut], { stdio: 'ignore' })
    execFileSync('git', ['-C', nodeOut, 'remote', 'add', 'origin', 'https://github.com/acme/demo-app.git'], {
      stdio: 'ignore',
    })
    const doctorGitJson = JSON.parse(runCli(['doctor', '--dir', nodeOut, '--skip-remote', '--json']))
    const gitCheck = doctorGitJson.checks.find((c) => c.id === 'git.remote')
    assert.equal(gitCheck?.status, 'PASS')

    // Bug triage enabled: PASS when workflow exists, WARN when workflow removed
    const triageDocPass = JSON.parse(runCli(['doctor', '--dir', triageOutDir, '--skip-remote', '--json']))
    assert.equal(triageDocPass.ok, true)
    assert.equal(triageDocPass.checks.find((c) => c.id === 'workflows.bugTriage')?.status, 'PASS')
    fs.unlinkSync(triageWfPath)
    const triageDocWarn = JSON.parse(runCli(['doctor', '--dir', triageOutDir, '--skip-remote', '--json']))
    assert.equal(triageDocWarn.ok, true)
    assert.equal(triageDocWarn.checks.find((c) => c.id === 'workflows.bugTriage')?.status, 'WARN')

    // Failing repo (empty dir)
    const emptyRepoDir = path.join(tmpBase, 'empty-repo')
    fs.mkdirSync(emptyRepoDir, { recursive: true })
    const doctorFailRes = runCliRaw(['doctor', '--dir', emptyRepoDir, '--skip-remote'])
    assert.equal(doctorFailRes.status, 1)
    assert.match(doctorFailRes.stdout, /\[FAIL\] config\.file:/)
    assert.match(doctorFailRes.stdout, /\[FAIL\] workflows\.required:/)
    assert.match(doctorFailRes.stdout, /\[FAIL\] templates\.issue:/)
    assert.match(doctorFailRes.stdout, /\[FAIL\] agent\.guides:/)
    assert.match(doctorFailRes.stdout, /hint:/)

    const doctorFailJsonRes = runCliRaw(['doctor', '--dir', emptyRepoDir, '--skip-remote', '--json'])
    assert.equal(doctorFailJsonRes.status, 1)
    const doctorFailJson = JSON.parse(doctorFailJsonRes.stdout)
    assert.equal(doctorFailJson.ok, false)
    assert.ok(doctorFailJson.summary.fail >= 4)

    // Invalid taskdock.yml schema triggers FAIL on config.schema
    const badCfgDir = path.join(tmpBase, 'bad-cfg-repo')
    fs.mkdirSync(badCfgDir, { recursive: true })
    fs.writeFileSync(
      path.join(badCfgDir, 'taskdock.yml'),
      'schema: 1\nproject:\n  name: Bad\n  accentColor: "not-a-hex"\n',
      'utf8',
    )
    const badCfgRes = runCliRaw(['doctor', '--dir', badCfgDir, '--skip-remote', '--json'])
    assert.equal(badCfgRes.status, 1)
    const badCfgJson = JSON.parse(badCfgRes.stdout)
    assert.equal(badCfgJson.checks.find((c) => c.id === 'config.schema')?.status, 'FAIL')

    // 10. Doctor live snapshot schema v1 probe via loopback HTTP server (offline, gh absent)
    let serveBrokenSchema = false
    const doctorServer = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      if (serveBrokenSchema) {
        res.end(JSON.stringify({ schema: 2, project: {}, tasks: [] }))
      } else {
        res.end(JSON.stringify(fixture))
      }
    })
    await new Promise((resolve) => doctorServer.listen(0, '127.0.0.1', resolve))
    try {
      const addr = doctorServer.address()
      const probeUrl = `http://127.0.0.1:${addr.port}/data/community-data.json`
      const { stdout: probeOkOut } = await execFileAsync(
        process.execPath,
        [cliBin, 'doctor', '--dir', nodeOut, '--source', probeUrl, '--json'],
        { encoding: 'utf8', env: { ...process.env, PATH: '', Path: '' } },
      )
      const probeOkJson = JSON.parse(probeOkOut)
      assert.equal(probeOkJson.ok, true)
      assert.equal(probeOkJson.checks.find((c) => c.id === 'remote.snapshot')?.status, 'PASS')

      serveBrokenSchema = true
      let probeFailCode = 0
      let probeFailStdout = ''
      try {
        await execFileAsync(
          process.execPath,
          [cliBin, 'doctor', '--dir', nodeOut, '--source', probeUrl, '--json'],
          { encoding: 'utf8', env: { ...process.env, PATH: '', Path: '' } },
        )
      } catch (err) {
        probeFailCode = err.code
        probeFailStdout = err.stdout || ''
      }
      assert.equal(probeFailCode, 1)
      const probeFailJson = JSON.parse(probeFailStdout)
      assert.equal(probeFailJson.ok, false)
      assert.equal(probeFailJson.checks.find((c) => c.id === 'remote.snapshot')?.status, 'FAIL')
    } finally {
      await new Promise((resolve) => doctorServer.close(resolve))
    }

    // 11. Python fallback parity (`--with-bug-triage`, `--github --seed-starter --dry-run`, missing `gh`, `doctor` & `--doctor`)
    const pythonExe = execFileSync('python', ['-c', 'import sys; print(sys.executable)'], {
      encoding: 'utf8',
    }).trim()

    const pyTriageDir = path.join(tmpBase, 'py-triage-repo')
    const pyBootOut = execFileSync(
      pythonExe,
      [
        '-B',
        pyInit,
        '--repo',
        'acme/py-boot',
        '--name',
        'PyBoot',
        '--locale',
        'en',
        '--with-bug-triage',
        '--github',
        '--seed-starter',
        '--dry-run',
        '--dir',
        pyTriageDir,
        '--yes',
      ],
      { encoding: 'utf8' },
    )
    assert.ok(!fs.existsSync(pyTriageDir), 'Python init --dry-run must NOT write local files')
    assert.match(pyBootOut, /\[dry-run\] would write taskdock\.yml/)
    assert.match(pyBootOut, /\[dry-run\] GitHub bootstrap commands for acme\/py-boot/)
    assert.match(pyBootOut, /gh label create "status: available" --repo acme\/py-boot/)
    assert.match(pyBootOut, /gh api repos\/acme\/py-boot\/pages -X POST -f build_type=workflow/)
    assert.match(pyBootOut, /gh issue create --repo acme\/py-boot/)
    assert.match(pyBootOut, /No local files were written/)

    // Now actually write files without --dry-run
    execFileSync(
      pythonExe,
      [
        '-B',
        pyInit,
        '--repo',
        'acme/py-boot',
        '--name',
        'PyBoot',
        '--locale',
        'en',
        '--with-bug-triage',
        '--dir',
        pyTriageDir,
        '--yes',
      ],
      { encoding: 'utf8' },
    )
    assert.ok(fs.existsSync(path.join(pyTriageDir, '.github', 'workflows', 'taskdock-bug-triage.yml')))

    const pyTriageCheck = execFileSync(pythonExe, ['-B', configChecker, '--check', path.join(pyTriageDir, 'taskdock.yml')], {
      cwd: rootDir,
      encoding: 'utf8',
    })
    assert.match(pyTriageCheck, /PyBoot/)

    const pyNoGhRes = spawnSync(
      pythonExe,
      ['-B', pyInit, '--repo', 'acme/py-boot', '--dir', pyTriageDir, '--github', '--yes'],
      { encoding: 'utf8', env: { ...process.env, PATH: '', Path: '' } },
    )
    assert.equal(pyNoGhRes.status, 0, `Python missing gh should exit 0, stderr: ${pyNoGhRes.stderr}`)
    assert.match(pyNoGhRes.stdout, /GitHub CLI \(gh\) is not installed or not in PATH/)

    const pyDoctorPass = JSON.parse(
      execFileSync(pythonExe, ['-B', pyInit, 'doctor', '--dir', pyTriageDir, '--skip-remote', '--json'], {
        encoding: 'utf8',
      }),
    )
    assert.equal(pyDoctorPass.ok, true)
    assert.equal(pyDoctorPass.summary.fail, 0)
    assert.equal(pyDoctorPass.checks.find((c) => c.id === 'workflows.bugTriage')?.status, 'PASS')

    const pyDoctorFlagFail = spawnSync(
      pythonExe,
      ['-B', pyInit, '--doctor', '--dir', emptyRepoDir, '--offline', '--json'],
      { encoding: 'utf8' },
    )
    assert.equal(pyDoctorFlagFail.status, 1)
    const pyDoctorFlagJson = JSON.parse(pyDoctorFlagFail.stdout)
    assert.equal(pyDoctorFlagJson.ok, false)
    assert.ok(pyDoctorFlagJson.summary.fail >= 4)

    // 12. Headless Mode + Anti-Slop CLI flags (Node & Python fallback parity)
    const headlessNodeDir = path.join(tmpBase, 'headless-node')
    const hlNodeDryOut = runCli([
      'init',
      '--repo',
      'acme/custom-site',
      '--name',
      'CustomSite',
      '--headless',
      '--snapshot-output',
      'branch',
      '--with-pr-guard',
      '--with-task-lint',
      '--github',
      '--dry-run',
      '--dir',
      headlessNodeDir,
      '--yes',
    ])
    assert.ok(!fs.existsSync(headlessNodeDir), 'Headless --dry-run must NOT write local files')
    assert.match(hlNodeDryOut, /GitHub Pages setup skipped \(mode: headless/)
    assert.ok(!hlNodeDryOut.includes('/pages -X POST'))

    const hlNodeOut = runCli([
      'init',
      '--repo',
      'acme/custom-site',
      '--name',
      'CustomSite',
      '--headless',
      '--snapshot-output',
      'branch',
      '--with-pr-guard',
      '--with-task-lint',
      '--dir',
      headlessNodeDir,
      '--yes',
    ])
    assert.ok(fs.existsSync(path.join(headlessNodeDir, '.github', 'workflows', 'taskdock-snapshot.yml')))
    assert.ok(!fs.existsSync(path.join(headlessNodeDir, '.github', 'workflows', 'taskdock-portal.yml')))
    assert.ok(fs.existsSync(path.join(headlessNodeDir, '.github', 'workflows', 'taskdock-pr-guard.yml')))
    assert.ok(fs.existsSync(path.join(headlessNodeDir, '.github', 'workflows', 'taskdock-task-lint.yml')))
    assert.match(hlNodeOut, /<taskdock-board src="https:\/\/raw\.githubusercontent\.com\/acme\/custom-site\/taskdock-data\/data\/community-data\.json"/)

    const hlCfgCheck = execFileSync(pythonExe, ['-B', configChecker, '--check', path.join(headlessNodeDir, 'taskdock.yml')], {
      cwd: rootDir,
      encoding: 'utf8',
    })
    assert.match(hlCfgCheck, /mode=headless/)

    const hlDocNode = JSON.parse(runCli(['doctor', '--dir', headlessNodeDir, '--skip-remote', '--json']))
    assert.equal(hlDocNode.ok, true)
    assert.equal(hlDocNode.mode, 'headless')
    assert.equal(hlDocNode.checks.find((c) => c.id === 'workflows.required')?.status, 'PASS')
    assert.equal(hlDocNode.checks.find((c) => c.id === 'workflows.prGuard')?.status, 'PASS')
    assert.equal(hlDocNode.checks.find((c) => c.id === 'workflows.taskLint')?.status, 'PASS')

    // Headless artifact-only repo remote doctor (gh absent) does not fail on Pages or Snapshot
    const headlessArtDir = path.join(tmpBase, 'headless-art')
    runCli(['init', '--repo', 'acme/art-site', '--headless', '--dir', headlessArtDir, '--yes'])
    const hlArtRemote = JSON.parse(
      runCli(['doctor', '--dir', headlessArtDir, '--json'], { env: { ...process.env, PATH: '', Path: '' } }),
    )
    assert.equal(hlArtRemote.ok, true)
    assert.equal(hlArtRemote.mode, 'headless')
    assert.equal(hlArtRemote.checks.find((c) => c.id === 'remote.snapshot')?.status, 'PASS')

    // Python fallback headless parity
    const headlessPyDir = path.join(tmpBase, 'headless-py')
    const hlPyDryOut = execFileSync(
      pythonExe,
      [
        '-B',
        pyInit,
        '--repo',
        'acme/py-headless',
        '--headless',
        '--snapshot-output',
        'both',
        '--with-pr-guard',
        '--with-task-lint',
        '--github',
        '--dry-run',
        '--dir',
        headlessPyDir,
        '--yes',
      ],
      { encoding: 'utf8' },
    )
    assert.ok(!fs.existsSync(headlessPyDir), 'Python headless --dry-run must NOT write local files')
    assert.match(hlPyDryOut, /GitHub Pages setup skipped \(mode: headless/)

    const hlPyOut = execFileSync(
      pythonExe,
      [
        '-B',
        pyInit,
        '--repo',
        'acme/py-headless',
        '--headless',
        '--snapshot-output',
        'both',
        '--with-pr-guard',
        '--with-task-lint',
        '--dir',
        headlessPyDir,
        '--yes',
      ],
      { encoding: 'utf8' },
    )
    assert.ok(fs.existsSync(path.join(headlessPyDir, '.github', 'workflows', 'taskdock-snapshot.yml')))
    assert.ok(!fs.existsSync(path.join(headlessPyDir, '.github', 'workflows', 'taskdock-portal.yml')))
    assert.ok(fs.existsSync(path.join(headlessPyDir, '.github', 'workflows', 'taskdock-pr-guard.yml')))
    assert.ok(fs.existsSync(path.join(headlessPyDir, '.github', 'workflows', 'taskdock-task-lint.yml')))
    assert.match(hlPyOut, /<taskdock-board src="https:\/\/raw\.githubusercontent\.com\/acme\/py-headless\/taskdock-data\/data\/community-data\.json"/)
    const hlDocPy = JSON.parse(
      execFileSync(pythonExe, ['-B', pyInit, 'doctor', '--dir', headlessPyDir, '--skip-remote', '--json'], {
        encoding: 'utf8',
      }),
    )
    assert.equal(hlDocPy.ok, true)
    assert.equal(hlDocPy.mode, 'headless')
    assert.equal(hlDocPy.checks.find((c) => c.id === 'workflows.prGuard')?.status, 'PASS')
    assert.equal(hlDocPy.checks.find((c) => c.id === 'workflows.taskLint')?.status, 'PASS')

    // 13. Existing-repo headless doctor parity (renamed reusable callers, custom workflows WARN, agent.issueTemplate)
    const legacyDir = path.join(tmpBase, 'legacy-headless')
    fs.mkdirSync(path.join(legacyDir, '.github', 'workflows'), { recursive: true })
    fs.mkdirSync(path.join(legacyDir, '.github', 'ISSUE_TEMPLATE'), { recursive: true })
    fs.mkdirSync(path.join(legacyDir, 'portal', 'public', 'data'), { recursive: true })
    fs.writeFileSync(
      path.join(legacyDir, 'taskdock.yml'),
      [
        'schema: 1',
        'mode: headless',
        'snapshot:',
        '  outputPath: portal/public/data/community-data.json',
        '  customWorkflow: .github/workflows/portal-deploy.yml',
        'project:',
        '  name: LegacySite',
        '  locale: zh-CN',
        '  repos:',
        '    - acme/legacy-site',
        'agent:',
        '  guideFiles:',
        '    - AGENTS.md',
        '  issueTemplate: .github/ISSUE_TEMPLATE/task.yml',
        '  prTemplate: .github/pull_request_template.md',
      ].join('\n') + '\n',
      'utf8',
    )
    fs.writeFileSync(path.join(legacyDir, 'AGENTS.md'), '# Agents\n', 'utf8')
    fs.writeFileSync(path.join(legacyDir, '.github', 'ISSUE_TEMPLATE', 'task.yml'), 'name: Task\n', 'utf8')
    fs.writeFileSync(path.join(legacyDir, '.github', 'pull_request_template.md'), 'Closes #\n', 'utf8')
    fs.writeFileSync(
      path.join(legacyDir, '.github', 'workflows', 'issue-claim.yml'),
      'jobs:\n  claim:\n    uses: hitszosa/taskdock/.github/workflows/reusable-claim.yml@v0.2\n',
      'utf8',
    )
    fs.writeFileSync(
      path.join(legacyDir, '.github', 'workflows', 'issue-claim-stale.yml'),
      'jobs:\n  stale:\n    uses: hitszosa/taskdock/.github/workflows/reusable-stale-claims.yml@v0.2\n',
      'utf8',
    )
    fs.writeFileSync(path.join(legacyDir, '.github', 'workflows', 'task-reconciler.yml'), 'name: Custom Reconcile\n', 'utf8')
    fs.writeFileSync(path.join(legacyDir, '.github', 'workflows', 'pr-hygiene.yml'), 'name: Custom PR Hygiene\n', 'utf8')
    fs.writeFileSync(path.join(legacyDir, '.github', 'workflows', 'portal-deploy.yml'), 'name: Custom Portal\n', 'utf8')
    fs.writeFileSync(
      path.join(legacyDir, 'portal', 'public', 'data', 'community-data.json'),
      JSON.stringify({ generatedAt: '2026-12-01T00:00:00Z', tasks: [] }),
      'utf8',
    )

    const legacyNodeDoc = JSON.parse(runCli(['doctor', '--dir', legacyDir, '--skip-remote', '--json']))
    assert.equal(legacyNodeDoc.ok, true)
    assert.equal(legacyNodeDoc.summary.fail, 0)
    assert.equal(legacyNodeDoc.checks.find((c) => c.id === 'workflows.required')?.status, 'WARN')
    assert.equal(legacyNodeDoc.checks.find((c) => c.id === 'templates.issue')?.status, 'PASS')
    assert.equal(legacyNodeDoc.checks.find((c) => c.id === 'snapshot.local')?.status, 'WARN')

    const legacyPyDoc = JSON.parse(
      execFileSync(pythonExe, ['-B', pyInit, 'doctor', '--dir', legacyDir, '--skip-remote', '--json'], {
        encoding: 'utf8',
      }),
    )
    assert.equal(legacyPyDoc.ok, true)
    assert.equal(legacyPyDoc.summary.fail, 0)
    assert.equal(legacyPyDoc.checks.find((c) => c.id === 'workflows.required')?.status, 'WARN')
    assert.equal(legacyPyDoc.checks.find((c) => c.id === 'templates.issue')?.status, 'PASS')
    assert.equal(legacyPyDoc.checks.find((c) => c.id === 'snapshot.local')?.status, 'WARN')

    // 14. Field feedback regressions: multi-line verifyCmd alignment, track-synced Issue Form dropdown, and `taskdock seed --file`
    const multilineSnap = buildFixtureSnapshot()
    multilineSnap.tasks[0].verifyCmd = 'npm run lint\nnpm test\npython3 -B engine/pii_guard.py --staged'
    const multilinePath = path.join(tmpBase, 'multiline-data.json')
    fs.writeFileSync(multilinePath, JSON.stringify(multilineSnap, null, 2), 'utf8')
    const multiPromptEn = runCli(['prompt', '2', '--source', multilinePath, '--locale', 'en'])
    assert.ok(
      multiPromptEn.includes(
        '4. Local verification command (run after your final edit):\n   npm run lint\n   npm test\n   python3 -B engine/pii_guard.py --staged\n',
      ),
      `Multi-line verifyCmd lines must all be indented uniformly, got:\n${multiPromptEn}`,
    )

    // Track-synced Issue Form dropdown + `--sync-templates` (Node & Python)
    const syncDir = path.join(tmpBase, 'sync-tracks-repo')
    runCli(['init', '--repo', 'acme/sync-app', '--dir', syncDir, '--yes'])
    fs.writeFileSync(path.join(syncDir, 'AGENTS.md'), '# Custom Agents Kept Intact\n', 'utf8')
    const customTracksYml = fs
      .readFileSync(path.join(syncDir, 'taskdock.yml'), 'utf8')
      .replace(
        /tracks:[\s\S]*?roadmap:/,
        [
          'tracks:',
          '  - key: runtime',
          '    label: Runtime',
          '    labels:',
          '      - "track: runtime"',
          '  - key: sdk',
          '    label: SDK',
          '    labels:',
          '      - "track: sdk"',
          '  - key: docs',
          '    label: Docs',
          '    labels:',
          '      - "track: docs"',
          '',
          'roadmap:',
        ].join('\n'),
      )
    fs.writeFileSync(path.join(syncDir, 'taskdock.yml'), customTracksYml, 'utf8')

    const hintOut = runCli(['init', '--dir', syncDir, '--yes'])
    assert.match(hintOut, /\[hint\].*--sync-templates/)

    const syncNodeOut = runCli(['init', '--dir', syncDir, '--sync-templates', '--yes'])
    assert.match(syncNodeOut, /\[sync\]\s+\.github\/ISSUE_TEMPLATE\/taskdock-task\.yml/)
    const syncedTpl = fs.readFileSync(path.join(syncDir, '.github', 'ISSUE_TEMPLATE', 'taskdock-task.yml'), 'utf8')
    assert.match(syncedTpl, /type:\s*dropdown/)
    assert.match(syncedTpl, /"track: runtime"/)
    assert.match(syncedTpl, /"track: sdk"/)
    assert.match(syncedTpl, /"track: docs"/)
    assert.equal(fs.readFileSync(path.join(syncDir, 'AGENTS.md'), 'utf8'), '# Custom Agents Kept Intact\n')

    // Python `--sync-templates` parity
    fs.writeFileSync(path.join(syncDir, '.github', 'ISSUE_TEMPLATE', 'taskdock-task.yml'), 'name: stale\n', 'utf8')
    const syncPyOut = execFileSync(pythonExe, ['-B', pyInit, '--dir', syncDir, '--sync-templates', '--yes'], {
      encoding: 'utf8',
    })
    assert.match(syncPyOut, /\[sync\]\s+\.github\/ISSUE_TEMPLATE\/taskdock-task\.yml/)
    const syncedPyTpl = fs.readFileSync(path.join(syncDir, '.github', 'ISSUE_TEMPLATE', 'taskdock-task.yml'), 'utf8')
    assert.match(syncedPyTpl, /type:\s*dropdown/)
    assert.match(syncedPyTpl, /"track: runtime"/)

    // `taskdock seed --file` with JSON and Markdown batch files
    const seedJsonPath = path.join(tmpBase, 'tasks.json')
    fs.writeFileSync(
      seedJsonPath,
      JSON.stringify(
        [
          {
            title: 'Implement runtime pooling',
            track: 'runtime',
            difficulty: 'good-first',
            milestone: 'v0.4',
            goal: 'Pool worker instances to reduce cold starts.',
            entries: ['src/runtime/pool.ts'],
            checklist: ['Add unit tests'],
            verifyCmd: 'npm test',
          },
          {
            title: '[Task] Document SDK quickstart',
            track: 'docs',
            goal: 'Write a 5-minute SDK quickstart guide.',
            entries: ['docs/quickstart.md (new)'],
            checklist: ['Include working code sample'],
            verifyCmd: 'npm run docs:check',
          },
        ],
        null,
        2,
      ),
      'utf8',
    )
    const seedJsonDry = runCli(['seed', '--file', seedJsonPath, '--dir', syncDir, '--dry-run'])
    assert.match(seedJsonDry, /Validated 2 task\(s\).*for acme\/sync-app/)
    assert.match(seedJsonDry, /\[Task\] Implement runtime pooling/)
    assert.match(seedJsonDry, /--label "status: available" --label "track: runtime" --label "good first issue" --milestone "v0\.4"/)
    assert.match(seedJsonDry, /--label "status: available" --label "track: docs"/)

    const seedMdPath = path.join(tmpBase, 'tasks.md')
    fs.writeFileSync(
      seedMdPath,
      [
        '# [Task] First batch task',
        'track: sdk',
        'difficulty: advanced',
        '',
        '### Goal',
        'Add typed client.',
        '',
        '### Entry Files',
        '- `src/sdk/client.ts`',
        '',
        '### Checklist',
        '- [ ] Export client',
        '',
        '### Verify Command',
        '```sh',
        'npm test',
        '```',
        '---',
        '# [Task] Second batch task',
        'track: docs',
        '',
        '### Goal',
        'Add API reference.',
        '',
        '### Entry Files',
        '- `docs/api.md`',
        '',
        '### Checklist',
        '- [ ] Cover all methods',
        '',
        '### Verify Command',
        '```sh',
        'npm run docs:check',
        '```',
      ].join('\n'),
      'utf8',
    )
    const seedMdNoGh = runCliRaw(['seed', '--file', seedMdPath, '--dir', syncDir], {
      env: { ...process.env, PATH: '', Path: '' },
    })
    assert.equal(seedMdNoGh.status, 0, `seed without gh should print fallback commands, stderr: ${seedMdNoGh.stderr}`)
    assert.match(seedMdNoGh.stdout, /gh issue create --repo acme\/sync-app --title "\[Task\] First batch task"/)
    assert.match(seedMdNoGh.stdout, /--label "track: sdk" --label "difficulty: advanced"/)

    // Invalid seed file missing verifyCmd fails fast before any remote call
    const badSeedPath = path.join(tmpBase, 'bad-tasks.json')
    fs.writeFileSync(badSeedPath, JSON.stringify([{ title: 'Broken', goal: 'x', entries: ['a'], checklist: ['b'] }]), 'utf8')
    const badSeedRes = runCliRaw(['seed', '--file', badSeedPath, '--dir', syncDir, '--dry-run'])
    assert.notEqual(badSeedRes.status, 0)
    assert.match(badSeedRes.stderr, /missing non-empty "verifyCmd"/)

    // 15. General `-v` / `--version` flag & `--help` output
    const expectedVersion = JSON.parse(fs.readFileSync(path.join(rootDir, 'cli', 'package.json'), 'utf8')).version
    const shortVerRes = runCliRaw(['-v'])
    assert.equal(shortVerRes.status, 0, `-v should exit 0, stderr: ${shortVerRes.stderr}`)
    assert.equal(shortVerRes.stdout.trim(), expectedVersion)

    const longVerRes = runCliRaw(['--version'])
    assert.equal(longVerRes.status, 0, `--version should exit 0, stderr: ${longVerRes.stderr}`)
    assert.equal(longVerRes.stdout.trim(), expectedVersion)

    const helpRes = runCliRaw(['--help'])
    assert.equal(helpRes.status, 0)
    assert.match(helpRes.stdout, /-v,\s+--version/)
    assert.match(helpRes.stdout, /\bsync\b/)
    assert.match(helpRes.stdout, /--minimal/)

    // 16. Guild-board onboarding feedback regressions (P0 #1-#3, P1 #4-#6, P2 #8)
    // 16a. Auto-detect package.json description & verifyCmd + zh-CN claim order + headless publicUrl + push trigger + split Issue Form (no duplicate ### Goal)
    const autoDetectDir = path.join(tmpBase, 'auto-detect-headless')
    fs.mkdirSync(autoDetectDir, { recursive: true })
    fs.writeFileSync(
      path.join(autoDetectDir, 'package.json'),
      JSON.stringify(
        {
          name: 'guild-board',
          description: 'HITSZ OSA open-source project board',
          scripts: {
            test: 'node test.mjs',
            build: 'vite build',
          },
        },
        null,
        2,
      ),
      'utf8',
    )
    runCli([
      'init',
      '--repo',
      'acme/guild-demo',
      '--name',
      'GuildDemo',
      '--locale',
      'zh-CN',
      '--headless',
      '--snapshot-output',
      'branch',
      '--dir',
      autoDetectDir,
      '--yes',
    ])
    const autoYml = fs.readFileSync(path.join(autoDetectDir, 'taskdock.yml'), 'utf8')
    assert.match(autoYml, /HITSZ OSA open-source project board/)
    assert.ok(!autoYml.includes('AI 时代开源社区协作工作台'), 'Should not hardcode TaskDock tagline')
    assert.match(
      autoYml,
      /publicUrl:\s*"https:\/\/raw\.githubusercontent\.com\/acme\/guild-demo\/taskdock-data\/data\/community-data\.json"/,
    )
    assert.match(autoYml, /claimCommands:\s*\r?\n\s+-\s+\/认领\s*\r?\n\s+-\s+\/claim/)
    assert.match(autoYml, /defaultVerifyCmd:\s*"npm test && npm run build"/)

    const autoSnapWf = fs.readFileSync(
      path.join(autoDetectDir, '.github', 'workflows', 'taskdock-snapshot.yml'),
      'utf8',
    )
    assert.match(autoSnapWf, /push:\s*\r?\n\s+branches:\s*\[\s*main\s*\]\s*\r?\n\s+paths:[\s\S]*taskdock\.yml/)

    const autoTpl = fs.readFileSync(
      path.join(autoDetectDir, '.github', 'ISSUE_TEMPLATE', 'taskdock-task.yml'),
      'utf8',
    )
    assert.ok(!autoTpl.includes('### Goal'), 'Split Issue Form must not duplicate ### Goal inside value')
    assert.match(autoTpl, /id:\s*goal/)
    assert.match(autoTpl, /id:\s*entries/)
    assert.match(autoTpl, /id:\s*checklist/)
    assert.match(autoTpl, /id:\s*verify/)
    assert.match(autoTpl, /npm test && npm run build/)

    // P0 #1: Re-running `init --sync-templates` on a headless repo WITHOUT `--headless` MUST inherit mode: headless and NOT create taskdock-portal.yml
    const customGuildYml = autoYml
      .replace(/defaultVerifyCmd:\s*"[^"]*"/, 'defaultVerifyCmd: "npm run test:sync && npm run build"')
      .replace(
        /tracks:[\s\S]*?roadmap:/,
        [
          'tracks:',
          '  - key: frontend',
          '    label: Frontend',
          '    labels:',
          '      - "track: frontend"',
          '  - key: sync',
          '    label: Sync',
          '    labels:',
          '      - "track: sync"',
          '',
          'roadmap:',
        ].join('\n'),
      )
    fs.writeFileSync(path.join(autoDetectDir, 'taskdock.yml'), customGuildYml, 'utf8')
    const headlessResyncOut = runCli([
      'init',
      '--sync-templates',
      '--github',
      '--dry-run',
      '--dir',
      autoDetectDir,
      '--yes',
    ])
    assert.ok(
      !headlessResyncOut.includes('taskdock-portal.yml'),
      `Headless init --sync-templates must NOT propose taskdock-portal.yml:\n${headlessResyncOut}`,
    )
    assert.match(headlessResyncOut, /GitHub Pages setup skipped \(mode: headless/)

    runCli(['init', '--sync-templates', '--dir', autoDetectDir, '--yes'])
    assert.ok(
      !fs.existsSync(path.join(autoDetectDir, '.github', 'workflows', 'taskdock-portal.yml')),
      'Headless init --sync-templates must NOT create taskdock-portal.yml on disk',
    )
    const resyncedTpl = fs.readFileSync(
      path.join(autoDetectDir, '.github', 'ISSUE_TEMPLATE', 'taskdock-task.yml'),
      'utf8',
    )
    assert.match(resyncedTpl, /"track: frontend"/)
    assert.match(resyncedTpl, /"track: sync"/)
    assert.match(resyncedTpl, /npm run test:sync && npm run build/)

    // Dedicated `taskdock sync` subcommand (Node & Python parity) + dry-run + obsolete track:* hint via mock gh
    const syncDryOut = runCli(['sync', '--dir', autoDetectDir, '--github', '--dry-run'])
    assert.match(syncDryOut, /\[dry-run\] would update \.github\/ISSUE_TEMPLATE\/taskdock-task\.yml/)
    assert.match(syncDryOut, /GitHub Pages setup skipped/)

    const mockBinDir = path.join(tmpBase, 'mock-bin')
    fs.mkdirSync(mockBinDir, { recursive: true })
    const mockSnapJson = JSON.stringify(fixture)
    const mockSnapFile = path.join(tmpBase, 'mock-gh-snap.json')
    fs.writeFileSync(mockSnapFile, mockSnapJson, 'utf8')
    const mockGhScriptPath = path.join(mockBinDir, 'mock-gh.mjs')
    fs.writeFileSync(
      mockGhScriptPath,
      [
        "import fs from 'node:fs'",
        'const args = process.argv.slice(2)',
        "if (args[0] === '--version') { console.log('gh version 2.60.0'); process.exit(0) }",
        "if (args[0] === 'auth' && args[1] === 'status') { console.log('Logged in'); process.exit(0) }",
        "if (args[0] === 'label' && args[1] === 'create') { process.exit(0) }",
        "if (args[0] === 'label' && args[1] === 'list') {",
        `  console.log(JSON.stringify([{ name: 'status: available' }, { name: 'status: claimed' }, { name: 'status: blocked' }, { name: 'track: core' }, { name: 'track: frontend' }, { name: 'track: sync' }]))`,
        '  process.exit(0)',
        '}',
        "if (args[0] === 'api' && String(args[1] || '').includes('/contents/')) {",
        `  process.stdout.write(fs.readFileSync(${JSON.stringify(mockSnapFile)}, 'utf8'))`,
        '  process.exit(0)',
        '}',
        'process.exit(0)',
      ].join('\n'),
      'utf8',
    )
    const mockGhPyPath = path.join(mockBinDir, 'mock_gh.py')
    fs.writeFileSync(
      mockGhPyPath,
      [
        'import json, sys',
        'from pathlib import Path',
        'args = sys.argv[1:]',
        "if args[:1] == ['--version']: print('gh version 2.60.0'); sys.exit(0)",
        "if args[:2] == ['auth', 'status']: print('Logged in'); sys.exit(0)",
        "if args[:2] == ['label', 'create']: sys.exit(0)",
        "if args[:2] == ['label', 'list']:",
        "    print(json.dumps([{'name': n} for n in ['status: available', 'status: claimed', 'status: blocked', 'track: core', 'track: frontend', 'track: sync']]))",
        '    sys.exit(0)',
        "if args[:1] == ['api'] and len(args) > 1 and '/contents/' in args[1]:",
        `    sys.stdout.write(Path(${JSON.stringify(mockSnapFile)}).read_text(encoding='utf-8'))`,
        '    sys.exit(0)',
        'sys.exit(0)',
      ].join('\n'),
      'utf8',
    )
    const mockNodeEnv = {
      ...process.env,
      PATH: '',
      Path: '',
      TASKDOCK_GH_BIN: mockGhScriptPath,
    }
    const mockPyEnv = {
      ...process.env,
      PATH: '',
      Path: '',
      TASKDOCK_GH_BIN: mockGhPyPath,
    }

    // P2 #8: Obsolete `track: core` label hint on `taskdock sync --github`
    const syncGhOut = runCli(['sync', '--dir', autoDetectDir, '--github'], { env: mockNodeEnv })
    assert.match(syncGhOut, /\[sync\]\s+\.github\/ISSUE_TEMPLATE\/taskdock-task\.yml/)
    assert.match(syncGhOut, /\[hint\]\s+Found obsolete track label\(s\).*"track: core"/)
    assert.match(syncGhOut, /gh label delete "track: core" --repo acme\/guild-demo --yes/)

    // P0 #3: `taskdock doctor` falls back cleanly to `gh api` when direct fetch fails (e.g. Windows proxy)
    const resetServer = net.createServer((socket) => socket.destroy())
    await new Promise((resolve) => resetServer.listen(0, '127.0.0.1', resolve))
    try {
      const resetPort = resetServer.address().port
      const unreachableUrl = `http://127.0.0.1:${resetPort}/unreachable.json`
      const { stdout: doctorFallbackOut } = await execFileAsync(
        process.execPath,
        [cliBin, 'doctor', '--dir', autoDetectDir, '--source', unreachableUrl, '--json'],
        { encoding: 'utf8', env: { ...mockNodeEnv, NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost' } },
      )
      const doctorFallbackJson = JSON.parse(doctorFallbackOut)
      assert.equal(doctorFallbackJson.ok, true)
      const snapFallbackCheck = doctorFallbackJson.checks.find((c) => c.id === 'remote.snapshot')
      assert.equal(snapFallbackCheck?.status, 'PASS')
      assert.match(snapFallbackCheck?.message || '', /via gh api fallback/)

      // Python parity for headless mode inheritance, `sync`, and `doctor` gh fallback
      fs.writeFileSync(path.join(autoDetectDir, '.github', 'ISSUE_TEMPLATE', 'taskdock-task.yml'), 'stale\n', 'utf8')
      const pySyncOut = execFileSync(pythonExe, ['-B', pyInit, 'sync', '--dir', autoDetectDir, '--github'], {
        encoding: 'utf8',
        env: mockPyEnv,
      })
      assert.match(pySyncOut, /\[sync\]\s+\.github\/ISSUE_TEMPLATE\/taskdock-task\.yml/)
      assert.match(pySyncOut, /Found obsolete track label\(s\).*"track: core"/)
      assert.ok(!fs.existsSync(path.join(autoDetectDir, '.github', 'workflows', 'taskdock-portal.yml')))

      const { stdout: pyFallbackOut } = await execFileAsync(
        pythonExe,
        ['-B', pyInit, 'doctor', '--dir', autoDetectDir, '--source', unreachableUrl, '--json'],
        { encoding: 'utf8', env: { ...mockPyEnv, NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost' } },
      )
      const pyFallbackDoc = JSON.parse(pyFallbackOut)
      assert.equal(pyFallbackDoc.ok, true)
      assert.equal(pyFallbackDoc.checks.find((c) => c.id === 'remote.snapshot')?.status, 'PASS')
      assert.match(pyFallbackDoc.checks.find((c) => c.id === 'remote.snapshot')?.message || '', /via gh api fallback/)
    } finally {
      await new Promise((resolve) => resetServer.close(resolve))
    }

    // P1 #6: `--minimal` scaffolds only 2 core workflows and passes `taskdock doctor --skip-remote` (Node & Python)
    const minNodeDir = path.join(tmpBase, 'minimal-node')
    runCli(['init', '--repo', 'acme/min-app', '--headless', '--minimal', '--dir', minNodeDir, '--yes'])
    assert.ok(fs.existsSync(path.join(minNodeDir, '.github', 'workflows', 'taskdock-claim.yml')))
    assert.ok(fs.existsSync(path.join(minNodeDir, '.github', 'workflows', 'taskdock-snapshot.yml')))
    assert.ok(!fs.existsSync(path.join(minNodeDir, '.github', 'workflows', 'taskdock-stale.yml')))
    assert.ok(!fs.existsSync(path.join(minNodeDir, '.github', 'workflows', 'taskdock-reconcile.yml')))
    assert.ok(!fs.existsSync(path.join(minNodeDir, '.github', 'workflows', 'taskdock-pr-hygiene.yml')))
    const minNodeDoc = JSON.parse(runCli(['doctor', '--dir', minNodeDir, '--skip-remote', '--json']))
    assert.equal(minNodeDoc.ok, true)
    assert.equal(minNodeDoc.summary.fail, 0)
    assert.equal(minNodeDoc.checks.find((c) => c.id === 'workflows.required')?.status, 'WARN')

    const minPyDir = path.join(tmpBase, 'minimal-py')
    execFileSync(
      pythonExe,
      ['-B', pyInit, '--repo', 'acme/min-py', '--headless', '--minimal', '--dir', minPyDir, '--yes'],
      { encoding: 'utf8' },
    )
    assert.ok(fs.existsSync(path.join(minPyDir, '.github', 'workflows', 'taskdock-claim.yml')))
    assert.ok(fs.existsSync(path.join(minPyDir, '.github', 'workflows', 'taskdock-snapshot.yml')))
    assert.ok(!fs.existsSync(path.join(minPyDir, '.github', 'workflows', 'taskdock-stale.yml')))
    const minPyDoc = JSON.parse(
      execFileSync(pythonExe, ['-B', pyInit, 'doctor', '--dir', minPyDir, '--skip-remote', '--json'], {
        encoding: 'utf8',
      }),
    )
    assert.equal(minPyDoc.ok, true)
    assert.equal(minPyDoc.summary.fail, 0)
    assert.equal(minPyDoc.checks.find((c) => c.id === 'workflows.required')?.status, 'WARN')

    console.log(
      'cli_test: OK (init[full/headless/minimal/dry-run/sync-templates/auto-detect] + sync + doctor[legacy/gh-fallback] + python fallback + list + prompt + claim + seed + version)',
    )
  } finally {
    fs.rmSync(tmpBase, { recursive: true, force: true })
  }
}

runTests().catch((err) => {
  console.error(err)
  process.exit(1)
})
