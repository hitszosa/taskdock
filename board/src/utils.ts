import type { CommunitySnapshot, CommunityTask, Locale, TaskStatusKey } from './types.ts'

/**
 * Strictly allow only http:// and https:// URLs to prevent javascript:/data:/vbscript: XSS.
 */
export function safeHttpUrl(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  const trimmed = raw.trim()
  if (!trimmed) return ''
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href
    }
  } catch {
    return ''
  }
  return ''
}

/**
 * Validate hex color (#RRGGBB) so untrusted snapshot metadata cannot inject CSS rules.
 */
export function safeHexColor(raw: unknown, fallback = '#2563EB'): string {
  if (typeof raw !== 'string') return fallback
  const trimmed = raw.trim()
  return /^#[0-9A-Fa-f]{6}$/.test(trimmed) ? trimmed : fallback
}

export function resolveLocale(attrLocale: string | null | undefined, snapshotLocale?: string): Locale {
  const norm = (attrLocale || 'auto').trim()
  if (norm === 'zh-CN' || norm === 'en') return norm
  if (snapshotLocale === 'zh-CN' || snapshotLocale === 'en') return snapshotLocale
  if (typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('zh')) {
    return 'zh-CN'
  }
  return 'en'
}

export function isAgentReadyTask(task: CommunityTask): boolean {
  return Boolean(
    Array.isArray(task.entries) &&
      task.entries.length > 0 &&
      Array.isArray(task.checklist) &&
      task.checklist.length > 0 &&
      typeof task.verifyCmd === 'string' &&
      task.verifyCmd.trim().length > 0,
  )
}

export function validateSnapshotBasic(raw: unknown): CommunitySnapshot {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Snapshot root must be a JSON object')
  }
  const obj = raw as Record<string, unknown>
  if (!Array.isArray(obj.tasks)) {
    throw new Error('Snapshot missing "tasks" array')
  }
  if (!obj.project || typeof obj.project !== 'object') {
    throw new Error('Snapshot missing "project" metadata')
  }
  return raw as CommunitySnapshot
}

export interface FilterCriteria {
  query: string
  track: string
  status: 'all' | TaskStatusKey
  onlyGoodFirst: boolean
}

export function filterTasks(tasks: CommunityTask[], criteria: FilterCriteria): CommunityTask[] {
  const q = criteria.query.trim().toLowerCase()
  const trackLow = criteria.track.trim().toLowerCase()

  const filtered = tasks.filter((task) => {
    if (trackLow && trackLow !== 'all' && (task.track || '').toLowerCase() !== trackLow) {
      return false
    }
    if (criteria.status !== 'all' && task.status !== criteria.status) {
      return false
    }
    if (criteria.onlyGoodFirst && task.difficulty !== 'good-first') {
      return false
    }
    if (!q) return true
    const haystack = [
      task.title,
      task.summary,
      task.goal,
      task.repo,
      task.milestone || '',
      `#${task.number}`,
      ...(Array.isArray(task.labels) ? task.labels : []),
      ...(Array.isArray(task.entries) ? task.entries : []),
    ]
      .join(' ')
      .toLowerCase()
    return haystack.includes(q)
  })

  return filtered.sort((a, b) => {
    const tA = Date.parse(a.updatedAt || '') || 0
    const tB = Date.parse(b.updatedAt || '') || 0
    if (tB !== tA) return tB - tA
    return (b.number || 0) - (a.number || 0)
  })
}

export function formatRelativeTime(iso: string | undefined | null, locale: Locale, nowMs = Date.now()): string {
  if (!iso) return ''
  const parsed = Date.parse(iso)
  if (!Number.isFinite(parsed)) return ''
  const diffSec = Math.max(0, Math.floor((nowMs - parsed) / 1000))
  if (diffSec < 60) return locale === 'zh-CN' ? '刚刚' : 'just now'
  const mins = Math.floor(diffSec / 60)
  if (mins < 60) return locale === 'zh-CN' ? `${mins} 分钟前` : `${mins}m ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return locale === 'zh-CN' ? `${hours} 小时前` : `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days < 30) return locale === 'zh-CN' ? `${days} 天前` : `${days}d ago`
  const months = Math.floor(days / 30)
  if (months < 12) return locale === 'zh-CN' ? `${months} 个月前` : `${months}mo ago`
  const years = Math.floor(days / 365)
  return locale === 'zh-CN' ? `${years} 年前` : `${years}y ago`
}
