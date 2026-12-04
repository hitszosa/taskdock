import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowUpDown,
  Bug,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Clock,
  ExternalLink,
  FileCode2,
  Flag,
  Inbox,
  LayoutGrid,
  List,
  MessageCircle,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react'
import { COPY, difficultyLabel, formatRelativeTime, pickText, statusLabel } from '../i18n'
import type { CommunityTask, DifficultyKey, Locale, TaskStatusKey, TrackSummary } from '../types'

type ViewDensity = 'card' | 'compact'
type SortMode = 'updated' | 'newest' | 'discussed' | 'good-first'

const DENSITY_STORE_ID = 'taskdock_density_pref'

const DIFFICULTY_RANK: Record<DifficultyKey, number> = {
  'good-first': 0,
  standard: 1,
  advanced: 2,
}

const STATUS_RANK: Record<TaskStatusKey, number> = {
  available: 0,
  claimed: 1,
  blocked: 2,
  done: 3,
}

function detectInitialDensity(): ViewDensity {
  try {
    const saved = localStorage.getItem(DENSITY_STORE_ID)
    if (saved === 'card' || saved === 'compact') return saved
  } catch {
    // ignore storage errors
  }
  return 'card'
}

function parseIsoTimestamp(iso: string | undefined | null): number {
  if (!iso) return 0
  const parsed = Date.parse(iso)
  return Number.isFinite(parsed) ? parsed : 0
}

interface TaskBoardProps {
  tasks: CommunityTask[]
  tracks: TrackSummary[]
  repos: string[]
  primaryRepo: string
  locale: Locale
  activeTrack: string
  onSelectTrack: (track: string) => void
  onOpenTask: (task: CommunityTask) => void
  onCopyPrompt: (task: CommunityTask) => void
}

function statusColors(status: TaskStatusKey) {
  if (status === 'available') {
    return {
      bg: 'var(--good-bg)',
      fg: 'var(--good-fg)',
      border: 'var(--good-border)',
      dot: 'var(--good-dot)',
    }
  }
  if (status === 'claimed') {
    return {
      bg: 'var(--warn-bg)',
      fg: 'var(--warn-fg)',
      border: 'var(--warn-border)',
      dot: 'var(--warn-dot)',
    }
  }
  if (status === 'blocked') {
    return {
      bg: 'var(--adv-bg)',
      fg: 'var(--adv-fg)',
      border: 'var(--adv-border)',
      dot: 'var(--adv-dot)',
    }
  }
  return {
    bg: 'var(--surface-sub)',
    fg: 'var(--fg-muted)',
    border: 'var(--border)',
    dot: 'var(--fg-muted)',
  }
}

function difficultyColors(diff: DifficultyKey) {
  if (diff === 'good-first') {
    return { bg: 'var(--good-bg)', fg: 'var(--good-fg)', border: 'var(--good-border)' }
  }
  if (diff === 'advanced') {
    return { bg: 'var(--adv-bg)', fg: 'var(--adv-fg)', border: 'var(--adv-border)' }
  }
  return { bg: 'var(--surface-sub)', fg: 'var(--fg-secondary)', border: 'var(--border)' }
}

