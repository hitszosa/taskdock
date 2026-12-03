import { BookOpen, MessageSquare, Moon, Sun, Layers, ArrowUpRight } from 'lucide-react'
import { COPY } from '../i18n'
import type { Locale, ProjectConfig } from '../types'

interface NavbarProps {
  project: ProjectConfig
  locale: Locale
  onToggleLocale: () => void
  theme: 'light' | 'dark'
  onToggleTheme: () => void
}

export function Navbar({
  project,
  locale,
  onToggleLocale,
  theme,
  onToggleTheme,
}: NavbarProps) {
  const t = COPY[locale]
  const repoUrl = `https://github.com/${project.primaryRepo}`

  return (
    <header
      className="sticky top-0 z-30 border-b backdrop-blur-md"
      style={{
        backgroundColor: 'color-mix(in srgb, var(--surface) 88%, transparent)',
        borderColor: 'var(--border)',
      }}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-6">
          <a href="#top" className="flex items-center gap-2.5 font-semibold tracking-tight">
            {project.logo ? (
              <img src={project.logo} alt={project.name} className="h-7 w-7 rounded-md object-cover" />
            ) : (
              <span
                className="flex h-8 w-8 items-center justify-center rounded-lg text-white"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <Layers className="h-4 w-4" />
              </span>
            )}
            <span className="text-base font-bold" style={{ color: 'var(--fg)' }}>
              {project.name}
            </span>
          </a>

          <nav className="hidden items-center gap-5 text-sm font-medium md:flex">
            <a href="#tasks" className="transition-opacity hover:opacity-80" style={{ color: 'var(--fg-secondary)' }}>
              {t.navTasks}
            </a>
            <a href="#roadmap" className="transition-opacity hover:opacity-80" style={{ color: 'var(--fg-secondary)' }}>
              {t.navRoadmap}
            </a>
            <a href="#contributors" className="transition-opacity hover:opacity-80" style={{ color: 'var(--fg-secondary)' }}>
              {t.navContributors}
            </a>
            {project.links.docs && (
              <a
                href={project.links.docs}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 transition-opacity hover:opacity-80"
                style={{ color: 'var(--fg-secondary)' }}
              >
                <BookOpen className="h-3.5 w-3.5" />
                {t.navDocs}
              </a>
            )}
            {project.links.discussions && (
              <a
                href={project.links.discussions}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 transition-opacity hover:opacity-80"
                style={{ color: 'var(--fg-secondary)' }}
              >
                <MessageSquare className="h-3.5 w-3.5" />
                {t.navDiscussions}
              </a>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleLocale}
            className="rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
            style={{
              backgroundColor: 'var(--surface-sub)',
              borderColor: 'var(--border)',
              color: 'var(--fg-secondary)',
            }}
            aria-label="Toggle language"
          >
            {locale === 'zh-CN' ? 'EN' : '中文'}
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            className="flex h-8 w-8 items-center justify-center rounded-lg border transition-colors cursor-pointer"
            style={{
              backgroundColor: 'var(--surface-sub)',
              borderColor: 'var(--border)',
              color: 'var(--fg-secondary)',
            }}
            aria-label="Toggle color theme"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <a
            href={repoUrl}
            target="_blank"
            rel="noreferrer"
            className="hidden sm:inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            GitHub
            <ArrowUpRight className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>
    </header>
  )
}
