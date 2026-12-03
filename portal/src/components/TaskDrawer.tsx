import { useEffect, useState } from 'react'
import { ClipboardCopy, ExternalLink, FileCode2, Terminal, X, CheckSquare, Target } from 'lucide-react'
import { COPY, difficultyLabel, statusLabel } from '../i18n'
import type { AgentConfig, CommunityTask, Locale } from '../types'
import { buildAgentPrompt, type PromptMode } from '../utils/agentPrompt'

interface TaskDrawerProps {
  task: CommunityTask | null
  agent: AgentConfig
  claimCmd: string
  locale: Locale
  onClose: () => void
  onNotify: (msg: string) => void
}

export function TaskDrawer({
  task,
  agent,
  claimCmd,
  locale,
  onClose,
  onNotify,
}: TaskDrawerProps) {
  const t = COPY[locale]
  const [promptMode, setPromptMode] = useState<PromptMode>('pure')

  useEffect(() => {
    if (!task) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [task, onClose])

  if (!task) return null

  const promptText = buildAgentPrompt(task, agent, locale, promptMode, claimCmd)

  const copyText = async (text: string, message: string) => {
    try {
      await navigator.clipboard.writeText(text)
      onNotify(message)
    } catch {
      onNotify(message)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="flex h-full w-full max-w-2xl flex-col overflow-y-auto border-l p-6 shadow-2xl"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b pb-4" style={{ borderColor: 'var(--border)' }}>
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
              <span className="font-mono" style={{ color: 'var(--fg-muted)' }}>
                {task.repo} #{task.number}
              </span>
              <span
                className="rounded-full border px-2 py-0.5"
                style={{ backgroundColor: 'var(--surface-sub)', borderColor: 'var(--border)', color: 'var(--fg-secondary)' }}
              >
                {statusLabel(task.status, locale)}
              </span>
              <span
                className="rounded-full border px-2 py-0.5"
                style={{ backgroundColor: 'var(--surface-sub)', borderColor: 'var(--border)', color: 'var(--fg-secondary)' }}
              >
                {difficultyLabel(task.difficulty, locale)}
              </span>
            </div>
            <h2 className="mt-2 text-xl font-bold leading-snug" style={{ color: 'var(--fg)' }}>
              {task.title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border cursor-pointer"
            style={{ backgroundColor: 'var(--surface-sub)', borderColor: 'var(--border)', color: 'var(--fg)' }}
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => copyText(claimCmd, t.toastClaimCopied.replace('{cmd}', claimCmd))}
            className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold cursor-pointer"
            style={{
              backgroundColor: 'var(--surface-sub)',
              borderColor: 'var(--border)',
              color: 'var(--fg)',
            }}
          >
            <ClipboardCopy className="h-3.5 w-3.5" />
            {claimCmd}
          </button>

          <a
            href={task.commentUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            {t.drawerClaimBtn}
            <ExternalLink className="h-3.5 w-3.5" />
          </a>

          <a
            href={task.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-semibold"
            style={{
              backgroundColor: 'var(--bg)',
              borderColor: 'var(--border)',
              color: 'var(--fg-secondary)',
            }}
          >
            GitHub Issue
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>

        <div className="mt-6 space-y-5">
          {task.goal && (
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--fg-muted)' }}>
                <Target className="h-3.5 w-3.5" />
                {t.drawerGoal}
              </div>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed" style={{ color: 'var(--fg-secondary)' }}>
                {task.goal}
              </p>
            </div>
          )}

          {task.entries.length > 0 && (
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--fg-muted)' }}>
                <FileCode2 className="h-3.5 w-3.5" />
                {t.drawerEntries}
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {task.entries.map((entry) => (
                  <code
                    key={entry}
                    className="rounded-lg border px-2.5 py-1 font-mono text-xs"
                    style={{
                      backgroundColor: 'var(--surface-sub)',
                      borderColor: 'var(--border)',
                      color: 'var(--fg)',
                    }}
                  >
                    {entry}
                  </code>
                ))}
              </div>
            </div>
          )}

          {task.checklist.length > 0 && (
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--fg-muted)' }}>
                <CheckSquare className="h-3.5 w-3.5" />
                {t.drawerChecklist}
              </div>
              <ul className="mt-2 space-y-2">
                {task.checklist.map((item, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2 rounded-xl border px-3 py-2 text-sm"
                    style={{
                      backgroundColor: 'var(--bg)',
                      borderColor: 'var(--border)',
                      color: 'var(--fg-secondary)',
                    }}
                  >
                    <span className="mt-0.5 font-mono text-xs" style={{ color: 'var(--accent)' }}>
                      [ ]
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {task.verifyCmd && (
            <div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--fg-muted)' }}>
                  <Terminal className="h-3.5 w-3.5" />
                  {t.drawerVerify}
                </div>
                <button
                  type="button"
                  onClick={() => copyText(task.verifyCmd, t.toastCmdCopied)}
                  className="inline-flex items-center gap-1 text-xs font-semibold cursor-pointer"
                  style={{ color: 'var(--accent)' }}
                >
                  <ClipboardCopy className="h-3.5 w-3.5" />
                  {t.copyCmd}
                </button>
              </div>
              <pre
                className="mt-2 overflow-x-auto rounded-xl p-3 font-mono text-xs leading-relaxed"
                style={{ backgroundColor: 'var(--code-bg)', color: 'var(--code-fg)' }}
              >
                {task.verifyCmd}
              </pre>
            </div>
          )}

          <div className="border-t pt-5" style={{ borderColor: 'var(--border)' }}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-lg border p-0.5" style={{ backgroundColor: 'var(--surface-sub)', borderColor: 'var(--border)' }}>
                <button
                  type="button"
                  onClick={() => setPromptMode('pure')}
                  className="rounded-md px-2.5 py-1 text-xs font-semibold cursor-pointer"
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
                  className="rounded-md px-2.5 py-1 text-xs font-semibold cursor-pointer"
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
                onClick={() => copyText(promptText, t.toastPromptCopied.replace('{num}', String(task.number)))}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <ClipboardCopy className="h-3.5 w-3.5" />
                {t.drawerCopyPromptBtn}
              </button>
            </div>

            <pre
              className="mt-3 max-h-72 overflow-auto rounded-xl p-3.5 font-mono text-xs leading-relaxed whitespace-pre-wrap"
              style={{ backgroundColor: 'var(--code-bg)', color: 'var(--code-fg)' }}
            >
              {promptText}
            </pre>
          </div>
        </div>
      </div>
    </div>
  )
}
