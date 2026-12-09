<div align="center">

# TaskDock

### AI 时代开源社区协作工作台 — 零服务器 · 零 LLM 成本

[![TaskDock CI](https://img.shields.io/github/actions/workflow/status/hitszosa/taskdock/ci.yml?branch=main&label=CI&style=flat-square)](https://github.com/hitszosa/taskdock/actions/workflows/ci.yml)
[![Latest Tag](https://img.shields.io/github/v/tag/hitszosa/taskdock?label=version&color=2563EB&style=flat-square)](https://github.com/hitszosa/taskdock/tags)
[![Zero Cost](https://img.shields.io/badge/Server_%26_LLM_Cost-%240-10B981?style=flat-square)](#为什么需要-taskdock)
[![Embed Size](https://img.shields.io/badge/%3Ctaskdock--board%3E-10.4_KB_gzip-7C3AED?style=flat-square)](./docs/embed-board.md)
[![License: MIT](https://img.shields.io/github/license/hitszosa/taskdock?style=flat-square)](./LICENSE)

[English README](./README.md) · [在线 Dogfooding 门户](https://hitszosa.github.io/taskdock/) · [嵌入式 `<taskdock-board>`](./docs/embed-board.md) · [数据契约规范](./docs/data-contract.md) · [CLI 命令参考](./docs/cli-reference.md) · [Bug 自动转任务](./docs/bug-triage.md)

</div>

---

**TaskDock** 是一套完全运行在 GitHub 原生基础设施上的 **BYO-Agent（贡献者自带 AI 算力）开源协作工作台**：维护者只需一份 `taskdock.yml`，外部贡献者即可搭配 `Claude Code` / `Cursor` / `Codex` / `Antigravity`，通过 **4 段式任务协议 + 防撞车认领 + Anti-Slop 反垃圾 AI PR 护栏 + Headless 无头引擎 / 嵌入式看板** 高效交付高质量 PR——**服务器费用 \$0，LLM API 费用 \$0**。

> [!TIP]
> **已在真实生产项目验证**：在 [OH-MY-HITA](https://kajimi16.github.io/OH-MY-HITA/) 门户上线当晚，即有外部贡献者直接复制任务包领活并一次性合入 **6 个全绿跨端 PR**。

---

## 整体协作闭环

```mermaid
flowchart LR
    A["4 段式任务 Issue<br/>目标 · 入口文件 · 验收清单 · 验证命令"] --> B["Agent-Ready Task Lint<br/>Git Tree 校验路径 + (new) 标记"]
    B --> C{"前端交付模式"}
    C -->|mode: full| C1["内置双语门户<br/>GitHub Pages 自动部署"]
    C -->|mode: headless| C2["reusable-snapshot.yml<br/>Artifact 或 taskdock-data 分支"]
    C2 --> C3["&lt;taskdock-board&gt; (10.4 KB gzip)<br/>或接入自有官网"]
    C1 & C3 --> D["贡献者 + BYO AI Agent<br/>/认领 + 一键复制 AI 任务包"]
    D --> E["双层 PR 防线<br/>零检出 PR Guard + 沙箱 PR Hygiene"]
    E --> F["高质量合入<br/>状态自愈补关单 + 自动贡献者徽章"]
```

---

## 为什么需要 TaskDock？

AI 编程时代，开源项目同时面临两个极端痛点：
1. **优质贡献者（及其 AI 代理）无从下手**：不知道该改哪些文件、如何本地验证、任务是否已被别人认领；
2. **维护者苦于 AI Slop（低质量 AI 垃圾 PR）**：未认领直接开 PR、越界重构无关文件甚至篡改 CI/lockfile、没跑测试就留着模板占位符提交。

TaskDock 用确定性 GitHub Actions 与开放协议一次解决两端问题：

| 核心能力 | 说明 |
|---|---|
| **单文件声明式配置** | 一份 [`taskdock.yml`](./taskdock.yml) 统一管理赛道、中英双语文案、多仓库聚合、里程碑路线图、隐私规则与防线策略。 |
| **双语认领与状态自愈** | 支持 `/认领` `/领` `/claim` 与 `/取消认领` `/释放` `/unclaim`（零检出 ~3 秒响应）；内置 7 天提醒、10 天超时自动释放、标签修复及**已合入 PR 遗漏关单自动补关**（`reconcile`）。 |
| **Anti-Slop 反垃圾 PR 护栏** | 零检出 `pull_request_target` **PR 守卫**（认领门禁 / 越界改动与高危路径红线 / 本地验证证据防占位符 / 可选 `VOUCHED.td` 显式信任名单）、**Agent-Ready Task Lint**、以及沙箱 **PR Hygiene**（Semantic PR + `gitleaks` + `pii_guard.py`）。 |
| **Headless 无头 + `<taskdock-board>`** | 已有定制官网或文档站时开启 `mode: headless`，按 [`community-data.v1.schema.json`](./docs/schema/community-data.v1.schema.json) 输出快照且绝不覆盖 Pages；一行 HTML 即可嵌入零依赖 Shadow DOM [`<taskdock-board>`](./docs/embed-board.md)（10.4 KB gzip，零 `innerHTML`）。 |
| **双语门户 + 零依赖 CLI** | 内置 `milestone` 与 `Agent 就绪` 信号、AI 任务包一键复制，配套 `taskdock init / doctor / list / prompt / claim`（Node >= 18 与纯 Python 3 零依赖双实现）。 |

---

## 三种接入形态按需选择

| 接入模式 | 适用场景 | GitHub Pages | 数据快照分发 | 前端界面 |
|---|---|---|---|---|
| **`mode: full`**（默认） | 希望 60 秒开箱拥有完整任务大厅的仓库 | 由 TaskDock 自动配置（`GitHub Actions`） | 内置打包进门户 | 内置中英双语 React 门户 |
| **`mode: headless` + `<taskdock-board>`** | VitePress / Docusaurus / Astro / Hugo 等已有文档站 | **完全不动** | `taskdock-data` 分支（原生 CORS） | 一行嵌入 Shadow DOM 组件（~10.4 KB gzip） |
| **`mode: headless`（纯数据引擎）** | 已有深度定制官网（如 [OH-MY-HITA](https://kajimi16.github.io/OH-MY-HITA/)） | **完全不动** | Workflow Artifact 或数据分支 | 自有前端消费 `community-data.json` v1 |

---

## Anti-Slop 安全边界与防线矩阵

严格隔离**不可信代码扫描**与**高权限 PR 门禁**，从架构上杜绝 *Pwn Request* 供应链漏洞：

| 工作流 | 触发事件与安全边界 | 确定性校验项 |
|---|---|---|
| [`reusable-pr-guard.yml`](./.github/workflows/reusable-pr-guard.yml) | `pull_request_target` · **零宿主代码检出**（纯 GitHub API；配置与 `VOUCHED.td` 严格仅从 `base.ref` 读取） | **Claim-before-PR**（含撞车检测与评论宽限）· **Scope Drift 越界检测**（对比 Issue `Entry Files`，伴生测试/文档放行 + 高危红线告警）· **Verification Proof**（拦截未填写模板占位符）· 可选 **`VOUCHED.td`** · 支持 `off \| warn \| enforce` |
| [`reusable-task-lint.yml`](./.github/workflows/reusable-task-lint.yml) | `issues` · **零宿主代码检出**（Git Tree API） | 校验 4 段式完整性（`目标 / 入口文件 / 验收清单 / 验证命令`）· 校验 `Entry Files` 在默认分支真实存在（支持 `(new)` 新建标记与拼写纠错建议）· 单条评论原地更新 |
| [`reusable-pr-hygiene.yml`](./.github/workflows/reusable-pr-hygiene.yml) | `pull_request` · **只读沙箱** | Semantic PR 标题（支持自定义 `pr_types`）· `gitleaks` 密钥扫描 · 可扩展 `pii_guard.py`（`blockedPatterns`、`skipPrefixes`、`inlineIgnoreMarker`） |

---

## 60 秒快速接入

### 方案 A：完整模式（治理工作流 + 内置双语门户）
```sh
npx github:hitszosa/taskdock init --with-pr-guard --with-task-lint --github --seed-starter
```

<details>
<summary>使用纯 Python 3 零依赖脚本替代 Node.js</summary>

```sh
curl -sSL https://raw.githubusercontent.com/hitszosa/taskdock/v0.3/scripts/init_taskdock.py -o init_taskdock.py
python3 init_taskdock.py --with-pr-guard --with-task-lint --github --seed-starter
```

</details>

### 方案 B：Headless 无头模式 + 一行嵌入 `<taskdock-board>`
```sh
npx github:hitszosa/taskdock init --headless --snapshot-output branch --with-pr-guard --with-task-lint --github
```

在任意 VitePress / Docusaurus / Astro / Hugo / 静态 HTML 页面中粘贴即可生效（[完整嵌入与主题定制指南](./docs/embed-board.md)）：
```html
<script type="module" src="https://hitszosa.github.io/taskdock/embed/taskdock-board.js"></script>
<taskdock-board
  src="https://raw.githubusercontent.com/<owner>/<repo>/taskdock-data/data/community-data.json"
  locale="auto"
  theme="auto"
></taskdock-board>
```

> [!NOTE]
> - 存量仓库希望控制工作流数量？可附加 `--minimal` **极简接入**（仅生成 `claim` + `snapshot`/`portal` 2 个核心工作流），后续按需补充 `stale / reconcile / pr-hygiene / pr-guard / task-lint`。
> - 调整 `taskdock.yml` 中的 `tracks` 或 `agent.defaultVerifyCmd` 后，运行 `npx github:hitszosa/taskdock sync --github` 即可安全同步 Issue 表单与 GitHub 标签（绝不触碰工作流或 Pages，并自动提示可清理的旧 `track:*` 标签）。
> - 可附加 `--with-bug-triage` 开启 Bug 自动转任务，或附加 `--dry-run` 仅预览本地与远端计划而不写入任何文件。

### 提交推送并运行体检
```sh
npx github:hitszosa/taskdock doctor
```
`doctor` 同时适配新仓库与存量仓库：自动按 `.github/workflows/*.yml` 中的 `reusable-*.yml` 引用识别自定义工作流文件名，并支持在 `taskdock.yml` 中配置 `agent.issueTemplate`。

### 贡献者日常 CLI
```sh
npx github:hitszosa/taskdock list --status available --good-first
npx github:hitszosa/taskdock prompt 12 --locale zh-CN --mode cli
npx github:hitszosa/taskdock claim 12
```

---

## 可复用工作流清单（`@v0.3`）

| 工作流 | 职责 | 所需权限 |
|---|---|---|
| `reusable-claim.yml` | 中英双语 `/认领` `/claim` 与 `/取消认领`（零检出 ~3s） | `contents: read`, `issues: write` |
| `reusable-stale-claims.yml` | 定时巡检 7 天提醒与 10 天超时自动释放（零检出） | `contents: read`, `issues: write`, `pull-requests: read` |
| `reusable-reconcile.yml` | 状态自愈：清理漂移标签 & 自动补关已合入 PR 关联的 open Issue | `contents: read`, `issues: write`, `pull-requests: read` |
| `reusable-pr-hygiene.yml` | Semantic PR 标题 + `gitleaks` + `pii_guard.py`（只读沙箱） | `contents: read`, `pull-requests: read` |
| `reusable-pr-guard.yml` | Anti-Slop 零检出 PR 守卫（认领 / 越界 / 验证证据 / VOUCHED.td） | `contents: read`, `issues: write`, `pull-requests: write` |
| `reusable-task-lint.yml` | Agent-Ready 四段式与默认分支入口文件校验 | `contents: read`, `issues: write` |
| `reusable-bug-triage.yml` | 可选 Bug 自动转任务工作流（`/triage`、`/转任务`） | `contents: read`, `issues: write` |
| `reusable-portal-publish.yml` | ETag 缓存聚合 `community-data.json` 并部署双语门户 | `contents: read`, `pages: write`, `id-token: write` |
| `reusable-snapshot.yml` | Headless 无头 Schema v1 快照分发（`artifact` \| `branch` \| `both`） | `contents: read`（`branch` 模式需 `contents: write`） |

---

## 4 段式人机共用任务协议

<details>
<summary>点击查看 TaskDock 标准任务 Issue 写法</summary>

````markdown
### 背景与目标 / Goal
说明任务背景、痛点以及期望达成的行为。

### 推荐入口文件 / Entry Files
- `engine/config.py`
- `engine/tests/test_engine.py`
- `docs/new-guide.md` (new)

### 验收标准 / Checklist
- [ ] 按任务目标完成实现，严格控制在入口文件相关范围
- [ ] 补充覆盖正常路径与边界条件的单元测试

### 本地验证命令 / Verify Command
```sh
python3 -B -m unittest discover -s engine/tests -v
```
````

</details>

---

## 版本路线图

| 版本 | 状态 | 核心里程碑 |
|---|---|---|
| **v0.1** | ✅ 已发布 | `taskdock.yml` Schema v1、5 个核心可复用工作流、双语静态门户、零依赖 CLI & Python 回退脚本 |
| **v0.2** | ✅ 已发布 | Anti-Slop 零检出 PR Guard（认领门禁 / 越界检测 / 验证证据 / `VOUCHED.td`）、Agent-Ready Task Lint、Headless 无头模式与 `reusable-snapshot.yml`、JSON Schema v1、存量仓库 `doctor`、Reconciler 已合入 PR 补关单 |
| **v0.3** | ✅ 已发布 | 零依赖 Shadow DOM [`<taskdock-board>`](./docs/embed-board.md) Web Component（10.4 KB gzip、零 `innerHTML`、自动托管于 GitHub Pages 且支持 CORS `*`）与 VitePress / Docusaurus / Astro 集成文档 |

---

## 延伸文档与本地验证

- **文档导航**：[嵌入式 `<taskdock-board>`](./docs/embed-board.md) · [数据契约与 Schema v1](./docs/data-contract.md) · [CLI 命令参考](./docs/cli-reference.md) · [Bug 自动转任务](./docs/bug-triage.md) · [AI Agent 协作规范](./AGENTS.md)
- **本仓全量本地自检**：
  ```sh
  python3 -B engine/config.py --check taskdock.yml
  python3 -B engine/schema_check.py portal/public/data/community-data.json
  python3 -B -m unittest discover -s engine/tests -v
  node cli/test_cli.mjs
  python3 -B engine/pii_guard.py --all --config taskdock.yml
  cd portal && npm ci && VITE_BASE_PATH=/taskdock/ npm run build
  cd .. && node board/build.mjs && node --test board/tests/board.test.mjs
  ```

<div align="center">

MIT License · [LICENSE](./LICENSE) · [参与贡献](./CONTRIBUTING.md)

</div>
