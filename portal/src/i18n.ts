import type { ContributorBadge, DifficultyKey, Locale, LocalizedText, TaskStatusKey } from './types'

export function pickText(val: LocalizedText | undefined | null, locale: Locale): string {
  if (!val) return ''
  if (typeof val === 'string') return val
  return (locale === 'zh-CN' ? val['zh-CN'] || val.en : val.en || val['zh-CN']) || ''
}

export const COPY = {
  'zh-CN': {
    navTasks: '任务大厅',
    navRoadmap: '路线图',
    navContributors: '贡献者',
    navDocs: '文档',
    navDiscussions: '讨论区',
    heroBadge: '零服务器 · AI-Native 开源工作台',
    metricTotal: '社区任务',
    metricAvailable: '可认领',
    metricClaimed: '开发中',
    metricDone: '已完成',
    metricContributors: '贡献者',
    step1Title: '1. 挑选任务并认领',
    step1Desc: '筛选可认领任务，评论 /claim 或 /认领 防撞车占位。',
    step2Title: '2. 一键复制 AI 任务包',
    step2Desc: '复制含仓库规范、入口文件与验收清单的 Prompt 给你的编程代理。',
    step3Title: '3. 本地验证并提 PR',
    step3Desc: '跑通验证命令后发起 PR（Closes #编号），自动通过卫生与安全护栏。',
    roadmapTitle: '版本路线图',
    stageActive: '进行中',
    stagePlanned: '规划中',
    stageDone: '已完成',
    tasksTitle: '任务领取台',
    searchPlaceholder: '搜索 #编号、关键词、文件或仓库...',
    trackAll: '全部赛道',
    onlyGoodFirst: '只看新手友好',
    statusAvailable: '可认领',
    statusClaimed: '开发中',
    statusBlocked: '阻塞',
    statusDone: '已完成',
    statusAll: '全部',
    bugTag: 'Bug 修复',
    emptyTasksTitle: '当前筛选条件下没有匹配的任务',
    emptyTasksHint: '尝试切换“全部赛道”或“全部”状态查看其他任务。',
    copyAiPack: '复制 AI 任务包',
    claimAction: '去认领 →',
    viewDetails: '查看详情 →',
    drawerGoal: '背景与目标',
    drawerChecklist: '验收标准（完成定义）',
    drawerEntries: '推荐入口文件',
    drawerVerify: '本地验证命令',
    drawerTerminal: '终端一键认领（gh CLI）',
    copyCmd: '复制命令',
    drawerClaimBtn: '复制认领指令并打开 Issue',
    drawerPromptModePure: '纯任务 Prompt',
    drawerPromptModeCli: '含 CLI 完整流',
    drawerCopyPromptBtn: '复制 AI Agent 任务包',
    contributorsTitle: '贡献者徽章墙',
    contributorsDesc: '仅根据已合入 PR 与明确关联的任务赛道自动授予。',
    contributorsEmpty: '暂无已合入贡献记录，欢迎成为首位贡献者！',
    mergedPrsLabel: '个合入 PR',
    commitsLabel: '次提交',
    poweredBy: 'Powered by TaskDock · 零服务器开源社区协作工作台',
    toastClaimCopied: '已复制“{cmd}”！正在打开 Issue 评论区，粘贴发送即可认领',
    toastPromptCopied: '已复制 #{num} AI Agent 任务包，可直接粘贴给编程代理！',
    toastCmdCopied: '已复制终端认领命令！',
    loadError: '加载 community-data.json 失败',
  },
  en: {
    navTasks: 'Task Board',
    navRoadmap: 'Roadmap',
    navContributors: 'Contributors',
    navDocs: 'Docs',
    navDiscussions: 'Discussions',
    heroBadge: 'Zero-Server · AI-Native Community Workbench',
    metricTotal: 'Total Tasks',
    metricAvailable: 'Available',
    metricClaimed: 'In Progress',
    metricDone: 'Completed',
    metricContributors: 'Contributors',
    step1Title: '1. Pick & Claim',
    step1Desc: 'Browse open tasks and comment /claim (or /认领) to prevent collisions.',
    step2Title: '2. Copy AI Task Pack',
    step2Desc: 'One-click prompt bundled with guide docs, entry files, and checklists.',
    step3Title: '3. Verify & Open PR',
    step3Desc: 'Run local checks, open a PR with Closes #N, and pass automated guardrails.',
    roadmapTitle: 'Roadmap',
    stageActive: 'Active',
    stagePlanned: 'Planned',
    stageDone: 'Done',
    tasksTitle: 'Task Board',
    searchPlaceholder: 'Search #id, keywords, files, or repo...',
    trackAll: 'All Tracks',
    onlyGoodFirst: 'Good First Issue',
    statusAvailable: 'Available',
    statusClaimed: 'Claimed',
    statusBlocked: 'Blocked',
    statusDone: 'Done',
    statusAll: 'All',
    bugTag: 'Bug Fix',
    emptyTasksTitle: 'No matching tasks found',
    emptyTasksHint: 'Try clearing search terms or switching back to All Tracks / All.',
    copyAiPack: 'Copy AI Pack',
    claimAction: 'Claim →',
    viewDetails: 'Details →',
    drawerGoal: 'Goal & Context',
    drawerChecklist: 'Acceptance Checklist',
    drawerEntries: 'Recommended Entry Files',
    drawerVerify: 'Local Verification Command',
    drawerTerminal: 'Quick Terminal Claim (gh CLI)',
    copyCmd: 'Copy',
    drawerClaimBtn: 'Copy Claim Command & Open Issue',
    drawerPromptModePure: 'Pure Prompt',
    drawerPromptModeCli: 'CLI + Agent',
    drawerCopyPromptBtn: 'Copy AI Agent Task Pack',
    contributorsTitle: 'Contributor Wall',
    contributorsDesc: 'Badges are awarded automatically from merged PRs and linked tracks.',
    contributorsEmpty: 'No merged PRs recorded yet—be the first contributor!',
    mergedPrsLabel: 'merged PRs',
    commitsLabel: 'commits',
    poweredBy: 'Powered by TaskDock · Zero-Server Open-Source Workbench',
    toastClaimCopied: 'Copied "{cmd}"! Paste it in the Issue comment box to claim.',
    toastPromptCopied: 'Copied #{num} AI Agent Task Pack! Paste it into your coding agent.',
    toastCmdCopied: 'Copied terminal claim command!',
    loadError: 'Failed to load community-data.json',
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
  if (locale === 'zh-CN') {
    if (diff === 'good-first') return '新手友好'
    if (diff === 'advanced') return '进阶挑战'
    return '标准任务'
  }
  if (diff === 'good-first') return 'Good First'
  if (diff === 'advanced') return 'Advanced'
  return 'Standard'
}

export function badgeInfo(badge: ContributorBadge, locale: Locale): { title: string; tip: string } {
  if (locale === 'zh-CN') {
    switch (badge) {
      case 'first-merge':
        return { title: '破冰首发', tip: '至少 1 个 PR 已合入' }
      case 'multi-track':
        return { title: '跨赛道共建', tip: '已合入 PR 关联至少 2 条赛道' }
      case 'cross-repo':
        return { title: '多仓协同', tip: '在多仓库均有合入贡献' }
      case 'core-builder':
        return { title: '核心共建', tip: '至少 5 个 PR 已合入' }
    }
  }
  switch (badge) {
    case 'first-merge':
      return { title: 'First Merge', tip: 'At least 1 merged PR' }
    case 'multi-track':
      return { title: 'Multi-Track', tip: 'Merged PRs spanning >= 2 tracks' }
    case 'cross-repo':
      return { title: 'Cross-Repo', tip: 'Merged PRs across >= 2 repositories' }
    case 'core-builder':
      return { title: 'Core Builder', tip: 'At least 5 merged PRs' }
  }
}
