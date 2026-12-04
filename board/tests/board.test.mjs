import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import zlib from 'node:zlib'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const boardDir = path.resolve(__dirname, '..')
const rootDir = path.resolve(boardDir, '..')

// Ensure bundle is freshly built before running tests
execFileSync(process.execPath, [path.join(boardDir, 'build.mjs')], {
  cwd: boardDir,
  stdio: 'pipe',
})

// Minimal zero-dependency DOM / Shadow DOM harness for exercising the built Web Component in Node
function createMiniDom() {
  class MiniNode {
    constructor(nodeType, tagName = '') {
      this.nodeType = nodeType
      this.tagName = tagName.toUpperCase()
      this.childNodes = []
      this.parentNode = null
      this._textContent = ''
    }
    get firstChild() {
      return this.childNodes[0] || null
    }
    appendChild(child) {
      child.parentNode = this
      this.childNodes.push(child)
      return child
    }
    removeChild(child) {
      const idx = this.childNodes.indexOf(child)
      if (idx !== -1) this.childNodes.splice(idx, 1)
      child.parentNode = null
      return child
    }
    get textContent() {
      if (this.nodeType === 3) return this._textContent
      return this.childNodes.map((c) => c.textContent).join('')
    }
    set textContent(val) {
      this._textContent = String(val ?? '')
      this.childNodes = []
    }
  }

  class MiniElement extends MiniNode {
    constructor(tagName = 'div') {
      super(1, tagName)
      this.attributes = new Map()
      this.listeners = new Map()
      this.className = ''
      this.value = ''
      this.isConnected = false
      this.shadowRoot = null
      this.style = {
        _props: new Map(),
        setProperty(k, v) {
          this._props.set(k, String(v))
        },
        getPropertyValue(k) {
          return this._props.get(k) || ''
        },
        removeProperty(k) {
          this._props.delete(k)
        },
      }
      this.classList = {
        _set: new Set(),
        add(c) {
          this._set.add(c)
        },
        remove(c) {
          this._set.delete(c)
        },
        contains(c) {
          return this._set.has(c)
        },
      }
    }
    attachShadow() {
      this.shadowRoot = new MiniElement('#shadow-root')
      this.shadowRoot.activeElement = null
      return this.shadowRoot
    }
    setAttribute(name, value) {
      const prev = this.attributes.has(name) ? this.attributes.get(name) : null
      this.attributes.set(name, String(value))
      if (typeof this.attributeChangedCallback === 'function') {
        this.attributeChangedCallback(name, prev, String(value))
      }
    }
    getAttribute(name) {
      return this.attributes.has(name) ? this.attributes.get(name) : null
    }
    hasAttribute(name) {
      return this.attributes.has(name)
    }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, [])
      this.listeners.get(type).push(fn)
    }
    removeEventListener(type, fn) {
      const list = this.listeners.get(type)
      if (!list) return
      const idx = list.indexOf(fn)
      if (idx !== -1) list.splice(idx, 1)
    }
    dispatchEvent(ev) {
      const list = this.listeners.get(ev.type) || []
      for (const fn of list) fn(ev)
      return true
    }
    focus() {}
    setSelectionRange() {}
    findAll(pred, out = []) {
      if (pred(this)) out.push(this)
      for (const child of this.childNodes) {
        if (child instanceof MiniElement) child.findAll(pred, out)
      }
      return out
    }
  }

  class MiniInputElement extends MiniElement {
    constructor() {
      super('input')
    }
  }

  const registry = new Map()
  const docEl = new MiniElement('html')
  const doc = {
    documentElement: docEl,
    createElement(tag) {
      if (tag.toLowerCase() === 'input') return new MiniInputElement()
      return new MiniElement(tag)
    },
    createTextNode(text) {
      const n = new MiniNode(3)
      n._textContent = String(text)
      return n
    },
    addEventListener() {},
    removeEventListener() {},
  }

  globalThis.HTMLElement = MiniElement
  globalThis.HTMLInputElement = MiniInputElement
  globalThis.document = doc
  globalThis.customElements = {
    define(name, ctor) {
      registry.set(name, ctor)
    },
    get(name) {
      return registry.get(name)
    },
  }
  if (typeof globalThis.CustomEvent === 'undefined') {
    globalThis.CustomEvent = class CustomEvent {
      constructor(type, init = {}) {
        this.type = type
        this.detail = init.detail
        this.bubbles = Boolean(init.bubbles)
        this.composed = Boolean(init.composed)
      }
    }
  }
  return { registry, docEl }
}

