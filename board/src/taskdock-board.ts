import { COPY, difficultyLabel, pickText, statusLabel } from './i18n.ts'
import { buildAgentPrompt } from './prompt.ts'
import { BOARD_STYLES } from './styles.ts'
import type {
  CommunitySnapshot,
  CommunityTask,
  DensityMode,
  Locale,
  PromptMode,
  TaskStatusKey,
  ThemeMode,
} from './types.ts'
import {
  filterTasks,
  formatRelativeTime,
  isAgentReadyTask,
  resolveLocale,
  safeHexColor,
  safeHttpUrl,
  validateSnapshotBasic,
} from './utils.ts'

export { buildAgentPrompt, filterTasks, isAgentReadyTask, resolveLocale, safeHexColor, safeHttpUrl }
export type { CommunitySnapshot, CommunityTask, DensityMode, Locale, PromptMode, TaskStatusKey, ThemeMode }

type Child = Node | string | number | null | undefined | false

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, unknown> | null,
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag)
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null || v === false) continue
      if (k === 'className') {
        el.className = String(v)
      } else if (k === 'part') {
        el.setAttribute('part', String(v))
      } else if (k.startsWith('on') && typeof v === 'function') {
        el.addEventListener(k.slice(2).toLowerCase(), v as EventListener)
      } else if (k === 'value' && 'value' in el) {
        ;(el as unknown as HTMLInputElement).value = String(v)
      } else if (k === 'style' && typeof v === 'object') {
        Object.assign(el.style, v)
      } else {
        el.setAttribute(k, v === true ? '' : String(v))
      }
    }
  }
  for (const child of children) {
    if (child === undefined || child === null || child === false) continue
    if (typeof child === 'string' || typeof child === 'number') {
      el.appendChild(document.createTextNode(String(child)))
    } else {
      el.appendChild(child)
    }
  }
  return el
}

const VALID_STATUS_ATTRS = new Set(['all', 'available', 'claimed', 'blocked', 'done'])

export class TaskDockBoardElement extends HTMLElement {
  static observedAttributes = [
    'src',
    'locale',
    'theme',
    'track',
    'status',
    'good-first',
    'density',
    'limit',
    'hide-header',
  ]

  private shadow: ShadowRoot
  private styleEl: HTMLStyleElement
  private mountEl: HTMLDivElement

