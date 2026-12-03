import { ArrowDownRight, ExternalLink, Sparkles } from 'lucide-react'
import { COPY, pickText } from '../i18n'
import type { CommunitySnapshot, Locale } from '../types'

interface HeroMetricsProps {
  snapshot: CommunitySnapshot
  locale: Locale
}

export function HeroMetrics({ snapshot, locale }: HeroMetricsProps) {
  const t = COPY[locale]
  const { project, metrics } = snapshot
  const repoUrl = `https://github.com/${project.primaryRepo}`

  const metricItems = [
    { label: t.metricTotal, value: metrics.totalTasks, accent: false },
    { label: t.metricAvailable, value: metrics.available, accent: true },
    { label: t.metricClaimed, value: metrics.claimed, accent: false },
    { label: t.metricDone, value: metrics.done, accent: false },
    { label: t.metricContributors, value: metrics.contributors, accent: false },
  ]

  const steps = [
    { num: '01', title: t.step1Title, desc: t.step1Desc },
    { num: '02', title: t.step2Title, desc: t.step2Desc },
    { num: '03', title: t.step3Title, desc: t.step3Desc },
  ]

  return (
    <section id="top" className="mx-auto max-w-6xl px-4 pt-10 pb-8 sm:px-6">
      <div
        className="rounded-2xl border p-6 sm:p-10"
        style={{
          backgroundColor: 'var(--surface)',
          borderColor: 'var(--border)',
        }}
      >
        <div className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold" style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}>
          <Sparkles className="h-3.5 w-3.5" />
          {t.heroBadge}
        </div>

        <div className="mt-4 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl" style={{ color: 'var(--fg)' }}>
              {project.name}
            </h1>
            <p className="mt-3 text-base leading-relaxed sm:text-lg" style={{ color: 'var(--fg-secondary)' }}>
              {pickText(project.tagline, locale)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <a
              href="#tasks"
              className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              {t.navTasks}
              <ArrowDownRight className="h-4 w-4" />
            </a>
            <a
              href={repoUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border px-4 py-2.5 text-sm font-semibold transition-colors hover:opacity-80"
              style={{
                backgroundColor: 'var(--surface-sub)',
                borderColor: 'var(--border)',
                color: 'var(--fg)',
              }}
            >
              {project.primaryRepo}
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>

        <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {metricItems.map((item) => (
            <div
              key={item.label}
              className="rounded-xl border p-4"
              style={{
                backgroundColor: item.accent ? 'var(--accent-soft)' : 'var(--surface-sub)',
                borderColor: item.accent ? 'var(--accent)' : 'var(--border)',
              }}
            >
              <div className="text-xs font-medium" style={{ color: item.accent ? 'var(--accent)' : 'var(--fg-muted)' }}>
                {item.label}
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums" style={{ color: item.accent ? 'var(--accent)' : 'var(--fg)' }}>
                {item.value}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-6 grid gap-3 md:grid-cols-3">
          {steps.map((step) => (
            <div
              key={step.num}
              className="flex items-start gap-3 rounded-xl border p-4"
              style={{
                backgroundColor: 'var(--bg)',
                borderColor: 'var(--border)',
              }}
            >
              <span
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                {step.num}
              </span>
              <div>
                <div className="text-sm font-semibold" style={{ color: 'var(--fg)' }}>
                  {step.title}
                </div>
                <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                  {step.desc}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