const dom = createMiniDom()
const distEsmPath = path.join(boardDir, 'dist', 'taskdock-board.js')
const mod = await import(pathToFileURL(distEsmPath).href)

function sampleSnapshot() {
  return {
    schema: 1,
    generatedAt: '2026-12-04T05:00:00Z',
    project: {
      name: 'TaskDock',
      locale: 'zh-CN',
      accentColor: '#2563EB',
      repos: ['kajimi16/taskdock'],
    },
    governance: {
      claimCommands: ['/claim', '/认领'],
    },
    agent: {
      guideFiles: ['AGENTS.md', 'CONTRIBUTING.md'],
      prTemplate: '.github/pull_request_template.md',
      defaultVerifyCmd: 'python3 -B -m unittest discover -s engine/tests -v',
    },
    tracks: [
      { key: 'cli', label: { 'zh-CN': '脚手架', en: 'CLI' }, total: 1, available: 1, claimed: 0, done: 0 },
      { key: 'engine', label: { 'zh-CN': '引擎', en: 'Engine' }, total: 1, available: 0, claimed: 1, done: 0 },
    ],
    tasks: [
      {
        number: 2,
        repo: 'kajimi16/taskdock',
        repoShort: 'taskdock',
        kind: 'task',
        title: 'Standalone CLI for listing, claiming and generating AI task packs',
        url: 'https://github.com/kajimi16/taskdock/issues/2',
        commentUrl: 'https://github.com/kajimi16/taskdock/issues/2#new_comment_field',
        state: 'open',
        status: 'available',
        track: 'cli',
        difficulty: 'good-first',
        milestone: 'v0.3',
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
        number: 9,
        repo: 'kajimi16/taskdock',
        repoShort: 'taskdock',
        kind: 'task',
        title: 'XSS test <img src=x onerror=alert(1)>',
        url: 'javascript:alert(1)',
        commentUrl: 'data:text/html,<script>alert(1)</script>',
        state: 'open',
        status: 'claimed',
        track: 'engine',
        difficulty: 'advanced',
        milestone: 'v0.3',
        summary: '<script>evil()</script>',
        goal: 'Safe rendering <svg onload=alert(1)>',
        entries: ['engine/pr_guard.py'],
        checklist: ['Never use innerHTML'],
        verifyCmd: '',
        labels: ['status: claimed'],
        assignees: [{ login: 'mallory', avatarUrl: 'javascript:void(0)', url: 'javascript:void(0)' }],
        comments: 1,
        createdAt: '2026-12-03T11:00:00Z',
        updatedAt: '2026-12-04T01:00:00Z',
      },
    ],
  }
}

test('zero innerHTML anywhere in board/src and gzip size <= 12 KB', () => {
  const srcDir = path.join(boardDir, 'src')
  for (const name of fs.readdirSync(srcDir)) {
    const content = fs.readFileSync(path.join(srcDir, name), 'utf8')
    assert.ok(!content.includes('innerHTML'), `Found forbidden innerHTML in board/src/${name}`)
    assert.ok(!content.includes('outerHTML'), `Found forbidden outerHTML in board/src/${name}`)
    assert.ok(!content.includes('insertAdjacentHTML'), `Found forbidden insertAdjacentHTML in board/src/${name}`)
  }
  const gz = zlib.gzipSync(fs.readFileSync(distEsmPath), { level: 9 })
  assert.ok(gz.length <= 12 * 1024, `Expected gzip <= 12 KB, got ${gz.length} B`)
})

test('URL and hex color sanitization strictly reject unsafe protocols and CSS injections', () => {
  assert.equal(mod.safeHttpUrl('https://github.com/kajimi16/taskdock/issues/1'), 'https://github.com/kajimi16/taskdock/issues/1')
  assert.equal(mod.safeHttpUrl('http://127.0.0.1:8080/data.json'), 'http://127.0.0.1:8080/data.json')
  assert.equal(mod.safeHttpUrl('javascript:alert(1)'), '')
  assert.equal(mod.safeHttpUrl('JAVASCRIPT:void(0)'), '')
  assert.equal(mod.safeHttpUrl('data:text/html,<script>alert(1)</script>'), '')
  assert.equal(mod.safeHttpUrl('vbscript:msgbox(1)'), '')
  assert.equal(mod.safeHttpUrl('/relative/path'), '')

  assert.equal(mod.safeHexColor('#059669'), '#059669')
  assert.equal(mod.safeHexColor('#fff; } body { display: none'), '#2563EB')
  assert.equal(mod.safeHexColor('expression(alert(1))'), '#2563EB')
})

