import { Milestone } from 'lucide-react'
import { COPY, pickText } from '../i18n'
import type { Locale, RoadmapStage, TrackSummary } from '../types'

interface RoadmapSectionProps {
  stages: RoadmapStage[]
  tracks: TrackSummary[]
  locale: Locale
  activeTrack: string
  onSelectTrack: (track: string) => void
}

export function RoadmapSection({
  stages,
  tracks,
  locale,
  activeTrack,
  onSelectTrack,
}: RoadmapSectionProps) {
  const t = COPY[locale]

  if (stages.length === 0 && tracks.length === 0) {
    return null
  }

  const trackLabelMap = new Map(tracks.map((tr) => [tr.key, pickText(tr.label, locale)]))

  const stageStatusMeta = (status: string) => {
    if (status === 'done') {
      return {
        label: t.stageDone,
        bg: 'var(--good-bg)',
        fg: 'var(--good-fg)',
        border: 'var(--good-border)',
      }
    }
    if (status === 'active') {
      return {
        label: t.stageActive,
        bg: 'var(--accent-soft)',
        fg: 'var(--accent)',
        border: 'var(--accent)',
      }
    }
    return {
      label: t.stagePlanned,
      bg: 'var(--surface-sub)',
      fg: 'var(--fg-muted)',
      border: 'var(--border)',
    }
  }

  return (
    <section id="roadmap" className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <div className="flex items-center gap-2">
        <Milestone className="h-5 w-5" style={{ color: 'var(--accent)' }} />
        <h2 className="text-xl font-bold tracking-tight" style={{ color: 'var(--fg)' }}>
          {t.roadmapTitle}
        </h2>
      </div>

      {stages.length > 0 && (
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {stages.map((stage) => {
            const pct = stage.total > 0 ? Math.round((stage.done / stage.total) * 100) : 0
            const badge = stageStatusMeta(stage.status)
            return (
              <div
                key={stage.id}
                className="flex flex-col justify-between rounded-2xl border p-5"
                style={{
                  backgroundColor: 'var(--surface)',
                  borderColor: 'var(--border)',
                }}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold" style={{ color: 'var(--fg-muted)' }}>
                      {stage.tag}
                    </span>
                    <span
                      className="rounded-full border px-2.5 py-0.5 text-xs font-semibold"
                      style={{
                        backgroundColor: badge.bg,
                        color: badge.fg,
                        borderColor: badge.border,
                      }}
                    >
                      {badge.label}
                    </span>
                  </div>

                  <h3 className="mt-2 text-base font-bold" style={{ color: 'var(--fg)' }}>
                    {pickText(stage.title, locale)}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed" style={{ color: 'var(--fg-secondary)' }}>
                    {pickText(stage.description, locale)}
                  </p>

                  {stage.tracks.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {stage.tracks.map((tr) => {
                        const selected = activeTrack === tr
                        return (
                          <button
                            key={tr}
                            type="button"
                            onClick={() => onSelectTrack(selected ? 'all' : tr)}
                            className="rounded-md border px-2 py-0.5 text-xs font-medium transition-colors cursor-pointer"
                            style={{
                              backgroundColor: selected ? 'var(--accent-soft)' : 'var(--surface-sub)',
                              borderColor: selected ? 'var(--accent)' : 'var(--border)',
                              color: selected ? 'var(--accent)' : 'var(--fg-secondary)',
                            }}
                          >
                            {trackLabelMap.get(tr) || tr}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>

                <div className="mt-4 pt-3 border-t" style={{ borderColor: 'var(--border)' }}>
                  <div className="flex items-center justify-between text-xs" style={{ color: 'var(--fg-muted)' }}>
                    <span>
                      {stage.done} / {stage.total}
                    </span>
                    <span className="tabular-nums">{pct}%</span>
                  </div>
                  <div
                    className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full"
                    style={{ backgroundColor: 'var(--surface-sub)' }}
                  >
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${pct}%`, backgroundColor: 'var(--accent)' }}
                    />
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
