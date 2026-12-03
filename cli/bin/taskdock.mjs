#!/usr/bin/env node
/**
 * TaskDock zero-dependency CLI (`npx github:kajimi16/taskdock <command>`).
 */

import fs from 'node:fs'
import path from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'
import readline from 'node:readline/promises'
import process from 'node:process'

const DEFAULT_REF = 'v0.1'
const VALID_STATUSES = new Set(['available', 'claimed', 'blocked', 'done', 'all'])
const VALID_LOCALES = new Set(['zh-CN', 'en'])
const VALID_PROMPT_MODES = new Set(['pure', 'cli'])

function printHelp() {
  console.log(`TaskDock CLI v0.1.0

Usage:
  taskdock init [options]
  taskdock list [options]
  taskdock prompt <issue-number> [options]
  taskdock claim <issue-number> [options]

Commands:
  init      Bootstrap taskdock.yml, reusable workflows, templates, and AGENTS.md
  list      Fetch community-data.json and list filtered tasks
  prompt    Generate an AI Agent Task Pack for a specific issue
  claim     Post a claim command to a GitHub issue via gh (or print fallback command)

Init Options:
  --repo <owner/repo>   GitHub repository slug (auto-detected from git remote if omitted)
  --name <name>         Project display name (defaults to repo name)
  --locale <zh-CN|en>   Default portal locale (default: zh-CN)
  --accent <#RRGGBB>    Brand accent hex color (default: #2563EB)
  --ref <git-ref>       TaskDock reusable workflow ref (default: ${DEFAULT_REF})
  --dir <path>          Target directory (default: current directory)
  -y, --yes             Skip interactive prompts and use defaults
  -f, --force           Overwrite existing files

List Options:
  --source <url|file>   Path or HTTP(S) URL to community-data.json (auto-resolved if omitted)
  --track <key>         Filter tasks by track key (e.g. cli, engine, portal)
  --status <status>     Filter by status: available|claimed|blocked|done|all (default: available)
  --good-first          Show only good-first-issue tasks
  --json                Output matching tasks as JSON
  --dir <path>          Repository directory for auto-resolving local data/config (default: .)

Prompt Options:
  --source <url|file>   Path or HTTP(S) URL to community-data.json (auto-resolved if omitted)
  --locale <zh-CN|en>   Prompt language (defaults to snapshot project.locale or zh-CN)
  --mode <pure|cli>     Prompt mode: pure (default) or cli (prepends gh claim step)
  --repo <owner/repo>   Disambiguate repository in multi-repo snapshots
  --cmd <command>       Override claim command in cli mode (defaults to governance.claimCommands[0])
  --dir <path>          Repository directory for auto-resolving local data/config (default: .)

Claim Options:
  --repo <owner/repo>   Target repository slug (auto-resolved from snapshot/config/git if omitted)
  --source <url|file>   Path or HTTP(S) URL to community-data.json
  --cmd <command>       Claim command body (default: governance.claimCommands[0] or /claim)
  --dry-run             Print the exact gh command and issue URL without posting
  --dir <path>          Repository directory for auto-resolving local data/config (default: .)

General Options:
  -h, --help            Show this help message
`)
}

const VALUE_OPTIONS = new Map([
  ['--repo', 'repo'],
  ['--name', 'name'],
  ['--locale', 'locale'],
  ['--accent', 'accent'],
  ['--ref', 'ref'],
  ['--dir', 'dir'],
  ['--source', 'source'],
  ['--track', 'track'],
  ['--status', 'status'],
  ['--mode', 'mode'],
  ['--cmd', 'cmd'],
])

