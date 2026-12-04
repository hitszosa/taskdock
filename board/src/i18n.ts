import type { DifficultyKey, Locale, LocalizedText, TaskStatusKey } from './types.ts'

export function pickText(val: LocalizedText | undefined | null, locale: Locale): string {
  if (!val) return ''
  if (typeof val === 'string') return val
  return (locale === 'zh-CN' ? val['zh-CN'] || val.en : val.en || val['zh-CN']) || ''
}

export const COPY = {
  'zh-CN': {
    boardTitle: '社区任务大厅',
    searchPlaceholder: '搜索 #编号、标题、入口文件、里程碑...',
    trackAll: '全部赛道',
    statusAll: '全部',
    statusAvailable: '可认领',
    statusClaimed: '开发中',
    statusBlocked: '阻塞',
    statusDone: '已完成',
    goodFirst: '新手友好',
    advanced: '进阶挑战',
    standard: '标准任务',
    bugTag: 'Bug',
    agentReadyTag: 'Agent 就绪',
    agentReadyTip: '包含完整四段式（目标 / 入口文件 / 验收清单 / 验证命令）',
    copyAiPack: '复制 AI 包',
    copied: '已复制',
    details: '详情',
    resetFilters: '重置筛选',
    loading: '正在加载社区任务快照...',
    emptyFiltered: '当前筛选条件下没有匹配的任务',
    emptySnapshot: '暂未发布可认领社区任务',
    errorPrefix: '加载任务快照失败：',
    retry: '重试',
    showAll: '展开全部 ({count})',
    claimStep: 'STEP 01 · 认领防撞车',
    claimHint: '先在 Issue 评论认领指令锁定归属，防止多人重复开发。',
    claimOpenBtn: '复制指令并打开 Issue',
    claimCliBtn: 'gh CLI 认领',
    goalHeading: '背景与目标',
    entriesHeading: '推荐入口文件（点击复制）',
    checklistHeading: '验收标准',
    verifyHeading: '本地验证命令',
    copyCmd: '复制',
    promptSection: 'STEP 02 · AI 编程代理任务包',
    promptPure: '纯 Prompt',
    promptCli: '含 CLI 认领',
    copyPrompt: '复制 AI 任务包',
    close: '关闭',
    poweredBy: 'Powered by TaskDock',
    toastClaimCopied: '已复制认领指令 {cmd}',
    toastPromptCopied: '已复制 #{num} AI 任务包',
    toastCopied: '已复制到剪贴板',
  },
  en: {
    boardTitle: 'Community Task Board',
    searchPlaceholder: 'Search #id, title, entry files, milestone...',
    trackAll: 'All Tracks',
    statusAll: 'All',
    statusAvailable: 'Available',
    statusClaimed: 'Claimed',
    statusBlocked: 'Blocked',
    statusDone: 'Done',
    goodFirst: 'Good First',
    advanced: 'Advanced',
    standard: 'Standard',
    bugTag: 'Bug',
    agentReadyTag: 'Agent-Ready',
    agentReadyTip: 'Complete 4-section spec (Goal / Entry Files / Checklist / Verify Command)',
    copyAiPack: 'Copy AI Pack',
    copied: 'Copied',
    details: 'Details',
    resetFilters: 'Reset',
    loading: 'Loading community tasks...',
    emptyFiltered: 'No matching tasks for current filters',
    emptySnapshot: 'No community tasks published yet',
    errorPrefix: 'Failed to load task snapshot: ',
    retry: 'Retry',
    showAll: 'Show all ({count})',
    claimStep: 'STEP 01 · CLAIM & LOCK',
    claimHint: 'Comment the claim command on the GitHub issue first to prevent duplicate work.',
    claimOpenBtn: 'Copy Command & Open Issue',
    claimCliBtn: 'gh CLI Claim',
    goalHeading: 'Goal & Context',
    entriesHeading: 'Recommended Entry Files (click to copy)',
    checklistHeading: 'Acceptance Checklist',
    verifyHeading: 'Local Verification Command',
    copyCmd: 'Copy',
    promptSection: 'STEP 02 · AI AGENT TASK PACK',
    promptPure: 'Pure Prompt',
    promptCli: 'CLI + Agent',
    copyPrompt: 'Copy AI Task Pack',
    close: 'Close',
    poweredBy: 'Powered by TaskDock',
    toastClaimCopied: 'Copied claim command {cmd}',
    toastPromptCopied: 'Copied #{num} AI Task Pack',
    toastCopied: 'Copied to clipboard',
  },
} as const

export function statusLabel(status: TaskStatusKey, locale: Locale): string {
  const c = COPY[locale]
  if (status === 'available') return c.statusAvailable
  if (status === 'claimed') return c.statusClaimed
  if (status === 'blocked') return c.statusBlocked
  return c.statusDone
}

export function difficultyLabel(diff: DifficultyKey, locale: Locale): string {
  const c = COPY[locale]
  if (diff === 'good-first') return c.goodFirst
  if (diff === 'advanced') return c.advanced
  return c.standard
}