  private snapshot: CommunitySnapshot | null = null
  private loading = false
  private errorMsg = ''
  private query = ''
  private activeTrack = 'all'
  private statusFilter: 'all' | TaskStatusKey = 'all'
  private onlyGoodFirst = false
  private density: DensityMode = 'card'
  private expandedLimit = false
  private activeTask: CommunityTask | null = null
  private promptMode: PromptMode = 'pure'
  private toastMsg = ''
  private toastTimer: ReturnType<typeof setTimeout> | null = null
  private fetchSeq = 0
  private mediaQuery: MediaQueryList | null = null
  private hostObserver: MutationObserver | null = null
  private onMediaChange = () => this.applyTheme()
  private onDocKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && this.activeTask) {
      this.activeTask = null
      this.render()
    }
  }

  constructor() {
    super()
    this.shadow = this.attachShadow({ mode: 'open' })
    this.styleEl = document.createElement('style')
    this.styleEl.textContent = BOARD_STYLES
    this.mountEl = document.createElement('div')
    this.mountEl.className = 'td-wrap'
    this.mountEl.setAttribute('part', 'container')
    this.shadow.appendChild(this.styleEl)
    this.shadow.appendChild(this.mountEl)
  }

  get data(): CommunitySnapshot | null {
    return this.snapshot
  }

  set data(value: CommunitySnapshot | null) {
    if (value === null) {
      this.snapshot = null
      this.errorMsg = ''
      this.render()
      return
    }
    try {
      this.snapshot = validateSnapshotBasic(value)
      this.errorMsg = ''
      this.loading = false
      this.applyAccentFromSnapshot()
      this.render()
      this.emit('taskdock:load', { snapshot: this.snapshot, count: this.snapshot.tasks.length })
    } catch (err) {
      this.errorMsg = err instanceof Error ? err.message : String(err)
      this.loading = false
      this.render()
      this.emit('taskdock:error', { message: this.errorMsg, src: this.getAttribute('src') || '' })
    }
  }

  connectedCallback(): void {
    this.syncAttrsToState()
    this.applyTheme()
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      this.mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
      this.mediaQuery.addEventListener?.('change', this.onMediaChange)
    }
    if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined' && document.documentElement) {
      this.hostObserver = new MutationObserver(() => this.applyTheme())
      this.hostObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['class', 'data-theme'],
      })
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('keydown', this.onDocKeyDown)
    }
    const src = this.getAttribute('src')
    if (src && !this.snapshot) {
      void this.reload()
    } else {
      this.render()
    }
  }

  disconnectedCallback(): void {
    this.mediaQuery?.removeEventListener?.('change', this.onMediaChange)
    this.hostObserver?.disconnect()
    this.hostObserver = null
    if (typeof document !== 'undefined') {
      document.removeEventListener('keydown', this.onDocKeyDown)
    }
    if (this.toastTimer) {
      clearTimeout(this.toastTimer)
      this.toastTimer = null
    }
  }

  attributeChangedCallback(name: string, oldVal: string | null, newVal: string | null): void {
    if (oldVal === newVal) return
    if (name === 'src') {
      if (this.isConnected && newVal) {
        void this.reload()
      }
      return
    }
    this.syncAttrsToState()
    if (name === 'theme') {
      this.applyTheme()
    }
    if (this.isConnected) {
      this.render()
    }
  }

  async reload(): Promise<void> {
    const src = (this.getAttribute('src') || '').trim()
    if (!src) return
    const seq = ++this.fetchSeq
    this.loading = true
    this.errorMsg = ''
    this.render()

    try {
      const res = await fetch(src, { headers: { Accept: 'application/json' } })
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText}`.trim())
      }
      const raw = await res.json()
      if (seq !== this.fetchSeq) return
      this.snapshot = validateSnapshotBasic(raw)
      this.loading = false
      this.errorMsg = ''
      this.applyAccentFromSnapshot()
      this.render()
      this.emit('taskdock:load', { snapshot: this.snapshot, count: this.snapshot.tasks.length })
    } catch (err) {
      if (seq !== this.fetchSeq) return
      this.loading = false
      this.errorMsg = err instanceof Error ? err.message : String(err)
      this.render()
      this.emit('taskdock:error', { message: this.errorMsg, src })
    }
  }

  openTask(issueNumber: number, repo?: string): boolean {
    if (!this.snapshot) return false
    const match = this.snapshot.tasks.find(
      (t) =>
        Number(t.number) === Number(issueNumber) &&
        (!repo || t.repo.toLowerCase() === repo.toLowerCase()),
    )
    if (!match) return false
    this.activeTask = match
    this.render()
    this.emit('taskdock:select', { task: match })
    return true
  }

  private syncAttrsToState(): void {
    const trackAttr = (this.getAttribute('track') || '').trim()
    if (trackAttr) this.activeTrack = trackAttr
    const statusAttr = (this.getAttribute('status') || '').trim().toLowerCase()
    if (VALID_STATUS_ATTRS.has(statusAttr)) {
      this.statusFilter = statusAttr as 'all' | TaskStatusKey
    }
    const gf = this.getAttribute('good-first')
    if (gf !== null) {
      this.onlyGoodFirst = gf !== 'false' && gf !== '0'
    }
    const dens = (this.getAttribute('density') || '').trim().toLowerCase()
    if (dens === 'compact' || dens === 'card') {
      this.density = dens
    }
  }

  private resolveTheme(): 'light' | 'dark' {
    const attr = (this.getAttribute('theme') || 'auto').trim().toLowerCase() as ThemeMode
    if (attr === 'dark' || attr === 'light') return attr
    if (typeof document !== 'undefined' && document.documentElement) {
      const root = document.documentElement
      const dataTheme = (root.getAttribute('data-theme') || '').toLowerCase()
      if (dataTheme === 'dark') return 'dark'
      if (dataTheme === 'light') return 'light'
      if (root.classList.contains('dark')) return 'dark'
    }
    if (this.mediaQuery?.matches) return 'dark'
    return 'light'
  }

  private applyTheme(): void {
    this.setAttribute('data-td-theme', this.resolveTheme())
  }

  private applyAccentFromSnapshot(): void {
    const accent = safeHexColor(this.snapshot?.project?.accentColor, '#2563EB')
    this.style.setProperty('--td-accent-fallback', accent)
  }

  private currentLocale(): Locale {
    return resolveLocale(this.getAttribute('locale'), this.snapshot?.project?.locale)
  }

  private parsedLimit(): number {
    const raw = this.getAttribute('limit')
    if (!raw) return 0
    const n = Number.parseInt(raw, 10)
    return Number.isFinite(n) && n > 0 ? n : 0
  }

  private emit(name: string, detail: Record<string, unknown>): void {
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }))
  }

  private notify(msg: string): void {
    this.toastMsg = msg
    if (this.toastTimer) clearTimeout(this.toastTimer)
    this.toastTimer = setTimeout(() => {
      this.toastMsg = ''
      this.toastTimer = null
      this.render()
    }, 2000)
    this.render()
  }

  private async copyToClipboard(
    kind: 'prompt' | 'claim' | 'verify' | 'entry',
    task: CommunityTask,
    text: string,
    toast: string,
  ): Promise<void> {
    try {
      await navigator?.clipboard?.writeText(text)
    } catch {
      // ignore restricted clipboard environments
    }
    this.emit('taskdock:copy', { kind, task, text })
    this.notify(toast)
  }

  private statusPillClass(status: TaskStatusKey): { cls: string; dot: string } {
    if (status === 'available') return { cls: 'td-pill td-pill-good', dot: 'var(--td-good-dot)' }
    if (status === 'claimed') return { cls: 'td-pill td-pill-warn', dot: 'var(--td-warn-dot)' }
    if (status === 'blocked') return { cls: 'td-pill td-pill-adv', dot: 'var(--td-adv-dot)' }
    return { cls: 'td-pill', dot: 'var(--td-fg-muted-int)' }
  }

  private diffPillClass(diff: CommunityTask['difficulty']): string {
    if (diff === 'good-first') return 'td-pill td-pill-good'
    if (diff === 'advanced') return 'td-pill td-pill-adv'
    return 'td-pill'
  }

  private render(): void {
    const locale = this.currentLocale()
    const t = COPY[locale]
    const root = this.mountEl

    // Preserve search focus across re-renders if user is typing inside shadow DOM
    const activeEl = this.shadow.activeElement
    const wasSearchFocused = activeEl instanceof HTMLInputElement && activeEl.className === 'td-search'
    const selStart = wasSearchFocused ? activeEl.selectionStart : null
    const selEnd = wasSearchFocused ? activeEl.selectionEnd : null

    while (root.firstChild) root.removeChild(root.firstChild)

    if (this.loading && !this.snapshot) {
      root.appendChild(h('div', { className: 'td-state-box' }, t.loading))
      return
    }

    if (this.errorMsg && !this.snapshot) {
      root.appendChild(
        h(
          'div',
          { className: 'td-state-box' },
          h('div', null, `${t.errorPrefix}${this.errorMsg}`),
          h(
            'div',
            { style: { marginTop: '10px' } },
            h('button', { type: 'button', className: 'td-btn td-btn-primary', onClick: () => void this.reload() }, t.retry),
          ),
        ),
      )
      return
    }

    const snap = this.snapshot
    const allTasks = snap?.tasks || []
    const tracks = snap?.tracks || []
    const trackLabels = new Map(tracks.map((tr) => [tr.key, pickText(tr.label, locale)]))
    const claimCmd = snap?.governance?.claimCommands?.[0] || '/claim'
    const repos = new Set(allTasks.map((tk) => tk.repo).filter(Boolean))
    const multiRepo = repos.size > 1

    const filtered = filterTasks(allTasks, {
      query: this.query,
      track: this.activeTrack,
      status: this.statusFilter,
      onlyGoodFirst: this.onlyGoodFirst,
    })

    const limit = this.parsedLimit()
    const visibleTasks = limit > 0 && !this.expandedLimit ? filtered.slice(0, limit) : filtered
    const hasHidden = limit > 0 && !this.expandedLimit && filtered.length > limit

    if (!this.hasAttribute('hide-header')) {
      const titleText = snap?.project?.name ? `${snap.project.name} · ${t.boardTitle}` : t.boardTitle
      root.appendChild(
        h(
          'div',
          { className: 'td-header', part: 'header' },
          h(
            'div',
            { className: 'td-title-group' },
            h('h3', { className: 'td-title' }, titleText),
            h('span', { className: 'td-count' }, `${filtered.length} / ${allTasks.length}`),
          ),
          h(
            'div',
            { className: 'td-row' },
            h(
              'button',
              {
                type: 'button',
                className: this.onlyGoodFirst ? 'td-btn td-btn-good' : 'td-btn',
                onClick: () => {
                  this.onlyGoodFirst = !this.onlyGoodFirst
                  this.render()
                },
              },
              t.goodFirst,
            ),
          ),
        ),
      )
    }

    // Toolbar: search + tracks + status tabs
    const searchInput = h('input', {
      type: 'search',
      className: 'td-search',
      placeholder: t.searchPlaceholder,
      value: this.query,
      onInput: (e: Event) => {
        this.query = (e.target as HTMLInputElement).value
        this.render()
      },
    })

    const toolbarChildren: Child[] = [h('div', { className: 'td-row' }, searchInput)]

    if (tracks.length > 0) {
      toolbarChildren.push(
        h(
          'div',
          { className: 'td-row' },
          h(
            'button',
            {
              type: 'button',
              className: this.activeTrack === 'all' ? 'td-btn td-btn-active' : 'td-btn',
              onClick: () => {
                this.activeTrack = 'all'
                this.render()
              },
            },
            t.trackAll,
          ),
          ...tracks.map((tr) =>
            h(
              'button',
              {
                type: 'button',
                className: this.activeTrack === tr.key ? 'td-btn td-btn-active' : 'td-btn',
                onClick: () => {
                  this.activeTrack = this.activeTrack === tr.key ? 'all' : tr.key
                  this.render()
                },
              },
              `${pickText(tr.label, locale)} (${tr.available}/${tr.total})`,
            ),
          ),
        ),
      )
    }

    const counts: Record<'all' | TaskStatusKey, number> = {
      all: allTasks.length,
      available: 0,
      claimed: 0,
      blocked: 0,
      done: 0,
    }
    for (const tk of allTasks) {
      if (tk.status in counts) counts[tk.status] += 1
    }
    const statusOrder: Array<'all' | TaskStatusKey> = ['all', 'available', 'claimed', 'blocked', 'done']
    toolbarChildren.push(
      h(
        'div',
        { className: 'td-tabs' },
        ...statusOrder.map((st) =>
          h(
            'button',
            {
              type: 'button',
              className: this.statusFilter === st ? 'td-tab td-tab-active' : 'td-tab',
              onClick: () => {
                this.statusFilter = st
                this.render()
              },
            },
            `${st === 'all' ? t.statusAll : statusLabel(st, locale)} (${counts[st]})`,
          ),
        ),
      ),
    )

    root.appendChild(h('div', { className: 'td-toolbar', part: 'toolbar' }, ...toolbarChildren))

    // Empty state or task list
    if (visibleTasks.length === 0) {
      const hasFilters =
        Boolean(this.query.trim()) ||
        this.activeTrack !== 'all' ||
        this.statusFilter !== 'all' ||
        this.onlyGoodFirst
      root.appendChild(
        h(
          'div',
          { className: 'td-state-box' },
          h('div', null, allTasks.length === 0 ? t.emptySnapshot : t.emptyFiltered),
          hasFilters
            ? h(
                'div',
                { style: { marginTop: '10px' } },
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'td-btn',
                    onClick: () => {
                      this.query = ''
                      this.activeTrack = 'all'
                      this.statusFilter = 'all'
                      this.onlyGoodFirst = false
                      this.render()
                    },
                  },
                  t.resetFilters,
                ),
              )
            : null,
        ),
      )
    } else if (this.density === 'compact') {
      root.appendChild(
        h(
          'div',
          { className: 'td-list' },
          ...visibleTasks.map((task) => this.renderCompactRow(task, locale, trackLabels, claimCmd, multiRepo)),
        ),
      )
    } else {
      root.appendChild(
        h(
          'div',
          { className: 'td-grid' },
          ...visibleTasks.map((task) => this.renderCard(task, locale, trackLabels, claimCmd, multiRepo)),
        ),
      )
    }

    if (hasHidden) {
      root.appendChild(
        h(
          'div',
          { style: { marginTop: '12px', textAlign: 'center' } },
          h(
            'button',
            {
              type: 'button',
              className: 'td-btn',
              onClick: () => {
                this.expandedLimit = true
                this.render()
              },
            },
            t.showAll.replace('{count}', String(filtered.length)),
          ),
        ),
      )
    }

    root.appendChild(
      h(
        'div',
        { className: 'td-footer' },
        h('span', null, snap?.generatedAt ? formatRelativeTime(snap.generatedAt, locale) : ''),
        h(
          'a',
          { href: 'https://github.com/kajimi16/taskdock', target: '_blank', rel: 'noopener noreferrer' },
          t.poweredBy,
        ),
      ),
    )

    if (this.activeTask) {
      root.appendChild(this.renderDrawer(this.activeTask, locale, trackLabels, claimCmd))
    }

    if (this.toastMsg) {
      root.appendChild(h('div', { className: 'td-toast', role: 'status' }, this.toastMsg))
    }

    if (wasSearchFocused) {
      searchInput.focus()
      if (selStart !== null && selEnd !== null) {
        searchInput.setSelectionRange(selStart, selEnd)
      }
    }
  }

  private renderCard(
    task: CommunityTask,
    locale: Locale,
    trackLabels: Map<string, string>,
    claimCmd: string,
    multiRepo: boolean,
  ): HTMLElement {
    const t = COPY[locale]
    const sp = this.statusPillClass(task.status)
    const ready = isAgentReadyTask(task)
    const idLabel = multiRepo ? `${task.repoShort} #${task.number}` : `#${task.number}`
    const relTime = formatRelativeTime(task.updatedAt, locale)

    const topBadges: Child[] = [
      h('span', { className: 'td-pill td-pill-mono' }, idLabel),
      task.kind === 'bug' ? h('span', { className: 'td-pill td-pill-adv' }, t.bugTag) : null,
      task.track ? h('span', { className: 'td-pill' }, trackLabels.get(task.track) || task.track) : null,
      task.milestone ? h('span', { className: 'td-pill td-pill-mono' }, task.milestone) : null,
      ready ? h('span', { className: 'td-pill td-pill-ready', title: t.agentReadyTip }, t.agentReadyTag) : null,
    ]

    const statusBadges = h(
      'div',
      { className: 'td-badges' },
      h('span', { className: this.diffPillClass(task.difficulty) }, difficultyLabel(task.difficulty, locale)),
      h(
        'span',
        { className: sp.cls },
        h('span', { className: 'td-dot', style: { backgroundColor: sp.dot } }),
        statusLabel(task.status, locale),
      ),
    )

    const entryChips =
      Array.isArray(task.entries) && task.entries.length > 0
        ? h(
            'div',
            { className: 'td-entries' },
            ...task.entries.slice(0, 3).map((e) => h('code', { className: 'td-entry', title: e }, e)),
            task.entries.length > 3 ? h('span', { className: 'td-pill td-pill-mono' }, `+${task.entries.length - 3}`) : null,
          )
        : null

    const metaNodes: Child[] = []
    if (Array.isArray(task.assignees) && task.assignees.length > 0) {
      const first = task.assignees[0]
      const avatarSrc = safeHttpUrl(first.avatarUrl)
      if (avatarSrc) {
        metaNodes.push(h('img', { className: 'td-avatar', src: avatarSrc, alt: first.login }))
      }
      metaNodes.push(h('span', null, `@${first.login}`))
    }
    if (relTime) metaNodes.push(h('span', null, relTime))

    return h(
      'article',
      { className: 'td-card', part: 'card' },
      h(
        'div',
        null,
        h(
          'div',
          { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
          h('div', { className: 'td-badges' }, ...topBadges),
          statusBadges,
        ),
        h(
          'button',
          {
            type: 'button',
            className: 'td-card-title',
            onClick: () => {
              this.activeTask = task
              this.render()
              this.emit('taskdock:select', { task })
            },
          },
          task.title,
        ),
        task.summary ? h('p', { className: 'td-summary' }, task.summary) : null,
        entryChips,
      ),
      h(
        'div',
        { className: 'td-card-foot' },
        h('div', { className: 'td-meta' }, ...metaNodes),
        h(
          'div',
          { className: 'td-row' },
          h(
            'button',
            {
              type: 'button',
              className: 'td-btn',
              onClick: () => {
                const prompt = buildAgentPrompt(task, this.snapshot?.agent, locale, 'pure', claimCmd)
                void this.copyToClipboard(
                  'prompt',
                  task,
                  prompt,
                  t.toastPromptCopied.replace('{num}', String(task.number)),
                )
              },
            },
            t.copyAiPack,
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'td-btn td-btn-primary',
              onClick: () => {
                this.activeTask = task
                this.render()
                this.emit('taskdock:select', { task })
              },
            },
            t.details,
          ),
        ),
      ),
    )
  }

  private renderCompactRow(
    task: CommunityTask,
    locale: Locale,
    trackLabels: Map<string, string>,
    claimCmd: string,
    multiRepo: boolean,
  ): HTMLElement {
    const t = COPY[locale]
    const sp = this.statusPillClass(task.status)
    const idLabel = multiRepo ? `${task.repoShort} #${task.number}` : `#${task.number}`

    return h(
      'article',
      { className: 'td-compact-row', part: 'card' },
      h(
        'div',
        { className: 'td-badges', style: { flex: '1 1 240px', minWidth: '0' } },
        h('span', { className: 'td-pill td-pill-mono' }, idLabel),
        h(
          'span',
          { className: sp.cls },
          h('span', { className: 'td-dot', style: { backgroundColor: sp.dot } }),
          statusLabel(task.status, locale),
        ),
        h(
          'button',
          {
            type: 'button',
            className: 'td-card-title',
            style: { margin: '0', width: 'auto', flex: '1 1 160px', fontSize: '13.5px' },
            onClick: () => {
              this.activeTask = task
              this.render()
              this.emit('taskdock:select', { task })
            },
          },
          task.title,
        ),
      ),
      h(
        'div',
        { className: 'td-row' },
        task.track ? h('span', { className: 'td-pill' }, trackLabels.get(task.track) || task.track) : null,
        task.milestone ? h('span', { className: 'td-pill td-pill-mono' }, task.milestone) : null,
        h(
          'button',
          {
            type: 'button',
            className: 'td-btn',
            onClick: () => {
              const prompt = buildAgentPrompt(task, this.snapshot?.agent, locale, 'pure', claimCmd)
              void this.copyToClipboard(
                'prompt',
                task,
                prompt,
                t.toastPromptCopied.replace('{num}', String(task.number)),
              )
            },
          },
          t.copyAiPack,
        ),
        h(
          'button',
          {
            type: 'button',
            className: 'td-btn td-btn-primary',
            onClick: () => {
              this.activeTask = task
              this.render()
              this.emit('taskdock:select', { task })
            },
          },
          t.details,
        ),
      ),
    )
  }

  private renderDrawer(
    task: CommunityTask,
    locale: Locale,
    trackLabels: Map<string, string>,
    claimCmd: string,
  ): HTMLElement {
    const t = COPY[locale]
    const sp = this.statusPillClass(task.status)
    const ready = isAgentReadyTask(task)
    const safeIssueUrl = safeHttpUrl(task.url)
    const safeCommentUrl = safeHttpUrl(task.commentUrl) || safeIssueUrl
    const cliClaimCmd = `gh issue comment ${task.number} --repo ${task.repo} --body "${claimCmd}"`
    const promptText = buildAgentPrompt(task, this.snapshot?.agent, locale, this.promptMode, claimCmd)

    const issueBadge = safeIssueUrl
      ? h(
          'a',
          {
            className: 'td-pill td-pill-mono',
            href: safeIssueUrl,
            target: '_blank',
            rel: 'noopener noreferrer',
            style: { textDecoration: 'none' },
          },
          `${task.repo} #${task.number}`,
        )
      : h('span', { className: 'td-pill td-pill-mono' }, `${task.repo} #${task.number}`)

    const bodySections: Child[] = [
      h(
        'div',
        { className: 'td-section-box' },
        h('p', { className: 'td-section-label' }, t.claimStep),
        h('div', { style: { fontSize: '12px', color: 'var(--td-fg-sec-int)', marginBottom: '10px' } }, t.claimHint),
        h(
          'div',
          { className: 'td-row' },
          safeCommentUrl
            ? h(
                'a',
                {
                  className: 'td-btn td-btn-primary',
                  href: safeCommentUrl,
                  target: '_blank',
                  rel: 'noopener noreferrer',
                  onClick: () =>
                    void this.copyToClipboard(
                      'claim',
                      task,
                      claimCmd,
                      t.toastClaimCopied.replace('{cmd}', claimCmd),
                    ),
                },
                t.claimOpenBtn,
              )
            : null,
          h(
            'button',
            {
              type: 'button',
              className: 'td-btn',
              onClick: () =>
                void this.copyToClipboard('claim', task, cliClaimCmd, t.toastCopied),
            },
            t.claimCliBtn,
          ),
        ),
      ),
    ]

    if (task.goal) {
      bodySections.push(
        h(
          'section',
          null,
          h('p', { className: 'td-section-label' }, t.goalHeading),
          h('div', { className: 'td-text-block' }, task.goal),
        ),
      )
    }

    if (Array.isArray(task.entries) && task.entries.length > 0) {
      bodySections.push(
        h(
          'section',
          null,
          h('p', { className: 'td-section-label' }, t.entriesHeading),
          h(
            'div',
            { className: 'td-entries' },
            ...task.entries.map((entry) =>
              h(
                'button',
                {
                  type: 'button',
                  className: 'td-btn td-pill-mono',
                  onClick: () => void this.copyToClipboard('entry', task, entry, t.toastCopied),
                },
                entry,
              ),
            ),
          ),
        ),
      )
    }

    if (Array.isArray(task.checklist) && task.checklist.length > 0) {
      bodySections.push(
        h(
          'section',
          null,
          h('p', { className: 'td-section-label' }, t.checklistHeading),
          h(
            'ul',
            { className: 'td-checklist' },
            ...task.checklist.map((item, idx) =>
              h('li', null, h('span', { className: 'td-check-idx' }, idx + 1), h('span', null, item)),
            ),
          ),
        ),
      )
    }

    if (task.verifyCmd) {
      bodySections.push(
        h(
          'section',
          null,
          h(
            'div',
            { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' } },
            h('p', { className: 'td-section-label', style: { margin: '0' } }, t.verifyHeading),
            h(
              'button',
              {
                type: 'button',
                className: 'td-btn',
                onClick: () => void this.copyToClipboard('verify', task, task.verifyCmd, t.toastCopied),
              },
              t.copyCmd,
            ),
          ),
          h('pre', { className: 'td-pre' }, task.verifyCmd),
        ),
      )
    }

    bodySections.push(
      h(
        'div',
        { className: 'td-section-box' },
        h(
          'div',
          { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '10px' } },
          h('p', { className: 'td-section-label', style: { margin: '0' } }, t.promptSection),
          h(
            'div',
            { className: 'td-row' },
            h(
              'button',
              {
                type: 'button',
                className: this.promptMode === 'pure' ? 'td-btn td-btn-active' : 'td-btn',
                onClick: () => {
                  this.promptMode = 'pure'
                  this.render()
                },
              },
              t.promptPure,
            ),
            h(
              'button',
              {
                type: 'button',
                className: this.promptMode === 'cli' ? 'td-btn td-btn-active' : 'td-btn',
                onClick: () => {
                  this.promptMode = 'cli'
                  this.render()
                },
              },
              t.promptCli,
            ),
            h(
              'button',
              {
                type: 'button',
                className: 'td-btn td-btn-primary',
                onClick: () =>
                  void this.copyToClipboard(
                    'prompt',
                    task,
                    promptText,
                    t.toastPromptCopied.replace('{num}', String(task.number)),
                  ),
              },
              t.copyPrompt,
            ),
          ),
        ),
        h('pre', { className: 'td-pre' }, promptText),
      ),
    )

    return h(
      'div',
      {
        className: 'td-backdrop',
        role: 'dialog',
        'aria-modal': 'true',
        onClick: () => {
          this.activeTask = null
          this.render()
        },
      },
      h(
        'div',
        {
          className: 'td-drawer',
          part: 'drawer',
          onClick: (e: Event) => e.stopPropagation(),
        },
        h(
          'div',
          { className: 'td-drawer-head' },
          h(
            'div',
            null,
            h(
              'div',
              { className: 'td-badges' },
              issueBadge,
              h(
                'span',
                { className: sp.cls },
                h('span', { className: 'td-dot', style: { backgroundColor: sp.dot } }),
                statusLabel(task.status, locale),
              ),
              task.track ? h('span', { className: 'td-pill' }, trackLabels.get(task.track) || task.track) : null,
              task.milestone ? h('span', { className: 'td-pill td-pill-mono' }, task.milestone) : null,
              ready ? h('span', { className: 'td-pill td-pill-ready' }, t.agentReadyTag) : null,
            ),
            h('h4', { style: { margin: '8px 0 0', fontSize: '16px', lineHeight: '1.35' } }, task.title),
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'td-btn',
              'aria-label': t.close,
              onClick: () => {
                this.activeTask = null
                this.render()
              },
            },
            '✕',
          ),
        ),
        h('div', { className: 'td-drawer-body' }, ...bodySections),
      ),
    )
  }
}

export function registerTaskDockBoard(tagName = 'taskdock-board'): void {
  if (typeof customElements !== 'undefined' && !customElements.get(tagName)) {
    customElements.define(tagName, TaskDockBoardElement)
  }
}

registerTaskDockBoard()
