import { Milestone, X } from 'lucide-react'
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
        dot: 'var(--good-dot)',
      }
    }
    if (status === 'active') {
      return {
        label: t.stageActive,
        bg: 'var(--accent-soft)',
        fg: 'var(--accent-text)',
        border: 'var(--accent-border)',
        dot: 'var(--accent)',
      }
    }
    return {
      label: t.stagePlanned,
      bg: 'var(--surface-sub)',
      fg: 'var(--fg-muted)',
      border: 'var(--border)',
      dot: 'var(--fg-muted)',
    }
  }

  return (
    <section id="roadmap" className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div
            className="font-mono text-[11px] font-semibold tracking-widest uppercase"
            style={{ color: 'var(--fg-muted)' }}
          >
            {t.roadmapEyebrow}
          </div>
          <div className="mt-1 flex items-center gap-2">
            <Milestone className="h-5 w-5" style={{ color: 'var(--accent-text)' }} />
            <h2 className="text-xl font-bold tracking-tight" style={{ color: 'var(--fg)' }}>
              {t.roadmapTitle}
            </h2>
          </div>
        </div>

        {activeTrack !== 'all' && (
          <button
            type="button"
            onClick={() => onSelectTrack('all')}
            className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors hover:border-[var(--border-strong)] cursor-pointer"
            style={{
              backgroundColor: 'var(--accent-soft)',
              borderColor: 'var(--accent-border)',
              color: 'var(--accent-text)',
            }}
          >
            <span>
              {t.roadmapFilterActive}
              {trackLabelMap.get(activeTrack) || activeTrack}
            </span>
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {stages.length > 0 && (
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {stages.map((stage) => {
            const pct = stage.total > 0 ? Math.round((stage.done / stage.total) * 100) : 0
            const badge = stageStatusMeta(stage.status)
            return (
              <div
                key={stage.id}
                className="td-card-interactive flex flex-col justify-between rounded-2xl p-5 sm:p-6"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className="rounded-md border px-2 py-0.5 font-mono text-xs font-semibold"
                      style={{
                        backgroundColor: 'var(--surface-sub)',
                        borderColor: 'var(--border)',
                        color: 'var(--fg-secondary)',
                      }}
                    >
                      {stage.tag}
                    </span>
                    <span
                      className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold"
                      style={{
                        backgroundColor: badge.bg,
                        color: badge.fg,
                        borderColor: badge.border,
                      }}
                    >
                      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: badge.dot }} />
                      {badge.label}
                    </span>
                  </div>

                  <h3 className="mt-3 text-base font-bold tracking-tight" style={{ color: 'var(--fg)' }}>
                    {pickText(stage.title, locale)}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed" style={{ color: 'var(--fg-secondary)' }}>
                    {pickText(stage.description, locale)}
                  </p>

                  {stage.tracks.length > 0 && (
                    <div className="mt-3.5 flex flex-wrap gap-1.5">
                      {stage.tracks.map((tr) => {
                        const selected = activeTrack === tr
                        return (
                          <button
                            key={tr}
                            type="button"
                            onClick={() => onSelectTrack(selected ? 'all' : tr)}
                            className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium transition-colors hover:border-[var(--border-strong)] cursor-pointer"
                            style={{
                              backgroundColor: selected ? 'var(--accent-soft)' : 'var(--surface-sub)',
                              borderColor: selected ? 'var(--accent-border)' : 'var(--border)',
                              color: selected ? 'var(--accent-text)' : 'var(--fg-secondary)',
                            }}
                          >
                            <span className="font-mono opacity-60">#</span>
                            <span>{trackLabelMap.get(tr) || tr}</span>
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>

                <div className="mt-5 border-t pt-3.5" style={{ borderColor: 'var(--border-subtle)' }}>
                  <div
                    className="flex items-center justify-between text-xs tabular-nums"
                    style={{ color: 'var(--fg-muted)' }}
                  >
                    <span>
                      <strong className="font-semibold" style={{ color: 'var(--fg-secondary)' }}>
                        {stage.done} / {stage.total}
                      </strong>{' '}
                      {t.stageTasksUnit}
                    </span>
                    <span className="font-mono font-semibold" style={{ color: 'var(--fg-secondary)' }}>
                      {pct}%
                    </span>
                  </div>
                  <div
                    className="mt-2 h-1.5 w-full overflow-hidden rounded-full"
                    style={{ backgroundColor: 'var(--surface-sub)' }}
                  >
                    <div
                      className="h-full rounded-full transition-all duration-300"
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
