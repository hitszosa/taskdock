export type Locale = 'zh-CN' | 'en'
export type LocalizedText = string | { 'zh-CN'?: string; en?: string }

export type TaskStatusKey = 'available' | 'claimed' | 'blocked' | 'done'
export type DifficultyKey = 'good-first' | 'standard' | 'advanced'
export type ContributorBadge = 'first-merge' | 'multi-track' | 'cross-repo' | 'core-builder'

export interface ProjectConfig {
  name: string
  tagline: LocalizedText
  locale: Locale
  accentColor: string
  basePath: string
  logo: string | null
  repos: string[]
  primaryRepo: string
  links: {
    docs: string
    discussions: string
    releases: string
  }
}

export interface AgentConfig {
  guideFiles: string[]
  prTemplate: string
  defaultVerifyCmd: string
}

export interface TrackSummary {
  key: string
  label: LocalizedText
  description: LocalizedText
  total: number
  available: number
  claimed: number
  done: number
}

export interface RoadmapStage {
  id: string
  tag: string
  title: LocalizedText
  description: LocalizedText
  status: string
  tracks: string[]
  done: number
  total: number
}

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
  rawTitle: string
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

export interface Contributor {
  login: string
  avatarUrl: string
  url: string
  commits: number
  mergedPrs: number
  tracks: string[]
  badges: ContributorBadge[]
}

export interface CommunitySnapshot {
  schema: number
  generatedAt: string
  project: ProjectConfig
  governance: {
    claimCommands: string[]
    unclaimCommands: string[]
    remindAfterDays: number
    releaseAfterDays: number
    labels?: Record<string, string[]>
    bugTriage?: Record<string, unknown>
    prGuard?: Record<string, unknown>
    taskLint?: Record<string, unknown>
  }
  agent: AgentConfig
  metrics: {
    totalTasks: number
    available: number
    claimed: number
    blocked: number
    done: number
    contributors: number
  }
  tracks: TrackSummary[]
  stages: RoadmapStage[]
  tasks: CommunityTask[]
  contributors: Contributor[]
}
