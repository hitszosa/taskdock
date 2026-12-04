import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Bug,
  Check,
  CheckSquare,
  ClipboardCopy,
  Clock,
  ExternalLink,
  FileCode2,
  Flag,
  Link2,
  MessageCircle,
  Sparkles,
  Target,
  Terminal,
  X,
} from 'lucide-react'
import { COPY, difficultyLabel, formatRelativeTime, pickText, statusLabel } from '../i18n'
import type {
  AgentConfig,
  CommunityTask,
  DifficultyKey,
  Locale,
  TaskStatusKey,
  TrackSummary,
} from '../types'
import { buildAgentPrompt, type PromptMode } from '../utils/agentPrompt'

interface TaskDrawerProps {
  task: CommunityTask | null
  tracks: TrackSummary[]
  agent: AgentConfig
  claimCmd: string
  isMultiRepo: boolean
  locale: Locale
  onClose: () => void
  onNotify: (msg: string) => void
}

function buildTaskShareUrl(task: CommunityTask, isMultiRepo: boolean): string {
  const url = new URL(window.location.href)
  url.hash = ''
  url.search = ''
  url.searchParams.set('task', String(task.number))
  if (isMultiRepo) {
    url.searchParams.set('repo', task.repo)
  }
  return url.toString()
}

function statusMeta(status: TaskStatusKey) {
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

function difficultyMeta(diff: DifficultyKey) {
  if (diff === 'good-first') {
    return { bg: 'var(--good-bg)', fg: 'var(--good-fg)', border: 'var(--good-border)' }
  }
  if (diff === 'advanced') {
    return { bg: 'var(--adv-bg)', fg: 'var(--adv-fg)', border: 'var(--adv-border)' }
  }
  return { bg: 'var(--surface-sub)', fg: 'var(--fg-secondary)', border: 'var(--border)' }
}

export function TaskDrawer({
  task,
  tracks,
  agent,
  claimCmd,
  isMultiRepo,
  locale,
  onClose,
  onNotify,
}: TaskDrawerProps) {
  const t = COPY[locale]
  const [promptMode, setPromptMode] = useState<PromptMode>('pure')
  const [copiedTarget, setCopiedTarget] = useState<string | null>(null)
  const copyTimerRef = useRef<number | null>(null)

  const trackLabelMap = useMemo(
    () => new Map(tracks.map((tr) => [tr.key, pickText(tr.label, locale)])),
    [tracks, locale],
  )

  useEffect(() => {
    setCopiedTarget(null)
  }, [task])

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
    }
  }, [])

  useEffect(() => {
    if (!task) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [task, onClose])

  if (!task) return null

  const promptText = buildAgentPrompt(task, agent, locale, promptMode, claimCmd)
  const promptLineCount = promptText.split('\n').length
  const terminalClaimCmd = `gh issue comment ${task.number} --repo ${task.repo} --body "${claimCmd}"`
  const shareUrl = buildTaskShareUrl(task, isMultiRepo)
  const updatedRelative = formatRelativeTime(task.updatedAt, locale)
  const sc = statusMeta(task.status)
  const dc = difficultyMeta(task.difficulty)
  const isAgentReady = Boolean(
    task.entries.length > 0 && task.checklist.length > 0 && task.verifyCmd,
  )

  const copyText = async (targetId: string, text: string, message: string) => {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      // ignore clipboard restrictions
    }
    setCopiedTarget(targetId)
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current)
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedTarget((curr) => (curr === targetId ? null : curr))
      copyTimerRef.current = null
    }, 1800)
    onNotify(message)
  }

  return (
    <div
      className="td-backdrop-enter fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="td-drawer-title"
    >
      <div
        className="td-drawer-enter flex h-full w-full max-w-2xl flex-col border-l"
        style={{
          backgroundColor: 'var(--surface)',
          borderColor: 'var(--border)',
          boxShadow: 'var(--shadow-drawer)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="shrink-0 border-b px-5 py-4 sm:px-6 sm:py-5"
          style={{ borderColor: 'var(--border)' }}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold">
                <a
                  href={task.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono transition-colors hover:border-[var(--border-strong)]"
                  style={{
                    backgroundColor: 'var(--surface-sub)',
                    borderColor: 'var(--border)',
                    color: 'var(--fg-secondary)',
                  }}
                >
                  <span>
                    {task.repo} #{task.number}
                  </span>
                  <ExternalLink className="h-3 w-3" style={{ color: 'var(--fg-muted)' }} />
                </a>

                <span
                  className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px]"
                  style={{ backgroundColor: sc.bg, color: sc.fg, borderColor: sc.border }}
                >
                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: sc.dot }} />
                  {statusLabel(task.status, locale)}
                </span>

                <span
                  className="rounded-full border px-2 py-0.5 text-[11px]"
                  style={{ backgroundColor: dc.bg, color: dc.fg, borderColor: dc.border }}
                >
                  {difficultyLabel(task.difficulty, locale)}
                </span>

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
                    className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold"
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

                {task.kind === 'bug' && (
                  <span
                    className="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px]"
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
              </div>

              <h2
                id="td-drawer-title"
                className="mt-2.5 text-lg font-bold leading-snug tracking-tight sm:text-xl"
                style={{ color: 'var(--fg)' }}
              >
                {task.title}
              </h2>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <kbd
                className="hidden rounded border px-1.5 py-0.5 font-mono text-[10px] sm:inline-block"
                style={{
                  backgroundColor: 'var(--surface-sub)',
                  borderColor: 'var(--border)',
                  color: 'var(--fg-muted)',
                }}
              >
                ESC
              </kbd>
              <button
                type="button"
                onClick={onClose}
                className="flex h-8 w-8 items-center justify-center rounded-lg border transition-colors hover:border-[var(--border-strong)] cursor-pointer"
                style={{
                  backgroundColor: 'var(--surface-sub)',
                  borderColor: 'var(--border)',
                  color: 'var(--fg)',
                }}
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div
              className="flex flex-wrap items-center gap-3 text-xs tabular-nums"
              style={{ color: 'var(--fg-muted)' }}
            >
              {updatedRelative && (
                <span
                  className="inline-flex items-center gap-1"
                  title={task.updatedAt}
                >
                  <Clock className="h-3.5 w-3.5" />
                  <span>
                    {t.updatedPrefix} {updatedRelative}
                  </span>
                </span>
              )}
              <span className="inline-flex items-center gap-1">
                <MessageCircle className="h-3.5 w-3.5" />
                <span>{task.comments}</span>
              </span>
            </div>

            <button
              type="button"
              onClick={() =>
                void copyText(
                  'share-link',
                  shareUrl,
                  t.toastLinkCopied.replace('{num}', String(task.number)),
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors hover:border-[var(--border-strong)] cursor-pointer"
              style={{
                backgroundColor: copiedTarget === 'share-link' ? 'var(--good-bg)' : 'var(--surface-sub)',
                borderColor: copiedTarget === 'share-link' ? 'var(--good-border)' : 'var(--border)',
                color: copiedTarget === 'share-link' ? 'var(--good-fg)' : 'var(--fg)',
              }}
              title={shareUrl}
            >
              {copiedTarget === 'share-link' ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Link2 className="h-3.5 w-3.5" style={{ color: 'var(--fg-muted)' }} />
              )}
              <span>{copiedTarget === 'share-link' ? t.copiedShort : t.drawerCopyLink}</span>
            </button>
          </div>
        </div>

        <div className="td-scroll flex-1 space-y-6 overflow-y-auto px-5 py-5 sm:px-6 sm:py-6">
          <div
            className="rounded-2xl border p-4 sm:p-4.5"
            style={{
              backgroundColor: 'var(--surface-sub)',
              borderColor: 'var(--border)',
            }}
          >
            <div
              className="font-mono text-[11px] font-bold tracking-wider uppercase"
              style={{ color: 'var(--accent-text)' }}
            >
              {t.drawerClaimStep}
            </div>
            <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--fg-secondary)' }}>
              {t.drawerClaimHint}
            </p>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <a
                href={task.commentUrl}
                target="_blank"
                rel="noreferrer"
                onClick={() =>
                  void copyText(
                    'claim-open',
                    claimCmd,
                    t.toastClaimCopied.replace('{cmd}', claimCmd),
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-92"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                {copiedTarget === 'claim-open' ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <ExternalLink className="h-3.5 w-3.5" />
                )}
                <span>{t.drawerClaimBtn}</span>
              </a>

              <button
                type="button"
                onClick={() =>
                  void copyText(
                    'claim',
                    claimCmd,
                    t.toastClaimOnlyCopied.replace('{cmd}', claimCmd),
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 font-mono text-xs font-semibold transition-colors hover:border-[var(--border-strong)] cursor-pointer"
                style={{
                  backgroundColor: copiedTarget === 'claim' ? 'var(--good-bg)' : 'var(--surface)',
                  borderColor: copiedTarget === 'claim' ? 'var(--good-border)' : 'var(--border)',
                  color: copiedTarget === 'claim' ? 'var(--good-fg)' : 'var(--fg)',
                }}
              >
                {copiedTarget === 'claim' ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <ClipboardCopy className="h-3.5 w-3.5" style={{ color: 'var(--fg-muted)' }} />
                )}
                <span>{claimCmd}</span>
              </button>

              <button
                type="button"
                onClick={() => void copyText('gh-cli', terminalClaimCmd, t.toastCmdCopied)}
                className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors hover:border-[var(--border-strong)] cursor-pointer"
                style={{
                  backgroundColor: copiedTarget === 'gh-cli' ? 'var(--good-bg)' : 'var(--surface)',
                  borderColor: copiedTarget === 'gh-cli' ? 'var(--good-border)' : 'var(--border)',
                  color: copiedTarget === 'gh-cli' ? 'var(--good-fg)' : 'var(--fg-secondary)',
                }}
                title={terminalClaimCmd}
              >
                {copiedTarget === 'gh-cli' ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Terminal className="h-3.5 w-3.5" style={{ color: 'var(--fg-muted)' }} />
                )}
                <span>{copiedTarget === 'gh-cli' ? t.copiedShort : t.drawerTerminal}</span>
              </button>
            </div>
          </div>

          {task.goal && (
            <section>
              <div
                className="flex items-center gap-1.5 font-mono text-xs font-bold tracking-wider uppercase"
                style={{ color: 'var(--fg-muted)' }}
              >
                <Target className="h-3.5 w-3.5" style={{ color: 'var(--accent-text)' }} />
                <span>{t.drawerGoal}</span>
              </div>
              <div
                className="mt-2.5 rounded-xl border p-4 whitespace-pre-wrap text-sm leading-relaxed"
                style={{
                  backgroundColor: 'var(--bg)',
                  borderColor: 'var(--border)',
                  color: 'var(--fg-secondary)',
                }}
              >
                {task.goal}
              </div>
            </section>
          )}

          {task.entries.length > 0 && (
            <section>
              <div
                className="flex items-center gap-1.5 font-mono text-xs font-bold tracking-wider uppercase"
                style={{ color: 'var(--fg-muted)' }}
              >
                <FileCode2 className="h-3.5 w-3.5" style={{ color: 'var(--accent-text)' }} />
                <span>{t.drawerEntries}</span>
              </div>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {task.entries.map((entry) => {
                  const entryId = `entry:${entry}`
                  const copied = copiedTarget === entryId
                  return (
                    <button
                      key={entry}
                      type="button"
                      onClick={() =>
                        void copyText(
                          entryId,
                          entry,
                          t.toastPathCopied.replace('{path}', entry),
                        )
                      }
                      className="inline-flex max-w-full items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-xs transition-colors hover:border-[var(--border-strong)] cursor-pointer"
                      style={{
                        backgroundColor: copied ? 'var(--good-bg)' : 'var(--surface-sub)',
                        borderColor: copied ? 'var(--good-border)' : 'var(--border)',
                        color: copied ? 'var(--good-fg)' : 'var(--fg)',
                      }}
                    >
                      {copied ? (
                        <Check className="h-3 w-3 shrink-0" />
                      ) : (
                        <ClipboardCopy
                          className="h-3 w-3 shrink-0"
                          style={{ color: 'var(--fg-muted)' }}
                        />
                      )}
                      <span className="truncate">{entry}</span>
                    </button>
                  )
                })}
              </div>
            </section>
          )}

          {task.checklist.length > 0 && (
            <section>
              <div className="flex items-center justify-between">
                <div
                  className="flex items-center gap-1.5 font-mono text-xs font-bold tracking-wider uppercase"
                  style={{ color: 'var(--fg-muted)' }}
                >
                  <CheckSquare className="h-3.5 w-3.5" style={{ color: 'var(--accent-text)' }} />
                  <span>{t.drawerChecklist}</span>
                </div>
                <span
                  className="rounded-full border px-2 py-0.2 font-mono text-[11px] tabular-nums"
                  style={{
                    backgroundColor: 'var(--surface-sub)',
                    borderColor: 'var(--border)',
                    color: 'var(--fg-muted)',
                  }}
                >
                  {task.checklist.length}
                </span>
              </div>
              <ul className="mt-2.5 space-y-2">
                {task.checklist.map((item, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm leading-relaxed"
                    style={{
                      backgroundColor: 'var(--bg)',
                      borderColor: 'var(--border)',
                      color: 'var(--fg-secondary)',
                    }}
                  >
                    <span
                      className="mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded border font-mono text-[10px] font-bold tabular-nums"
                      style={{
                        backgroundColor: 'var(--surface)',
                        borderColor: 'var(--accent-border)',
                        color: 'var(--accent-text)',
                      }}
                    >
                      {idx + 1}
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {task.verifyCmd && (
            <section>
              <div
                className="flex items-center gap-1.5 font-mono text-xs font-bold tracking-wider uppercase"
                style={{ color: 'var(--fg-muted)' }}
              >
                <Terminal className="h-3.5 w-3.5" style={{ color: 'var(--accent-text)' }} />
                <span>{t.drawerVerify}</span>
              </div>

              <div
                className="mt-2.5 overflow-hidden rounded-xl border"
                style={{
                  backgroundColor: 'var(--code-bg)',
                  borderColor: 'var(--code-border)',
                }}
              >
                <div
                  className="flex items-center justify-between border-b px-3.5 py-2"
                  style={{
                    backgroundColor: 'var(--code-header)',
                    borderColor: 'var(--code-border)',
                  }}
                >
                  <span className="font-mono text-[11px]" style={{ color: 'var(--code-muted)' }}>
                    $ shell
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyText('verify', task.verifyCmd, t.toastCmdCopied)}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold transition-opacity hover:opacity-90 cursor-pointer"
                    style={{
                      color: copiedTarget === 'verify' ? '#34d399' : 'var(--code-fg)',
                    }}
                  >
                    {copiedTarget === 'verify' ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <ClipboardCopy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedTarget === 'verify' ? t.copiedShort : t.copyCmd}</span>
                  </button>
                </div>
                <pre
                  className="td-scroll overflow-x-auto p-3.5 font-mono text-xs leading-relaxed"
                  style={{ color: 'var(--code-fg)' }}
                >
                  {task.verifyCmd}
                </pre>
              </div>
            </section>
          )}

          <section
            className="rounded-2xl border p-4 sm:p-5"
            style={{
              backgroundColor: 'var(--surface-sub)',
              borderColor: 'var(--border)',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div
                className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold tracking-wider uppercase"
                style={{ color: 'var(--accent-text)' }}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>{t.drawerPromptSection}</span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div
                  className="inline-flex rounded-lg border p-0.5"
                  style={{ backgroundColor: 'var(--bg)', borderColor: 'var(--border)' }}
                >
                  <button
                    type="button"
                    onClick={() => setPromptMode('pure')}
                    className="rounded-md px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer"
                    style={{
                      backgroundColor: promptMode === 'pure' ? 'var(--surface)' : 'transparent',
                      color: promptMode === 'pure' ? 'var(--fg)' : 'var(--fg-muted)',
                    }}
                  >
                    {t.drawerPromptModePure}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPromptMode('cli')}
                    className="rounded-md px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer"
                    style={{
                      backgroundColor: promptMode === 'cli' ? 'var(--surface)' : 'transparent',
                      color: promptMode === 'cli' ? 'var(--fg)' : 'var(--fg-muted)',
                    }}
                  >
                    {t.drawerPromptModeCli}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    void copyText(
                      'prompt',
                      promptText,
                      t.toastPromptCopied.replace('{num}', String(task.number)),
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-92 cursor-pointer"
                  style={{
                    backgroundColor: copiedTarget === 'prompt' ? '#059669' : 'var(--accent)',
                  }}
                >
                  {copiedTarget === 'prompt' ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <ClipboardCopy className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedTarget === 'prompt' ? t.copiedShort : t.drawerCopyPromptBtn}</span>
                </button>
              </div>
            </div>

            <div
              className="mt-3 overflow-hidden rounded-xl border"
              style={{
                backgroundColor: 'var(--code-bg)',
                borderColor: 'var(--code-border)',
              }}
            >
              <div
                className="flex items-center justify-between border-b px-3.5 py-2 font-mono text-[11px] tabular-nums"
                style={{
                  backgroundColor: 'var(--code-header)',
                  borderColor: 'var(--code-border)',
                  color: 'var(--code-muted)',
                }}
              >
                <span>AGENT_TASK_PACK.md · {locale}</span>
                <span>{promptLineCount}L</span>
              </div>
              <pre
                className="td-scroll max-h-72 overflow-auto p-3.5 font-mono text-xs leading-relaxed whitespace-pre-wrap"
                style={{ color: 'var(--code-fg)' }}
              >
                {promptText}
              </pre>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
