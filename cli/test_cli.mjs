import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const cliBin = path.join(rootDir, 'cli', 'bin', 'taskdock.mjs')
const pyInit = path.join(rootDir, 'scripts', 'init_taskdock.py')
const configChecker = path.join(rootDir, 'engine', 'config.py')

const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'taskdock-cli-test-'))

try {
  const nodeOut = path.join(tmpBase, 'node-repo')
  execFileSync(
    process.execPath,
    [cliBin, 'init', '--repo', 'acme/demo-app', '--name', 'DemoApp', '--locale', 'en', '--dir', nodeOut, '--yes'],
    { stdio: 'pipe' },
  )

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

  // Verify idempotent skip without --force
  const skipOut = execFileSync(
    process.execPath,
    [cliBin, 'init', '--repo', 'acme/demo-app', '--dir', nodeOut, '--yes'],
    { encoding: 'utf8' },
  )
  assert.match(skipOut, /\[skip\]\s+taskdock\.yml/)

  // Verify Python fallback script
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

  console.log('cli_test: OK (node CLI + idempotent skip + python fallback + config validation)')
} finally {
  fs.rmSync(tmpBase, { recursive: true, force: true })
}
