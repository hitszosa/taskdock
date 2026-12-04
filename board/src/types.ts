export type Locale = 'zh-CN' | 'en'
export type LocalizedText = string | { 'zh-CN'?: string; en?: string }
export type TaskStatusKey = 'available' | 'claimed' | 'blocked' | 'done'
export type DifficultyKey = 'good-first' | 'standard' | 'advanced'
export type DensityMode = 'card' | 'compact'
export type ThemeMode = 'auto' | 'light' | 'dark'
export type PromptMode = 'pure' | 'cli'

export interface Assignee {
  login: string
  avatarUrl: string
  url: string
}

export interface CommunityTask {
  number: number
  repo: string
  repoShort: string
  kind: 'task' | 'bug'
  title: string
  rawTitle?: string
  url: string
  commentUrl: string
  state: 'open' | 'closed'
  status: TaskStatusKey
  track: string
  difficulty: DifficultyKey
  milestone?: string | null
  summary: string
  goal: string
  entries: string[]
  checklist: string[]
  verifyCmd: string
  labels: string[]
  assignees: Assignee[]
  comments: number
  createdAt: string
  updatedAt: string
}

export interface TrackSummary {
  key: string
  label: LocalizedText
  description?: LocalizedText
  total: number
  available: number
  claimed: number
  done: number
}

export interface ProjectConfig {
  name: string
  tagline?: LocalizedText
  locale?: Locale
  accentColor?: string
  basePath?: string
  repos?: string[]
  primaryRepo?: string
}

export interface GovernanceConfig {
  claimCommands?: string[]
  unclaimCommands?: string[]
  remindAfterDays?: number
  releaseAfterDays?: number
}

export interface AgentConfig {
  guideFiles?: string[]
  issueTemplate?: string
  prTemplate?: string
  defaultVerifyCmd?: string
}

export interface CommunitySnapshot {
  schema: number
  generatedAt?: string
  project: ProjectConfig
  governance?: GovernanceConfig
  agent?: AgentConfig
  metrics?: {
    totalTasks: number
    available: number
    claimed: number
    blocked: number
    done: number
    contributors: number
  }
  tracks?: TrackSummary[]
  tasks: CommunityTask[]
}
