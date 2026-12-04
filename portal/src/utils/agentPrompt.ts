import type { AgentConfig, CommunityTask, Locale } from '../types'

export type PromptMode = 'pure' | 'cli'

export function buildAgentPrompt(
  task: CommunityTask,
  agent: AgentConfig,
  locale: Locale,
  mode: PromptMode = 'pure',
  claimCmd = '/claim',
): string {
  const guides = agent.guideFiles.length > 0 ? agent.guideFiles.join(', ') : 'AGENTS.md'
  const entries =
    task.entries.length > 0
      ? task.entries.map((e) => `   - ${e}`).join('\n')
      : locale === 'zh-CN'
        ? '   - 请先检索仓库对应模块目录'
        : '   - Search the relevant module directory first'

  const checklist =
    task.checklist.length > 0
      ? task.checklist.map((c) => `   - [ ] ${c}`).join('\n')
      : locale === 'zh-CN'
        ? '   - [ ] 完成任务目标并补充对应测试'
        : '   - [ ] Implement the goal and add matching unit tests'

  const verifyRaw = (task.verifyCmd || agent.defaultVerifyCmd || '').trim() || '# Run project test suite'
  const verify = verifyRaw
    .split(/\r?\n/)
    .map((line) => `   ${line}`)
    .join('\n')
  const isBug = task.kind === 'bug'

  if (locale === 'zh-CN') {
    const head = isBug
      ? `请帮我修复 ${task.repo} 的社区 Bug 任务 #${task.number}：${task.title}`
      : `请帮我完成 ${task.repo} 的社区任务 #${task.number}：${task.title}`
    const steps = [
      `1. 先阅读仓库根目录规范文档（${guides}），遵守架构边界与隐私脱敏红线。`,
      `2. 推荐入口文件（请严格围绕以下范围修改，避免顺手改动无关文件、CI 工作流或 lockfile）：\n${entries}`,
      `3. 验收标准：\n${checklist}`,
      `4. 本地验证命令（修改完成后必须真实运行）：\n${verify}`,
      `5. 完成后按 ${agent.prTemplate} 填写中文说明，在 PR 正文写上 Closes #${task.number}，并粘贴上述本地验证命令的真实输出（勿留占位符）。`,
    ]
    if (mode === 'cli') {
      steps.unshift(
        `0. 先认领任务防撞车：gh issue comment ${task.number} --repo ${task.repo} --body "${claimCmd}"`,
      )
    }
    return [head, '', '背景与目标：', task.goal || task.summary, '', '执行规范：', ...steps].join('\n')
  }

  const head = isBug
    ? `Please fix bug issue #${task.number} in ${task.repo}: ${task.title}`
    : `Please complete task #${task.number} in ${task.repo}: ${task.title}`
  const steps = [
    `1. Read repository guidelines (${guides}) first and respect module boundaries & privacy rules.`,
    `2. Recommended entry files (keep edits strictly scoped here; avoid touching unrelated files, CI workflows, or lockfiles):\n${entries}`,
    `3. Acceptance checklist:\n${checklist}`,
    `4. Local verification command (run after your final edit):\n${verify}`,
    `5. Fill in ${agent.prTemplate}, include "Closes #${task.number}", and paste real local verification output (no placeholders) in your PR description.`,
  ]
  if (mode === 'cli') {
    steps.unshift(
      `0. Claim the issue first: gh issue comment ${task.number} --repo ${task.repo} --body "${claimCmd}"`,
    )
  }
  return [head, '', 'Goal & Context:', task.goal || task.summary, '', 'Instructions:', ...steps].join('\n')
}
