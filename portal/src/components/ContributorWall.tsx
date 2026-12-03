import { ArrowUpRight, Award, Users } from 'lucide-react'
import { badgeInfo, COPY, pickText } from '../i18n'
import type { Contributor, Locale, TrackSummary } from '../types'

interface ContributorWallProps {
  contributors: Contributor[]
  tracks: TrackSummary[]
  locale: Locale
}

export function ContributorWall({ contributors, tracks, locale }: ContributorWallProps) {
  const t = COPY[locale]
  const trackLabelMap = new Map(tracks.map((tr) => [tr.key, pickText(tr.label, locale)]))

  return (
    <section id="contributors" className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div>
        <div
          className="font-mono text-[11px] font-semibold tracking-widest uppercase"
          style={{ color: 'var(--fg-muted)' }}
        >
          {t.contributorsEyebrow}
        </div>
        <div className="mt-1 flex items-center gap-2.5">
          <Users className="h-5 w-5" style={{ color: 'var(--accent-text)' }} />
          <h2 className="text-xl font-bold tracking-tight" style={{ color: 'var(--fg)' }}>
            {t.contributorsTitle}
          </h2>
          {contributors.length > 0 && (
            <span
              className="rounded-full border px-2 py-0.5 font-mono text-xs font-semibold tabular-nums"
              style={{
                backgroundColor: 'var(--surface-sub)',
                borderColor: 'var(--border)',
                color: 'var(--fg-secondary)',
              }}
            >
              {contributors.length}
            </span>
          )}
        </div>
        <p className="mt-1.5 text-sm leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
          {t.contributorsDesc}
        </p>
      </div>

      {contributors.length === 0 ? (
        <div className="td-card mt-4 rounded-2xl p-8 text-center sm:p-10">
          <div
            className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl border"
            style={{
              backgroundColor: 'var(--accent-soft)',
              borderColor: 'var(--accent-border)',
              color: 'var(--accent-text)',
            }}
          >
            <Award className="h-5 w-5" />
          </div>
          <p className="mx-auto mt-3 max-w-md text-sm font-medium leading-relaxed" style={{ color: 'var(--fg-secondary)' }}>
            {t.contributorsEmpty}
          </p>
          <a
            href="#tasks"
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors hover:border-[var(--border-strong)]"
            style={{
              backgroundColor: 'var(--surface-sub)',
              borderColor: 'var(--border)',
              color: 'var(--fg)',
            }}
          >
            <span>{t.contributorsBrowseCta}</span>
            <ArrowUpRight className="h-3.5 w-3.5" style={{ color: 'var(--fg-muted)' }} />
          </a>
        </div>
      ) : (
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {contributors.map((c) => (
            <div key={c.login} className="td-card-interactive rounded-2xl p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <img
                    src={c.avatarUrl}
                    alt={c.login}
                    className="h-11 w-11 shrink-0 rounded-full border object-cover"
                    style={{ borderColor: 'var(--border)' }}
                  />
                  <div className="min-w-0">
                    <a
                      href={c.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex max-w-full items-center gap-1 text-sm font-bold transition-colors hover:text-[var(--accent-text)]"
                      style={{ color: 'var(--fg)' }}
                    >
                      <span className="truncate">@{c.login}</span>
                      <ArrowUpRight className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--fg-muted)' }} />
                    </a>
                    <div
                      className="mt-1 flex flex-wrap items-center gap-2 text-xs tabular-nums"
                      style={{ color: 'var(--fg-muted)' }}
                    >
                      <span>
                        <strong className="font-semibold" style={{ color: 'var(--fg-secondary)' }}>
                          {c.mergedPrs}
                        </strong>{' '}
                        {t.mergedPrsLabel}
                      </span>
                      <span>·</span>
                      <span>
                        <strong className="font-semibold" style={{ color: 'var(--fg-secondary)' }}>
                          {c.commits}
                        </strong>{' '}
                        {t.commitsLabel}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {c.tracks.length > 0 && (
                <div className="mt-3.5 flex flex-wrap gap-1.5">
                  {c.tracks.map((tr) => (
                    <span
                      key={tr}
                      className="rounded-md border px-2 py-0.5 text-[11px] font-medium"
                      style={{
                        backgroundColor: 'var(--surface-sub)',
                        borderColor: 'var(--border)',
                        color: 'var(--fg-secondary)',
                      }}
                    >
                      #{trackLabelMap.get(tr) || tr}
                    </span>
                  ))}
                </div>
              )}

              {c.badges.length > 0 && (
                <div
                  className="mt-3.5 flex flex-wrap gap-1.5 border-t pt-3"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  {c.badges.map((b) => {
                    const info = badgeInfo(b, locale)
                    return (
                      <span
                        key={b}
                        tabIndex={0}
                        title={info.tip}
                        className="group/badge relative inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold outline-none"
                        style={{
                          backgroundColor: 'var(--accent-soft)',
                          borderColor: 'var(--accent-border)',
                          color: 'var(--accent-text)',
                        }}
                      >
                        <Award className="h-3 w-3 shrink-0" />
                        <span>{info.title}</span>
                        <span
                          role="tooltip"
                          className="pointer-events-none absolute bottom-full left-0 z-20 mb-1.5 w-max max-w-[210px] rounded-lg border px-2.5 py-1 text-[11px] font-medium leading-snug opacity-0 shadow-lg transition-opacity group-hover/badge:opacity-100 group-focus-visible/badge:opacity-100"
                          style={{
                            backgroundColor: 'var(--code-bg)',
                            borderColor: 'var(--code-border)',
                            color: 'var(--code-fg)',
                          }}
                        >
                          {info.tip}
                        </span>
                      </span>
                    )
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