function parseArgs(argv) {
  const args = argv.slice(2)
  const opts = {
    command: '',
    positionals: [],
    repo: '',
    name: '',
    locale: '',
    accent: '#2563EB',
    ref: DEFAULT_REF,
    dir: '.',
    source: '',
    track: '',
    status: 'available',
    mode: 'pure',
    cmd: '',
    yes: false,
    force: false,
    goodFirst: false,
    json: false,
    dryRun: false,
    help: false,
  }

  let i = 0
  if (args[0] && !args[0].startsWith('-')) {
    opts.command = args[0]
    i = 1
  }

  for (; i < args.length; i += 1) {
    const token = args[i]
    if (token === '-h' || token === '--help') {
      opts.help = true
    } else if (token === '-y' || token === '--yes') {
      opts.yes = true
    } else if (token === '-f' || token === '--force') {
      opts.force = true
    } else if (token === '--good-first') {
      opts.goodFirst = true
    } else if (token === '--json') {
      opts.json = true
    } else if (token === '--dry-run') {
      opts.dryRun = true
    } else if (token.startsWith('--')) {
      const eqIdx = token.indexOf('=')
      if (eqIdx !== -1) {
        const flag = token.slice(0, eqIdx)
        const field = VALUE_OPTIONS.get(flag)
        if (!field) {
          throw new Error(`Unknown option: ${flag}`)
        }
        opts[field] = token.slice(eqIdx + 1)
      } else {
        const field = VALUE_OPTIONS.get(token)
        if (!field) {
          throw new Error(`Unknown option: ${token}`)
        }
        if (i + 1 >= args.length) {
          throw new Error(`Missing value for option: ${token}`)
        }
        opts[field] = args[++i]
      }
    } else if (token.startsWith('-')) {
      throw new Error(`Unknown option: ${token}`)
    } else {
      opts.positionals.push(token)
    }
  }
  return opts
}

