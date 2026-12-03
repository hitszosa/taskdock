#!/usr/bin/env node
/**
 * TaskDock zero-dependency CLI (`npx github:kajimi16/taskdock init`).
 */

import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import readline from 'node:readline/promises'
import process from 'node:process'

const DEFAULT_REF = 'v0.1'

function printHelp() {
  console.log(`TaskDock CLI v0.1.0

Usage:
  taskdock init [options]

Options:
  --repo <owner/repo>   GitHub repository slug (auto-detected from git remote if omitted)
  --name <name>         Project display name (defaults to repo name)
  --locale <zh-CN|en>   Default portal locale (default: zh-CN)
  --accent <#RRGGBB>    Brand accent hex color (default: #2563EB)
  --ref <git-ref>       TaskDock reusable workflow ref (default: ${DEFAULT_REF})
  --dir <path>          Target directory (default: current directory)
  -y, --yes             Skip interactive prompts and use defaults
  -f, --force           Overwrite existing files
  -h, --help            Show this help message
`)
}

function parseArgs(argv) {
  const args = argv.slice(2)
  const opts = {
    command: '',
    repo: '',
    name: '',
    locale: 'zh-CN',
    accent: '#2563EB',
    ref: DEFAULT_REF,
    dir: '.',
    yes: false,
    force: false,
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
    } else if (token.startsWith('--repo=')) {
      opts.repo = token.slice('--repo='.length)
    } else if (token === '--repo' && i + 1 < args.length) {
      opts.repo = args[++i]
    } else if (token.startsWith('--name=')) {
      opts.name = token.slice('--name='.length)
    } else if (token === '--name' && i + 1 < args.length) {
      opts.name = args[++i]
    } else if (token.startsWith('--locale=')) {
      opts.locale = token.slice('--locale='.length)
    } else if (token === '--locale' && i + 1 < args.length) {
      opts.locale = args[++i]
    } else if (token.startsWith('--accent=')) {
      opts.accent = token.slice('--accent='.length)
    } else if (token === '--accent' && i + 1 < args.length) {
      opts.accent = args[++i]
    } else if (token.startsWith('--ref=')) {
      opts.ref = token.slice('--ref='.length)
    } else if (token === '--ref' && i + 1 < args.length) {
      opts.ref = args[++i]
    } else if (token.startsWith('--dir=')) {
      opts.dir = token.slice('--dir='.length)
    } else if (token === '--dir' && i + 1 < args.length) {
      opts.dir = args[++i]
    } else {
      throw new Error(`Unknown option: ${token}`)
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
  let locale = opts.locale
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
  if (locale !== 'zh-CN' && locale !== 'en') {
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
  if (opts.command !== 'init') {
    throw new Error(`Unknown command "${opts.command}". Run "taskdock --help" for usage.`)
  }
  await runInit(opts)
}

main().catch((err) => {
  console.error(`Error: ${err instanceof Error ? err.message : String(err)}`)
  process.exit(1)
})
