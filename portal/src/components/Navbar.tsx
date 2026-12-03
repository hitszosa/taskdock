import { ArrowUpRight, BookOpen, Layers, MessageSquare, Moon, Sun } from 'lucide-react'
import { COPY } from '../i18n'
import type { Locale, ProjectConfig } from '../types'

interface NavbarProps {
  project: ProjectConfig
  availableCount: number
  locale: Locale
  onToggleLocale: () => void
  theme: 'light' | 'dark'
  onToggleTheme: () => void
}

export function Navbar({
  project,
  availableCount,
  locale,
  onToggleLocale,
  theme,
  onToggleTheme,
}: NavbarProps) {
  const t = COPY[locale]
  const repoUrl = `https://github.com/${project.primaryRepo}`

  return (
    <header
      className="sticky top-0 z-30 border-b backdrop-blur-xl"
      style={{
        backgroundColor: 'color-mix(in srgb, var(--surface) 84%, transparent)',
        borderColor: 'var(--border)',
      }}
    >
      <div className="mx-auto flex h-15 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-6">
          <a href="#top" className="group flex min-w-0 items-center gap-2.5">
            {project.logo ? (
              <img
                src={project.logo}
                alt={project.name}
                className="h-7 w-7 shrink-0 rounded-lg border object-cover"
                style={{ borderColor: 'var(--border)' }}
              />
            ) : (
              <span
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white shadow-xs transition-transform group-hover:scale-[1.03]"
                style={{
                  backgroundColor: 'var(--accent)',
                  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.22)',
                }}
              >
                <Layers className="h-3.5 w-3.5" />
              </span>
            )}
            <span className="truncate text-[15px] font-bold tracking-tight" style={{ color: 'var(--fg)' }}>
              {project.name}
            </span>
            <span
              className="hidden rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider sm:inline-flex"
              style={{
                backgroundColor: 'var(--surface-sub)',
                borderColor: 'var(--border)',
                color: 'var(--fg-muted)',
              }}
            >
              {t.workbenchTag}
            </span>
          </a>

          <nav className="hidden items-center gap-1 text-[13px] font-medium md:flex" aria-label="Main">
            <a
              href="#tasks"
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 transition-colors hover:bg-[var(--surface-sub)]"
              style={{ color: 'var(--fg-secondary)' }}
            >
              <span>{t.navTasks}</span>
              {availableCount > 0 && (
                <span
                  className="rounded-full px-1.5 py-0.2 font-mono text-[10px] font-bold tabular-nums"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
                >
                  {availableCount}
                </span>
              )}
            </a>
            <a
              href="#roadmap"
              className="rounded-lg px-2.5 py-1.5 transition-colors hover:bg-[var(--surface-sub)]"
              style={{ color: 'var(--fg-secondary)' }}
            >
              {t.navRoadmap}
            </a>
            <a
              href="#contributors"
              className="rounded-lg px-2.5 py-1.5 transition-colors hover:bg-[var(--surface-sub)]"
              style={{ color: 'var(--fg-secondary)' }}
            >
              {t.navContributors}
            </a>

            {(project.links.docs || project.links.discussions) && (
              <span className="mx-1.5 h-3.5 w-px" style={{ backgroundColor: 'var(--border)' }} />
            )}

            {project.links.docs && (
              <a
                href={project.links.docs}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 transition-colors hover:bg-[var(--surface-sub)]"
                style={{ color: 'var(--fg-muted)' }}
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>{t.navDocs}</span>
              </a>
            )}
            {project.links.discussions && (
              <a
                href={project.links.discussions}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 transition-colors hover:bg-[var(--surface-sub)]"
                style={{ color: 'var(--fg-muted)' }}
              >
                <MessageSquare className="h-3.5 w-3.5" />
                <span>{t.navDiscussions}</span>
              </a>
            )}
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onToggleLocale}
            className="inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition-colors hover:border-[var(--border-strong)] cursor-pointer"
            style={{
              backgroundColor: 'var(--surface-sub)',
              borderColor: 'var(--border)',
              color: 'var(--fg-secondary)',
            }}
            aria-label="Toggle language"
          >
            <span style={{ color: locale === 'zh-CN' ? 'var(--fg)' : 'var(--fg-muted)' }}>中</span>
            <span style={{ color: 'var(--border-strong)' }}>/</span>
            <span
              className="font-mono"
              style={{ color: locale === 'en' ? 'var(--fg)' : 'var(--fg-muted)' }}
            >
              EN
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            className="flex h-8 w-8 items-center justify-center rounded-lg border transition-colors hover:border-[var(--border-strong)] cursor-pointer"
            style={{
              backgroundColor: 'var(--surface-sub)',
              borderColor: 'var(--border)',
              color: 'var(--fg-secondary)',
            }}
            aria-label="Toggle color theme"
          >
            {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>

          <a
            href={repoUrl}
            target="_blank"
            rel="noreferrer"
            className="hidden h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold transition-colors hover:border-[var(--border-strong)] sm:inline-flex"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--border)',
              color: 'var(--fg)',
            }}
          >
            <span>GitHub</span>
            <ArrowUpRight className="h-3.5 w-3.5" style={{ color: 'var(--fg-muted)' }} />
          </a>
        </div>
      </div>

      <nav
        aria-label="Mobile quick links"
        className="td-scroll flex items-center gap-1 overflow-x-auto border-t px-4 py-1.5 text-xs font-medium md:hidden"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <a
          href="#tasks"
          className="inline-flex shrink-0 items-center gap-1 rounded-md px-2.5 py-1 transition-colors hover:bg-[var(--surface-sub)]"
          style={{ color: 'var(--fg-secondary)' }}
        >
          <span>{t.navTasks}</span>
          {availableCount > 0 && (
            <span
              className="rounded-full px-1.5 font-mono text-[10px] font-bold tabular-nums"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
            >
              {availableCount}
            </span>
          )}
        </a>
        <a
          href="#roadmap"
          className="shrink-0 rounded-md px-2.5 py-1 transition-colors hover:bg-[var(--surface-sub)]"
          style={{ color: 'var(--fg-secondary)' }}
        >
          {t.navRoadmap}
        </a>
        <a
          href="#contributors"
          className="shrink-0 rounded-md px-2.5 py-1 transition-colors hover:bg-[var(--surface-sub)]"
          style={{ color: 'var(--fg-secondary)' }}
        >
          {t.navContributors}
        </a>
        {project.links.docs && (
          <a
            href={project.links.docs}
            target="_blank"
            rel="noreferrer"
            className="shrink-0 rounded-md px-2.5 py-1 transition-colors hover:bg-[var(--surface-sub)]"
            style={{ color: 'var(--fg-muted)' }}
          >
            {t.navDocs}
          </a>
        )}
        <a
          href={repoUrl}
          target="_blank"
          rel="noreferrer"
          className="ml-auto inline-flex shrink-0 items-center gap-0.5 rounded-md px-2 py-1 font-mono text-[11px]"
          style={{ color: 'var(--fg-muted)' }}
        >
          <span>GitHub</span>
          <ArrowUpRight className="h-3 w-3" />
        </a>
      </nav>
    </header>
  )
}