export function TaskBoard({
  tasks,
  tracks,
  repos,
  primaryRepo,
  locale,
  activeTrack,
  onSelectTrack,
  onOpenTask,
  onCopyPrompt,
}: TaskBoardProps) {
  const t = COPY[locale]
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | TaskStatusKey>('all')
  const [repoFilter, setRepoFilter] = useState<string>('all')
  const [onlyGoodFirst, setOnlyGoodFirst] = useState(false)
  const [density, setDensity] = useState<ViewDensity>(detectInitialDensity)
  const [sortMode, setSortMode] = useState<SortMode>('updated')
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const searchInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    try {
      localStorage.setItem(DENSITY_STORE_ID, density)
    } catch {
      // ignore storage errors
    }
  }, [density])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return
      const activeEl = document.activeElement
      const tag = activeEl?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      e.preventDefault()
      searchInputRef.current?.focus()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const trackLabelMap = useMemo(
    () => new Map(tracks.map((tr) => [tr.key, pickText(tr.label, locale)])),
    [tracks, locale],
  )

  const statusCounts = useMemo(() => {
    const counts: Record<'all' | TaskStatusKey, number> = {
      all: tasks.length,
      available: 0,
      claimed: 0,
      blocked: 0,
      done: 0,
    }
    for (const item of tasks) {
      counts[item.status] += 1
    }
    return counts
  }, [tasks])

  const filteredTasks = useMemo(() => {
    const q = query.trim().toLowerCase()
    return tasks.filter((task) => {
      if (activeTrack !== 'all' && task.track !== activeTrack) return false
      if (statusFilter !== 'all' && task.status !== statusFilter) return false
      if (repoFilter !== 'all' && task.repo !== repoFilter) return false
      if (onlyGoodFirst && task.difficulty !== 'good-first') return false
      if (!q) return true
      const haystack = [
        task.title,
        task.summary,
        task.goal,
        task.repo,
        task.milestone || '',
        `#${task.number}`,
        ...task.labels,
        ...task.entries,
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(q)
    })
  }, [tasks, activeTrack, statusFilter, repoFilter, onlyGoodFirst, query])

  const sortedTasks = useMemo(() => {
    const list = [...filteredTasks]
    list.sort((a, b) => {
      if (sortMode === 'newest') {
        const diff = parseIsoTimestamp(b.createdAt) - parseIsoTimestamp(a.createdAt)
        return diff !== 0 ? diff : b.number - a.number
      }
      if (sortMode === 'discussed') {
        if (b.comments !== a.comments) return b.comments - a.comments
        const diff = parseIsoTimestamp(b.updatedAt) - parseIsoTimestamp(a.updatedAt)
        return diff !== 0 ? diff : b.number - a.number
      }
      if (sortMode === 'good-first') {
        const diffRank = DIFFICULTY_RANK[a.difficulty] - DIFFICULTY_RANK[b.difficulty]
        if (diffRank !== 0) return diffRank
        const statusDiff = STATUS_RANK[a.status] - STATUS_RANK[b.status]
        if (statusDiff !== 0) return statusDiff
        const updatedDiff = parseIsoTimestamp(b.updatedAt) - parseIsoTimestamp(a.updatedAt)
        return updatedDiff !== 0 ? updatedDiff : b.number - a.number
      }
      const updatedDiff = parseIsoTimestamp(b.updatedAt) - parseIsoTimestamp(a.updatedAt)
      return updatedDiff !== 0 ? updatedDiff : b.number - a.number
    })
    return list
  }, [filteredTasks, sortMode])

  const hasActiveFilters =
    query.trim() !== '' ||
    activeTrack !== 'all' ||
    statusFilter !== 'all' ||
    repoFilter !== 'all' ||
    onlyGoodFirst

  const resetFilters = () => {
    setQuery('')
    onSelectTrack('all')
    setStatusFilter('all')
    setRepoFilter('all')
    setOnlyGoodFirst(false)
  }

  const handleCardCopy = (task: CommunityTask) => {
    const id = `${task.repo}#${task.number}`
    setCopiedId(id)
    onCopyPrompt(task)
    window.setTimeout(() => {
      setCopiedId((current) => (current === id ? null : current))
    }, 1800)
  }

  const statusTabs: { value: 'all' | TaskStatusKey; label: string }[] = [
    { value: 'all', label: t.statusAll },
    { value: 'available', label: t.statusAvailable },
    { value: 'claimed', label: t.statusClaimed },
    { value: 'blocked', label: t.statusBlocked },
    { value: 'done', label: t.statusDone },
  ]

  return (
    <section id="tasks" className="mx-auto max-w-6xl px-4 py-7 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div
            className="font-mono text-[11px] font-semibold tracking-widest uppercase"
            style={{ color: 'var(--fg-muted)' }}
          >
            {t.tasksEyebrow}
          </div>
          <div className="mt-1 flex items-center gap-2.5">
            <h2 className="text-xl font-bold tracking-tight" style={{ color: 'var(--fg)' }}>
              {t.tasksTitle}
            </h2>
            <span
              className="rounded-full border px-2 py-0.5 font-mono text-xs font-semibold tabular-nums"
              style={{
                backgroundColor: 'var(--surface-sub)',
                borderColor: 'var(--border)',
                color: 'var(--fg-secondary)',
              }}
            >
              {hasActiveFilters ? `${filteredTasks.length} / ${tasks.length}` : tasks.length}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors hover:border-[var(--border-strong)] cursor-pointer"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--border)',
                color: 'var(--fg-secondary)',
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{t.clearFilters}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setOnlyGoodFirst((prev) => !prev)}
            aria-pressed={onlyGoodFirst}
            className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
            style={{
              backgroundColor: onlyGoodFirst ? 'var(--good-bg)' : 'var(--surface)',
              borderColor: onlyGoodFirst ? 'var(--good-border)' : 'var(--border)',
              color: onlyGoodFirst ? 'var(--good-fg)' : 'var(--fg-secondary)',
            }}
          >
            <Sparkles
              className="h-3.5 w-3.5"
              style={{ color: onlyGoodFirst ? 'var(--good-fg)' : 'var(--good-dot)' }}
            />
            <span>{t.onlyGoodFirst}</span>
          </button>

          <div
            role="group"
            aria-label={t.viewLabel}
            className="inline-flex items-center rounded-lg border p-0.5"
            style={{
              backgroundColor: 'var(--surface-sub)',
              borderColor: 'var(--border)',
            }}
          >
            <button
              type="button"
              onClick={() => setDensity('card')}
              aria-pressed={density === 'card'}
              className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer"
              style={{
                backgroundColor: density === 'card' ? 'var(--surface)' : 'transparent',
                color: density === 'card' ? 'var(--fg)' : 'var(--fg-muted)',
                boxShadow: density === 'card' ? 'var(--shadow-card)' : 'none',
              }}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>{t.viewCard}</span>
            </button>
            <button
              type="button"
              onClick={() => setDensity('compact')}
              aria-pressed={density === 'compact'}
              className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer"
              style={{
                backgroundColor: density === 'compact' ? 'var(--surface)' : 'transparent',
                color: density === 'compact' ? 'var(--fg)' : 'var(--fg-muted)',
                boxShadow: density === 'compact' ? 'var(--shadow-card)' : 'none',
              }}
            >
              <List className="h-3.5 w-3.5" />
              <span>{t.viewCompact}</span>
            </button>
          </div>
        </div>
      </div>

      <div className="td-card mt-4 flex flex-col gap-3.5 rounded-2xl p-4 sm:p-5">
        <div className="flex flex-col gap-2.5 md:flex-row">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2"
              style={{ color: 'var(--fg-muted)' }}
            />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="w-full rounded-xl border py-2 pr-14 pl-9 text-sm outline-none transition-colors focus:border-[var(--accent)]"
              style={{
                backgroundColor: 'var(--bg)',
                borderColor: 'var(--border)',
                color: 'var(--fg)',
              }}
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute top-1/2 right-2.5 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md cursor-pointer"
                style={{ color: 'var(--fg-muted)' }}
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : (
              <kbd
                className="pointer-events-none absolute top-1/2 right-3 hidden -translate-y-1/2 rounded border px-1.5 py-0.5 font-mono text-[10px] sm:inline-block"
                style={{
                  backgroundColor: 'var(--surface)',
                  borderColor: 'var(--border)',
                  color: 'var(--fg-muted)',
                }}
              >
                /
              </kbd>
            )}
          </div>

          {repos.length > 1 && (
            <select
              value={repoFilter}
              onChange={(e) => setRepoFilter(e.target.value)}
              className="rounded-xl border px-3 py-2 text-sm outline-none transition-colors focus:border-[var(--accent)]"
              style={{
                backgroundColor: 'var(--bg)',
                borderColor: 'var(--border)',
                color: 'var(--fg)',
              }}
            >
              <option value="all">{t.repoAll}</option>
              {repos.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          )}

          <div className="relative flex items-center">
            <ArrowUpDown
              className="pointer-events-none absolute left-3 h-3.5 w-3.5"
              style={{ color: 'var(--fg-muted)' }}
            />
            <select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              aria-label={t.sortLabel}
              className="w-full rounded-xl border py-2 pr-3 pl-8.5 text-sm font-medium outline-none transition-colors focus:border-[var(--accent)] cursor-pointer md:w-auto"
              style={{
                backgroundColor: 'var(--bg)',
                borderColor: 'var(--border)',
                color: 'var(--fg)',
              }}
            >
              <option value="updated">{t.sortUpdated}</option>
              <option value="newest">{t.sortNewest}</option>
              <option value="discussed">{t.sortDiscussed}</option>
              <option value="good-first">{t.sortGoodFirst}</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onSelectTrack('all')}
            className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-semibold transition-colors cursor-pointer"
            style={{
              backgroundColor: activeTrack === 'all' ? 'var(--accent)' : 'var(--surface-sub)',
              borderColor: activeTrack === 'all' ? 'var(--accent)' : 'var(--border)',
              color: activeTrack === 'all' ? '#ffffff' : 'var(--fg-secondary)',
            }}
          >
            {t.trackAll}
          </button>
          {tracks.map((tr) => {
            const active = activeTrack === tr.key
            return (
              <button
                key={tr.key}
                type="button"
                onClick={() => onSelectTrack(active ? 'all' : tr.key)}
                className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors hover:border-[var(--border-strong)] cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--accent)' : 'var(--surface-sub)',
                  borderColor: active ? 'var(--accent)' : 'var(--border)',
                  color: active ? '#ffffff' : 'var(--fg-secondary)',
                }}
              >
                <span>{pickText(tr.label, locale)}</span>
                <span
                  className="rounded px-1 py-0.2 font-mono text-[10px] tabular-nums"
                  style={{
                    backgroundColor: active ? 'rgba(255,255,255,0.2)' : 'var(--surface)',
                    color: active ? '#ffffff' : 'var(--fg-muted)',
                  }}
                >
                  {tr.available}/{tr.total}
                </span>
              </button>
            )
          })}
        </div>

        <div
          className="flex flex-wrap items-center gap-1 border-t pt-3"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          {statusTabs.map((tab) => {
            const active = statusFilter === tab.value
            const count = statusCounts[tab.value]
            return (
              <button
                key={tab.value}
                type="button"
                onClick={() => setStatusFilter(tab.value)}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                  color: active ? 'var(--accent-text)' : 'var(--fg-muted)',
                }}
              >
                <span>{tab.label}</span>
                <span className="font-mono text-[11px] opacity-80 tabular-nums">{count}</span>
              </button>
            )
          })}
        </div>
      </div>

      {filteredTasks.length === 0 ? (
        <div className="td-card mt-5 rounded-2xl p-10 text-center">
          <div
            className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl border"
            style={{
              backgroundColor: 'var(--surface-sub)',
              borderColor: 'var(--border)',
              color: 'var(--fg-muted)',
            }}
          >
            {tasks.length === 0 ? <Inbox className="h-5 w-5" /> : <Search className="h-5 w-5" />}
          </div>
          <p className="mt-3 text-base font-bold" style={{ color: 'var(--fg)' }}>
            {tasks.length === 0 ? t.emptySnapshotTitle : t.emptyTasksTitle}
          </p>
          <p className="mx-auto mt-1 max-w-md text-sm leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
            {tasks.length === 0 ? t.emptySnapshotHint : t.emptyTasksHint}
          </p>
          <div className="mt-4">
            {tasks.length === 0 ? (
              <a
                href={`https://github.com/${primaryRepo}/issues`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors hover:border-[var(--border-strong)]"
                style={{
                  backgroundColor: 'var(--surface-sub)',
                  borderColor: 'var(--border)',
                  color: 'var(--fg)',
                }}
              >
                <span>{t.openRepoIssues}</span>
                <ExternalLink className="h-3.5 w-3.5" style={{ color: 'var(--fg-muted)' }} />
              </a>
            ) : (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors hover:border-[var(--border-strong)] cursor-pointer"
                style={{
                  backgroundColor: 'var(--surface-sub)',
                  borderColor: 'var(--border)',
                  color: 'var(--fg)',
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{t.clearFilters}</span>
              </button>
            )}
          </div>
        </div>
      ) : density === 'compact' ? (
        <div className="td-card mt-5 overflow-hidden rounded-2xl">
          {sortedTasks.map((task) => {
            const cardId = `${task.repo}#${task.number}`
            const sc = statusColors(task.status)
            const dc = difficultyColors(task.difficulty)
            const isCopied = copiedId === cardId
            const updatedRelative = formatRelativeTime(task.updatedAt, locale)

            return (
              <article
                key={cardId}
                className="td-row-interactive group border-t first:border-t-0 px-4 py-3 sm:px-5"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 lg:flex-nowrap">
                    <span
                      className="shrink-0 rounded-md border px-2 py-0.5 font-mono text-xs font-semibold tabular-nums"
                      style={{
                        backgroundColor: 'var(--surface-sub)',
                        borderColor: 'var(--border)',
                        color: 'var(--fg-secondary)',
                      }}
                    >
                      {repos.length > 1 ? `${task.repoShort} #${task.number}` : `#${task.number}`}
                    </span>

                    <span
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold"
                      style={{ backgroundColor: sc.bg, color: sc.fg, borderColor: sc.border }}
                    >
                      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: sc.dot }} />
                      {statusLabel(task.status, locale)}
                    </span>

                    {task.kind === 'bug' && (
                      <span
                        className="inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold"
                        style={{
                          backgroundColor: 'var(--adv-bg)',
                          color: 'var(--adv-fg)',
                          borderColor: 'var(--adv-border)',
                        }}
                      >
                        <Bug className="h-3 w-3" />
                        {t.bugTag}
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => onOpenTask(task)}
                      title={task.title}
                      className="min-w-0 basis-full text-left text-sm font-semibold leading-snug tracking-tight transition-colors group-hover:text-[var(--accent-text)] cursor-pointer sm:basis-auto sm:flex-1 lg:truncate"
                      style={{ color: 'var(--fg)' }}
                    >
                      {task.title}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2.5 lg:shrink-0 lg:flex-nowrap lg:justify-end">
                    <div
                      className="flex flex-wrap items-center gap-2 text-xs tabular-nums"
                      style={{ color: 'var(--fg-muted)' }}
                    >
                      {task.track && (
                        <span
                          className="rounded-md border px-2 py-0.5 text-[11px] font-medium"
                          style={{
                            backgroundColor: 'var(--surface-sub)',
                            borderColor: 'var(--border)',
                            color: 'var(--fg-secondary)',
                          }}
                        >
                          {trackLabelMap.get(task.track) || task.track}
                        </span>
                      )}

                      {task.milestone && (
                        <span
                          className="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[11px] font-medium"
                          style={{
                            backgroundColor: 'var(--bg)',
                            borderColor: 'var(--border)',
                            color: 'var(--fg-muted)',
                          }}
                        >
                          <Flag className="h-2.5 w-2.5" />
                          <span>{task.milestone}</span>
                        </span>
                      )}

                      <span
                        className="rounded-full border px-2 py-0.5 text-[11px] font-semibold"
                        style={{ backgroundColor: dc.bg, color: dc.fg, borderColor: dc.border }}
                      >
                        {difficultyLabel(task.difficulty, locale)}
                      </span>

                      {updatedRelative && (
                        <span
                          className="inline-flex items-center gap-1"
                          title={task.updatedAt}
                        >
                          <Clock className="h-3 w-3" />
                          <span>{updatedRelative}</span>
                        </span>
                      )}

                      <span className="inline-flex items-center gap-1">
                        <MessageCircle className="h-3 w-3" />
                        <span>{task.comments}</span>
                      </span>

                      {task.checklist.length > 0 && (
                        <span className="hidden items-center gap-1 sm:inline-flex">
                          <CheckCircle2 className="h-3 w-3" />
                          <span>{task.checklist.length}</span>
                        </span>
                      )}

                      {task.assignees.length > 0 && (
                        <img
                          src={task.assignees[0].avatarUrl}
                          alt={task.assignees[0].login}
                          title={`@${task.assignees[0].login}`}
                          className="h-5 w-5 rounded-full border object-cover"
                          style={{ borderColor: 'var(--border)' }}
                        />
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleCardCopy(task)}
                        className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-semibold transition-colors hover:border-[var(--border-strong)] cursor-pointer"
                        style={{
                          backgroundColor: isCopied ? 'var(--good-bg)' : 'var(--surface-sub)',
                          borderColor: isCopied ? 'var(--good-border)' : 'var(--border)',
                          color: isCopied ? 'var(--good-fg)' : 'var(--fg)',
                        }}
                        title={t.copyAiPack}
                      >
                        {isCopied ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <ClipboardCopy className="h-3.5 w-3.5" style={{ color: 'var(--fg-muted)' }} />
                        )}
                        <span className="hidden sm:inline">
                          {isCopied ? t.copiedShort : t.copyAiPack}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenTask(task)}
                        className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-white transition-opacity hover:opacity-92 cursor-pointer"
                        style={{ backgroundColor: 'var(--accent)' }}
                      >
                        <span>{t.viewDetails}</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      ) : (
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {sortedTasks.map((task) => {
            const cardId = `${task.repo}#${task.number}`
            const sc = statusColors(task.status)
            const dc = difficultyColors(task.difficulty)
            const isCopied = copiedId === cardId
            const extraEntries = task.entries.length > 3 ? task.entries.length - 3 : 0
            const updatedRelative = formatRelativeTime(task.updatedAt, locale)
            const isAgentReady = Boolean(
              task.entries.length > 0 && task.checklist.length > 0 && task.verifyCmd,
            )

            return (
              <article
                key={cardId}
                className="td-card-interactive group flex flex-col justify-between rounded-2xl p-5"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className="rounded-md border px-2 py-0.5 font-mono text-xs font-semibold tabular-nums"
                        style={{
                          backgroundColor: 'var(--surface-sub)',
                          borderColor: 'var(--border)',
                          color: 'var(--fg-secondary)',
                        }}
                      >
                        {repos.length > 1 ? `${task.repoShort} #${task.number}` : `#${task.number}`}
                      </span>
                      {task.kind === 'bug' && (
                        <span
                          className="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold"
                          style={{
                            backgroundColor: 'var(--adv-bg)',
                            color: 'var(--adv-fg)',
                            borderColor: 'var(--adv-border)',
                          }}
                        >
                          <Bug className="h-3 w-3" />
                          {t.bugTag}
                        </span>
                      )}
                      {task.track && (
                        <span
                          className="rounded-md border px-2 py-0.5 text-[11px] font-medium"
                          style={{
                            backgroundColor: 'var(--surface-sub)',
                            borderColor: 'var(--border)',
                            color: 'var(--fg-secondary)',
                          }}
                        >
                          {trackLabelMap.get(task.track) || task.track}
                        </span>
                      )}
                      {task.milestone && (
                        <span
                          className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium"
                          style={{
                            backgroundColor: 'var(--bg)',
                            borderColor: 'var(--border)',
                            color: 'var(--fg-muted)',
                          }}
                        >
                          <Flag className="h-3 w-3" />
                          <span>{task.milestone}</span>
                        </span>
                      )}
                      {isAgentReady && (
                        <span
                          title={t.agentReadyTip}
                          className="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold"
                          style={{
                            backgroundColor: 'var(--accent-soft)',
                            borderColor: 'var(--accent-border)',
                            color: 'var(--accent-text)',
                          }}
                        >
                          <Sparkles className="h-3 w-3" />
                          <span>{t.agentReadyTag}</span>
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className="rounded-full border px-2 py-0.5 text-[11px] font-semibold"
                        style={{ backgroundColor: dc.bg, color: dc.fg, borderColor: dc.border }}
                      >
                        {difficultyLabel(task.difficulty, locale)}
                      </span>
                      <span
                        className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
                        style={{ backgroundColor: sc.bg, color: sc.fg, borderColor: sc.border }}
                      >
                        <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: sc.dot }} />
                        {statusLabel(task.status, locale)}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenTask(task)}
                    className="mt-3 block w-full text-left text-[16px] font-bold leading-snug tracking-tight transition-colors group-hover:text-[var(--accent-text)] cursor-pointer"
                    style={{ color: 'var(--fg)' }}
                  >
                    {task.title}
                  </button>

                  {task.summary && (
                    <p
                      className="mt-2 line-clamp-2 text-sm leading-relaxed"
                      style={{ color: 'var(--fg-secondary)' }}
                    >
                      {task.summary}
                    </p>
                  )}

                  {task.entries.length > 0 && (
                    <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
                      {task.entries.slice(0, 3).map((entry) => (
                        <code
                          key={entry}
                          title={entry}
                          className="inline-flex max-w-full items-center gap-1 truncate rounded-md border px-2 py-0.5 font-mono text-[11px]"
                          style={{
                            backgroundColor: 'var(--bg)',
                            borderColor: 'var(--border)',
                            color: 'var(--fg-secondary)',
                          }}
                        >
                          <FileCode2 className="h-3 w-3 shrink-0" style={{ color: 'var(--fg-muted)' }} />
                          <span className="truncate">{entry}</span>
                        </code>
                      ))}
                      {extraEntries > 0 && (
                        <span
                          className="rounded-md border px-1.5 py-0.5 font-mono text-[11px] tabular-nums"
                          style={{
                            backgroundColor: 'var(--surface-sub)',
                            borderColor: 'var(--border)',
                            color: 'var(--fg-muted)',
                          }}
                        >
                          +{extraEntries}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div
                  className="mt-4 flex flex-wrap items-center justify-between gap-2.5 border-t pt-3.5"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums" style={{ color: 'var(--fg-muted)' }}>
                    {task.assignees.length > 0 ? (
                      <div className="flex items-center gap-1.5">
                        {task.assignees.slice(0, 2).map((a) => (
                          <img
                            key={a.login}
                            src={a.avatarUrl}
                            alt={a.login}
                            title={`@${a.login}`}
                            className="h-5 w-5 rounded-full border object-cover"
                            style={{ borderColor: 'var(--border)' }}
                          />
                        ))}
                        <span className="max-w-[110px] truncate font-medium" style={{ color: 'var(--fg-secondary)' }}>
                          @{task.assignees[0].login}
                        </span>
                      </div>
                    ) : (
                      task.status === 'available' && (
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: 'var(--good-dot)' }}
                          />
                          <span>{t.unassignedLabel}</span>
                        </span>
                      )
                    )}
                    <span className="inline-flex items-center gap-1">
                      <MessageCircle className="h-3.5 w-3.5" />
                      {task.comments}
                    </span>
                    {task.checklist.length > 0 && (
                      <span className="inline-flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {task.checklist.length}
                      </span>
                    )}
                    {updatedRelative && (
                      <span
                        className="inline-flex items-center gap-1"
                        title={task.updatedAt}
                      >
                        <Clock className="h-3.5 w-3.5" />
                        <span>{updatedRelative}</span>
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCardCopy(task)}
                      className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors hover:border-[var(--border-strong)] cursor-pointer"
                      style={{
                        backgroundColor: isCopied ? 'var(--good-bg)' : 'var(--surface-sub)',
                        borderColor: isCopied ? 'var(--good-border)' : 'var(--border)',
                        color: isCopied ? 'var(--good-fg)' : 'var(--fg)',
                      }}
                    >
                      {isCopied ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <ClipboardCopy className="h-3.5 w-3.5" style={{ color: 'var(--fg-muted)' }} />
                      )}
                      <span>{isCopied ? t.copiedShort : t.copyAiPack}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenTask(task)}
                      className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-92 cursor-pointer"
                      style={{ backgroundColor: 'var(--accent)' }}
                    >
                      <span>{t.viewDetails}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
