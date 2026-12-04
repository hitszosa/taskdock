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
    navReleases: '发布记录',
    workbenchTag: 'WORKBENCH',
    heroBadge: '零服务器 · AI-Native 开源工作台',
    heroSyncLabel: '快照同步',
    metricTotal: '社区任务',
    metricAvailable: '可认领',
    metricClaimed: '开发中',
    metricDone: '已完成',
    metricContributors: '贡献者',
    protocolLabel: '三步协作流',
    step1Title: '挑选任务并认领',
    step1Desc: '筛选可认领任务，在 Issue 下评论认领指令防撞车占位。',
    step2Title: '复制 AI 任务包',
    step2Desc: '一键复制含仓库规范、入口文件与验收清单的结构化 Prompt。',
    step3Title: '本地验证并提 PR',
    step3Desc: '跑通本地验证命令后发起 PR（关联 #编号），自动通过安全护栏。',
    roadmapEyebrow: 'MILESTONES',
    roadmapTitle: '版本路线图',
    roadmapFilterActive: '当前筛选赛道：',
    roadmapClearTrack: '显示全部',
    stageActive: '进行中',
    stagePlanned: '规划中',
    stageDone: '已完成',
    stageTasksUnit: '项任务完成',
    tasksEyebrow: 'DISPATCH BOARD',
    tasksTitle: '任务领取台',
    searchPlaceholder: '搜索 #编号、标题、入口文件或标签...',
    clearFilters: '重置筛选',
    repoAll: '全部仓库',
    trackAll: '全部赛道',
    onlyGoodFirst: '新手友好',
    viewLabel: '视图密度',
    viewCard: '卡片',
    viewCompact: '紧凑',
    sortLabel: '排序方式',
    sortUpdated: '最近更新',
    sortNewest: '最新发布',
    sortDiscussed: '讨论最多',
    sortGoodFirst: '新手友好优先',
    updatedPrefix: '更新于',
    statusAvailable: '可认领',
    statusClaimed: '开发中',
    statusBlocked: '阻塞',
    statusDone: '已完成',
    statusAll: '全部',
    bugTag: 'Bug 修复',
    agentReadyTag: 'Agent 就绪',
    agentReadyTip: '包含完整四段式（目标 / 入口文件 / 验收清单 / 验证命令）',
    unassignedLabel: '待认领',
    emptyTasksTitle: '当前筛选条件下没有匹配的任务',
    emptyTasksHint: '可清除搜索词或重置赛道与状态筛选查看全部任务。',
    emptySnapshotTitle: '暂未发布可认领社区任务',
    emptySnapshotHint: '维护者创建带 [Task] 标题与状态标签的 Issue 后将自动同步至此。',
    openRepoIssues: '前往 GitHub Issues',
    copyAiPack: '复制 AI 包',
    copiedShort: '已复制',
    claimAction: '去认领',
    viewDetails: '详情',
    drawerClaimStep: 'STEP 01 · 认领防撞车',
    drawerClaimHint: '先复制认领指令并在 GitHub Issue 评论发送，系统将自动为你锁定任务状态。',
    drawerGoal: '背景与目标',
    drawerChecklist: '验收标准（完成定义）',
    drawerEntries: '推荐入口文件',
    drawerVerify: '本地验证命令',
    drawerTerminal: '终端一键认领（gh CLI）',
    copyCmd: '复制',
    drawerClaimBtn: '复制认领指令并打开 Issue',
    drawerCopyLink: '复制任务链接',
    drawerPromptSection: 'STEP 02 · AI 编程代理任务包',
    drawerPromptModePure: '纯任务 Prompt',
    drawerPromptModeCli: '含 CLI 认领流',
    drawerCopyPromptBtn: '复制 AI 任务包',
    contributorsEyebrow: 'COMMUNITY',
    contributorsTitle: '贡献者徽章墙',
    contributorsDesc: '基于已合入 PR 与关联赛道自动授予，零人工统计。',
    contributorsEmpty: '暂无已合入贡献记录，挑选上方可认领任务成为首位共建者！',
    contributorsBrowseCta: '浏览可认领任务',
    mergedPrsLabel: '合入 PR',
    commitsLabel: '提交',
    poweredBy: 'Powered by TaskDock · 零服务器开源社区协作工作台',
    toastClaimCopied: '已复制“{cmd}”！请在打开的 Issue 评论框粘贴发送完成认领',
    toastClaimOnlyCopied: '已复制认领指令“{cmd}”！',
    toastPromptCopied: '已复制 #{num} AI Agent 任务包，可直接粘贴给编程代理！',
    toastCmdCopied: '已复制命令到剪贴板！',
    toastPathCopied: '已复制路径：{path}',
    toastLinkCopied: '已复制 #{num} 任务直达链接，分享后将直接打开详情！',
    loadError: '加载 community-data.json 失败',
    retryAction: '重新加载',
  },
  en: {
    navTasks: 'Task Board',
    navRoadmap: 'Roadmap',
    navContributors: 'Contributors',
    navDocs: 'Docs',
    navDiscussions: 'Discussions',
    navReleases: 'Releases',
    workbenchTag: 'WORKBENCH',
    heroBadge: 'Zero-Server · AI-Native Community Workbench',
    heroSyncLabel: 'Snapshot',
    metricTotal: 'Total Tasks',
    metricAvailable: 'Available',
    metricClaimed: 'In Progress',
    metricDone: 'Completed',
    metricContributors: 'Contributors',
    protocolLabel: '3-Step Workflow',
    step1Title: 'Pick & Claim',
    step1Desc: 'Select an open task and comment the claim command on GitHub to lock it.',
    step2Title: 'Copy AI Task Pack',
    step2Desc: 'Grab a structured prompt bundled with repo rules, entry files, and checklists.',
    step3Title: 'Verify & Open PR',
    step3Desc: 'Run the local verify command, open a PR with Closes #N, and pass CI guardrails.',
    roadmapEyebrow: 'MILESTONES',
    roadmapTitle: 'Roadmap',
    roadmapFilterActive: 'Filtered by track:',
    roadmapClearTrack: 'Show all',
    stageActive: 'Active',
    stagePlanned: 'Planned',
    stageDone: 'Done',
    stageTasksUnit: 'tasks completed',
    tasksEyebrow: 'DISPATCH BOARD',
    tasksTitle: 'Task Board',
    searchPlaceholder: 'Search #id, title, entry files, or labels...',
    clearFilters: 'Reset filters',
    repoAll: 'All Repos',
    trackAll: 'All Tracks',
    onlyGoodFirst: 'Good First Issue',
    viewLabel: 'View density',
    viewCard: 'Cards',
    viewCompact: 'Compact',
    sortLabel: 'Sort tasks',
    sortUpdated: 'Recently Updated',
    sortNewest: 'Newest',
    sortDiscussed: 'Most Discussed',
    sortGoodFirst: 'Good First Priority',
    updatedPrefix: 'Updated',
    statusAvailable: 'Available',
    statusClaimed: 'Claimed',
    statusBlocked: 'Blocked',
    statusDone: 'Done',
    statusAll: 'All',
    bugTag: 'Bug Fix',
    agentReadyTag: 'Agent-Ready',
    agentReadyTip: 'Complete 4-section spec (Goal / Entry Files / Checklist / Verify Command)',
    unassignedLabel: 'Unassigned',
    emptyTasksTitle: 'No matching tasks found',
    emptyTasksHint: 'Clear your search query or reset track and status filters to view all tasks.',
    emptySnapshotTitle: 'No community tasks published yet',
    emptySnapshotHint: 'Tasks appear automatically once [Task] issues with status labels are opened.',
    openRepoIssues: 'View GitHub Issues',
    copyAiPack: 'Copy AI Pack',
    copiedShort: 'Copied',
    claimAction: 'Claim',
    viewDetails: 'Details',
    drawerClaimStep: 'STEP 01 · CLAIM & LOCK',
    drawerClaimHint: 'Copy the claim command and post it on the GitHub Issue to prevent duplicate work.',
    drawerGoal: 'Goal & Context',
    drawerChecklist: 'Acceptance Checklist',
    drawerEntries: 'Recommended Entry Files',
    drawerVerify: 'Local Verification Command',
    drawerTerminal: 'Terminal Claim (gh CLI)',
    copyCmd: 'Copy',
    drawerClaimBtn: 'Copy Claim Command & Open Issue',
    drawerCopyLink: 'Copy Task Link',
    drawerPromptSection: 'STEP 02 · AI AGENT TASK PACK',
    drawerPromptModePure: 'Pure Prompt',
    drawerPromptModeCli: 'CLI + Agent',
    drawerCopyPromptBtn: 'Copy AI Task Pack',
    contributorsEyebrow: 'COMMUNITY',
    contributorsTitle: 'Contributor Wall',
    contributorsDesc: 'Automatically awarded from merged PRs and linked tracks.',
    contributorsEmpty: 'No merged PRs recorded yet — pick an open task above to become the first contributor!',
    contributorsBrowseCta: 'Browse Open Tasks',
    mergedPrsLabel: 'Merged PRs',
    commitsLabel: 'Commits',
    poweredBy: 'Powered by TaskDock · Zero-Server Open-Source Workbench',
    toastClaimCopied: 'Copied "{cmd}"! Paste it in the Issue comment box to claim.',
    toastClaimOnlyCopied: 'Copied claim command "{cmd}"!',
    toastPromptCopied: 'Copied #{num} AI Agent Task Pack! Paste it into your coding agent.',
    toastCmdCopied: 'Copied command to clipboard!',
    toastPathCopied: 'Copied file path: {path}',
    toastLinkCopied: 'Copied direct link to #{num}! Opening it jumps straight to this task.',
    loadError: 'Failed to load community-data.json',
    retryAction: 'Reload',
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

export function formatRelativeTime(iso: string | undefined | null, locale: Locale, nowMs = Date.now()): string {
  if (!iso) return ''
  const parsed = Date.parse(iso)
  if (!Number.isFinite(parsed)) return ''
  const diffSec = Math.floor((nowMs - parsed) / 1000)

  if (diffSec < 60) {
    return locale === 'zh-CN' ? '刚刚' : 'just now'
  }
  const mins = Math.floor(diffSec / 60)
  if (mins < 60) {
    return locale === 'zh-CN' ? `${mins} 分钟前` : `${mins}m ago`
  }
  const hours = Math.floor(mins / 60)
  if (hours < 24) {
    return locale === 'zh-CN' ? `${hours} 小时前` : `${hours}h ago`
  }
  const days = Math.floor(hours / 24)
  if (days < 30) {
    return locale === 'zh-CN' ? `${days} 天前` : `${days}d ago`
  }
  const months = Math.floor(days / 30)
  if (months < 12) {
    return locale === 'zh-CN' ? `${months} 个月前` : `${months}mo ago`
  }
  const years = Math.floor(days / 365)
  return locale === 'zh-CN' ? `${years} 年前` : `${years}y ago`
}
