import { ArrowUpRight, Layers } from 'lucide-react'
import { COPY } from '../i18n'
import type { Locale, ProjectConfig } from '../types'

interface FooterProps {
  project: ProjectConfig
  generatedAt: string
  locale: Locale
}

export function Footer({ project, generatedAt, locale }: FooterProps) {
  const t = COPY[locale]
  const formattedTime = generatedAt ? `${generatedAt.replace('T', ' ').slice(0, 16)} UTC` : ''

  return (
    <footer
      className="mt-10 border-t py-8"
      style={{
        backgroundColor: 'color-mix(in srgb, var(--surface) 60%, var(--bg))',
        borderColor: 'var(--border)',
      }}
    >
      <div
        className="mx-auto flex max-w-6xl flex-col gap-4 px-4 text-xs sm:flex-row sm:items-center sm:justify-between sm:px-6"
        style={{ color: 'var(--fg-muted)' }}
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <a href="#top" className="inline-flex items-center gap-2 font-semibold" style={{ color: 'var(--fg)' }}>
            <span
              className="flex h-5 w-5 items-center justify-center rounded-md text-white"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <Layers className="h-3 w-3" />
            </span>
            <span>{project.name}</span>
          </a>

          {formattedTime && (
            <span
              className="rounded-md border px-2 py-0.5 font-mono text-[11px] tabular-nums"
              style={{
                backgroundColor: 'var(--surface-sub)',
                borderColor: 'var(--border)',
                color: 'var(--fg-muted)',
              }}
            >
              {formattedTime}
            </span>
          )}

          {project.links.docs && (
            <a
              href={project.links.docs}
              target="_blank"
              rel="noreferrer"
              className="transition-colors hover:text-[var(--fg)]"
            >
              {t.navDocs}
            </a>
          )}
          {project.links.discussions && (
            <a
              href={project.links.discussions}
              target="_blank"
              rel="noreferrer"
              className="transition-colors hover:text-[var(--fg)]"
            >
              {t.navDiscussions}
            </a>
          )}
          {project.links.releases && (
            <a
              href={project.links.releases}
              target="_blank"
              rel="noreferrer"
              className="transition-colors hover:text-[var(--fg)]"
            >
              {t.navReleases}
            </a>
          )}
        </div>

        <div className="flex items-center gap-3">
          <a
            href="https://github.com/kajimi16/taskdock"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-medium transition-colors hover:text-[var(--fg)]"
            style={{ color: 'var(--fg-secondary)' }}
          >
            <span>{t.poweredBy}</span>
            <ArrowUpRight className="h-3.5 w-3.5" style={{ color: 'var(--fg-muted)' }} />
          </a>
        </div>
      </div>
    </footer>
  )
}
