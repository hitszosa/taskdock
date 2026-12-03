import { ArrowDownRight, ExternalLink, GitBranch, Sparkles } from 'lucide-react'
import { COPY, pickText } from '../i18n'
import type { CommunitySnapshot, Locale } from '../types'

interface HeroMetricsProps {
  snapshot: CommunitySnapshot
  locale: Locale
}

export function HeroMetrics({ snapshot, locale }: HeroMetricsProps) {
  const t = COPY[locale]
  const { project, metrics, governance, agent, generatedAt } = snapshot
  const repoUrl = `https://github.com/${project.primaryRepo}`
  const syncStamp = generatedAt ? `${generatedAt.replace('T', ' ').slice(0, 16)} UTC` : ''
  const primaryClaim = governance.claimCommands[0] || '/claim'
  const primaryGuide = agent.guideFiles[0] || 'AGENTS.md'

  const metricItems = [
    {
      label: t.metricTotal,
      value: metrics.totalTasks,
      accent: false,
      dotColor: 'var(--fg-muted)',
    },
    {
      label: t.metricAvailable,
      value: metrics.available,
      accent: true,
      dotColor: 'var(--good-dot)',
    },
    {
      label: t.metricClaimed,
      value: metrics.claimed,
      accent: false,
      dotColor: 'var(--warn-dot)',
    },
    {
      label: t.metricDone,
      value: metrics.done,
      accent: false,
      dotColor: 'var(--accent)',
    },
    {
      label: t.metricContributors,
      value: metrics.contributors,
      accent: false,
      dotColor: 'var(--fg-secondary)',
    },
  ]

  const steps = [
    { num: '01', cmdHint: primaryClaim, title: t.step1Title, desc: t.step1Desc },
    { num: '02', cmdHint: primaryGuide, title: t.step2Title, desc: t.step2Desc },
    { num: '03', cmdHint: 'Closes #N', title: t.step3Title, desc: t.step3Desc },
  ]

  return (
    <section id="top" className="mx-auto max-w-6xl px-4 pt-7 pb-6 sm:px-6 sm:pt-10">
      <div
        className="td-hero-surface rounded-2xl border p-5 sm:p-8 lg:p-10"
        style={{ borderColor: 'var(--border)' }}
      >
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-2.5">
          <div
            className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold"
            style={{
              backgroundColor: 'var(--accent-soft)',
              borderColor: 'var(--accent-border)',
              color: 'var(--accent-text)',
            }}
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span>{t.heroBadge}</span>
          </div>

          {syncStamp && (
            <div
              className="inline-flex items-center gap-2 rounded-full border px-2.5 py-1 font-mono text-[11px] tabular-nums"
              style={{
                backgroundColor: 'var(--surface-sub)',
                borderColor: 'var(--border)',
                color: 'var(--fg-muted)',
              }}
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: 'var(--good-dot)' }}
              />
              <span>
                {t.heroSyncLabel} · {syncStamp}
              </span>
            </div>
          )}
        </div>

        <div className="relative z-10 mt-5 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <h1
              className="text-3xl font-extrabold tracking-tight sm:text-4xl lg:text-[2.5rem] lg:leading-[1.12]"
              style={{ color: 'var(--fg)' }}
            >
              {project.name}
            </h1>
            <p
              className="mt-2.5 text-[15px] leading-relaxed sm:text-[17px]"
              style={{ color: 'var(--fg-secondary)' }}
            >
              {pickText(project.tagline, locale)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <a
              href="#tasks"
              className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition-opacity hover:opacity-92 sm:text-sm"
              style={{
                backgroundColor: 'var(--accent)',
                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.18)',
              }}
            >
              <span>{t.navTasks}</span>
              <ArrowDownRight className="h-4 w-4" />
            </a>
            <a
              href={repoUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 font-mono text-xs font-semibold transition-colors hover:border-[var(--border-strong)] sm:text-[13px]"
              style={{
                backgroundColor: 'var(--surface-sub)',
                borderColor: 'var(--border)',
                color: 'var(--fg)',
              }}
            >
              <GitBranch className="h-3.5 w-3.5" style={{ color: 'var(--fg-muted)' }} />
              <span>{project.primaryRepo}</span>
              <ExternalLink className="h-3.5 w-3.5" style={{ color: 'var(--fg-muted)' }} />
            </a>
          </div>
        </div>

        <div className="relative z-10 mt-7 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
          {metricItems.map((item) => (
            <div
              key={item.label}
              className="rounded-xl border px-4 py-3.5 transition-colors"
              style={{
                backgroundColor: item.accent ? 'var(--accent-soft)' : 'var(--surface-sub)',
                borderColor: item.accent ? 'var(--accent-border)' : 'var(--border)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className="text-xs font-medium"
                  style={{ color: item.accent ? 'var(--accent-text)' : 'var(--fg-muted)' }}
                >
                  {item.label}
                </span>
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-full"
                  style={{ backgroundColor: item.dotColor }}
                />
              </div>
              <div
                className="mt-1.5 text-2xl font-bold tracking-tight tabular-nums sm:text-[28px]"
                style={{ color: item.accent ? 'var(--accent-text)' : 'var(--fg)' }}
              >
                {item.value}
              </div>
            </div>
          ))}
        </div>

        <div
          className="relative z-10 mt-5 overflow-hidden rounded-xl border"
          style={{
            backgroundColor: 'var(--bg)',
            borderColor: 'var(--border)',
          }}
        >
          <div className="grid divide-y md:grid-cols-3 md:divide-x md:divide-y-0" style={{ borderColor: 'var(--border)' }}>
            {steps.map((step) => (
              <div
                key={step.num}
                className="flex flex-col justify-between p-4 sm:p-4.5"
                style={{ borderColor: 'var(--border)' }}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="inline-flex items-center rounded-md px-1.5 py-0.5 font-mono text-[11px] font-bold"
                      style={{
                        backgroundColor: 'var(--accent-soft)',
                        color: 'var(--accent-text)',
                      }}
                    >
                      {step.num}
                    </span>
                    <code
                      className="rounded border px-1.5 py-0.5 text-[11px]"
                      style={{
                        backgroundColor: 'var(--surface)',
                        borderColor: 'var(--border)',
                        color: 'var(--fg-muted)',
                      }}
                    >
                      {step.cmdHint}
                    </code>
                  </div>
                  <div className="mt-2.5 text-sm font-bold" style={{ color: 'var(--fg)' }}>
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
      </div>
    </section>
  )
}
