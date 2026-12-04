# TaskDock · AI 时代开源社区协作工作台

[English README](./README.md) · [在线 Dogfooding 门户](https://kajimi16.github.io/taskdock/) · [嵌入式 `<taskdock-board>`](./docs/embed-board.md) · [数据契约规范](./docs/data-contract.md) · [CLI 命令参考](./docs/cli-reference.md)

**零服务器、零 LLM API 成本的 GitHub 原生开源协作工作台**：采用 BYO-Agent（贡献者自带 Claude Code / Cursor / Codex / Antigravity 算力）模式——维护者只需一份 `taskdock.yml`，即可同时获得 **4 段式任务协议、防撞车认领、Anti-Slop 反垃圾 AI PR 护栏、Headless 无头数据引擎** 与双语门户。

> 本模式已在 [OH-MY-HITA](https://kajimi16.github.io/OH-MY-HITA/) 实战验证：门户上线当晚，即有外部贡献者直接按任务包领活并一次性合入 **6 个跨端 PR**。

---

## 核心能力（v0.3）

1. **零侵入接入（`@v0.3`）**：只需一份 `taskdock.yml` + 数行引用的 GitHub Reusable Workflows，升级仅改版本 Tag，不污染业务代码。
2. **中英双语认领与状态自愈**：同时识别 `/认领` `/领` `/claim` 与 `/取消认领` `/释放` `/unclaim`；内置 7 天提醒、10 天超时自动释放、标签不一致修复与**已合入 PR 遗漏关单自动补关**（`reconcile`）。
3. **Anti-Slop 反 AI 垃圾 PR 护栏套件（v0.2 新增）**：
   - **零检出 PR 守卫（`reusable-pr-guard.yml`）**：基于 `pull_request_target` 纯 API 审查（零 `actions/checkout`，杜绝 Pwn Request 漏洞），确定性校验 **Claim-before-PR 认领门禁**、**Scope Drift 越界改动与高危路径红线**、**本地验证证据防占位符**，以及可选的 **`VOUCHED.td` 显式信任名单**，支持 `off | warn | enforce` 渐进切换。
   - **Agent-Ready 任务体检（`reusable-task-lint.yml`）**：任务创建/编辑时校验 4 段式完整性，并调用 Git Tree API 校验 `Entry Files` 路径在默认分支真实存在（支持 `(new)` 新建标记与拼写纠错建议）。
   - **沙箱代码卫生扫描（`reusable-pr-hygiene.yml`）**：Semantic PR 标题 + `gitleaks` + 可扩展 `pii_guard.py`（支持 `skipPrefixes` 与行内豁免标记）。
4. **Headless 无头模式 + 零依赖嵌入式 `<taskdock-board>`（v0.3 新增）**：已有定制官网或文档站（OH-MY-HITA、VitePress、Docusaurus、Astro、Hugo）时，可仅接入底层治理与 `reusable-snapshot.yml` 输出 [`community-data.v1.schema.json`](./docs/schema/community-data.v1.schema.json)（绝不覆盖既有 Pages）；如需现成看板 UI，一行 HTML 即可嵌入 Shadow DOM 隔离的 [`<taskdock-board>`](./docs/embed-board.md)（~10.4 KB gzip，零运行时依赖、零 `innerHTML`）。
5. **双语门户 + 零依赖 CLI**：内置中英切换、深浅主题、里程碑 / `Agent 就绪` 信号、AI 任务包一键复制，以及 `taskdock init / doctor / list / prompt / claim` 全流程工具链。

---

## 60 秒快速接入（已有仓库）

### 完整模式（治理工作流 + 内置双语门户）
Node.js (>= 18)：
```sh
npx github:kajimi16/taskdock init --with-pr-guard --with-task-lint --github --seed-starter
```
或纯 Python 3 零依赖回退：
```sh
curl -sSL https://raw.githubusercontent.com/kajimi16/taskdock/v0.3/scripts/init_taskdock.py -o init_taskdock.py
python3 init_taskdock.py --with-pr-guard --with-task-lint --github --seed-starter
```

### Headless 无头模式 + 一行嵌入 `<taskdock-board>`（保留既有官网）
```sh
npx github:kajimi16/taskdock init --headless --snapshot-output branch --with-pr-guard --with-task-lint --github
```
随后可在任意 VitePress / Docusaurus / Astro / 静态 HTML 中一行嵌入看板（详见 [嵌入文档](./docs/embed-board.md)）：
```html
<script type="module" src="https://kajimi16.github.io/taskdock/embed/taskdock-board.js"></script>
<taskdock-board
  src="https://raw.githubusercontent.com/<owner>/<repo>/taskdock-data/data/community-data.json"
  locale="auto"
  theme="auto"
></taskdock-board>
```

> 提示：可附加 `--with-bug-triage` 开启 Bug 自动转任务，或附加 `--dry-run` 仅预览 `gh` 命令不执行远端变更。

### 提交推送并运行体检
```sh
npx github:kajimi16/taskdock doctor
```
`doctor` 同时兼容新仓库与存量仓库（自动按 `reusable-*.yml` 引用识别自定义工作流文件名，支持 `agent.issueTemplate` 配置自定义 Issue 模板路径）。更多子命令见 [CLI 命令参考](./docs/cli-reference.md)。

---

MIT License · [LICENSE](./LICENSE)
