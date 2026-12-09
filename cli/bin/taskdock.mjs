#!/usr/bin/env node
/**
 * TaskDock zero-dependency CLI (`npx github:hitszosa/taskdock <command>`).
 */

import fs from 'node:fs'
import path from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'
import readline from 'node:readline/promises'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const DEFAULT_REF = 'v0.3'
const FALLBACK_VERSION = '0.3.4'

function readCliVersion() {
  try {
    const binDir = path.dirname(fileURLToPath(import.meta.url))
    for (const candidate of [
      path.resolve(binDir, '..', 'package.json'),
      path.resolve(binDir, '..', '..', 'package.json'),
    ]) {
      if (fs.existsSync(candidate)) {
        const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8'))
        if (typeof parsed?.version === 'string' && parsed.version.trim()) {
          return parsed.version.trim()
        }
      }
    }
  } catch {
    // fallback cleanly
  }
  return FALLBACK_VERSION
}

const CLI_VERSION = readCliVersion()
const VALID_STATUSES = new Set(['available', 'claimed', 'blocked', 'done', 'all'])
const VALID_LOCALES = new Set(['zh-CN', 'en'])
const VALID_PROMPT_MODES = new Set(['pure', 'cli'])
const VALID_MODES = new Set(['full', 'headless'])
const VALID_SNAPSHOT_OUTPUTS = new Set(['artifact', 'branch', 'both'])

