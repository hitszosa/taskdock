import { useEffect, useRef, useState } from 'react'
import { AlertCircle, Check } from 'lucide-react'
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

function findTaskFromParams(
  data: CommunitySnapshot,
  params: URLSearchParams,
): CommunityTask | null {
  const rawTask = params.get('task')?.trim()
  if (!rawTask || !/^\d+$/.test(rawTask)) return null
  const taskNum = Number(rawTask)
  if (!Number.isSafeInteger(taskNum) || taskNum <= 0) return null

  const rawRepo = params.get('repo')?.trim()
  if (rawRepo) {
    const repoMatch = data.tasks.find(
      (item) => item.number === taskNum && (item.repo === rawRepo || item.repoShort === rawRepo),
    )
    if (repoMatch) return repoMatch
  }

  return (
    data.tasks.find((item) => item.number === taskNum && item.repo === data.project.primaryRepo) ||
    data.tasks.find((item) => item.number === taskNum) ||
    null
  )
}

function findTrackFromParams(data: CommunitySnapshot, params: URLSearchParams): string {
  const rawTrack = params.get('track')?.trim()
  if (!rawTrack || rawTrack === 'all') return 'all'
  return data.tracks.some((tr) => tr.key === rawTrack) ? rawTrack : 'all'
}

export function App() {
  const [snapshot, setSnapshot] = useState<CommunitySnapshot | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [locale, setLocale] = useState<Locale>('zh-CN')
  const [theme, setTheme] = useState<'light' | 'dark'>(detectInitialTheme)
  const [activeTrack, setActiveTrack] = useState<string>('all')
  const [selectedTask, setSelectedTask] = useState<CommunityTask | null>(null)
  const [urlHydrated, setUrlHydrated] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const toastTimerRef = useRef<number | null>(null)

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
    document.documentElement.lang = locale
  }, [locale])

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current)
      }
    }
  }, [])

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
        const params = new URLSearchParams(window.location.search)
        const initialTrack = findTrackFromParams(data, params)
        const initialTask = findTaskFromParams(data, params)
        if (initialTrack !== 'all') {
          setActiveTrack(initialTrack)
        }
        if (initialTask) {
          setSelectedTask(initialTask)
        }
        setUrlHydrated(true)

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

  useEffect(() => {
    if (!snapshot || !urlHydrated) return
    const url = new URL(window.location.href)
    if (activeTrack !== 'all') {
      url.searchParams.set('track', activeTrack)
    } else {
      url.searchParams.delete('track')
    }

    const isMultiRepo = snapshot.project.repos.length > 1
    if (selectedTask) {
      url.searchParams.set('task', String(selectedTask.number))
      if (isMultiRepo) {
        url.searchParams.set('repo', selectedTask.repo)
      } else {
        url.searchParams.delete('repo')
      }
    } else {
      url.searchParams.delete('task')
      url.searchParams.delete('repo')
    }

    const nextUrl = `${url.pathname}${url.search}${url.hash}`
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`
    if (nextUrl !== currentUrl) {
      window.history.replaceState(window.history.state, '', nextUrl)
    }
  }, [snapshot, urlHydrated, activeTrack, selectedTask])

  useEffect(() => {
    if (!snapshot) return
    const onPopState = () => {
      const params = new URLSearchParams(window.location.search)
      setActiveTrack(findTrackFromParams(snapshot, params))
      setSelectedTask(findTaskFromParams(snapshot, params))
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [snapshot])

  const notify = (msg: string) => {
    setToast(msg)
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current)
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null)
      toastTimerRef.current = null
    }, 2600)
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
        <div className="td-card max-w-md rounded-2xl p-6 text-center">
          <div
            className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl border"
            style={{
              backgroundColor: 'var(--adv-bg)',
              borderColor: 'var(--adv-border)',
              color: 'var(--adv-fg)',
            }}
          >
            <AlertCircle className="h-5 w-5" />
          </div>
          <p className="mt-3 text-sm font-bold" style={{ color: 'var(--fg)' }}>
            {COPY[locale].loadError}
          </p>
          <p className="mt-1.5 font-mono text-xs" style={{ color: 'var(--fg-muted)' }}>
            {error}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 inline-flex items-center rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90 cursor-pointer"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            {COPY[locale].retryAction}
          </button>
        </div>
      </div>
    )
  }

  if (!snapshot) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 p-6">
        <div
          className="h-7 w-7 animate-spin rounded-full border-2 border-t-transparent"
          style={{ borderColor: 'var(--accent)', borderTopColor: 'transparent' }}
        />
        <span className="font-mono text-xs tracking-wider uppercase" style={{ color: 'var(--fg-muted)' }}>
          TaskDock
        </span>
      </div>
    )
  }

  const claimCmd = snapshot.governance.claimCommands[0] || '/claim'

  return (
    <div className="flex min-h-screen flex-col">
      <Navbar
        project={snapshot.project}
        availableCount={snapshot.metrics.available}
        locale={locale}
        onToggleLocale={toggleLocale}
        theme={theme}
        onToggleTheme={toggleTheme}
      />

      <main className="flex-1">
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
          primaryRepo={snapshot.project.primaryRepo}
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
        tracks={snapshot.tracks}
        agent={snapshot.agent}
        claimCmd={claimCmd}
        isMultiRepo={snapshot.project.repos.length > 1}
        locale={locale}
        onClose={() => setSelectedTask(null)}
        onNotify={notify}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="td-toast-enter fixed bottom-6 left-1/2 z-50 flex max-w-[92vw] items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold shadow-2xl"
          style={{
            backgroundColor: 'var(--code-bg)',
            borderColor: 'var(--code-border)',
            color: 'var(--code-fg)',
          }}
        >
          <span
            className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full"
            style={{ backgroundColor: 'rgba(16, 185, 129, 0.2)', color: '#34d399' }}
          >
            <Check className="h-3 w-3" />
          </span>
          <span className="truncate">{toast}</span>
        </div>
      )}
    </div>
  )
}

export default App
