import { useEffect, useState } from 'react'
import { Navbar } from './components/Navbar'
import { HeroMetrics } from './components/HeroMetrics'
import { RoadmapSection } from './components/RoadmapSection'
import { TaskBoard } from './components/TaskBoard'
import { TaskDrawer } from './components/TaskDrawer'
import { ContributorWall } from './components/ContributorWall'
import { Footer } from './components/Footer'
import { COPY } from './i18n'
import type { CommunitySnapshot, CommunityTask, Locale } from './types'
import { buildAgentPrompt } from './utils/agentPrompt'

const LOCALE_STORE_ID = 'taskdock_locale_pref'
const THEME_STORE_ID = 'taskdock_theme_pref'

function detectInitialTheme(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem(THEME_STORE_ID)
    if (saved === 'light' || saved === 'dark') return saved
  } catch {
    // ignore storage errors
  }
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function App() {
  const [snapshot, setSnapshot] = useState<CommunitySnapshot | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [locale, setLocale] = useState<Locale>('zh-CN')
  const [theme, setTheme] = useState<'light' | 'dark'>(detectInitialTheme)
  const [activeTrack, setActiveTrack] = useState<string>('all')
  const [selectedTask, setSelectedTask] = useState<CommunityTask | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle('dark', theme === 'dark')
    try {
      localStorage.setItem(THEME_STORE_ID, theme)
    } catch {
      // ignore
    }
  }, [theme])

  useEffect(() => {
    const base = import.meta.env.BASE_URL || '/'
    const dataUrl = `${base.endsWith('/') ? base : `${base}/`}data/community-data.json`

    fetch(dataUrl)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.json() as Promise<CommunitySnapshot>
      })
      .then((data) => {
        setSnapshot(data)
        if (data.project?.accentColor) {
          document.documentElement.style.setProperty('--accent', data.project.accentColor)
        }
        if (data.project?.name) {
          document.title = `${data.project.name} · TaskDock`
        }
        try {
          const savedLocale = localStorage.getItem(LOCALE_STORE_ID)
          if (savedLocale === 'zh-CN' || savedLocale === 'en') {
            setLocale(savedLocale)
          } else if (data.project?.locale === 'en' || data.project?.locale === 'zh-CN') {
            setLocale(data.project.locale)
          }
        } catch {
          if (data.project?.locale === 'en' || data.project?.locale === 'zh-CN') {
            setLocale(data.project.locale)
          }
        }
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : String(err))
      })
  }, [])

  const notify = (msg: string) => {
    setToast(msg)
    window.setTimeout(() => {
      setToast((current) => (current === msg ? null : current))
    }, 2400)
  }

  const toggleLocale = () => {
    setLocale((prev) => {
      const next: Locale = prev === 'zh-CN' ? 'en' : 'zh-CN'
      try {
        localStorage.setItem(LOCALE_STORE_ID, next)
      } catch {
        // ignore
      }
      return next
    })
  }

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))
  }

  const handleCopyPrompt = async (task: CommunityTask) => {
    if (!snapshot) return
    const claimCmd = snapshot.governance.claimCommands[0] || '/claim'
    const text = buildAgentPrompt(task, snapshot.agent, locale, 'pure', claimCmd)
    const msg = COPY[locale].toastPromptCopied.replace('{num}', String(task.number))
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      // ignore clipboard errors
    }
    notify(msg)
  }

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div
          className="max-w-md rounded-2xl border p-6 text-center"
          style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
        >
          <p className="text-sm font-semibold" style={{ color: 'var(--fg)' }}>
            {COPY[locale].loadError}
          </p>
          <p className="mt-2 font-mono text-xs" style={{ color: 'var(--fg-muted)' }}>
            {error}
          </p>
        </div>
      </div>
    )
  }

  if (!snapshot) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-t-transparent" style={{ borderColor: 'var(--accent)' }} />
      </div>
    )
  }

  const claimCmd = snapshot.governance.claimCommands[0] || '/claim'

  return (
    <div className="min-h-screen">
      <Navbar
        project={snapshot.project}
        locale={locale}
        onToggleLocale={toggleLocale}
        theme={theme}
        onToggleTheme={toggleTheme}
      />

      <main>
        <HeroMetrics snapshot={snapshot} locale={locale} />
        <RoadmapSection
          stages={snapshot.stages}
          tracks={snapshot.tracks}
          locale={locale}
          activeTrack={activeTrack}
          onSelectTrack={setActiveTrack}
        />
        <TaskBoard
          tasks={snapshot.tasks}
          tracks={snapshot.tracks}
          repos={snapshot.project.repos}
          locale={locale}
          activeTrack={activeTrack}
          onSelectTrack={setActiveTrack}
          onOpenTask={setSelectedTask}
          onCopyPrompt={handleCopyPrompt}
        />
        <ContributorWall
          contributors={snapshot.contributors}
          tracks={snapshot.tracks}
          locale={locale}
        />
      </main>

      <Footer project={snapshot.project} generatedAt={snapshot.generatedAt} locale={locale} />

      <TaskDrawer
        task={selectedTask}
        agent={snapshot.agent}
        claimCmd={claimCmd}
        locale={locale}
        onClose={() => setSelectedTask(null)}
        onNotify={notify}
      />

      {toast && (
        <div
          className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-xl px-4 py-2 text-xs font-semibold text-white shadow-lg"
          style={{ backgroundColor: 'var(--code-bg)' }}
        >
          {toast}
        </div>
      )}
    </div>
  )
}
export default App