function printHelp() {
  console.log(`TaskDock CLI v${CLI_VERSION}

Usage:
  taskdock init [options]
  taskdock sync [options]
  taskdock doctor [options]
  taskdock list [options]
  taskdock prompt <issue-number> [options]
  taskdock claim <issue-number> [options]
  taskdock seed --file <path> [options]

Commands:
  init      Bootstrap taskdock.yml, reusable workflows, templates, AGENTS.md, and GitHub settings
  sync      Sync Issue Form template (tracks + verify cmd) and optionally GitHub labels from taskdock.yml
  doctor    Validate TaskDock config, workflows, templates, AGENTS.md, git remote, GitHub setup, and snapshot
  list      Fetch community-data.json and list filtered tasks
  prompt    Generate an AI Agent Task Pack for a specific issue
  claim     Post a claim command to a GitHub issue via gh (or print fallback command)
  seed      Bulk-create structured 4-section [Task] issues from a JSON or Markdown file via gh

Init Options:
  --repo <owner/repo>          GitHub repository slug (auto-detected from git remote if omitted)
  --name <name>                Project display name (defaults to repo name)
  --locale <zh-CN|en>          Default portal locale (default: zh-CN)
  --accent <#RRGGBB>           Brand accent hex color (default: #2563EB, optional in headless mode)
  --ref <git-ref>              TaskDock reusable workflow ref (default: ${DEFAULT_REF})
  --dir <path>                 Target directory (default: current directory)
  --headless                   Initialize in headless mode (reusable-snapshot.yml, preserves existing site/Pages)
  --minimal                    Scaffold only the 2 core workflows (claim + portal/snapshot) for minimal footprint
  --snapshot-output <mode>     Headless snapshot output: artifact (default) | branch | both
  --with-bug-triage            Also scaffold taskdock-bug-triage.yml and enable governance.bugTriage
  --with-pr-guard              Also scaffold taskdock-pr-guard.yml and enable governance.prGuard (warn mode)
  --with-task-lint             Also scaffold taskdock-task-lint.yml and enable governance.taskLint (warn mode)
  --sync-templates             Refresh the Issue Form template (tracks + defaultVerifyCmd) from taskdock.yml
  --github                     Bootstrap GitHub labels (and Pages in full mode) via gh CLI
  --seed-starter               Create a first structured 4-section [Task] issue via gh (alias: --seed-task)
  --dry-run                    Preview planned local file writes and GitHub commands without mutating disk or remote
  -y, --yes                    Skip interactive prompts and use defaults
  -f, --force                  Overwrite existing files

Sync Options:
  --dir <path>                 Target repository directory (default: current directory)
  --repo <owner/repo>          Override repository slug for GitHub label sync
  --github                     Also sync GitHub labels via gh and warn about obsolete track:* labels (never mutates Pages)
  --dry-run                    Preview template & label sync actions without mutating disk or remote

Doctor Options:
  --dir <path>          Target repository directory (default: .)
  --skip-remote         Skip remote gh / GitHub API / live snapshot checks (alias: --offline)
  --repo <owner/repo>   Override repository slug for remote checks
  --source <url|file>   Override community-data.json URL or local file to validate
  --json                Output diagnostics report as JSON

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

Seed Options:
  --file <path>         Path to a JSON or Markdown batch task file (required)
  --repo <owner/repo>   Target repository slug (auto-resolved from taskdock.yml/git if omitted)
  --delay <ms>          Throttle delay in milliseconds between issue creations (default: 1500)
  --dry-run             Validate tasks and preview gh commands without creating issues
  --dir <path>          Repository directory for auto-resolving taskdock.yml/git (default: .)

General Options:
  -v, --version         Show the TaskDock CLI version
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
  ['--snapshot-output', 'snapshotOutput'],
  ['--file', 'file'],
  ['--delay', 'delay'],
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
    snapshotOutput: 'artifact',
    snapshotOutputExplicit: false,
    file: '',
    delay: '1500',
    yes: false,
    force: false,
    headless: false,
    minimal: false,
    withBugTriage: false,
    withPrGuard: false,
    withTaskLint: false,
    syncTemplates: false,
    github: false,
    seedStarter: false,
    skipRemote: false,
    goodFirst: false,
    json: false,
    dryRun: false,
    version: false,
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
    } else if (token === '-v' || token === '--version') {
      opts.version = true
    } else if (token === '-y' || token === '--yes') {
      opts.yes = true
    } else if (token === '-f' || token === '--force') {
      opts.force = true
    } else if (token === '--headless') {
      opts.headless = true
    } else if (token === '--minimal') {
      opts.minimal = true
    } else if (token === '--with-bug-triage') {
      opts.withBugTriage = true
    } else if (token === '--with-pr-guard') {
      opts.withPrGuard = true
    } else if (token === '--with-task-lint') {
      opts.withTaskLint = true
    } else if (token === '--sync-templates' || token === '--sync-template') {
      opts.syncTemplates = true
    } else if (token === '--github') {
      opts.github = true
    } else if (token === '--seed-starter' || token === '--seed-task') {
      opts.seedStarter = true
    } else if (token === '--skip-remote' || token === '--offline') {
      opts.skipRemote = true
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
        if (field === 'snapshotOutput') opts.snapshotOutputExplicit = true
      } else {
        const field = VALUE_OPTIONS.get(token)
        if (!field) {
          throw new Error(`Unknown option: ${token}`)
        }
        if (i + 1 >= args.length) {
          throw new Error(`Missing value for option: ${token}`)
        }
        opts[field] = args[++i]
        if (field === 'snapshotOutput') opts.snapshotOutputExplicit = true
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

function detectDefaultBranch(targetDir) {
  try {
    const sym = execFileSync('git', ['-C', targetDir, 'symbolic-ref', '--short', 'refs/remotes/origin/HEAD'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
    const clean = sym.replace(/^origin\//, '').trim()
    if (clean && /^[A-Za-z0-9._/-]+$/.test(clean)) return clean
  } catch {
    // ignore
  }
  try {
    const head = execFileSync('git', ['-C', targetDir, 'rev-parse', '--abbrev-ref', 'HEAD'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
    if (head && head !== 'HEAD' && /^[A-Za-z0-9._/-]+$/.test(head)) return head
  } catch {
    // ignore
  }
  return 'main'
}

function detectProjectDefaults(targetDir) {
  const detected = {
    description: '',
    verifyCmd: '',
    defaultBranch: 'main',
  }
  if (!targetDir || !fs.existsSync(targetDir)) return detected
  detected.defaultBranch = detectDefaultBranch(targetDir)

  // 1. package.json
  const pkgPath = path.join(targetDir, 'package.json')
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'))
      if (typeof pkg.description === 'string' && pkg.description.trim()) {
        detected.description = pkg.description.trim()
      }
      const scripts = pkg.scripts && typeof pkg.scripts === 'object' ? pkg.scripts : {}
      const testScript = typeof scripts.test === 'string' ? scripts.test.trim() : ''
      const hasRealTest = Boolean(testScript) && !/no test specified/i.test(testScript)
      const hasBuild = typeof scripts.build === 'string' && Boolean(scripts.build.trim())
      if (hasRealTest && hasBuild) {
        detected.verifyCmd = 'npm test && npm run build'
      } else if (hasRealTest) {
        detected.verifyCmd = 'npm test'
      } else if (hasBuild) {
        detected.verifyCmd = 'npm run build'
      }
    } catch {
      // ignore malformed package.json
    }
  }

  // 2. pyproject.toml
  const pyprojectPath = path.join(targetDir, 'pyproject.toml')
  if (fs.existsSync(pyprojectPath)) {
    try {
      const text = fs.readFileSync(pyprojectPath, 'utf8')
      if (!detected.description) {
        const m = text.match(/^\s*description\s*=\s*"([^"]+)"/m) || text.match(/^\s*description\s*=\s*'([^']+)'/m)
        if (m && m[1].trim()) detected.description = m[1].trim()
      }
      if (!detected.verifyCmd) {
        detected.verifyCmd = /\bpytest\b/i.test(text) ? 'pytest' : 'python3 -m unittest discover -v'
      }
    } catch {
      // ignore
    }
  }

  // 3. Cargo.toml
  const cargoPath = path.join(targetDir, 'Cargo.toml')
  if (fs.existsSync(cargoPath)) {
    try {
      const text = fs.readFileSync(cargoPath, 'utf8')
      if (!detected.description) {
        const m = text.match(/^\s*description\s*=\s*"([^"]+)"/m)
        if (m && m[1].trim()) detected.description = m[1].trim()
      }
      if (!detected.verifyCmd) {
        detected.verifyCmd = 'cargo test'
      }
    } catch {
      // ignore
    }
  }

  // 4. go.mod
  if (!detected.verifyCmd && fs.existsSync(path.join(targetDir, 'go.mod'))) {
    detected.verifyCmd = 'go test ./...'
  }

  return detected
}

function parseRawGitHubUrl(url) {
  const m = String(url || '').match(/^https:\/\/raw\.githubusercontent\.com\/([^/\s]+\/[^/\s]+)\/([^/\s]+)\/(.+?)(?:[?#].*)?$/i)
  if (!m) return null
  return {
    repo: m[1],
    ref: decodeURIComponent(m[2]),
    filePath: m[3].replace(/^\/+/, ''),
  }
}

function runGh(args, options = { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) {
  const custom = (process.env.TASKDOCK_GH_BIN || '').trim()
  if (custom) {
    if (/\.(?:mjs|cjs|js)$/i.test(custom)) {
      return spawnSync(process.execPath, [custom, ...args], options)
    }
    return spawnSync(custom, args, options)
  }
  return spawnSync('gh', args, options)
}

function fetchRawSnapshotViaGh(rawInfo) {
  if (!rawInfo || !rawInfo.repo || !rawInfo.filePath || !isGhAvailable()) {
    return null
  }
  const encodedPath = rawInfo.filePath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/')
  const endpoint = `repos/${rawInfo.repo}/contents/${encodedPath}?ref=${encodeURIComponent(rawInfo.ref || 'main')}`
  const res = runGh(['api', endpoint, '-H', 'Accept: application/vnd.github.raw+json'])
  if (!res.error && res.status === 0) {
    return { ok: true, status: 200, text: res.stdout || '' }
  }
  const errText = (res.stderr || res.stdout || res.error?.message || '').trim()
  if (/\b404\b|Not Found/i.test(errText)) {
    return { ok: false, status: 404, error: errText }
  }
  return { ok: false, status: 0, error: errText }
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

function parseBoolScalar(raw) {
  const low = String(raw || '').trim().toLowerCase()
  if (low === 'true' || low === 'yes' || low === '1') return true
  if (low === 'false' || low === 'no' || low === '0') return false
  return null
}

function readTaskdockConfig(baseDir) {
  const ymlPath = path.join(baseDir, 'taskdock.yml')
  if (!fs.existsSync(ymlPath)) return null
  const text = fs.readFileSync(ymlPath, 'utf8')
  const result = {
    path: ymlPath,
    schema: null,
    mode: 'full',
    snapshot: {
      outputPath: '',
      branch: 'taskdock-data',
      publicUrl: '',
      customWorkflow: '',
    },
    hasProjectSection: false,
    name: '',
    locale: '',
    accentColor: '',
    basePath: '',
    repos: [],
    primaryRepo: '',
    claimCommands: [],
    remindAfterDays: null,
    releaseAfterDays: null,
    labels: {
      available: [],
      claimed: [],
      blocked: [],
      goodFirst: [],
      advanced: [],
      bug: [],
    },
    bugTriage: {
      enabled: false,
      targetLabel: '',
    },
    prGuard: {
      enabled: false,
      mode: 'warn',
    },
    taskLint: {
      enabled: false,
      mode: 'warn',
    },
    guideFiles: [],
    issueTemplate: '',
    prTemplate: '',
    defaultVerifyCmd: '',
    tracks: [],
  }

  let topSection = ''
  let subSection = ''
  let subIndent = -1
  let nestedSection = ''
  let nestedIndent = -1
  let currentTrack = null
  let trackSubSection = ''
  let trackSubIndent = -1

  for (const rawLine of text.split(/\r?\n/)) {
    const trimmed = rawLine.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const indent = rawLine.length - rawLine.trimStart().length

    if (indent === 0) {
      const match = trimmed.match(/^([A-Za-z0-9_-]+)\s*:(.*)$/)
      topSection = match ? match[1] : ''
      subSection = ''
      subIndent = -1
      nestedSection = ''
      nestedIndent = -1
      currentTrack = null
      trackSubSection = ''
      trackSubIndent = -1

      if (topSection === 'schema' && match) {
        const val = stripYamlScalar(match[2])
        if (val !== '') result.schema = val
      } else if (topSection === 'mode' && match) {
        const val = stripYamlScalar(match[2]).toLowerCase()
        if (val !== '') result.mode = val
      } else if (topSection === 'project') {
        result.hasProjectSection = true
      }
      continue
    }

    if (topSection === 'tracks') {
      const trackStart = trimmed.match(/^-\s+key\s*:(.*)$/)
      if (trackStart) {
        currentTrack = { key: stripYamlScalar(trackStart[1]), labels: [] }
        result.tracks.push(currentTrack)
        trackSubSection = ''
        trackSubIndent = -1
        continue
      }
      if (trimmed === '-') {
        currentTrack = { key: '', labels: [] }
        result.tracks.push(currentTrack)
        trackSubSection = ''
        trackSubIndent = -1
        continue
      }
      if (currentTrack) {
        if (trimmed.startsWith('- ')) {
          const item = stripYamlScalar(trimmed.slice(2))
          if (item && trackSubSection === 'labels') {
            currentTrack.labels.push(item)
          }
          continue
        }
        const kv = trimmed.match(/^([A-Za-z0-9_-]+)\s*:(.*)$/)
        if (kv) {
          if (trackSubIndent === -1 || indent <= trackSubIndent) {
            trackSubSection = kv[1]
            trackSubIndent = indent
            const val = stripYamlScalar(kv[2])
            if (trackSubSection === 'key' && val) {
              currentTrack.key = val
            }
          }
        }
      }
      continue
    }

    if (trimmed.startsWith('- ')) {
      const item = stripYamlScalar(trimmed.slice(2))
      if (!item) continue
      if (topSection === 'project' && subSection === 'repos') {
        result.repos.push(item)
        if (!result.primaryRepo) result.primaryRepo = item
      } else if (topSection === 'governance' && subSection === 'claimCommands') {
        result.claimCommands.push(item)
      } else if (
        topSection === 'governance' &&
        subSection === 'labels' &&
        nestedSection &&
        Object.prototype.hasOwnProperty.call(result.labels, nestedSection)
      ) {
        result.labels[nestedSection].push(item)
      } else if (topSection === 'agent' && subSection === 'guideFiles') {
        result.guideFiles.push(item)
      }
      continue
    }

    const match = trimmed.match(/^([A-Za-z0-9_-]+)\s*:(.*)$/)
    if (!match) continue
    const key = match[1]
    const val = stripYamlScalar(match[2])

    if (subIndent === -1 || indent <= subIndent) {
      subSection = key
      subIndent = indent
      nestedSection = ''
      nestedIndent = -1

      if (topSection === 'project') {
        if (key === 'name' && val) result.name = val
        else if (key === 'locale' && val) result.locale = val
        else if (key === 'accentColor' && val) result.accentColor = val
        else if (key === 'basePath' && val) result.basePath = val
      } else if (topSection === 'snapshot') {
        if (key === 'outputPath' && val) result.snapshot.outputPath = val
        else if (key === 'branch' && val) result.snapshot.branch = val
        else if (key === 'publicUrl' && val) result.snapshot.publicUrl = val
        else if (key === 'customWorkflow' && val) result.snapshot.customWorkflow = val
      } else if (topSection === 'governance') {
        if (key === 'remindAfterDays' && val !== '') result.remindAfterDays = val
        else if (key === 'releaseAfterDays' && val !== '') result.releaseAfterDays = val
      } else if (topSection === 'agent') {
        if (key === 'prTemplate' && val) result.prTemplate = val
        else if (key === 'issueTemplate' && val) result.issueTemplate = val
        else if (key === 'defaultVerifyCmd' && val) result.defaultVerifyCmd = val
      }
    } else if (nestedIndent === -1 || indent <= nestedIndent) {
      nestedSection = key
      nestedIndent = indent
      if (topSection === 'governance' && subSection === 'bugTriage') {
        if (key === 'enabled' && val !== '') {
          const parsedBool = parseBoolScalar(val)
          if (parsedBool !== null) result.bugTriage.enabled = parsedBool
        } else if (key === 'targetLabel' && val) {
          result.bugTriage.targetLabel = val
        }
      } else if (topSection === 'governance' && subSection === 'prGuard') {
        if (key === 'enabled' && val !== '') {
          const parsedBool = parseBoolScalar(val)
          if (parsedBool !== null) result.prGuard.enabled = parsedBool
        } else if (key === 'mode' && val) {
          result.prGuard.mode = val.toLowerCase()
        }
      } else if (topSection === 'governance' && subSection === 'taskLint') {
        if (key === 'enabled' && val !== '') {
          const parsedBool = parseBoolScalar(val)
          if (parsedBool !== null) result.taskLint.enabled = parsedBool
        } else if (key === 'mode' && val) {
          result.taskLint.mode = val.toLowerCase()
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

function buildRawBranchDataUrl(repo, branch = 'taskdock-data', outputPath = 'community-data.json') {
  const parts = repo.split('/')
  if (parts.length !== 2 || !parts[0] || !parts[1]) return ''
  const cleanPath = String(outputPath || 'community-data.json').replace(/^\/+/, '')
  return `https://raw.githubusercontent.com/${repo}/${branch}/${cleanPath}`
}

function resolveDataSource(opts) {
  if (opts.source) {
    return {
      source: opts.source,
      isUrl: /^https?:\/\//i.test(opts.source),
    }
  }

  const baseDir = path.resolve(opts.dir)
  const cfg = readTaskdockConfig(baseDir)

  if (cfg?.snapshot?.outputPath) {
    const configuredLocal = path.join(baseDir, cfg.snapshot.outputPath)
    if (fs.existsSync(configuredLocal)) {
      return { source: configuredLocal, isUrl: false }
    }
  }

  const localPortalData = path.join(baseDir, 'portal', 'public', 'data', 'community-data.json')
  if (fs.existsSync(localPortalData)) {
    return { source: localPortalData, isUrl: false }
  }

  if (cfg?.snapshot?.publicUrl) {
    return { source: cfg.snapshot.publicUrl, isUrl: true }
  }

  if (cfg?.primaryRepo) {
    if (cfg.mode === 'headless' && cfg.snapshot?.branch) {
      const rawUrl = buildRawBranchDataUrl(
        cfg.primaryRepo,
        cfg.snapshot.branch,
        cfg.snapshot.outputPath || 'community-data.json',
      )
      if (rawUrl) {
        return { source: rawUrl, isUrl: true }
      }
    }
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
    let rawText = null
    try {
      const res = await fetch(sourceSpec.source, {
        headers: { Accept: 'application/json' },
      })
      if (!res.ok) {
        throw new Error(`Failed to fetch ${sourceSpec.source} (HTTP ${res.status} ${res.statusText})`)
      }
      rawText = await res.text()
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('Failed to fetch ') && /\(HTTP \d+/.test(err.message)) {
        throw err
      }
      const rawInfo = parseRawGitHubUrl(sourceSpec.source)
      const ghFallback = rawInfo ? fetchRawSnapshotViaGh(rawInfo) : null
      if (ghFallback && ghFallback.ok) {
        rawText = ghFallback.text
      } else if (ghFallback && ghFallback.status === 404) {
        throw new Error(`Failed to fetch ${sourceSpec.source} (HTTP 404 Not Found via gh api)`)
      } else {
        throw new Error(
          `Failed to fetch ${sourceSpec.source}: ${err instanceof Error ? err.message : String(err)}`,
        )
      }
    }
    try {
      data = JSON.parse(rawText)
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

  const verifyRaw = (task.verifyCmd || agent?.defaultVerifyCmd || '').trim() || '# Run project test suite'
  const verify = verifyRaw
    .split(/\r?\n/)
    .map((line) => `   ${line}`)
    .join('\n')
  const prTemplate = agent?.prTemplate || '.github/pull_request_template.md'
  const isBug = task.kind === 'bug'

  if (locale === 'zh-CN') {
    const head = isBug
      ? `请帮我修复 ${task.repo} 的社区 Bug 任务 #${task.number}：${task.title}`
      : `请帮我完成 ${task.repo} 的社区任务 #${task.number}：${task.title}`
    const steps = [
      `1. 先阅读仓库根目录规范文档（${guides}），遵守架构边界与隐私脱敏红线。`,
      `2. 推荐入口文件（请严格围绕以下范围修改，避免顺手改动无关文件、CI 工作流或 lockfile）：\n${entries}`,
      `3. 验收标准：\n${checklist}`,
      `4. 本地验证命令（修改完成后必须真实运行）：\n${verify}`,
      `5. 完成后按 ${prTemplate} 填写中文说明，在 PR 正文写上 Closes #${task.number}，并粘贴上述本地验证命令的真实输出（勿留占位符）。`,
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
    `2. Recommended entry files (keep edits strictly scoped here; avoid touching unrelated files, CI workflows, or lockfiles):\n${entries}`,
    `3. Acceptance checklist:\n${checklist}`,
    `4. Local verification command (run after your final edit):\n${verify}`,
    `5. Fill in ${prTemplate}, include "Closes #${task.number}", and paste real local verification output (no placeholders) in your PR description.`,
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
  const res = runGh(['--version'], { stdio: 'ignore' })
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

function parseSeedMarkdown(text) {
  const blocks = String(text || '')
    .split(/\r?\n---+\r?\n/)
    .map((b) => b.trim())
    .filter(Boolean)
  const tasks = []
  for (const block of blocks) {
    const lines = block.split(/\r?\n/)
    let title = ''
    let track = ''
    let difficulty = ''
    let milestone = ''
    let labels = []
    let bodyStartIdx = 0

    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i].trim()
      if (!line) continue
      if (!title && /^#\s+(.+)$/.test(line)) {
        title = line.replace(/^#\s+/, '').trim()
        bodyStartIdx = i + 1
        continue
      }
      if (/^#{2,4}\s+/.test(line)) {
        bodyStartIdx = i
        break
      }
      const meta = line.match(/^(labels|track|difficulty|milestone)\s*:\s*(.+)$/i)
      if (meta) {
        const k = meta[1].toLowerCase()
        const v = meta[2].trim()
        if (k === 'labels') {
          labels = v
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        } else if (k === 'track') {
          track = v
        } else if (k === 'difficulty') {
          difficulty = v
        } else if (k === 'milestone') {
          milestone = v
        }
        bodyStartIdx = i + 1
        continue
      }
      bodyStartIdx = i
      break
    }

    const body = lines.slice(bodyStartIdx).join('\n').trim()
    tasks.push({ title, track, difficulty, milestone, labels, rawBody: body })
  }
  return tasks
}

function renderSeedTaskBody(task) {
  if (task.rawBody) return task.rawBody
  const entries = (Array.isArray(task.entries) ? task.entries : [])
    .map((e) => {
      const s = String(e).trim()
      if (!s) return ''
      return s.startsWith('- ') ? s : `- \`${s}\``
    })
    .filter(Boolean)
    .join('\n')
  const checklist = (Array.isArray(task.checklist) ? task.checklist : [])
    .map((c) => {
      const s = String(c).trim()
      if (!s) return ''
      return /^- \[[ xX]\] /.test(s) ? s : `- [ ] ${s}`
    })
    .filter(Boolean)
    .join('\n')
  const verifyCmd = String(task.verifyCmd || '').trim()
  return [
    '### Goal',
    String(task.goal || '').trim(),
    '',
    '### Entry Files',
    entries,
    '',
    '### Checklist',
    checklist,
    '',
    '### Verify Command',
    '```sh',
    verifyCmd,
    '```',
    '',
  ].join('\n')
}

function validateSeedTask(task, idx) {
  const errors = []
  const title = String(task.title || '').trim()
  if (!title) errors.push('missing non-empty "title"')
  if (task.rawBody) {
    const body = task.rawBody
    if (!/^#{1,4}\s+.*(goal|目标|背景)/im.test(body)) errors.push('missing ### Goal section')
    if (!/^#{1,4}\s+.*(entry files|入口文件|推荐入口)/im.test(body)) errors.push('missing ### Entry Files section')
    if (!/^#{1,4}\s+.*(checklist|验收)/im.test(body)) errors.push('missing ### Checklist section')
    if (!/^#{1,4}\s+.*(verify|验证命令|测试命令)/im.test(body)) errors.push('missing ### Verify Command section')
  } else {
    if (!String(task.goal || '').trim()) errors.push('missing non-empty "goal"')
    if (!Array.isArray(task.entries) || task.entries.filter((x) => String(x).trim()).length === 0) {
      errors.push('missing non-empty "entries" array')
    }
    if (!Array.isArray(task.checklist) || task.checklist.filter((x) => String(x).trim()).length === 0) {
      errors.push('missing non-empty "checklist" array')
    }
    if (!String(task.verifyCmd || '').trim()) errors.push('missing non-empty "verifyCmd"')
  }
  if (errors.length > 0) {
    throw new Error(`Invalid task at index ${idx} (${title || 'untitled'}): ${errors.join('; ')}`)
  }
}

function resolveSeedLabels(task, cfg) {
  const availLabel = cfg?.labels?.available?.[0] || 'status: available'
  const goodFirstLabel = cfg?.labels?.goodFirst?.[0] || 'good first issue'
  const advancedLabel = cfg?.labels?.advanced?.[0] || 'difficulty: advanced'
  const labels = [availLabel]

  if (task.track) {
    const trackKey = String(task.track).trim().toLowerCase()
    const matched = (cfg?.tracks || []).find((tr) => String(tr.key || '').toLowerCase() === trackKey)
    if (matched && Array.isArray(matched.labels) && matched.labels[0]) {
      labels.push(matched.labels[0])
    } else if (trackKey.includes(':')) {
      labels.push(String(task.track).trim())
    } else {
      labels.push(`track: ${String(task.track).trim()}`)
    }
  }

  const diff = String(task.difficulty || '').trim().toLowerCase()
  if (diff === 'good-first' || diff === 'good first issue') {
    labels.push(goodFirstLabel)
  } else if (diff === 'advanced') {
    labels.push(advancedLabel)
  }

  if (Array.isArray(task.labels)) {
    for (const lb of task.labels) {
      const clean = String(lb || '').trim()
      if (clean) labels.push(clean)
    }
  }

  const seen = new Set()
  const deduped = []
  for (const lb of labels) {
    const norm = lb.toLowerCase()
    if (!seen.has(norm)) {
      seen.add(norm)
      deduped.push(lb)
    }
  }
  return deduped
}

async function runSeed(opts) {
  const filePath = opts.file || opts.positionals[0]
  if (!filePath) {
    throw new Error('Missing --file <path>. Usage: taskdock seed --file <tasks.json|tasks.md> [options]')
  }
  const absFile = path.resolve(filePath)
  if (!fs.existsSync(absFile)) {
    throw new Error(`Seed file not found: ${absFile}`)
  }

  const delayMs = Number.parseInt(String(opts.delay ?? '1500'), 10)
  if (!Number.isFinite(delayMs) || delayMs < 0) {
    throw new Error(`Invalid --delay "${opts.delay}", expected a non-negative integer (milliseconds)`)
  }

  const baseDir = path.resolve(opts.dir)
  const cfg = fs.existsSync(baseDir) ? readTaskdockConfig(baseDir) : null
  const repo = opts.repo || cfg?.primaryRepo || (fs.existsSync(baseDir) ? detectGitHubRepo(baseDir) : '')
  if (!repo || !/^[^/\s]+\/[^/\s]+$/.test(repo)) {
    throw new Error('Cannot determine repository slug ("owner/repo"). Pass --repo <owner/repo> or run inside a TaskDock repo.')
  }

  const rawText = fs.readFileSync(absFile, 'utf8')
  let rawTasks
  if (/\.json$/i.test(absFile)) {
    let parsed
    try {
      parsed = JSON.parse(rawText)
    } catch (err) {
      throw new Error(`Invalid JSON in ${absFile}: ${err instanceof Error ? err.message : String(err)}`)
    }
    rawTasks = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.tasks) ? parsed.tasks : null
    if (!rawTasks) {
      throw new Error(`Expected a JSON array or {"tasks": [...]} in ${absFile}`)
    }
  } else {
    rawTasks = parseSeedMarkdown(rawText)
  }

  if (rawTasks.length === 0) {
    throw new Error(`No tasks found in ${absFile}`)
  }

  const prepared = rawTasks.map((rawTask, idx) => {
    validateSeedTask(rawTask, idx)
    const rawTitle = String(rawTask.title).trim()
    const title = /^\[(task|bug)\]/i.test(rawTitle) ? rawTitle : `[Task] ${rawTitle}`
    const labels = resolveSeedLabels(rawTask, cfg)
    const milestone = String(rawTask.milestone || '').trim()
    const body = renderSeedTaskBody(rawTask)
    return { title, labels, milestone, body }
  })

  const formatCmd = (item) => {
    const labelFlags = item.labels.map((l) => `--label ${shellQuote(l)}`).join(' ')
    const msFlag = item.milestone ? ` --milestone ${shellQuote(item.milestone)}` : ''
    return `gh issue create --repo ${repo} --title ${shellQuote(item.title)} ${labelFlags}${msFlag} --body-file -`
  }

  if (opts.dryRun) {
    console.log(`[dry-run] Validated ${prepared.length} task(s) from ${absFile} for ${repo} (delay=${delayMs}ms):`)
    for (let i = 0; i < prepared.length; i += 1) {
      const item = prepared[i]
      console.log(`\n  #${i + 1} ${item.title}`)
      console.log(`      Labels: ${item.labels.join(', ')}${item.milestone ? ` | Milestone: ${item.milestone}` : ''}`)
      console.log(`      Cmd:    ${formatCmd(item)}`)
    }
    console.log('\n[dry-run] No remote GitHub API calls were executed.')
    return
  }

  if (!isGhAvailable()) {
    console.log('GitHub CLI (gh) is not installed or not in PATH. Validated tasks & fallback commands:')
    for (let i = 0; i < prepared.length; i += 1) {
      console.log(`  # ${i + 1}. ${prepared[i].title}`)
      console.log(`  ${formatCmd(prepared[i])}`)
    }
    return
  }

  const authRes = spawnSync('gh', ['auth', 'status'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  if (authRes.error || authRes.status !== 0) {
    throw new Error('GitHub CLI (gh) is not authenticated. Run "gh auth login" and retry.')
  }

  const existingByTitle = new Map()
  const listRes = spawnSync(
    'gh',
    ['issue', 'list', '--repo', repo, '--state', 'all', '--limit', '200', '--json', 'number,title'],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  )
  if (!listRes.error && listRes.status === 0) {
    try {
      const existing = JSON.parse(listRes.stdout || '[]')
      if (Array.isArray(existing)) {
        for (const iss of existing) {
          existingByTitle.set(String(iss.title || '').trim().toLowerCase(), iss.number)
        }
      }
    } catch {
      // ignore parse failure
    }
  }

  let created = 0
  let skipped = 0
  for (let i = 0; i < prepared.length; i += 1) {
    const item = prepared[i]
    const dupNum = existingByTitle.get(item.title.toLowerCase())
    if (dupNum) {
      console.log(`[skip]  Already exists (#${dupNum}: ${item.title})`)
      skipped += 1
      continue
    }

    const args = ['issue', 'create', '--repo', repo, '--title', item.title]
    for (const lb of item.labels) args.push('--label', lb)
    if (item.milestone) args.push('--milestone', item.milestone)
    args.push('--body', item.body)

    const createRes = spawnSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    if (createRes.error || createRes.status !== 0) {
      const errText = (createRes.stderr || createRes.error?.message || `exit ${createRes.status}`).trim()
      throw new Error(`Failed creating "${item.title}": ${errText}`)
    }
    created += 1
    console.log(`[seed]  (${created}/${prepared.length}) ${(createRes.stdout || '').trim() || item.title}`)
    if (delayMs > 0 && i < prepared.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, delayMs))
    }
  }

  console.log(`\nSeed complete on ${repo}: ${created} created, ${skipped} skipped (already existed).`)
}

const BASE_WORKFLOW_SLOTS = [
  {
    key: 'claim',
    canonical: '.github/workflows/taskdock-claim.yml',
    reusable: 'reusable-claim.yml',
    customHintRe: null,
  },
  {
    key: 'stale',
    canonical: '.github/workflows/taskdock-stale.yml',
    reusable: 'reusable-stale-claims.yml',
    customHintRe: null,
  },
  {
    key: 'reconcile',
    canonical: '.github/workflows/taskdock-reconcile.yml',
    reusable: 'reusable-reconcile.yml',
    customHintRe: /reconcil/i,
  },
  {
    key: 'prHygiene',
    canonical: '.github/workflows/taskdock-pr-hygiene.yml',
    reusable: 'reusable-pr-hygiene.yml',
    customHintRe: /pr[-_]?hygiene|pii/i,
  },
]

function getRequiredWorkflowSlots(cfg) {
  if (cfg?.mode === 'headless') {
    const customWf = cfg?.snapshot?.customWorkflow
    if (customWf) {
      return [
        ...BASE_WORKFLOW_SLOTS,
        {
          key: 'snapshot',
          canonical: customWf,
          reusable: '',
          customHintRe: null,
        },
      ]
    }
    return [
      ...BASE_WORKFLOW_SLOTS,
      {
        key: 'snapshot',
        canonical: '.github/workflows/taskdock-snapshot.yml',
        reusable: 'reusable-snapshot.yml',
        customHintRe: null,
      },
    ]
  }
  return [
    ...BASE_WORKFLOW_SLOTS,
    {
      key: 'portal',
      canonical: '.github/workflows/taskdock-portal.yml',
      reusable: 'reusable-portal-publish.yml',
      customHintRe: null,
    },
  ]
}

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function scanWorkflowFiles(targetDir) {
  const wfDir = path.join(targetDir, '.github', 'workflows')
  if (!fs.existsSync(wfDir)) return []
  let entries = []
  try {
    entries = fs.readdirSync(wfDir, { withFileTypes: true })
  } catch {
    return []
  }
  const files = []
  for (const entry of entries) {
    if (!entry.isFile()) continue
    if (!/\.ya?ml$/i.test(entry.name)) continue
    const absPath = path.join(wfDir, entry.name)
    let text = ''
    try {
      text = fs.readFileSync(absPath, 'utf8')
    } catch {
      text = ''
    }
    files.push({
      name: entry.name,
      relPath: `.github/workflows/${entry.name}`,
      text,
    })
  }
  return files
}

function findWorkflowForSlot(targetDir, workflows, canonicalRel, reusableName) {
  if (canonicalRel && fs.existsSync(path.join(targetDir, canonicalRel))) {
    return { path: canonicalRel, kind: 'canonical', text: workflows.find((w) => w.relPath === canonicalRel)?.text || '' }
  }
  if (reusableName) {
    const usesRe = new RegExp(`^\\s*uses:\\s*["']?[^#\\r\\n]*\\/${escapeRegExp(reusableName)}@`, 'm')
    for (const wf of workflows) {
      if (usesRe.test(wf.text)) {
        return { path: wf.relPath, kind: 'reusable', text: wf.text }
      }
    }
  }
  return null
}

function shellQuote(value) {
  const str = String(value ?? '')
  return `"${str.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
}

function collectCanonicalLabels(cfg) {
  const rawList = [
    {
      name: cfg?.labels?.available?.[0] || 'status: available',
      color: '0E8A16',
      description: 'Task is open and ready to claim',
      required: true,
    },
    {
      name: cfg?.labels?.claimed?.[0] || 'status: claimed',
      color: '1D76DB',
      description: 'Task is currently claimed by a contributor',
      required: true,
    },
    {
      name: cfg?.labels?.blocked?.[0] || 'status: blocked',
      color: 'D93F0B',
      description: 'Task is blocked or needs discussion',
      required: true,
    },
    {
      name: cfg?.labels?.goodFirst?.[0] || 'good first issue',
      color: '7057FF',
      description: 'Beginner-friendly community task',
      required: false,
    },
    {
      name: cfg?.labels?.advanced?.[0] || 'difficulty: advanced',
      color: '5319E7',
      description: 'Advanced task requiring deeper codebase context',
      required: false,
    },
    {
      name: cfg?.labels?.bug?.[0] || 'bug',
      color: 'D73A4A',
      description: 'Bug report tracked by TaskDock',
      required: false,
    },
  ]

  const tracks = Array.isArray(cfg?.tracks) && cfg.tracks.length > 0 ? cfg.tracks : []
  let addedTrackLabel = false
  for (const track of tracks) {
    const firstLabel = Array.isArray(track.labels) && track.labels.length > 0 ? track.labels[0] : ''
    if (firstLabel) {
      rawList.push({
        name: firstLabel,
        color: '0075CA',
        description: `TaskDock track: ${track.key || firstLabel}`,
        required: false,
      })
      addedTrackLabel = true
    }
  }
  if (!addedTrackLabel) {
    rawList.push({
      name: 'track: core',
      color: '0075CA',
      description: 'TaskDock track: core',
      required: false,
    })
  }

  const deduped = []
  const seen = new Set()
  for (const item of rawList) {
    const norm = item.name.trim().toLowerCase()
    if (!norm || seen.has(norm)) continue
    seen.add(norm)
    deduped.push(item)
  }
  return deduped
}

function buildStarterIssue(repo, locale, canonicalLabels) {
  const availableLabel = canonicalLabels[0]?.name || 'status: available'
  const goodFirstLabel =
    canonicalLabels.find((l) => l.name.toLowerCase() === 'good first issue')?.name || 'good first issue'
  const trackLabel =
    canonicalLabels.find((l) => l.name.toLowerCase().startsWith('track:'))?.name || 'track: core'

  const labels = Array.from(new Set([availableLabel, goodFirstLabel, trackLabel]))

  if (locale === 'zh-CN') {
    return {
      title: '[Task] 完善 TaskDock 赛道配置与项目协作指南',
      labels,
      body: `### Goal
根据 ${repo} 的实际代码结构，定制 \`taskdock.yml\` 中的项目简介、赛道（\`tracks\`）与路线图（\`roadmap\`），并补充 \`AGENTS.md\` 中的模块边界与本地验证命令。

### Entry Files
- \`taskdock.yml\`
- \`AGENTS.md\`

### Checklist
- [ ] 更新 \`taskdock.yml\` 中的 \`project.tagline\`、\`tracks\` 与 \`roadmap\`
- [ ] 在 \`AGENTS.md\` 中补充本仓库的目录结构与测试命令
- [ ] 运行本地配置与环境体检命令确认全部通过

### Verify Command
\`\`\`sh
npx github:hitszosa/taskdock doctor --skip-remote
\`\`\`
`,
    }
  }

  return {
    title: '[Task] Customize TaskDock tracks and contributor guide',
    labels,
    body: `### Goal
Customize \`taskdock.yml\` (\`project.tagline\`, \`tracks\`, and \`roadmap\`) and \`AGENTS.md\` to match the real module boundaries and test commands of ${repo}.

### Entry Files
- \`taskdock.yml\`
- \`AGENTS.md\`

### Checklist
- [ ] Update \`project.tagline\`, \`tracks\`, and \`roadmap\` in \`taskdock.yml\`
- [ ] Document repository layout and verification steps in \`AGENTS.md\`
- [ ] Run local TaskDock doctor diagnostics and confirm all checks pass

### Verify Command
\`\`\`sh
npx github:hitszosa/taskdock doctor --skip-remote
\`\`\`
`,
  }
}

function buildGitHubBootstrapCommands(repo, canonicalLabels, starterIssue) {
  const labelCommands = canonicalLabels.map(
    (label) =>
      `gh label create ${shellQuote(label.name)} --repo ${repo} --color ${label.color} --description ${shellQuote(label.description)} --force`,
  )
  const pagesCreateCmd = `gh api repos/${repo}/pages -X POST -f build_type=workflow`
  const pagesUpdateCmd = `gh api repos/${repo}/pages -X PUT -f build_type=workflow`

  let seedCommand = ''
  if (starterIssue) {
    const labelFlags = starterIssue.labels.map((l) => `--label ${shellQuote(l)}`).join(' ')
    seedCommand = `gh issue create --repo ${repo} --title ${shellQuote(starterIssue.title)} ${labelFlags} --body-file -`
  }

  return { labelCommands, pagesCreateCmd, pagesUpdateCmd, seedCommand }
}

function printGitHubPlan(prefix, repo, commands, starterIssue, headless = false) {
  console.log(`\n${prefix} GitHub bootstrap commands for ${repo}:`)
  console.log('  # 1. Idempotently create/sync TaskDock labels:')
  for (const cmd of commands.labelCommands) {
    console.log(`  ${cmd}`)
  }
  if (headless) {
    console.log('  # 2. GitHub Pages setup skipped (mode: headless — existing site hosting preserved).')
  } else {
    console.log('  # 2. Enable GitHub Pages with GitHub Actions workflow build type:')
    console.log(`  ${commands.pagesCreateCmd}`)
    console.log(`  #    (If Pages is already enabled, switch build_type via: ${commands.pagesUpdateCmd})`)
  }
  if (starterIssue && commands.seedCommand) {
    console.log('  # 3. Seed starter 4-section [Task] issue:')
    console.log(`  ${commands.seedCommand}`)
    console.log(`  #    Title: ${starterIssue.title}`)
    console.log(`  #    Labels: ${starterIssue.labels.join(', ')}`)
    console.log('  #    Sections: ### Goal, ### Entry Files, ### Checklist, ### Verify Command')
  }
}

function findObsoleteTrackLabels(remoteLabelNames, canonicalLabels, cfg) {
  const configured = new Set(canonicalLabels.map((l) => l.name.trim().toLowerCase()))
  for (const tr of cfg?.tracks || []) {
    for (const lb of tr.labels || []) {
      const clean = String(lb || '').trim().toLowerCase()
      if (clean) configured.add(clean)
    }
  }
  const obsolete = []
  for (const name of remoteLabelNames || []) {
    const clean = String(name || '').trim()
    const low = clean.toLowerCase()
    if (!clean || configured.has(low)) continue
    if (/^(?:track\s*[:/]|赛道\s*[:：])/.test(low)) {
      obsolete.push(clean)
    }
  }
  return obsolete
}

function runGitHubBootstrap({ repo, targetDir, locale, seedStarter, dryRun, headless = false, skipPages = false }) {
  const cfg = readTaskdockConfig(targetDir)
  const isHeadless = Boolean(headless || cfg?.mode === 'headless')
  const shouldSkipPages = Boolean(skipPages || isHeadless)
  const canonicalLabels = collectCanonicalLabels(cfg)
  const starterIssue = seedStarter ? buildStarterIssue(repo, locale, canonicalLabels) : null
  const commands = buildGitHubBootstrapCommands(repo, canonicalLabels, starterIssue)

  if (dryRun) {
    printGitHubPlan('[dry-run]', repo, commands, starterIssue, shouldSkipPages)
    console.log('[dry-run] No remote GitHub API calls were executed.')
    return { applied: false, dryRun: true }
  }

  if (!isGhAvailable()) {
    console.log('\nGitHub CLI (gh) is not installed or not in PATH. Skipping remote GitHub bootstrap.')
    printGitHubPlan('[fallback]', repo, commands, starterIssue, shouldSkipPages)
    console.log(`\nOr configure manually in GitHub Settings:`)
    console.log(`  Labels: https://github.com/${repo}/settings/labels`)
    if (!shouldSkipPages) {
      console.log(`  Pages:  https://github.com/${repo}/settings/pages (Source -> GitHub Actions)`)
    }
    return { applied: false, dryRun: false, missingGh: true }
  }

  const authRes = runGh(['auth', 'status'])
  if (authRes.error || authRes.status !== 0) {
    const details = (authRes.stderr || authRes.stdout || authRes.error?.message || '').trim()
    printGitHubPlan('[fallback]', repo, commands, starterIssue, shouldSkipPages)
    throw new Error(
      `GitHub CLI (gh) is not authenticated. Run "gh auth login" and retry.${details ? `\n${details}` : ''}`,
    )
  }

  console.log(`\nBootstrapping GitHub repository ${repo} via gh...`)

  // 1. Sync labels idempotently
  let labelFailures = 0
  for (const label of canonicalLabels) {
    const res = runGh([
      'label',
      'create',
      label.name,
      '--repo',
      repo,
      '--color',
      label.color,
      '--description',
      label.description,
      '--force',
    ])
    if (res.error || res.status !== 0) {
      labelFailures += 1
      const errText = (res.stderr || res.error?.message || `exit ${res.status}`).trim()
      console.error(`[warn]  label "${label.name}": ${errText}`)
    } else {
      console.log(`[label] synced "${label.name}" (#${label.color})`)
    }
  }

  // 1b. Hint about obsolete remote track:* labels no longer present in taskdock.yml
  const remoteLabelsRes = runGh(['label', 'list', '--repo', repo, '--limit', '200', '--json', 'name'])
  if (!remoteLabelsRes.error && remoteLabelsRes.status === 0) {
    try {
      const parsedLabels = JSON.parse(remoteLabelsRes.stdout || '[]')
      if (Array.isArray(parsedLabels)) {
        const obsoleteTracks = findObsoleteTrackLabels(
          parsedLabels.map((l) => l?.name || ''),
          canonicalLabels,
          cfg,
        )
        if (obsoleteTracks.length > 0) {
          console.log(
            `[hint]  Found obsolete track label(s) on GitHub not in taskdock.yml: ${obsoleteTracks.map((l) => `"${l}"`).join(', ')}`,
          )
          for (const oldLabel of obsoleteTracks) {
            console.log(`        Remove if unused: gh label delete ${shellQuote(oldLabel)} --repo ${repo} --yes`)
          }
        }
      }
    } catch {
      // ignore non-JSON output
    }
  }

  // 2. Enable / configure GitHub Pages with build_type=workflow (skipped in headless/sync mode)
  if (shouldSkipPages) {
    console.log(
      skipPages && !isHeadless
        ? '[skip]  GitHub Pages bootstrap skipped (sync mode only updates templates & labels)'
        : '[skip]  GitHub Pages bootstrap skipped (mode: headless — existing site hosting preserved)',
    )
  } else {
    const pagesGet = spawnSync('gh', ['api', `repos/${repo}/pages`], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    })

    if (!pagesGet.error && pagesGet.status === 0) {
      let existing = null
      try {
        existing = JSON.parse(pagesGet.stdout || '{}')
      } catch {
        existing = null
      }
      if (existing?.build_type === 'workflow') {
        console.log(`[pages] already configured with build_type=workflow (${existing.html_url || repo})`)
      } else {
        const pagesPut = spawnSync(
          'gh',
          ['api', `repos/${repo}/pages`, '-X', 'PUT', '-f', 'build_type=workflow'],
          { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
        )
        if (!pagesPut.error && pagesPut.status === 0) {
          console.log('[pages] updated GitHub Pages to build_type=workflow')
        } else {
          const errText = (pagesPut.stderr || pagesPut.error?.message || `exit ${pagesPut.status}`).trim()
          console.error(`[warn]  Could not update GitHub Pages via API: ${errText}`)
          console.error(
            `        Recovery: open https://github.com/${repo}/settings/pages and set Source to "GitHub Actions".`,
          )
        }
      }
    } else {
      const pagesPost = spawnSync(
        'gh',
        ['api', `repos/${repo}/pages`, '-X', 'POST', '-f', 'build_type=workflow'],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
      )
      if (!pagesPost.error && pagesPost.status === 0) {
        console.log('[pages] enabled GitHub Pages with build_type=workflow')
      } else {
        const errText = (pagesPost.stderr || pagesPost.error?.message || `exit ${pagesPost.status}`).trim()
        console.error(`[warn]  Could not enable GitHub Pages via API: ${errText}`)
        console.error(
          `        Recovery: open https://github.com/${repo}/settings/pages and set Source to "GitHub Actions".`,
        )
      }
    }
  }

  // 3. Optionally seed a starter 4-section [Task] issue (idempotently)
  if (starterIssue) {
    let existingIssue = null
    const listRes = spawnSync(
      'gh',
      ['issue', 'list', '--repo', repo, '--state', 'all', '--limit', '50', '--json', 'number,title'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    )
    if (!listRes.error && listRes.status === 0) {
      try {
        const issues = JSON.parse(listRes.stdout || '[]')
        if (Array.isArray(issues)) {
          existingIssue = issues.find(
            (item) => String(item.title || '').trim().toLowerCase() === starterIssue.title.toLowerCase(),
          )
        }
      } catch {
        existingIssue = null
      }
    }

    if (existingIssue) {
      console.log(`[skip]  Starter task already exists (#${existingIssue.number}: ${existingIssue.title})`)
    } else {
      const createArgs = ['issue', 'create', '--repo', repo, '--title', starterIssue.title]
      for (const lbl of starterIssue.labels) {
        createArgs.push('--label', lbl)
      }
      createArgs.push('--body', starterIssue.body)
      const seedRes = spawnSync('gh', createArgs, {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      if (!seedRes.error && seedRes.status === 0) {
        console.log(`[seed]  Created starter task: ${(seedRes.stdout || '').trim() || starterIssue.title}`)
      } else {
        const errText = (seedRes.stderr || seedRes.error?.message || `exit ${seedRes.status}`).trim()
        console.error(`[warn]  Could not create starter task: ${errText}`)
      }
    }
  }

  return { applied: true, dryRun: false, labelFailures }
}

function detectPythonCommand() {
  for (const cmd of ['python3', 'python']) {
    const res = spawnSync(cmd, ['--version'], { stdio: 'ignore' })
    if (!res.error && res.status === 0) return cmd
  }
  return ''
}

function validateConfigBuiltin(cfg) {
  const errors = []
  if (cfg.schema !== null && String(cfg.schema) !== '1') {
    errors.push(`Unsupported schema version "${cfg.schema}" (expected 1)`)
  }
  if (cfg.mode && !VALID_MODES.has(cfg.mode)) {
    errors.push(`Unsupported mode "${cfg.mode}" (expected "full" or "headless")`)
  }
  if (cfg.snapshot?.publicUrl && !/^https?:\/\//i.test(cfg.snapshot.publicUrl)) {
    errors.push(`Invalid snapshot.publicUrl "${cfg.snapshot.publicUrl}" (expected http:// or https://)`)
  }
  if (!cfg.hasProjectSection) {
    errors.push("Missing 'project' section")
  }
  if (!Array.isArray(cfg.repos) || cfg.repos.length === 0) {
    errors.push("'project.repos' must contain at least one 'owner/repo' entry")
  } else {
    for (const slug of cfg.repos) {
      if (!/^[\w.-]+\/[\w.-]+$/.test(slug)) {
        errors.push(`Invalid repository slug in project.repos: "${slug}"`)
      }
    }
  }
  if (cfg.locale && !VALID_LOCALES.has(cfg.locale)) {
    errors.push(`Unsupported project.locale "${cfg.locale}" (expected "zh-CN" or "en")`)
  }
  if (cfg.accentColor && !/^#[0-9A-Fa-f]{6}$/.test(cfg.accentColor)) {
    errors.push(`Invalid project.accentColor "${cfg.accentColor}" (expected #RRGGBB)`)
  }
  if (cfg.remindAfterDays !== null || cfg.releaseAfterDays !== null) {
    const remind = cfg.remindAfterDays !== null ? Number(cfg.remindAfterDays) : 7
    const release = cfg.releaseAfterDays !== null ? Number(cfg.releaseAfterDays) : 10
    if (!Number.isFinite(remind) || !Number.isFinite(release) || remind < 1 || release <= remind) {
      errors.push('governance.releaseAfterDays must be strictly greater than remindAfterDays (>= 1)')
    }
  }
  return errors
}

function validateSnapshotObject(data) {
  if (!data || typeof data !== 'object') {
    return 'Snapshot root must be a JSON object'
  }
  if (data.schema !== 1) {
    return `Unsupported snapshot schema "${data.schema}" (expected 1)`
  }
  if (!data.project || typeof data.project !== 'object') {
    return 'Snapshot missing "project" metadata object'
  }
  if (!Array.isArray(data.tasks)) {
    return 'Snapshot missing "tasks" array'
  }
  if (data.metrics !== undefined && (typeof data.metrics !== 'object' || data.metrics === null)) {
    return 'Snapshot "metrics" must be an object'
  }
  if (data.tracks !== undefined && !Array.isArray(data.tracks)) {
    return 'Snapshot "tracks" must be an array'
  }
  if (data.contributors !== undefined && !Array.isArray(data.contributors)) {
    return 'Snapshot "contributors" must be an array'
  }
  return ''
}

function detectSnapshotWorkflowOutput(targetDir, workflows = null) {
  const wfList = workflows || scanWorkflowFiles(targetDir)
  const matched = findWorkflowForSlot(
    targetDir,
    wfList,
    '.github/workflows/taskdock-snapshot.yml',
    'reusable-snapshot.yml',
  )
  if (!matched) return ''
  try {
    const text = matched.text || fs.readFileSync(path.join(targetDir, matched.path), 'utf8')
    const m = text.match(/^\s*output:\s*["']?(artifact|branch|both)["']?/m)
    return m ? m[1] : 'artifact'
  } catch {
    return ''
  }
}

async function runDoctor(opts) {
  const targetDir = path.resolve(opts.dir)
  if (opts.repo && !/^[^/\s]+\/[^/\s]+$/.test(opts.repo)) {
    throw new Error(`Invalid --repo "${opts.repo}", expected "owner/repo"`)
  }

  const checks = []
  const addCheck = (id, status, message, hint = '') => {
    const entry = { id, status, message }
    if (hint) entry.hint = hint
    checks.push(entry)
  }

  // 1. Validate taskdock.yml presence & schema
  const configPath = path.join(targetDir, 'taskdock.yml')
  let cfg = null
  if (!fs.existsSync(configPath)) {
    addCheck(
      'config.file',
      'FAIL',
      'taskdock.yml not found',
      'Run "taskdock init" to scaffold taskdock.yml and workflows.',
    )
  } else {
    cfg = readTaskdockConfig(targetDir)
    const engineConfigPy = path.join(targetDir, 'engine', 'config.py')
    const pythonCmd = fs.existsSync(engineConfigPy) ? detectPythonCommand() : ''
    if (pythonCmd) {
      const res = spawnSync(pythonCmd, ['-B', engineConfigPy, '--check', configPath], {
        cwd: targetDir,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      if (!res.error && res.status === 0) {
        addCheck(
          'config.schema',
          'PASS',
          `taskdock.yml validated via engine/config.py (${(res.stdout || 'OK').trim()})`,
        )
      } else {
        const errMsg = (res.stderr || res.stdout || res.error?.message || `exit ${res.status}`).trim()
        addCheck(
          'config.schema',
          'FAIL',
          `taskdock.yml failed validation: ${errMsg}`,
          'Fix taskdock.yml syntax or required fields (project.repos, locale, accentColor).',
        )
      }
    } else {
      const errors = validateConfigBuiltin(cfg)
      if (errors.length === 0) {
        addCheck(
          'config.schema',
          'PASS',
          `taskdock.yml is valid (repo=${cfg.primaryRepo}, tracks=${cfg.tracks.length})`,
        )
      } else {
        addCheck(
          'config.schema',
          'FAIL',
          `taskdock.yml invalid: ${errors.join('; ')}`,
          'Fix the reported fields in taskdock.yml.',
        )
      }
    }
  }

  const repoMode = cfg?.mode === 'headless' ? 'headless' : 'full'

  // 2. Verify required TaskDock workflows (mode-aware, supports custom filenames & --minimal profile)
  const scannedWorkflows = scanWorkflowFiles(targetDir)
  const requiredSlots = getRequiredWorkflowSlots(cfg)
  const coreKeys = new Set(['claim', 'portal', 'snapshot'])
  const missingCoreWorkflows = []
  const missingOptionalWorkflows = []
  const reusableAliases = []
  const customHeadlessMatches = []

  for (const slot of requiredSlots) {
    const match = findWorkflowForSlot(targetDir, scannedWorkflows, slot.canonical, slot.reusable)
    if (match) {
      if (match.kind === 'reusable' && match.path !== slot.canonical) {
        reusableAliases.push(`${slot.key} -> ${match.path}`)
      }
      continue
    }
    if (repoMode === 'headless' && slot.customHintRe) {
      const customWf = scannedWorkflows.find((wf) => slot.customHintRe.test(wf.name))
      if (customWf) {
        customHeadlessMatches.push(`${slot.key} -> ${customWf.relPath}`)
        continue
      }
    }
    if (coreKeys.has(slot.key)) {
      missingCoreWorkflows.push(slot.canonical)
    } else {
      missingOptionalWorkflows.push(slot.canonical)
    }
  }

  if (missingCoreWorkflows.length > 0) {
    const allMissing = [...missingCoreWorkflows, ...missingOptionalWorkflows]
    addCheck(
      'workflows.required',
      'FAIL',
      `Missing required workflow(s): ${allMissing.join(', ')}`,
      repoMode === 'headless'
        ? 'Run "taskdock init --headless" to generate missing .github/workflows/taskdock-*.yml files (or reference TaskDock reusable-*.yml / set snapshot.customWorkflow in taskdock.yml).'
        : 'Run "taskdock init" to generate missing .github/workflows/taskdock-*.yml files.',
    )
  } else if (missingOptionalWorkflows.length > 0) {
    addCheck(
      'workflows.required',
      'WARN',
      `Minimal workflow setup active (core workflows present; optional governance workflow(s) not installed: ${missingOptionalWorkflows.join(', ')})`,
      repoMode === 'headless'
        ? 'Optional: run "taskdock init --headless" without --minimal to add stale-claims, reconciler, and PR hygiene workflows.'
        : 'Optional: run "taskdock init" without --minimal to add stale-claims, reconciler, and PR hygiene workflows.',
    )
  } else if (customHeadlessMatches.length > 0) {
    const aliasNote = reusableAliases.length > 0 ? `; reusable callers: ${reusableAliases.join(', ')}` : ''
    addCheck(
      'workflows.required',
      'WARN',
      `All ${requiredSlots.length} workflow slots covered (mode: ${repoMode}; custom workflow(s): ${customHeadlessMatches.join(', ')}${aliasNote})`,
      'Custom workflows are supported in headless mode; migrate them to TaskDock reusable-*.yml whenever ready.',
    )
  } else {
    const aliasNote = reusableAliases.length > 0 ? `; matched via reusable refs: ${reusableAliases.join(', ')}` : ''
    addCheck(
      'workflows.required',
      'PASS',
      `All ${requiredSlots.length} required TaskDock workflows found (mode: ${repoMode}${aliasNote})`,
    )
  }

  // 2b. Optional governance workflow checks when enabled in taskdock.yml
  if (cfg?.bugTriage?.enabled) {
    const bugTriageWf = '.github/workflows/taskdock-bug-triage.yml'
    const matched = findWorkflowForSlot(targetDir, scannedWorkflows, bugTriageWf, 'reusable-bug-triage.yml')
    if (matched) {
      addCheck('workflows.bugTriage', 'PASS', `${matched.path} found (governance.bugTriage enabled)`)
    } else {
      addCheck(
        'workflows.bugTriage',
        'WARN',
        `governance.bugTriage.enabled is true but ${bugTriageWf} is missing`,
        'Run "taskdock init --with-bug-triage" to scaffold the bug triage caller workflow.',
      )
    }
  }
  if (cfg?.prGuard?.enabled) {
    const prGuardWf = '.github/workflows/taskdock-pr-guard.yml'
    const matched = findWorkflowForSlot(targetDir, scannedWorkflows, prGuardWf, 'reusable-pr-guard.yml')
    if (matched) {
      addCheck('workflows.prGuard', 'PASS', `${matched.path} found (governance.prGuard enabled, mode=${cfg.prGuard.mode})`)
    } else {
      addCheck(
        'workflows.prGuard',
        'WARN',
        `governance.prGuard.enabled is true but ${prGuardWf} is missing`,
        'Run "taskdock init --with-pr-guard" to scaffold the zero-checkout PR guard workflow.',
      )
    }
  }
  if (cfg?.taskLint?.enabled) {
    const taskLintWf = '.github/workflows/taskdock-task-lint.yml'
    const matched = findWorkflowForSlot(targetDir, scannedWorkflows, taskLintWf, 'reusable-task-lint.yml')
    if (matched) {
      addCheck('workflows.taskLint', 'PASS', `${matched.path} found (governance.taskLint enabled, mode=${cfg.taskLint.mode})`)
    } else {
      addCheck(
        'workflows.taskLint',
        'WARN',
        `governance.taskLint.enabled is true but ${taskLintWf} is missing`,
        'Run "taskdock init --with-task-lint" to scaffold the agent-ready task lint workflow.',
      )
    }
  }

  // 3. Verify Issue template (configurable via agent.issueTemplate)
  const issueTemplateRel = cfg?.issueTemplate || '.github/ISSUE_TEMPLATE/taskdock-task.yml'
  if (fs.existsSync(path.join(targetDir, issueTemplateRel))) {
    addCheck('templates.issue', 'PASS', `${issueTemplateRel} found`)
  } else {
    addCheck(
      'templates.issue',
      'FAIL',
      `Missing ${issueTemplateRel}`,
      'Run "taskdock init" to scaffold the structured 4-section TaskDock issue template, or set agent.issueTemplate in taskdock.yml.',
    )
  }

  // 4. Verify PR template
  const prTemplateRel = cfg?.prTemplate || '.github/pull_request_template.md'
  if (fs.existsSync(path.join(targetDir, prTemplateRel))) {
    addCheck('templates.pr', 'PASS', `${prTemplateRel} found`)
  } else {
    addCheck(
      'templates.pr',
      'WARN',
      `PR template not found: ${prTemplateRel}`,
      'Run "taskdock init" to create .github/pull_request_template.md.',
    )
  }

  // 5. Verify AGENTS.md (and any extra guide files declared in taskdock.yml)
  if (!fs.existsSync(path.join(targetDir, 'AGENTS.md'))) {
    addCheck(
      'agent.guides',
      'FAIL',
      'Missing AGENTS.md',
      'Run "taskdock init" to create AGENTS.md for contributor and AI agent instructions.',
    )
  } else {
    const extraGuides = (cfg?.guideFiles || []).filter((g) => g !== 'AGENTS.md')
    const missingExtra = extraGuides.filter((g) => !fs.existsSync(path.join(targetDir, g)))
    if (missingExtra.length > 0) {
      addCheck(
        'agent.guides',
        'WARN',
        `AGENTS.md found, but extra agent.guideFiles missing: ${missingExtra.join(', ')}`,
        'Create the listed guide files or remove them from agent.guideFiles in taskdock.yml.',
      )
    } else {
      const presentGuides = ['AGENTS.md', ...extraGuides]
      addCheck('agent.guides', 'PASS', `Agent guide file(s) found: ${presentGuides.join(', ')}`)
    }
  }

  // 6. Verify git remote origin
  const gitRepo = detectGitHubRepo(targetDir)
  if (gitRepo) {
    if (
      cfg &&
      cfg.repos.length > 0 &&
      !cfg.repos.some((r) => r.toLowerCase() === gitRepo.toLowerCase())
    ) {
      addCheck(
        'git.remote',
        'WARN',
        `git origin (${gitRepo}) is not listed in taskdock.yml project.repos (${cfg.repos.join(', ')})`,
        'Ensure project.repos in taskdock.yml matches your GitHub repository slug.',
      )
    } else {
      addCheck('git.remote', 'PASS', `git origin remote points to GitHub repo ${gitRepo}`)
    }
  } else {
    addCheck(
      'git.remote',
      'WARN',
      'No GitHub "origin" git remote detected',
      'Add a GitHub origin remote (git remote add origin https://github.com/<owner>/<repo>.git) or pass --repo.',
    )
  }

  const resolvedRepo = opts.repo || cfg?.primaryRepo || gitRepo || ''

  // 7. Local snapshot validation (if --source is a local path, or configured/default local snapshot exists)
  const sourceIsUrl = Boolean(opts.source && /^https?:\/\//i.test(opts.source))
  const configuredLocalData = cfg?.snapshot?.outputPath ? path.join(targetDir, cfg.snapshot.outputPath) : ''
  const localPortalData = path.join(targetDir, 'portal', 'public', 'data', 'community-data.json')
  const localSnapshotPath = opts.source && !sourceIsUrl
    ? path.resolve(opts.source)
    : configuredLocalData && fs.existsSync(configuredLocalData)
      ? configuredLocalData
      : fs.existsSync(localPortalData)
        ? localPortalData
        : ''

  if (localSnapshotPath) {
    if (!fs.existsSync(localSnapshotPath)) {
      addCheck('snapshot.local', 'FAIL', `Local snapshot file not found: ${localSnapshotPath}`)
    } else {
      try {
        const parsed = JSON.parse(fs.readFileSync(localSnapshotPath, 'utf8'))
        const err = validateSnapshotObject(parsed)
        if (err) {
          if (
            repoMode === 'headless' &&
            cfg?.snapshot?.customWorkflow &&
            !opts.source &&
            parsed &&
            typeof parsed === 'object' &&
            parsed.schema === undefined &&
            Array.isArray(parsed.tasks)
          ) {
            addCheck(
              'snapshot.local',
              'WARN',
              `Legacy custom headless snapshot at ${localSnapshotPath} lacks schema: 1 (${parsed.tasks.length} tasks)`,
              'Switch snapshot generation to reusable-snapshot.yml or emit schema: 1 to pass strict schema validation.',
            )
          } else {
            addCheck('snapshot.local', 'FAIL', `Invalid local snapshot (${localSnapshotPath}): ${err}`)
          }
        } else {
          addCheck(
            'snapshot.local',
            'PASS',
            `Local community-data.json schema v1 valid (${parsed.tasks.length} tasks)`,
          )
        }
      } catch (err) {
        addCheck(
          'snapshot.local',
          'FAIL',
          `Invalid JSON in ${localSnapshotPath}: ${err instanceof Error ? err.message : String(err)}`,
        )
      }
    }
  }

  // 8. Remote checks (unless --skip-remote / --offline)
  if (!opts.skipRemote) {
    let ghReady = false
    if (!isGhAvailable()) {
      addCheck(
        'remote.ghAuth',
        'WARN',
        'GitHub CLI (gh) is not installed or not in PATH; skipping remote label & Pages checks',
        'Install GitHub CLI (https://cli.github.com/) or run with --skip-remote.',
      )
    } else {
      const authRes = runGh(['auth', 'status'])
      if (!authRes.error && authRes.status === 0) {
        ghReady = true
        addCheck('remote.ghAuth', 'PASS', 'GitHub CLI (gh) is authenticated')
      } else {
        const errText = (authRes.stderr || authRes.stdout || authRes.error?.message || '').trim()
        addCheck(
          'remote.ghAuth',
          'FAIL',
          `GitHub CLI (gh) is not authenticated${errText ? `: ${errText.split(/\r?\n/)[0]}` : ''}`,
          'Run "gh auth login" to authenticate.',
        )
      }
    }

    if (ghReady && resolvedRepo) {
      // 8a. Check repository labels
      const labelsRes = runGh(['label', 'list', '--repo', resolvedRepo, '--limit', '200', '--json', 'name'])
      if (!labelsRes.error && labelsRes.status === 0) {
        try {
          const existing = JSON.parse(labelsRes.stdout || '[]')
          const existingSet = new Set(
            Array.isArray(existing) ? existing.map((l) => String(l.name || '').toLowerCase()) : [],
          )
          const canonical = collectCanonicalLabels(cfg)
          const missingRequired = canonical
            .filter((l) => l.required && !existingSet.has(l.name.toLowerCase()))
            .map((l) => l.name)
          const missingOptional = canonical
            .filter((l) => !l.required && !existingSet.has(l.name.toLowerCase()))
            .map((l) => l.name)

          if (missingRequired.length > 0) {
            const allMissing = [...missingRequired, ...missingOptional]
            addCheck(
              'remote.labels',
              'FAIL',
              `Missing required TaskDock labels on ${resolvedRepo}: ${allMissing.join(', ')}`,
              `Run "taskdock init --github --repo ${resolvedRepo}" to sync canonical labels.`,
            )
          } else if (missingOptional.length > 0) {
            addCheck(
              'remote.labels',
              'WARN',
              `Core status labels present on ${resolvedRepo}, missing recommended label(s): ${missingOptional.join(', ')}`,
              `Run "taskdock init --github --repo ${resolvedRepo}" to sync all labels.`,
            )
          } else {
            addCheck(
              'remote.labels',
              'PASS',
              `All ${canonical.length} canonical TaskDock labels exist on ${resolvedRepo}`,
            )
          }
        } catch (err) {
          addCheck(
            'remote.labels',
            'WARN',
            `Could not parse labels response for ${resolvedRepo}: ${err instanceof Error ? err.message : String(err)}`,
          )
        }
      } else {
        const errText = (labelsRes.stderr || labelsRes.error?.message || `exit ${labelsRes.status}`).trim()
        addCheck('remote.labels', 'WARN', `Could not inspect labels on ${resolvedRepo}: ${errText}`)
      }

      // 8b. Check GitHub Pages build_type=workflow (skipped in headless mode)
      if (repoMode === 'headless') {
        addCheck(
          'remote.pages',
          'PASS',
          'Skipped GitHub Pages build_type=workflow check (mode: headless — existing site hosting preserved)',
        )
      } else {
        const pagesRes = spawnSync('gh', ['api', `repos/${resolvedRepo}/pages`], {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
        })
        if (!pagesRes.error && pagesRes.status === 0) {
          try {
            const pagesData = JSON.parse(pagesRes.stdout || '{}')
            if (pagesData.build_type === 'workflow') {
              addCheck(
                'remote.pages',
                'PASS',
                `GitHub Pages enabled with build_type=workflow (${pagesData.html_url || resolvedRepo})`,
              )
            } else {
              addCheck(
                'remote.pages',
                'FAIL',
                `GitHub Pages build_type is "${pagesData.build_type || 'unknown'}", expected "workflow"`,
                `Run "taskdock init --github --repo ${resolvedRepo}" or switch Settings -> Pages -> Source to "GitHub Actions".`,
              )
            }
          } catch (err) {
            addCheck(
              'remote.pages',
              'WARN',
              `Could not parse GitHub Pages API response: ${err instanceof Error ? err.message : String(err)}`,
            )
          }
        } else {
          const errText = (pagesRes.stderr || pagesRes.stdout || pagesRes.error?.message || '').trim()
          if (/\b404\b|Not Found/i.test(errText)) {
            addCheck(
              'remote.pages',
              'FAIL',
              `GitHub Pages is not enabled on ${resolvedRepo}`,
              `Run "taskdock init --github --repo ${resolvedRepo}" or enable GitHub Pages (GitHub Actions) in Settings -> Pages.`,
            )
          } else {
            addCheck(
              'remote.pages',
              'WARN',
              `Could not verify GitHub Pages status on ${resolvedRepo}: ${errText.split(/\r?\n/)[0]}`,
            )
          }
        }
      }
    } else if (ghReady && !resolvedRepo) {
      addCheck(
        'remote.repo',
        'WARN',
        'Could not determine repository slug for remote GitHub checks',
        'Pass --repo <owner/repo> or configure project.repos in taskdock.yml.',
      )
    }

    // 8c. Probe live community-data.json schema v1 health
    const snapshotWfOutput = repoMode === 'headless' ? detectSnapshotWorkflowOutput(targetDir, scannedWorkflows) : ''
    let snapshotUrl = ''
    if (sourceIsUrl) {
      snapshotUrl = opts.source
    } else if (cfg?.snapshot?.publicUrl) {
      snapshotUrl = cfg.snapshot.publicUrl
    } else if (repoMode === 'headless') {
      if (resolvedRepo && (snapshotWfOutput === 'branch' || snapshotWfOutput === 'both')) {
        snapshotUrl = buildRawBranchDataUrl(
          resolvedRepo,
          cfg?.snapshot?.branch || 'taskdock-data',
          cfg?.snapshot?.outputPath || 'community-data.json',
        )
      }
    } else if (resolvedRepo) {
      snapshotUrl = buildPagesDataUrl(resolvedRepo, cfg?.basePath || '')
    }

    if (snapshotUrl) {
      const validateFetchedSnapshot = (rawText, viaNote = '') => {
        let parsed
        try {
          parsed = JSON.parse(rawText)
        } catch (err) {
          addCheck(
            'remote.snapshot',
            'FAIL',
            `Invalid JSON at ${snapshotUrl}: ${err instanceof Error ? err.message : String(err)}`,
          )
          return
        }
        const err = validateSnapshotObject(parsed)
        if (err) {
          addCheck('remote.snapshot', 'FAIL', `Invalid community-data.json at ${snapshotUrl}: ${err}`)
        } else {
          addCheck(
            'remote.snapshot',
            'PASS',
            `Live community-data.json schema v1 healthy (${parsed.tasks.length} tasks) at ${snapshotUrl}${viaNote}`,
          )
        }
      }

      try {
        const res = await fetch(snapshotUrl, {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(8000),
        })
        if (!res.ok) {
          addCheck(
            'remote.snapshot',
            'WARN',
            `Live community-data.json unreachable (HTTP ${res.status}) at ${snapshotUrl}`,
            repoMode === 'headless'
              ? 'Run the "TaskDock Headless Snapshot" workflow or configure snapshot.publicUrl in taskdock.yml.'
              : 'Trigger the "TaskDock Portal" workflow after enabling GitHub Pages.',
          )
        } else {
          validateFetchedSnapshot(await res.text())
        }
      } catch (err) {
        // Fallback to `gh api` for raw.githubusercontent.com (fixes Windows system proxy where Node fetch fails)
        const rawInfo =
          parseRawGitHubUrl(snapshotUrl) ||
          (repoMode === 'headless' && resolvedRepo && (snapshotWfOutput === 'branch' || snapshotWfOutput === 'both')
            ? {
                repo: resolvedRepo,
                ref: cfg?.snapshot?.branch || 'taskdock-data',
                filePath: (cfg?.snapshot?.outputPath || 'community-data.json').replace(/^\/+/, ''),
              }
            : null)
        const ghFallback = rawInfo && ghReady ? fetchRawSnapshotViaGh(rawInfo) : null
        if (ghFallback && ghFallback.ok) {
          validateFetchedSnapshot(ghFallback.text, ' (via gh api fallback)')
        } else if (ghFallback && ghFallback.status === 404) {
          addCheck(
            'remote.snapshot',
            'WARN',
            `Live community-data.json unreachable (HTTP 404 via gh api) at ${snapshotUrl}`,
            repoMode === 'headless'
              ? 'Run the "TaskDock Headless Snapshot" workflow or configure snapshot.publicUrl in taskdock.yml.'
              : 'Trigger the "TaskDock Portal" workflow after enabling GitHub Pages.',
          )
        } else {
          addCheck(
            'remote.snapshot',
            'WARN',
            `Could not fetch live community-data.json at ${snapshotUrl}: ${err instanceof Error ? err.message : String(err)}`,
            'Check network/proxy settings (e.g. HTTPS_PROXY), ensure gh is authenticated, or run with --skip-remote.',
          )
        }
      }
    } else if (repoMode === 'headless') {
      addCheck(
        'remote.snapshot',
        'PASS',
        'Headless artifact-only snapshot mode (no public HTTP endpoint configured; pass --source <url|file> or set snapshot.publicUrl to probe)',
      )
    }
  }

  const summary = {
    pass: checks.filter((c) => c.status === 'PASS').length,
    warn: checks.filter((c) => c.status === 'WARN').length,
    fail: checks.filter((c) => c.status === 'FAIL').length,
  }
  const ok = summary.fail === 0

  if (opts.json) {
    console.log(
      JSON.stringify(
        {
          ok,
          mode: repoMode,
          targetDir,
          repo: resolvedRepo || null,
          skipRemote: opts.skipRemote,
          summary,
          checks,
        },
        null,
        2,
      ),
    )
  } else {
    console.log(
      `TaskDock Doctor (${targetDir}${opts.skipRemote ? ', remote checks skipped' : ''})\n`,
    )
    for (const check of checks) {
      console.log(`[${check.status}] ${check.id}: ${check.message}`)
      if (check.hint) {
        console.log(`       hint: ${check.hint}`)
      }
    }
    console.log(
      `\nSummary: ${summary.pass} passed, ${summary.warn} warning(s), ${summary.fail} failed.`,
    )
  }

  if (!ok) {
    process.exitCode = 1
  }
}

function buildIssueTemplateContent(existingCfg, fallbackVerifyCmd = '') {
  const primaryAvailLabel = existingCfg?.labels?.available?.[0] || 'status: available'
  const trackOptions = []
  const seenTrackOpts = new Set()
  if (Array.isArray(existingCfg?.tracks) && existingCfg.tracks.length > 0) {
    for (const tr of existingCfg.tracks) {
      const opt = (Array.isArray(tr.labels) && tr.labels[0]) || tr.key || ''
      const cleanOpt = String(opt).trim()
      if (cleanOpt && !seenTrackOpts.has(cleanOpt.toLowerCase())) {
        seenTrackOpts.add(cleanOpt.toLowerCase())
        trackOptions.push(cleanOpt)
      }
    }
  }
  if (trackOptions.length === 0) {
    trackOptions.push('track: core')
  }
  const trackOptionsYaml = trackOptions
    .map((opt) => `        - ${JSON.stringify(opt)}`)
    .join('\n')
  const issueTemplatePath = existingCfg?.issueTemplate || '.github/ISSUE_TEMPLATE/taskdock-task.yml'
  const verifyCmd = (existingCfg?.defaultVerifyCmd || fallbackVerifyCmd || '# test command').trim()
  const verifyLines = verifyCmd
    .split(/\r?\n/)
    .map((ln) => `        ${ln}`)
    .join('\n')

  const issueTemplate = `name: "[Task] Community Task"
description: "Create a structured AI-friendly community task tracked by TaskDock"
title: "[Task] "
labels: [${JSON.stringify(primaryAvailLabel)}]
body:
  - type: dropdown
    id: track
    attributes:
      label: "Track / 所属赛道"
      description: "Synced from tracks in taskdock.yml"
      options:
${trackOptionsYaml}
    validations:
      required: false
  - type: textarea
    id: goal
    attributes:
      label: Goal
      description: "Clear objective and expected outcome"
      placeholder: "Describe what should be implemented or fixed."
    validations:
      required: true
  - type: textarea
    id: entries
    attributes:
      label: Entry Files
      description: "Key files or directories contributors and AI agents should read/edit first"
      value: |
        - path/to/file
    validations:
      required: true
  - type: textarea
    id: checklist
    attributes:
      label: Checklist
      description: "Concrete acceptance criteria"
      value: |
        - [ ] Implement the change
        - [ ] Add or update tests
    validations:
      required: true
  - type: textarea
    id: verify
    attributes:
      label: Verify Command
      description: "Local verification command (synced from agent.defaultVerifyCmd in taskdock.yml)"
      value: |
        \`\`\`sh
${verifyLines}
        \`\`\`
    validations:
      required: true
`
  return { issueTemplatePath, issueTemplate }
}

function buildFiles(cfg) {
  const repoShort = cfg.repo.split('/')[1] || 'project'
  const basePath = `/${repoShort}/`
  const ref = cfg.ref
  const isHeadless = Boolean(cfg.headless)
  const isMinimal = Boolean(cfg.minimal)
  const snapshotOutput = cfg.snapshotOutput || 'artifact'
  const defaultBranch = cfg.defaultBranch || 'main'
  const detectedDesc = (cfg.description || '').trim()
  const defaultVerifyCmd = (cfg.defaultVerifyCmd || '').trim()
  const taglineZh = detectedDesc || `${cfg.name} 开源社区任务与协作工作台`
  const taglineEn = detectedDesc || `${cfg.name} open-source community tasks & collaboration`
  const claimCmds =
    cfg.locale === 'zh-CN' ? ['/认领', '/claim', '/领'] : ['/claim', '/认领', '/领']
  const unclaimCmds =
    cfg.locale === 'zh-CN'
      ? ['/取消认领', '/unclaim', '/释放', '/放弃']
      : ['/unclaim', '/取消认领', '/释放', '/放弃']
  const claimCmdsYaml = claimCmds.map((c) => `    - ${c}`).join('\n')
  const unclaimCmdsYaml = unclaimCmds.map((c) => `    - ${c}`).join('\n')
  const snapshotPublicUrl =
    isHeadless && (snapshotOutput === 'branch' || snapshotOutput === 'both')
      ? buildRawBranchDataUrl(cfg.repo, 'taskdock-data', 'data/community-data.json')
      : ''

  const bugTriageYaml = cfg.withBugTriage
    ? `  bugTriage:
    enabled: true
    triggerLabels:
      - "bug"
    triageCommands:
      - /triage
      - /转任务
    targetLabel: "status: available"
    includeInPortal: true
`
    : ''

  const prGuardYaml = cfg.withPrGuard
    ? `  prGuard:
    enabled: true
    mode: warn
    autoClose: false
    exemptMaintainers: true
`
    : ''

  const taskLintYaml = cfg.withTaskLint
    ? `  taskLint:
    enabled: true
    mode: warn
    checkEntryPaths: true
    allowNewMarker: "(new)"
`
    : ''

  const modeAndSnapshotYaml = isHeadless
    ? `mode: headless

snapshot:
  outputPath: data/community-data.json
  branch: taskdock-data
  publicUrl: ${JSON.stringify(snapshotPublicUrl)}

`
    : ''

  const portalStyleYaml = isHeadless
    ? ''
    : `  accentColor: "${cfg.accent}"
  basePath: ${basePath}
`

  const taskdockYml = `schema: 1

${modeAndSnapshotYaml}project:
  name: ${JSON.stringify(cfg.name)}
  tagline:
    zh-CN: ${JSON.stringify(taglineZh)}
    en: ${JSON.stringify(taglineEn)}
  locale: ${cfg.locale}
${portalStyleYaml}  repos:
    - ${cfg.repo}
  links:
    docs: https://github.com/${cfg.repo}#readme
    discussions: https://github.com/${cfg.repo}/discussions
    releases: https://github.com/${cfg.repo}/releases

governance:
  claimCommands:
${claimCmdsYaml}
  unclaimCommands:
${unclaimCmdsYaml}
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
${bugTriageYaml}${prGuardYaml}${taskLintYaml}
agent:
  guideFiles:
    - AGENTS.md
  prTemplate: .github/pull_request_template.md
  defaultVerifyCmd: ${JSON.stringify(defaultVerifyCmd)}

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
    uses: hitszosa/taskdock/.github/workflows/reusable-claim.yml@${ref}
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
    uses: hitszosa/taskdock/.github/workflows/reusable-stale-claims.yml@${ref}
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
  pull-requests: read

jobs:
  reconcile:
    uses: hitszosa/taskdock/.github/workflows/reusable-reconcile.yml@${ref}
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
    uses: hitszosa/taskdock/.github/workflows/reusable-pr-hygiene.yml@${ref}
    with:
      taskdock_ref: ${ref}
    secrets: inherit
`

  const wfPortal = `name: TaskDock Portal

on:
  push:
    branches: [ ${defaultBranch} ]
  pull_request:
    branches: [ ${defaultBranch} ]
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
    uses: hitszosa/taskdock/.github/workflows/reusable-portal-publish.yml@${ref}
    with:
      taskdock_ref: ${ref}
      deploy: \${{ github.event_name != 'pull_request' }}
    secrets: inherit
`

  const wfBugTriage = `name: TaskDock Bug Triage

on:
  issues:
    types: [ opened, labeled ]
  issue_comment:
    types: [ created ]

permissions:
  contents: read
  issues: write

jobs:
  bug-triage:
    uses: hitszosa/taskdock/.github/workflows/reusable-bug-triage.yml@${ref}
    with:
      config_path: taskdock.yml
`

  const existingCfg = cfg.existingCfg || null
  const { issueTemplatePath, issueTemplate } = buildIssueTemplateContent(existingCfg, defaultVerifyCmd)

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
1. Comment \`${claimCmds[0]}\` (or \`${claimCmds[1]}\`) on an available issue.
2. Keep changes strictly scoped to the issue Goal and Entry Files.
3. Run the Verify Command locally${defaultVerifyCmd ? ` (\`${defaultVerifyCmd}\`)` : ''} and paste the output in your PR (\`Closes #<number>\`).
4. Never commit \`.env\`, private keys, tokens, or personal files.
`

  const snapshotContentsPerm = snapshotOutput === 'artifact' ? 'read' : 'write'
  const wfSnapshot = `name: TaskDock Headless Snapshot

on:
  push:
    branches: [ ${defaultBranch} ]
    paths:
      - 'taskdock.yml'
      - '.github/workflows/taskdock-snapshot.yml'
  issues:
    types: [ opened, edited, closed, reopened, labeled, unlabeled, assigned, unassigned ]
  schedule:
    - cron: '0 */6 * * *'
  workflow_dispatch:

permissions:
  contents: ${snapshotContentsPerm}
  issues: read
  pull-requests: read

concurrency:
  group: taskdock-snapshot-\${{ github.repository }}
  cancel-in-progress: ${snapshotOutput === 'artifact' ? 'true' : 'false'}

jobs:
  snapshot:
    uses: hitszosa/taskdock/.github/workflows/reusable-snapshot.yml@${ref}
    with:
      taskdock_ref: ${ref}
      output: ${snapshotOutput}
      output_path: data/community-data.json
      branch: taskdock-data
    secrets: inherit
`

  const wfPrGuard = `name: TaskDock PR Guard

on:
  pull_request_target:
    types: [ opened, edited, synchronize, reopened, ready_for_review, labeled, unlabeled ]

permissions:
  contents: read
  pull-requests: write
  issues: write

jobs:
  guard:
    uses: hitszosa/taskdock/.github/workflows/reusable-pr-guard.yml@${ref}
    with:
      config_path: taskdock.yml
      taskdock_ref: ${ref}
    secrets: inherit
`

  const wfTaskLint = `name: TaskDock Task Lint

on:
  issues:
    types: [ opened, edited, labeled, reopened ]

permissions:
  contents: read
  issues: write

jobs:
  lint:
    uses: hitszosa/taskdock/.github/workflows/reusable-task-lint.yml@${ref}
    with:
      config_path: taskdock.yml
      taskdock_ref: ${ref}
    secrets: inherit
`

  const files = [
    ['taskdock.yml', taskdockYml],
    ['.github/workflows/taskdock-claim.yml', wfClaim],
  ]
  if (!isMinimal) {
    files.push(
      ['.github/workflows/taskdock-stale.yml', wfStale],
      ['.github/workflows/taskdock-reconcile.yml', wfReconcile],
      ['.github/workflows/taskdock-pr-hygiene.yml', wfHygiene],
    )
  }
  files.push(
    isHeadless
      ? ['.github/workflows/taskdock-snapshot.yml', wfSnapshot]
      : ['.github/workflows/taskdock-portal.yml', wfPortal],
  )
  if (cfg.withBugTriage) {
    files.push(['.github/workflows/taskdock-bug-triage.yml', wfBugTriage])
  }
  if (cfg.withPrGuard) {
    files.push(['.github/workflows/taskdock-pr-guard.yml', wfPrGuard])
  }
  if (cfg.withTaskLint) {
    files.push(['.github/workflows/taskdock-task-lint.yml', wfTaskLint])
  }
  files.push(
    [issueTemplatePath, issueTemplate],
    ['.github/pull_request_template.md', prTemplate],
    ['AGENTS.md', agentsMd],
  )
  return { files, issueTemplatePath }
}

async function runSync(opts) {
  const targetDir = path.resolve(opts.dir)
  const existingCfg = fs.existsSync(targetDir) ? readTaskdockConfig(targetDir) : null
  if (!existingCfg) {
    throw new Error(`taskdock.yml not found in ${targetDir}. Run "taskdock init" first.`)
  }

  const repo = opts.repo || existingCfg.primaryRepo || detectGitHubRepo(targetDir)
  if (opts.github && (!repo || !/^[^/\s]+\/[^/\s]+$/.test(repo))) {
    throw new Error(`Could not determine valid GitHub repo "${repo}". Pass --repo <owner/repo> or set project.repos in taskdock.yml.`)
  }
  const locale = existingCfg.locale || 'zh-CN'
  const { issueTemplatePath, issueTemplate } = buildIssueTemplateContent(existingCfg)
  const absPath = path.join(targetDir, issueTemplatePath)
  const exists = fs.existsSync(absPath)

  if (opts.dryRun) {
    console.log(`[dry-run] would ${exists ? 'update' : 'write'} ${issueTemplatePath}`)
  } else {
    fs.mkdirSync(path.dirname(absPath), { recursive: true })
    fs.writeFileSync(absPath, issueTemplate, 'utf8')
    console.log(exists ? `[sync]  ${issueTemplatePath}` : `[write] ${issueTemplatePath}`)
  }

  if (opts.github) {
    runGitHubBootstrap({
      repo,
      targetDir,
      locale,
      seedStarter: false,
      dryRun: opts.dryRun,
      headless: existingCfg.mode === 'headless',
      skipPages: true,
    })
  }

  if (opts.dryRun) {
    console.log(`\n[dry-run] Sync preview complete for ${targetDir}. No local files were written.`)
  } else {
    console.log(`\nTaskDock sync complete (${existingCfg.mode} mode) in ${targetDir}`)
  }
}

async function runInit(opts) {
  const targetDir = path.resolve(opts.dir)
  const existingCfg = fs.existsSync(targetDir) ? readTaskdockConfig(targetDir) : null
  const detected = detectProjectDefaults(targetDir)

  // Preserve existing mode: headless unless explicitly initializing a fresh full repo
  const effectiveHeadless = Boolean(opts.headless || existingCfg?.mode === 'headless')
  let snapshotOutput = (opts.snapshotOutput || 'artifact').toLowerCase()
  if (effectiveHeadless && !opts.snapshotOutputExplicit && existingCfg) {
    const inferredOutput =
      detectSnapshotWorkflowOutput(targetDir) || (existingCfg.snapshot?.publicUrl ? 'branch' : 'artifact')
    snapshotOutput = inferredOutput
  }

  let repo = opts.repo || existingCfg?.primaryRepo || (fs.existsSync(targetDir) ? detectGitHubRepo(targetDir) : '')
  let name = opts.name || existingCfg?.name || ''
  let locale = opts.locale || existingCfg?.locale || 'zh-CN'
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
      if (!effectiveHeadless) {
        const aAns = await rl.question(`Accent hex color [${accent}]: `)
        accent = aAns.trim() || accent
      }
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
  if (!effectiveHeadless && !/^#[0-9a-fA-F]{6}$/.test(accent)) {
    throw new Error(`Invalid --accent "${accent}", expected #RRGGBB`)
  }
  if (!VALID_SNAPSHOT_OUTPUTS.has(snapshotOutput)) {
    throw new Error(`Invalid --snapshot-output "${snapshotOutput}", expected artifact, branch, or both`)
  }

  const { files, issueTemplatePath } = buildFiles({
    repo,
    name,
    locale,
    accent,
    ref: opts.ref,
    headless: effectiveHeadless,
    minimal: opts.minimal,
    snapshotOutput,
    defaultBranch: detected.defaultBranch,
    description: detected.description,
    defaultVerifyCmd: detected.verifyCmd,
    withBugTriage: opts.withBugTriage,
    withPrGuard: opts.withPrGuard,
    withTaskLint: opts.withTaskLint,
    existingCfg,
  })

  if (!opts.dryRun) {
    fs.mkdirSync(targetDir, { recursive: true })
  }

  for (const [relPath, content] of files) {
    const absPath = path.join(targetDir, relPath)
    const exists = fs.existsSync(absPath)
    const isSyncableTemplate = relPath === issueTemplatePath
    const shouldOverwrite = Boolean(opts.force || (opts.syncTemplates && isSyncableTemplate))

    if (opts.dryRun) {
      if (exists && !shouldOverwrite) {
        console.log(`[dry-run] would skip ${relPath} (already exists)`)
      } else if (exists) {
        console.log(`[dry-run] would update ${relPath}`)
      } else {
        console.log(`[dry-run] would write ${relPath}`)
      }
      continue
    }

    if (exists && !shouldOverwrite) {
      console.log(`[skip]  ${relPath} (already exists; pass --force to overwrite)`)
      if (isSyncableTemplate && existingCfg?.tracks?.length > 0) {
        try {
          const currentText = fs.readFileSync(absPath, 'utf8')
          if (currentText.replace(/\r\n/g, '\n').trim() !== content.replace(/\r\n/g, '\n').trim()) {
            console.log(
              `[hint]  ${relPath} differs from taskdock.yml; run "taskdock sync" (or "taskdock init --sync-templates") to refresh it.`,
            )
          }
        } catch {
          // ignore read error
        }
      }
      continue
    }
    fs.mkdirSync(path.dirname(absPath), { recursive: true })
    fs.writeFileSync(absPath, content, 'utf8')
    console.log(exists && opts.syncTemplates && !opts.force ? `[sync]  ${relPath}` : `[write] ${relPath}`)
  }

  let githubResult = null
  if (opts.github || opts.seedStarter) {
    githubResult = runGitHubBootstrap({
      repo,
      targetDir,
      locale,
      seedStarter: opts.seedStarter,
      dryRun: opts.dryRun,
      headless: effectiveHeadless,
    })
  }

  if (opts.dryRun) {
    console.log(`\n[dry-run] Preview complete for ${targetDir}. No local files were written.`)
    return
  }

  console.log(
    `\nTaskDock initialized (${effectiveHeadless ? 'headless' : 'full'}${opts.minimal ? ', minimal' : ''} mode) in ${targetDir}`,
  )
  console.log('Next steps:')
  console.log('  1. Commit taskdock.yml, .github/*, and AGENTS.md to your default branch.')
  if (effectiveHeadless) {
    console.log(
      '  2. Pushing taskdock.yml automatically runs "TaskDock Headless Snapshot" (or trigger it manually in Actions).',
    )
    console.log('  3. Run "taskdock doctor" to verify your headless governance & snapshot contract.')
    if (snapshotOutput === 'branch' || snapshotOutput === 'both') {
      const rawUrl = buildRawBranchDataUrl(repo, 'taskdock-data', 'data/community-data.json')
      console.log('\nEmbed <taskdock-board> into any HTML / VitePress / Docusaurus / Astro page:')
      console.log('  <script type="module" src="https://hitszosa.github.io/taskdock/embed/taskdock-board.js"></script>')
      console.log(`  <taskdock-board src="${rawUrl}" locale="auto" theme="auto"></taskdock-board>`)
    }
  } else if (githubResult?.applied) {
    console.log('  2. Push to trigger the "TaskDock Portal" workflow and publish your task board.')
    console.log('  3. Run "taskdock doctor" to verify end-to-end deployment health.')
  } else {
    console.log('  2. Run "taskdock init --github" (or enable GitHub Pages -> Source: GitHub Actions in Repo Settings).')
    console.log('  3. Run the "TaskDock Portal" workflow and verify with "taskdock doctor".')
  }
}

async function main() {
  const opts = parseArgs(process.argv)
  if (opts.version) {
    console.log(CLI_VERSION)
    return
  }
  if (opts.help || !opts.command) {
    printHelp()
    return
  }

  if (opts.command === 'init') {
    await runInit(opts)
  } else if (opts.command === 'sync') {
    await runSync(opts)
  } else if (opts.command === 'doctor') {
    await runDoctor(opts)
  } else if (opts.command === 'list') {
    await runList(opts)
  } else if (opts.command === 'prompt') {
    await runPrompt(opts)
  } else if (opts.command === 'claim') {
    await runClaim(opts)
  } else if (opts.command === 'seed') {
    await runSeed(opts)
  } else {
    throw new Error(`Unknown command "${opts.command}". Run "taskdock --help" for usage.`)
  }
}

main().catch((err) => {
  console.error(`Error: ${err instanceof Error ? err.message : String(err)}`)
  process.exit(1)
})
