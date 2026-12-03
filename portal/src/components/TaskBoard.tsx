import { useMemo, useState } from 'react'
import { Bug, CheckCircle2, ClipboardCopy, MessageCircle, Search, Sparkles, ArrowRight } from 'lucide-react'
import { COPY, difficultyLabel, pickText, statusLabel } from '../i18n'
import type { CommunityTask, DifficultyKey, Locale, TaskStatusKey, TrackSummary } from '../types'

interface TaskBoardProps {
  tasks: CommunityTask[]
  tracks: TrackSummary[]
  repos: string[]
  locale: Locale
  activeTrack: string
  onSelectTrack: (track: string) => void
  onOpenTask: (task: CommunityTask) => void
  onCopyPrompt: (task: CommunityTask) => void
}

function statusColors(status: TaskStatusKey) {
  if (status === 'available') {
    return { bg: 'var(--good-bg)', fg: 'var(--good-fg)', border: 'var(--good-border)' }
  }
  if (status === 'claimed') {
    return { bg: 'var(--warn-bg)', fg: 'var(--warn-fg)', border: 'var(--warn-border)' }
  }
  if (status === 'blocked') {
    return { bg: 'var(--adv-bg)', fg: 'var(--adv-fg)', border: 'var(--adv-border)' }
  }
  return { bg: 'var(--surface-sub)', fg: 'var(--fg-muted)', border: 'var(--border)' }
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

  const trackLabelMap = useMemo(
    () => new Map(tracks.map((tr) => [tr.key, pickText(tr.label, locale)])),
    [tracks, locale],
  )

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
        `#${task.number}`,
        ...task.labels,
        ...task.entries,
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(q)
    })
  }, [tasks, activeTrack, statusFilter, repoFilter, onlyGoodFirst, query])

  const statusTabs: { value: 'all' | TaskStatusKey; label: string }[] = [
    { value: 'all', label: t.statusAll },
    { value: 'available', label: t.statusAvailable },
    { value: 'claimed', label: t.statusClaimed },
    { value: 'blocked', label: t.statusBlocked },
    { value: 'done', label: t.statusDone },
  ]

  return (
    <section id="tasks" className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-xl font-bold tracking-tight" style={{ color: 'var(--fg)' }}>
          {t.tasksTitle}
          <span className="ml-2 text-sm font-medium tabular-nums" style={{ color: 'var(--fg-muted)' }}>
            ({filteredTasks.length})
          </span>
        </h2>

        <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer" style={{ color: 'var(--fg-secondary)' }}>
          <input
            type="checkbox"
            checked={onlyGoodFirst}
            onChange={(e) => setOnlyGoodFirst(e.target.checked)}
            className="h-4 w-4 rounded accent-[var(--accent)]"
          />
          <Sparkles className="h-3.5 w-3.5" style={{ color: 'var(--good-fg)' }} />
          {t.onlyGoodFirst}
        </label>
      </div>

      <div
        className="mt-4 flex flex-col gap-3 rounded-2xl border p-4"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
      >
        <div className="flex flex-col gap-3 md:flex-row">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2"
              style={{ color: 'var(--fg-muted)' }}
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="w-full rounded-xl border py-2 pr-3 pl-9 text-sm outline-none transition-colors"
              style={{
                backgroundColor: 'var(--bg)',
                borderColor: 'var(--border)',
                color: 'var(--fg)',
              }}
            />
          </div>

          {repos.length > 1 && (
            <select
              value={repoFilter}
              onChange={(e) => setRepoFilter(e.target.value)}
              className="rounded-xl border px-3 py-2 text-sm outline-none"
              style={{
                backgroundColor: 'var(--bg)',
                borderColor: 'var(--border)',
                color: 'var(--fg)',
              }}
            >
              <option value="all">{t.trackAll}</option>
              {repos.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onSelectTrack('all')}
            className="rounded-lg border px-3 py-1 text-xs font-semibold transition-colors cursor-pointer"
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
                onClick={() => onSelectTrack(tr.key)}
                className="rounded-lg border px-3 py-1 text-xs font-semibold transition-colors cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--accent)' : 'var(--surface-sub)',
                  borderColor: active ? 'var(--accent)' : 'var(--border)',
                  color: active ? '#ffffff' : 'var(--fg-secondary)',
                }}
              >
                {pickText(tr.label, locale)} ({tr.available}/{tr.total})
              </button>
            )
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 border-t pt-3" style={{ borderColor: 'var(--border)' }}>
          {statusTabs.map((tab) => {
            const active = statusFilter === tab.value
            return (
              <button
                key={tab.value}
                type="button"
                onClick={() => setStatusFilter(tab.value)}
                className="rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                  color: active ? 'var(--accent)' : 'var(--fg-muted)',
                }}
              >
                {tab.label}
              </button>
            )
          })}
        </div>
      </div>

      {filteredTasks.length === 0 ? (
        <div
          className="mt-6 rounded-2xl border p-10 text-center"
          style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
        >
          <p className="text-base font-semibold" style={{ color: 'var(--fg)' }}>
            {t.emptyTasksTitle}
          </p>
          <p className="mt-1 text-sm" style={{ color: 'var(--fg-muted)' }}>
            {t.emptyTasksHint}
          </p>
        </div>
      ) : (
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {filteredTasks.map((task) => {
            const sc = statusColors(task.status)
            const dc = difficultyColors(task.difficulty)
            return (
              <article
                key={`${task.repo}#${task.number}`}
                className="flex flex-col justify-between rounded-2xl border p-5 transition-shadow hover:shadow-sm"
                style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-xs font-semibold" style={{ color: 'var(--fg-muted)' }}>
                        {task.repoShort} #{task.number}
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
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span
                        className="rounded-full border px-2 py-0.5 text-[11px] font-semibold"
                        style={{ backgroundColor: dc.bg, color: dc.fg, borderColor: dc.border }}
                      >
                        {difficultyLabel(task.difficulty, locale)}
                      </span>
                      <span
                        className="rounded-full border px-2 py-0.5 text-[11px] font-semibold"
                        style={{ backgroundColor: sc.bg, color: sc.fg, borderColor: sc.border }}
                      >
                        {statusLabel(task.status, locale)}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenTask(task)}
                    className="mt-3 block text-left text-base font-bold leading-snug hover:underline cursor-pointer"
                    style={{ color: 'var(--fg)' }}
                  >
                    {task.title}
                  </button>

                  {task.summary && (
                    <p className="mt-2 line-clamp-2 text-sm leading-relaxed" style={{ color: 'var(--fg-secondary)' }}>
                      {task.summary}
                    </p>
                  )}

                  {task.entries.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {task.entries.slice(0, 3).map((entry) => (
                        <code
                          key={entry}
                          className="rounded px-1.5 py-0.5 font-mono text-[11px]"
                          style={{ backgroundColor: 'var(--surface-sub)', color: 'var(--fg-secondary)' }}
                        >
                          {entry}
                        </code>
                      ))}
                    </div>
                  )}
                </div>

                <div
                  className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t pt-3"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <div className="flex items-center gap-3 text-xs" style={{ color: 'var(--fg-muted)' }}>
                    {task.assignees.length > 0 && (
                      <div className="flex items-center gap-1.5">
                        {task.assignees.slice(0, 2).map((a) => (
                          <img
                            key={a.login}
                            src={a.avatarUrl}
                            alt={a.login}
                            title={`@${a.login}`}
                            className="h-5 w-5 rounded-full border"
                            style={{ borderColor: 'var(--border)' }}
                          />
                        ))}
                        <span>@{task.assignees[0].login}</span>
                      </div>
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
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onCopyPrompt(task)}
                      className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors hover:opacity-80 cursor-pointer"
                      style={{
                        backgroundColor: 'var(--surface-sub)',
                        borderColor: 'var(--border)',
                        color: 'var(--fg)',
                      }}
                    >
                      <ClipboardCopy className="h-3.5 w-3.5" />
                      {t.copyAiPack}
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenTask(task)}
                      className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90 cursor-pointer"
                      style={{ backgroundColor: 'var(--accent)' }}
                    >
                      {t.viewDetails}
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