function detectGitHubRepo(targetDir) {
  try {
    const url = execFileSync('git', ['-C', targetDir, 'remote', 'get-url', 'origin'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
    const match = url.match(/github\.com[:/]([^/\s]+\/[^/\s]+?)(?:\.git)?\/?$/)
    return match ? match[1] : ''
  } catch {
    return ''
  }
}

function stripYamlScalar(raw) {
  const trimmed = raw.trim()
  if (!trimmed) return ''
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    return trimmed.slice(1, -1)
  }
  return trimmed.replace(/\s+#.*$/, '').trim()
}

function readTaskdockConfig(baseDir) {
  const ymlPath = path.join(baseDir, 'taskdock.yml')
  if (!fs.existsSync(ymlPath)) return null
  const text = fs.readFileSync(ymlPath, 'utf8')
  const result = {
    primaryRepo: '',
    basePath: '',
    claimCommands: [],
  }

  let topSection = ''
  let subSection = ''
  let subIndent = -1

  for (const rawLine of text.split(/\r?\n/)) {
    const trimmed = rawLine.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const indent = rawLine.length - rawLine.trimStart().length

    if (indent === 0) {
      const match = trimmed.match(/^([A-Za-z0-9_-]+)\s*:/)
      topSection = match ? match[1] : ''
      subSection = ''
      subIndent = -1
      continue
    }

    if (trimmed.startsWith('- ')) {
      const item = stripYamlScalar(trimmed.slice(2))
      if (!item) continue
      if (topSection === 'project' && subSection === 'repos' && !result.primaryRepo) {
        result.primaryRepo = item
      } else if (topSection === 'governance' && subSection === 'claimCommands') {
        result.claimCommands.push(item)
      }
      continue
    }

    if (subIndent === -1 || indent <= subIndent) {
      const match = trimmed.match(/^([A-Za-z0-9_-]+)\s*:(.*)$/)
      if (match) {
        subSection = match[1]
        subIndent = indent
        const val = stripYamlScalar(match[2])
        if (topSection === 'project' && subSection === 'basePath' && val) {
          result.basePath = val
        }
      }
    }
  }

  return result
}

function buildPagesDataUrl(repo, basePath = '') {
  const parts = repo.split('/')
  if (parts.length !== 2 || !parts[0] || !parts[1]) return ''
  const [owner, repoName] = parts
  let normalizedBase = (basePath || '').trim()
  if (!normalizedBase) {
    normalizedBase = `/${repoName}/`
  } else {
    if (!normalizedBase.startsWith('/')) normalizedBase = `/${normalizedBase}`
    if (!normalizedBase.endsWith('/')) normalizedBase = `${normalizedBase}/`
  }
  return `https://${owner.toLowerCase()}.github.io${normalizedBase}data/community-data.json`
}

function resolveDataSource(opts) {
  if (opts.source) {
    return {
      source: opts.source,
      isUrl: /^https?:\/\//i.test(opts.source),
    }
  }

  const baseDir = path.resolve(opts.dir)
  const localPortalData = path.join(baseDir, 'portal', 'public', 'data', 'community-data.json')
  if (fs.existsSync(localPortalData)) {
    return { source: localPortalData, isUrl: false }
  }

  const cfg = readTaskdockConfig(baseDir)
  if (cfg?.primaryRepo) {
    const pagesUrl = buildPagesDataUrl(cfg.primaryRepo, cfg.basePath)
    if (pagesUrl) {
      return { source: pagesUrl, isUrl: true }
    }
  }

  const gitRepo = detectGitHubRepo(baseDir)
  if (gitRepo) {
    const pagesUrl = buildPagesDataUrl(gitRepo, '')
    if (pagesUrl) {
      return { source: pagesUrl, isUrl: true }
    }
  }

  throw new Error(
    'Could not auto-resolve community-data.json. Pass --source <url-or-file> or run inside a TaskDock repository.',
  )
}

async function loadCommunityData(sourceSpec) {
  let data
  if (sourceSpec.isUrl) {
    let res
    try {
      res = await fetch(sourceSpec.source, {
        headers: { Accept: 'application/json' },
      })
    } catch (err) {
      throw new Error(
        `Failed to fetch ${sourceSpec.source}: ${err instanceof Error ? err.message : String(err)}`,
      )
    }
    if (!res.ok) {
      throw new Error(`Failed to fetch ${sourceSpec.source} (HTTP ${res.status} ${res.statusText})`)
    }
    try {
      data = await res.json()
    } catch (err) {
      throw new Error(
        `Invalid JSON returned from ${sourceSpec.source}: ${err instanceof Error ? err.message : String(err)}`,
      )
    }
  } else {
    const absPath = path.resolve(sourceSpec.source)
    if (!fs.existsSync(absPath)) {
      throw new Error(`Snapshot file not found: ${absPath}`)
    }
    try {
      data = JSON.parse(fs.readFileSync(absPath, 'utf8'))
    } catch (err) {
      throw new Error(
        `Invalid JSON in ${absPath}: ${err instanceof Error ? err.message : String(err)}`,
      )
    }
  }

  if (!data || typeof data !== 'object' || !Array.isArray(data.tasks)) {
    throw new Error(`Invalid community-data.json at ${sourceSpec.source}: missing "tasks" array`)
  }
  return data
}

function parseIssueNumber(raw, commandName) {
  if (!raw) {
    throw new Error(`Missing <issue-number>. Usage: taskdock ${commandName} <issue-number> [options]`)
  }
  const normalized = String(raw).trim().replace(/^#/, '')
  if (!/^\d+$/.test(normalized) || Number(normalized) <= 0) {
    throw new Error(`Invalid issue number "${raw}". Expected a positive integer (e.g. 2).`)
  }
  return Number(normalized)
}

function findTaskByIssue(snapshot, issueNumber, repoFilter, sourceLabel) {
  let matches = snapshot.tasks.filter((task) => Number(task.number) === issueNumber)
  if (repoFilter) {
    matches = matches.filter((task) => (task.repo || '').toLowerCase() === repoFilter.toLowerCase())
  }
  if (matches.length === 0) {
    const scope = repoFilter ? ` in ${repoFilter}` : ''
    throw new Error(`Issue #${issueNumber}${scope} not found in ${sourceLabel}.`)
  }
  if (matches.length > 1) {
    const repos = matches.map((t) => t.repo || '(unknown)').join(', ')
    throw new Error(
      `Multiple repositories contain issue #${issueNumber} (${repos}). Pass --repo <owner/repo> to disambiguate.`,
    )
  }
  return matches[0]
}

function buildAgentPrompt(task, agent, locale, mode = 'pure', claimCmd = '/claim') {
  const guideFiles = Array.isArray(agent?.guideFiles) ? agent.guideFiles : []
  const guides = guideFiles.length > 0 ? guideFiles.join(', ') : 'AGENTS.md'
  const taskEntries = Array.isArray(task.entries) ? task.entries : []
  const entries =
    taskEntries.length > 0
      ? taskEntries.map((e) => `   - ${e}`).join('\n')
      : locale === 'zh-CN'
        ? '   - 请先检索仓库对应模块目录'
        : '   - Search the relevant module directory first'

  const taskChecklist = Array.isArray(task.checklist) ? task.checklist : []
  const checklist =
    taskChecklist.length > 0
      ? taskChecklist.map((c) => `   - [ ] ${c}`).join('\n')
      : locale === 'zh-CN'
        ? '   - [ ] 完成任务目标并补充对应测试'
        : '   - [ ] Implement the goal and add matching unit tests'

  const verify = (task.verifyCmd || agent?.defaultVerifyCmd || '').trim() || '# Run project test suite'
  const prTemplate = agent?.prTemplate || '.github/pull_request_template.md'
  const isBug = task.kind === 'bug'

  if (locale === 'zh-CN') {
    const head = isBug
      ? `请帮我修复 ${task.repo} 的社区 Bug 任务 #${task.number}：${task.title}`
      : `请帮我完成 ${task.repo} 的社区任务 #${task.number}：${task.title}`
    const steps = [
      `1. 先阅读仓库根目录规范文档（${guides}），遵守架构边界与隐私脱敏红线。`,
      `2. 推荐入口文件：\n${entries}`,
      `3. 验收标准：\n${checklist}`,
      `4. 本地验证命令：\n   ${verify}`,
      `5. 完成后按 ${prTemplate} 填写中文说明，并在 PR 正文写上 Closes #${task.number}。`,
    ]
    if (mode === 'cli') {
      steps.unshift(
        `0. 先认领任务防撞车：gh issue comment ${task.number} --repo ${task.repo} --body "${claimCmd}"`,
      )
    }
    return [head, '', '背景与目标：', task.goal || task.summary || '', '', '执行规范：', ...steps].join('\n')
  }

  const head = isBug
    ? `Please fix bug issue #${task.number} in ${task.repo}: ${task.title}`
    : `Please complete task #${task.number} in ${task.repo}: ${task.title}`
  const steps = [
    `1. Read repository guidelines (${guides}) first and respect module boundaries & privacy rules.`,
    `2. Recommended entry files:\n${entries}`,
    `3. Acceptance checklist:\n${checklist}`,
    `4. Local verification command:\n   ${verify}`,
    `5. Fill in ${prTemplate} and include "Closes #${task.number}" in your PR description.`,
  ]
  if (mode === 'cli') {
    steps.unshift(
      `0. Claim the issue first: gh issue comment ${task.number} --repo ${task.repo} --body "${claimCmd}"`,
    )
  }
  return [head, '', 'Goal & Context:', task.goal || task.summary || '', '', 'Instructions:', ...steps].join('\n')
}

function formatTable(rows, columns) {
  const widths = columns.map((col, idx) => {
    if (idx === columns.length - 1) return col.header.length
    let maxLen = col.header.length
    for (const row of rows) {
      const val = String(row[col.field] ?? '')
      if (val.length > maxLen) maxLen = val.length
    }
    return maxLen
  })

  const renderRow = (values) =>
    values
      .map((val, idx) => {
        const text = String(val ?? '')
        return idx === columns.length - 1 ? text : text.padEnd(widths[idx])
      })
      .join('  ')

  const headerLine = renderRow(columns.map((c) => c.header))
  const sepLine = columns
    .map((c, idx) => '-'.repeat(idx === columns.length - 1 ? Math.max(c.header.length, 5) : widths[idx]))
    .join('  ')

  return [headerLine, sepLine, ...rows.map((r) => renderRow(columns.map((c) => r[c.field])))].join('\n')
}

function truncateText(text, maxLen = 80) {
  const normalized = String(text || '').replace(/\s+/g, ' ').trim()
  if (normalized.length <= maxLen) return normalized
  return `${normalized.slice(0, maxLen - 1)}…`
}

async function runList(opts) {
  if (!VALID_STATUSES.has(opts.status)) {
    throw new Error(
      `Invalid --status "${opts.status}", expected one of: available, claimed, blocked, done, all`,
    )
  }

  const sourceSpec = resolveDataSource(opts)
  const snapshot = await loadCommunityData(sourceSpec)

  let filtered = snapshot.tasks.slice()
  if (opts.status !== 'all') {
    filtered = filtered.filter((task) => task.status === opts.status)
  }
  if (opts.track) {
    const wantedTrack = opts.track.toLowerCase()
    filtered = filtered.filter((task) => (task.track || '').toLowerCase() === wantedTrack)
  }
  if (opts.goodFirst) {
    filtered = filtered.filter((task) => task.difficulty === 'good-first')
  }

  if (opts.json) {
    console.log(JSON.stringify(filtered, null, 2))
    return
  }

  const filterSummary = [
    `status=${opts.status}`,
    opts.track ? `track=${opts.track}` : '',
    opts.goodFirst ? 'good-first=true' : '',
  ]
    .filter(Boolean)
    .join(', ')

  if (filtered.length === 0) {
    console.log(`No tasks found (${filterSummary}).`)
    return
  }

  const uniqueRepos = new Set(filtered.map((t) => t.repo).filter(Boolean))
  const multiRepo = uniqueRepos.size > 1

  const columns = [{ header: '#', field: 'num' }]
  if (multiRepo) {
    columns.push({ header: 'REPO', field: 'repo' })
  }
  columns.push(
    { header: 'STATUS', field: 'status' },
    { header: 'TRACK', field: 'track' },
    { header: 'DIFFICULTY', field: 'difficulty' },
    { header: 'KIND', field: 'kind' },
    { header: 'TITLE', field: 'title' },
  )

  const rows = filtered.map((task) => ({
    num: `#${task.number}`,
    repo: task.repoShort || task.repo || '-',
    status: task.status || '-',
    track: task.track || '-',
    difficulty: task.difficulty || 'standard',
    kind: task.kind || 'task',
    title: truncateText(task.title, 80),
  }))

  const projectName = snapshot.project?.name || 'TaskDock'
  console.log(`${projectName} Tasks (${filterSummary})\n`)
  console.log(formatTable(rows, columns))
  console.log(`\nShowing ${filtered.length} task(s). Run "taskdock prompt <number>" for an AI task pack.`)
}

async function runPrompt(opts) {
  const issueNumber = parseIssueNumber(opts.positionals[0], 'prompt')

  if (opts.locale && !VALID_LOCALES.has(opts.locale)) {
    throw new Error(`Invalid --locale "${opts.locale}", expected "zh-CN" or "en"`)
  }
  if (!VALID_PROMPT_MODES.has(opts.mode)) {
    throw new Error(`Invalid --mode "${opts.mode}", expected "pure" or "cli"`)
  }
  if (opts.repo && !/^[^/\s]+\/[^/\s]+$/.test(opts.repo)) {
    throw new Error(`Invalid --repo "${opts.repo}", expected "owner/repo"`)
  }

  const sourceSpec = resolveDataSource(opts)
  const snapshot = await loadCommunityData(sourceSpec)
  const task = findTaskByIssue(snapshot, issueNumber, opts.repo, sourceSpec.source)

  const snapshotLocale = snapshot.project?.locale
  const locale = opts.locale || (VALID_LOCALES.has(snapshotLocale) ? snapshotLocale : 'zh-CN')
  const claimCmd = opts.cmd || snapshot.governance?.claimCommands?.[0] || '/claim'

  const prompt = buildAgentPrompt(task, snapshot.agent || {}, locale, opts.mode, claimCmd)
  console.log(prompt)
}

function isGhAvailable() {
  const res = spawnSync('gh', ['--version'], { stdio: 'ignore' })
  return !res.error && res.status === 0
}

async function runClaim(opts) {
  const issueNumber = parseIssueNumber(opts.positionals[0], 'claim')

  if (opts.repo && !/^[^/\s]+\/[^/\s]+$/.test(opts.repo)) {
    throw new Error(`Invalid --repo "${opts.repo}", expected "owner/repo"`)
  }

  const baseDir = path.resolve(opts.dir)
  let snapshot = null
  if (opts.source) {
    snapshot = await loadCommunityData({
      source: opts.source,
      isUrl: /^https?:\/\//i.test(opts.source),
    })
  } else {
    const localPortalData = path.join(baseDir, 'portal', 'public', 'data', 'community-data.json')
    if (fs.existsSync(localPortalData)) {
      try {
        snapshot = await loadCommunityData({ source: localPortalData, isUrl: false })
      } catch {
        snapshot = null
      }
    }
  }

  let matchedTask = null
  if (snapshot) {
    let matches = snapshot.tasks.filter((task) => Number(task.number) === issueNumber)
    if (opts.repo) {
      matches = matches.filter((task) => (task.repo || '').toLowerCase() === opts.repo.toLowerCase())
    }
    if (matches.length === 1) {
      matchedTask = matches[0]
    } else if (matches.length > 1) {
      const repos = matches.map((t) => t.repo || '(unknown)').join(', ')
      throw new Error(
        `Multiple repositories contain issue #${issueNumber} (${repos}). Pass --repo <owner/repo> to disambiguate.`,
      )
    }
  }

  const taskdockCfg = readTaskdockConfig(baseDir)
  const repo =
    opts.repo ||
    matchedTask?.repo ||
    snapshot?.project?.primaryRepo ||
    snapshot?.project?.repos?.[0] ||
    taskdockCfg?.primaryRepo ||
    detectGitHubRepo(baseDir)

  if (!repo || !/^[^/\s]+\/[^/\s]+$/.test(repo)) {
    throw new Error(
      'Cannot determine repository slug ("owner/repo"). Pass --repo <owner/repo> or --source <url-or-file>.',
    )
  }

  const claimCmd =
    opts.cmd ||
    snapshot?.governance?.claimCommands?.[0] ||
    taskdockCfg?.claimCommands?.[0] ||
    '/claim'

  const issueUrl = matchedTask?.url || `https://github.com/${repo}/issues/${issueNumber}`
  const cmdString = `gh issue comment ${issueNumber} --repo ${repo} --body "${claimCmd}"`

  if (matchedTask && (matchedTask.status === 'claimed' || matchedTask.status === 'done')) {
    console.error(`[warn] Issue #${issueNumber} is currently marked "${matchedTask.status}" in the snapshot.`)
  }

  if (opts.dryRun) {
    if (matchedTask?.title) {
      console.log(`Task:      #${issueNumber} ${matchedTask.title}`)
    }
    console.log(`Issue URL: ${issueUrl}`)
    console.log(`Command:   ${cmdString}`)
    console.log('[dry-run] No comment was posted.')
    return
  }

  if (!isGhAvailable()) {
    console.log('GitHub CLI (gh) is not installed or not in PATH.')
    console.log(`Issue URL: ${issueUrl}`)
    console.log(`Command:   ${cmdString}`)
    console.log(`Comment "${claimCmd}" at the issue URL above, or install gh and run the command.`)
    return
  }

  const res = spawnSync(
    'gh',
    ['issue', 'comment', String(issueNumber), '--repo', repo, '--body', claimCmd],
    { encoding: 'utf8', stdio: ['inherit', 'pipe', 'pipe'] },
  )
  if (res.error || res.status !== 0) {
    const details = (res.stderr || res.error?.message || `exit code ${res.status}`).trim()
    throw new Error(`Failed to comment via gh: ${details}\nIssue URL: ${issueUrl}`)
  }

  console.log(`Claimed ${repo}#${issueNumber} with "${claimCmd}".`)
  if (res.stdout && res.stdout.trim()) {
    console.log(res.stdout.trim())
  } else {
    console.log(`Issue URL: ${issueUrl}`)
  }
}

function buildFiles(cfg) {
  const repoShort = cfg.repo.split('/')[1] || 'project'
  const basePath = `/${repoShort}/`
  const ref = cfg.ref

  const taskdockYml = `schema: 1

project:
  name: "${cfg.name}"
  tagline:
    zh-CN: "AI 时代开源社区协作工作台"
    en: "AI-native open-source community workbench"
  locale: ${cfg.locale}
  accentColor: "${cfg.accent}"
  basePath: ${basePath}
  repos:
    - ${cfg.repo}
  links:
    docs: https://github.com/${cfg.repo}#readme
    discussions: https://github.com/${cfg.repo}/discussions
    releases: https://github.com/${cfg.repo}/releases

governance:
  claimCommands:
    - /claim
    - /认领
    - /领
  unclaimCommands:
    - /unclaim
    - /取消认领
    - /释放
    - /放弃
  remindAfterDays: 7
  releaseAfterDays: 10
  labels:
    available:
      - "status: available"
      - "状态: 可认领"
      - "help wanted"
      - "good first issue"
    claimed:
      - "status: claimed"
      - "状态: 开发中"
    blocked:
      - "status: blocked"
      - "status: discussing"
      - "状态: 阻塞"
      - "状态: 待讨论"
    goodFirst:
      - "good first issue"
      - "难度: 新手友好"
    advanced:
      - "difficulty: advanced"
      - "难度: 进阶"
    bug:
      - "bug"

agent:
  guideFiles:
    - AGENTS.md
  prTemplate: .github/pull_request_template.md
  defaultVerifyCmd: ""

tracks:
  - key: core
    label:
      zh-CN: "核心功能"
      en: "Core"
    description:
      zh-CN: "核心模块实现与测试"
      en: "Core implementation and tests"
    labels:
      - "track: core"
    keywords:
      - "src/"

roadmap:
  - id: v0-1
    tag: v0.1
    title:
      zh-CN: "社区协作启动"
      en: "Community Workbench Launch"
    description:
      zh-CN: "基于 TaskDock 的透明任务大厅、认领自动化与 AI 上下文包"
      en: "Transparent task board, claim automation, and AI context packs"
    status: active
    tracks:
      - core
`

  const wfClaim = `name: TaskDock Claim Helper

on:
  issue_comment:
    types: [ created ]

permissions:
  contents: read
  issues: write

jobs:
  claim:
    uses: kajimi16/taskdock/.github/workflows/reusable-claim.yml@${ref}
    secrets: inherit
`

  const wfStale = `name: TaskDock Stale Claims

on:
  schedule:
    - cron: '0 2 * * *'
  workflow_dispatch:

permissions:
  contents: read
  issues: write
  pull-requests: read

jobs:
  stale:
    uses: kajimi16/taskdock/.github/workflows/reusable-stale-claims.yml@${ref}
    secrets: inherit
`

  const wfReconcile = `name: TaskDock Reconciler

on:
  issues:
    types: [ assigned, unassigned, labeled, unlabeled, closed, reopened ]
  schedule:
    - cron: '17 */6 * * *'
  workflow_dispatch:

permissions:
  contents: read
  issues: write

jobs:
  reconcile:
    uses: kajimi16/taskdock/.github/workflows/reusable-reconcile.yml@${ref}
    with:
      taskdock_ref: ${ref}
    secrets: inherit
`

  const wfHygiene = `name: TaskDock PR Hygiene

on:
  pull_request:
    types: [ opened, edited, synchronize, reopened ]

permissions:
  contents: read
  pull-requests: read

jobs:
  hygiene:
    uses: kajimi16/taskdock/.github/workflows/reusable-pr-hygiene.yml@${ref}
    with:
      taskdock_ref: ${ref}
    secrets: inherit
`

  const wfPortal = `name: TaskDock Portal

on:
  push:
    branches: [ main ]
  pull_request:
    branches: [ main ]
  issues:
    types: [ opened, edited, closed, reopened, labeled, unlabeled, assigned, unassigned ]
  schedule:
    - cron: '0 */6 * * *'
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write
  issues: read
  pull-requests: read

jobs:
  portal:
    uses: kajimi16/taskdock/.github/workflows/reusable-portal-publish.yml@${ref}
    with:
      taskdock_ref: ${ref}
      deploy: \${{ github.event_name != 'pull_request' }}
    secrets: inherit
`

  const issueTemplate = `name: "[Task] Community Task"
description: "Create a structured AI-friendly community task tracked by TaskDock"
title: "[Task] "
labels: ["status: available"]
body:
  - type: input
    id: track
    attributes:
      label: Track Label
      description: "Optional track label, e.g. track: core"
      placeholder: "track: core"
  - type: textarea
    id: goal
    attributes:
      label: Goal
      description: "Clear objective and acceptance criteria"
      value: |
        ### Goal
        Describe what should be implemented or fixed.

        ### Entry Files
        - path/to/file

        ### Checklist
        - [ ] Implement the change
        - [ ] Add or update tests

        ### Verify Command
        \`\`\`sh
        # test command
        \`\`\`
    validations:
      required: true
`

  const prTemplate = `## Summary
- Closes #<issue-number>

## Verification
- Command run: \`...\`
- Result: pass / fail
`

  const agentsMd = `# AGENTS.md — ${cfg.name}

This repository uses **TaskDock** for community task coordination.

## Task Protocol
Every community task issue follows a 4-section Markdown format:
1. \`### Goal\` (or \`### 目标\`)
2. \`### Entry Files\` (or \`### 入口文件\`)
3. \`### Checklist\` (or \`### 验收清单\`)
4. \`### Verify Command\` (or \`### 验证命令\`)

## Contributor Workflow
1. Comment \`/claim\` (or \`/认领\`) on an available issue.
2. Keep changes strictly scoped to the issue Goal and Entry Files.
3. Run the Verify Command locally and paste the output in your PR (\`Closes #<number>\`).
4. Never commit \`.env\`, private keys, tokens, or personal files.
`

  return [
    ['taskdock.yml', taskdockYml],
    ['.github/workflows/taskdock-claim.yml', wfClaim],
    ['.github/workflows/taskdock-stale.yml', wfStale],
    ['.github/workflows/taskdock-reconcile.yml', wfReconcile],
    ['.github/workflows/taskdock-pr-hygiene.yml', wfHygiene],
    ['.github/workflows/taskdock-portal.yml', wfPortal],
    ['.github/ISSUE_TEMPLATE/taskdock-task.yml', issueTemplate],
    ['.github/pull_request_template.md', prTemplate],
    ['AGENTS.md', agentsMd],
  ]
}

async function runInit(opts) {
  const targetDir = path.resolve(opts.dir)
  fs.mkdirSync(targetDir, { recursive: true })

  let repo = opts.repo || detectGitHubRepo(targetDir)
  let name = opts.name
  let locale = opts.locale || 'zh-CN'
  let accent = opts.accent

  const interactive = !opts.yes && process.stdin.isTTY && (!opts.repo || !opts.name)
  if (interactive) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
    try {
      const rAns = await rl.question(`GitHub repo (owner/repo) [${repo || 'owner/project'}]: `)
      repo = rAns.trim() || repo || 'owner/project'
      const defaultName = name || repo.split('/')[1] || 'MyProject'
      const nAns = await rl.question(`Project name [${defaultName}]: `)
      name = nAns.trim() || defaultName
      const lAns = await rl.question(`Default locale (zh-CN / en) [${locale}]: `)
      locale = lAns.trim() || locale
      const aAns = await rl.question(`Accent hex color [${accent}]: `)
      accent = aAns.trim() || accent
    } finally {
      rl.close()
    }
  } else {
    repo = repo || 'owner/project'
    name = name || repo.split('/')[1] || 'MyProject'
  }

  if (!/^[^/\s]+\/[^/\s]+$/.test(repo)) {
    throw new Error(`Invalid --repo "${repo}", expected "owner/repo"`)
  }
  if (!VALID_LOCALES.has(locale)) {
    throw new Error(`Invalid --locale "${locale}", expected "zh-CN" or "en"`)
  }
  if (!/^#[0-9a-fA-F]{6}$/.test(accent)) {
    throw new Error(`Invalid --accent "${accent}", expected #RRGGBB`)
  }

  const files = buildFiles({ repo, name, locale, accent, ref: opts.ref })
  for (const [relPath, content] of files) {
    const absPath = path.join(targetDir, relPath)
    if (fs.existsSync(absPath) && !opts.force) {
      console.log(`[skip]  ${relPath} (already exists; pass --force to overwrite)`)
      continue
    }
    fs.mkdirSync(path.dirname(absPath), { recursive: true })
    fs.writeFileSync(absPath, content, 'utf8')
    console.log(`[write] ${relPath}`)
  }

  console.log(`\nTaskDock initialized in ${targetDir}`)
  console.log('Next steps:')
  console.log('  1. Commit taskdock.yml, .github/*, and AGENTS.md to your default branch.')
  console.log('  2. Enable GitHub Pages -> Build and deployment: GitHub Actions in Repo Settings.')
  console.log('  3. Run the "TaskDock Portal" workflow or push to publish your task board.')
}

async function main() {
  const opts = parseArgs(process.argv)
  if (opts.help || !opts.command) {
    printHelp()
    return
  }

  if (opts.command === 'init') {
    await runInit(opts)
  } else if (opts.command === 'list') {
    await runList(opts)
  } else if (opts.command === 'prompt') {
    await runPrompt(opts)
  } else if (opts.command === 'claim') {
    await runClaim(opts)
  } else {
    throw new Error(`Unknown command "${opts.command}". Run "taskdock --help" for usage.`)
  }
}

main().catch((err) => {
  console.error(`Error: ${err instanceof Error ? err.message : String(err)}`)
  process.exit(1)
})
