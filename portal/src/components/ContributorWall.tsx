import { Award, Users } from 'lucide-react'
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
      <div className="flex items-center gap-2">
        <Users className="h-5 w-5" style={{ color: 'var(--accent)' }} />
        <h2 className="text-xl font-bold tracking-tight" style={{ color: 'var(--fg)' }}>
          {t.contributorsTitle}
        </h2>
      </div>
      <p className="mt-1.5 text-sm" style={{ color: 'var(--fg-muted)' }}>
        {t.contributorsDesc}
      </p>

      {contributors.length === 0 ? (
        <div
          className="mt-4 rounded-2xl border p-8 text-center text-sm"
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: 'var(--border)',
            color: 'var(--fg-muted)',
          }}
        >
          {t.contributorsEmpty}
        </div>
      ) : (
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {contributors.map((c) => (
            <div
              key={c.login}
              className="rounded-2xl border p-5"
              style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)' }}
            >
              <div className="flex items-center gap-3">
                <img
                  src={c.avatarUrl}
                  alt={c.login}
                  className="h-11 w-11 rounded-full border object-cover"
                  style={{ borderColor: 'var(--border)' }}
                />
                <div className="min-w-0">
                  <a
                    href={c.url}
                    target="_blank"
                    rel="noreferrer"
                    className="block truncate text-sm font-bold hover:underline"
                    style={{ color: 'var(--fg)' }}
                  >
                    @{c.login}
                  </a>
                  <div className="mt-0.5 text-xs" style={{ color: 'var(--fg-muted)' }}>
                    {c.mergedPrs} {t.mergedPrsLabel} · {c.commits} {t.commitsLabel}
                  </div>
                </div>
              </div>

              {c.tracks.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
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
                      {trackLabelMap.get(tr) || tr}
                    </span>
                  ))}
                </div>
              )}

              {c.badges.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {c.badges.map((b) => {
                    const info = badgeInfo(b, locale)
                    return (
                      <span
                        key={b}
                        title={info.tip}
                        className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                        style={{
                          backgroundColor: 'var(--accent-soft)',
                          color: 'var(--accent)',
                        }}
                      >
                        <Award className="h-3 w-3" />
                        {info.title}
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
