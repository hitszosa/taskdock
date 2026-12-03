# TaskDock · AI 时代开源社区协作工作台

[English README](./README.md) · [在线 Dogfooding 门户](https://kajimi16.github.io/taskdock/) · [数据契约规范](./docs/data-contract.md)

**零服务器成本、GitHub 原生的开源社区协作工作台**：维护者用一份 `taskdock.yml` 定义赛道与规范，外部贡献者浏览门户看板、一键复制「AI Agent 任务包」交给 Claude Code / Cursor / Codex / Antigravity 按规矩开发，评论 `/认领` 或 `/claim` 自动防撞车，提交 PR 自动完成安全与隐私护栏检查。

> 本模式已在 [OH-MY-HITA](https://kajimi16.github.io/OH-MY-HITA/) 实战验证：门户上线当晚，即有外部贡献者直接按任务包领活并一次性合入 **6 个跨端 PR**。

---

## 核心能力（v0.1 MVP）

1. **零侵入接入**：只需一份 `taskdock.yml` + 数行引用的 GitHub Reusable Workflows（`@v0.1`），升级仅需改版本号，不污染业务代码。
2. **中英双语任务治理**：同时识别 `/认领` `/领` `/claim` 与 `/取消认领` `/释放` `/unclaim`；内置 7 天提醒、10 天超时自动释放及状态自愈巡检（`reconcile`）。
3. **4 段式人机共用任务协议**：Issue 按 `背景与目标 / 推荐入口文件 / 验收标准 / 验证命令` 编写，兼容所有主流 AI 编程代理与人类阅读；门户支持切换「纯 Prompt」与「含 CLI 完整包」。
4. **PR 卫生与防泄密护栏**：Semantic PR 标题校验 + `gitleaks` 扫描 + 可扩展 `pii_guard.py` 敏感文件/自定义正则拦截。
5. **配置驱动双语门户 & 开放数据契约**：内置中英实时切换、深浅主题、路线图与 4 维贡献者徽章墙；如已有定制官网（如 OH-MY-HITA），也可只接入后端治理与公开的 `community-data.json`。

---

## 5 分钟快速接入（已有仓库）

### 第 1 步：一键生成配置与轻量工作流
Node.js (>= 18)：
```sh
npx github:kajimi16/taskdock init
```
或纯 Python 3 零依赖回退：
```sh
curl -sSL https://raw.githubusercontent.com/kajimi16/taskdock/v0.1/scripts/init_taskdock.py -o init_taskdock.py
python3 init_taskdock.py
```

### 第 2 步：开启 GitHub Pages
在仓库 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**。

### 第 3 步：发布任务并开始协作
按生成好的 `.github/ISSUE_TEMPLATE/taskdock-task.yml` 创建第一个带有 `status: available`（或 `状态: 可认领`）标签的任务，门户将在 ~30 秒内自动发布上线。

---

MIT License · [LICENSE](./LICENSE)
