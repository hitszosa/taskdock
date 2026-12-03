import { COPY } from '../i18n'
import type { Locale, ProjectConfig } from '../types'

interface FooterProps {
  project: ProjectConfig
  generatedAt: string
  locale: Locale
}

export function Footer({ project, generatedAt, locale }: FooterProps) {
  const t = COPY[locale]
  const formattedTime = generatedAt ? generatedAt.replace('T', ' ').slice(0, 16) + ' UTC' : ''

  return (
    <footer className="mt-10 border-t py-8" style={{ borderColor: 'var(--border)' }}>
      <div
        className="mx-auto flex max-w-6xl flex-col gap-3 px-4 text-xs sm:flex-row sm:items-center sm:justify-between sm:px-6"
        style={{ color: 'var(--fg-muted)' }}
      >
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-semibold" style={{ color: 'var(--fg-secondary)' }}>
            {project.name}
          </span>
          {formattedTime && <span>Snapshot: {formattedTime}</span>}
        </div>

        <div className="flex items-center gap-3">
          <a
            href="https://github.com/kajimi16/taskdock"
            target="_blank"
            rel="noreferrer"
            className="hover:underline"
            style={{ color: 'var(--fg-secondary)' }}
          >
            {t.poweredBy}
          </a>
        </div>
      </div>
    </footer>
  )
}