test('buildAgentPrompt matches CLI prompt output character-for-character (zh-CN & en, single & multi-line verifyCmd)', () => {
  const snap = sampleSnapshot()
  snap.tasks[0].verifyCmd = 'node cli/test_cli.mjs\npython3 -B engine/pii_guard.py --staged'
  const task = snap.tasks[0]
  const tmpFixture = path.join(boardDir, 'dist', '_tmp_parity_fixture.json')
  fs.writeFileSync(tmpFixture, JSON.stringify(snap), 'utf8')
  try {
    for (const locale of ['zh-CN', 'en']) {
      for (const mode of ['pure', 'cli']) {
        const cliOut = execFileSync(
          process.execPath,
          [
            path.join(rootDir, 'cli', 'bin', 'taskdock.mjs'),
            'prompt',
            '2',
            '--source',
            tmpFixture,
            '--locale',
            locale,
            '--mode',
            mode,
          ],
          { encoding: 'utf8' },
        ).trimEnd()
        const boardOut = mod.buildAgentPrompt(task, snap.agent, locale, mode, '/claim')
        assert.equal(boardOut, cliOut, `Prompt mismatch for locale=${locale} mode=${mode}`)
        assert.ok(boardOut.includes('   node cli/test_cli.mjs\n   python3 -B engine/pii_guard.py --staged'))
      }
    }
  } finally {
    fs.rmSync(tmpFixture, { force: true })
  }
})

test('<taskdock-board> custom element renders safely, blocks XSS URLs, opens drawer, and emits events', () => {
  assert.equal(dom.registry.get('taskdock-board'), mod.TaskDockBoardElement)
  const el = new mod.TaskDockBoardElement()
  el.isConnected = true
  el.connectedCallback()

  const events = []
  el.addEventListener('taskdock:load', (e) => events.push(['load', e.detail.count]))
  el.addEventListener('taskdock:select', (e) => events.push(['select', e.detail.task.number]))
  el.addEventListener('taskdock:copy', (e) => events.push(['copy', e.detail.kind, e.detail.task.number]))

  const snap = sampleSnapshot()
  el.data = snap
  assert.deepEqual(events[0], ['load', 2])

  // Verify no <img> or <script> element was created from XSS payloads or javascript: avatarUrl
  const imgs = el.shadowRoot.findAll((n) => n.tagName === 'IMG')
  const scripts = el.shadowRoot.findAll((n) => n.tagName === 'SCRIPT')
  assert.equal(imgs.length, 0, 'Untrusted javascript: avatarUrl or <img onerror> must never produce an <img>')
  assert.equal(scripts.length, 0)

  // Verify XSS title is rendered strictly as escaped text content
  assert.ok(el.shadowRoot.textContent.includes('XSS test <img src=x onerror=alert(1)>'))

  // Open task #9 drawer and verify unsafe javascript:/data: links are stripped (no <a> with javascript:)
  assert.equal(el.openTask(9), true)
  const anchors = el.shadowRoot.findAll((n) => n.tagName === 'A')
  for (const a of anchors) {
    const href = a.getAttribute('href') || ''
    assert.ok(/^https?:\/\//.test(href), `Unsafe href rendered in anchor: ${href}`)
  }

  // Open task #2 drawer and verify Agent-Ready pill & valid GitHub link
  assert.equal(el.openTask(2), true)
  assert.ok(el.shadowRoot.textContent.includes('Agent 就绪'))
  assert.ok(
    el.shadowRoot
      .findAll((n) => n.tagName === 'A')
      .some((a) => a.getAttribute('href') === 'https://github.com/kajimi16/taskdock/issues/2'),
  )

  // Verify theme attribute sync & host dark class sync
  el.setAttribute('theme', 'dark')
  assert.equal(el.getAttribute('data-td-theme'), 'dark')
  el.setAttribute('theme', 'auto')
  dom.docEl.classList.add('dark')
  el.attributeChangedCallback('theme', 'light', 'auto')
  assert.equal(el.getAttribute('data-td-theme'), 'dark')
  dom.docEl.classList.remove('dark')

  // Verify status & good-first filtering via attributes
  el.setAttribute('status', 'available')
  el.setAttribute('good-first', 'true')
  const cards = el.shadowRoot.findAll((n) => n.getAttribute('part') === 'card')
  assert.equal(cards.length, 1)

  el.disconnectedCallback()
})
