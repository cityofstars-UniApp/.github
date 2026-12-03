# Issue 看板管理 Workflow

本文单独说明 Issue 侧和 Project 看板的生命周期管理，对应 workflow：

- [`.github/workflows/issue-lifecycle.yml`](.github/workflows/issue-lifecycle.yml)：Issue/PR 事件驱动的看板维护
- [`.github/workflows/issue-state-sync.yml`](.github/workflows/issue-state-sync.yml)：按 Project Status 反向同步 Issue 开关状态
- [`.github/workflows/issue-state-sync-schedule.yml`](.github/workflows/issue-state-sync-schedule.yml)：在 governance 仓库定时/手动调度全组织同步
- 脚本入口：`.github/issue-management/policy.mjs lifecycle|sync-issue-states`
- 主要实现：`.github/issue-management/lifecycle.mjs`、`state-sync.mjs`、`rules.mjs`、`github.mjs`

## 1. 作用

`Issue lifecycle` 负责 Issue/PR 事件驱动的看板维护；`Issue state sync` 以 Project Status 为更新源，把看板状态同步回 Issue 的 open/closed 状态。

主要功能：

- 新 Issue 自动加入 Project
- Issue 打开、关闭、重开时更新 Status
- PR 打开、重开和请求 review 时推进关联 Issue 的 Status
- Review 要求修改时把关联 Issue 退回进行中
- PR 第一次打开时初始化 Issue 的 Start Date
- 修复 Issue 上的 PR 专用标签
- 维护 Issue 审计评论
- 定时或手动按 Project Status 同步 Issue 开关状态

workflow job 名称为 `Issue lifecycle`，通过 reusable workflow 调用后，required check 名称为：

```text
Issue lifecycle / Issue lifecycle
```

## 2. 触发方式

`issue-lifecycle.yml` 是 `workflow_call` reusable workflow，自身不声明仓库事件。调用方通常订阅：

```yaml
on:
  issues:
    types:
      - opened
      - edited
      - labeled
      - unlabeled
      - closed
      - reopened
      - typed
      - untyped
      - field_added
      - field_removed
  pull_request:
    types:
      - opened
      - edited
      - reopened
      - review_requested
  pull_request_review:
    types: [submitted]
```

实际事件列表必须保留在调用方 workflow 中。

## 3. 过滤条件与并发

### Job 过滤

- Review 只有 `changes_requested` 会进入处理。
- PR 的 `edited` 只有在正文变化时才进入处理。
- PR 仅修改标题不会触发生命周期处理。

### 并发控制

并发组：

```text
issue-lifecycle-<Issue 或 PR 编号>
```

配置：

```yaml
cancel-in-progress: false
```

同一个 Issue 或 PR 的 Project 写入串行执行，新事件不会取消正在运行的旧事件。

## 4. 输入与权限

### Workflow 输入

| 输入 | 必填 | 默认 | 说明 |
| --- | --- | --- | --- |
| `app-client-id` | 是 | 无 | Issue 管理 App 的 Client ID |
| `governance-ref` | 是 | 无 | 必须与调用方 `uses: ...@X` 的 ref 一致 |
| `repository` | 否 | 调用方仓库 | 目标仓库 |
| `organization` | 否 | `cityofstars-UniApp` | Project 所属组织 |
| `project-number` | 否 | `1` | ProjectV2 编号 |
| `project-title` | 否 | `UniApp Issue Management` | Project 标题，不匹配会失败 |
| `statuses` | 否 | `In Box, Backlog, Ready, In Progress, In Review, Done, No Action` | 状态机顺序 |
| `priority-field` | 否 | `Priority` | Priority 字段名 |
| `start-date-field` | 否 | `Start Date` | Start Date 字段名 |
| `lifecycle-actor` | 否 | `uniapp-issue-management` | 自动状态流转的 App 登录名 |
| `project-time-zone` | 否 | `Asia/Shanghai` | Start Date 换算时区 |

### Secret

调用方通过 `secrets: inherit` 传入：

```text
DSH_ISSUE_APP_PRIVATE_KEY
```

### 权限

workflow 自身声明：

```yaml
permissions:
  contents: read
```

实际写 Project 时使用 GitHub App token。Issue 管理 App 需要具有：

- Issues: write
- Organization Projects: write

并且安装范围要覆盖目标仓库。

## 5. 执行步骤

1. **Resolve target repository**：解析目标仓库 owner/name。
2. **Check out governance policy**：按 `governance-ref` 检出治理脚本。
3. **Create project token**：使用 App Client ID 和私钥创建写权限 token。
4. **Handle repository event**：运行 `policy.mjs lifecycle`，根据当前 Issue/PR 事件更新 Project。

## 6. Issue 事件与看板行为

默认 Status 顺序：

```text
In Box
Backlog
Ready
In Progress
In Review
Done
No Action
```

### 状态含义

| Status | 含义 | 默认由谁设置 |
| --- | --- | --- |
| `In Box` | 新 Issue 刚进入，尚未分类或判断是否处理 | Issue 打开、重开或首次加入 Project 时自动设置 |
| `Backlog` | 已接受，但暂时不排期 | 人工调整 |
| `Ready` | 需求已明确、具备开始条件，等待执行 | 人工调整 |
| `In Progress` | 正在实现 | PR 打开、重开或正文修改时自动推进 |
| `In Review` | 代码已提交，正在 review | PR 请求 review 时自动推进 |
| `Done` | 已完成 | Issue 以 `completed` 关闭时自动设置 |
| `No Action` | 决定不处理 | Issue 以 `not_planned` 关闭时自动设置 |

| Issue 事件 | 行为 |
| --- | --- |
| `opened` | Status 设为 `In Box`，确保 Issue 在 Project 中，然后审计 |
| `closed` + `completed` | Status 设为 `Done`，确保 Project membership，然后审计 |
| `closed` + `not_planned` | Status 设为 `No Action`，确保 Project membership，然后审计 |
| `reopened` | Status 设为 `In Box`，确保 Project membership，然后审计 |
| 其他已订阅事件 | 不主动修改 Status，但确保 Project membership 并重新审计 |

如果 Issue 不在 Project 中，会先加入 Project，并把新 item 的 Status 初始化为 `In Box`。已经存在的 Project item 不会被 `ensureProjectItem` 重置为 `In Box`。

## 7. 看板到 Issue 状态同步

`Issue state sync` 以 Project Status 为源，默认由 `governance` 仓库定时扫描整个组织的 Project，并反向同步 Issue 的 open/closed 状态：

| Project Status | Issue 原生 Status | Issue state |
| --- | --- | --- |
| `In Box` | `Todo` | `open` |
| `Backlog` | `Backlog` | `open` |
| `Ready` | `Todo` | `open` |
| `In Progress` | `In progress` | `open` |
| `In Review` | `In review` | `open` |
| `Done` | `Done` | `closed`，关闭原因 `completed` |
| `No Action` | `Not planned` | `closed`，关闭原因 `not_planned` |

GitHub 原生 Issue Status 固定为 `Backlog`、`Todo`、`In progress`、`In review`、`Done`、`Not planned`、`Duplicate`。Project 的 `In Box` 和 `Ready` 不在其中，因此都映射到原生 `Todo`。

同步逻辑：

- 查询配置 Project 中的全部 item。
- 默认 `scope: organization`，处理 Project 内所有仓库的 Issue；PR item 跳过。
- `scope: repository` 时只处理 `repository` 输入指定的仓库。
- 状态与 Issue 开关状态一致时不发请求。
- 状态不一致时通过 REST API 同时更新 Issue 原生 Status 和 open/closed state。
- 未知或已清空的 Status 不参与同步。
- 同步更新 Issue 后产生的 `issues` 事件如果由 lifecycle App 发起，不会再反向改写 Project Status，避免 reopened 被强制改成 `In Box`。

`governance` 仓库中的 [`issue-state-sync-schedule.yml`](.github/workflows/issue-state-sync-schedule.yml) 已配置：

- `schedule`：每 15 分钟自动同步整个组织
- `workflow_dispatch`：在 governance Actions 页面手动立即同步
- `scope: organization`：默认不按业务仓库过滤

业务仓库不需要各自安装同步 workflow。`governance` 使用组织级 GitHub App token 读取 Project 并更新各仓库 Issue。

GitHub Actions 不支持原生的 `projects_v2_item` 触发器，因此实时性仍取决于定时任务。需要实时性更高时，
可接入组织级 Project webhook 和外部接收器，再由接收器触发同步。

未来实时 webhook 方案的详细架构、幂等、安全和迁移步骤见 [WEBHOOK-SYNC-PLAN.md](WEBHOOK-SYNC-PLAN.md)。

## 8. PR / Review 事件与看板行为

状态流转只作用于 PR 正文中的关闭型引用 Issue，例如：

```text
Fixes #123
Closes #123
Resolves #123
```

| PR / Review 事件 | 目标 Status | 说明 |
| --- | --- | --- |
| PR `opened` | `In Progress` | 只向前推进 |
| PR 正文 `edited` | `In Progress` | 只有正文变化时处理 |
| PR `reopened` | `In Progress` | 只向前推进 |
| PR `review_requested` | `In Review` | 只向前推进 |
| Review `changes_requested` | `In Progress` | 当前为 lifecycle actor 自动设置的 `In Review` 时允许退回 |

状态推进规则：

- 当前状态早于目标状态时，更新为目标状态。
- 当前状态等于或晚于目标状态时，不修改。
- `Done` 和 `No Action` 属于终态，不会被 PR 状态流自动改回。
- 人工设置的状态不会被普通的只向前规则降级。

`changes_requested` 有一个受控例外：只有当前 `In Review` 状态是配置的 lifecycle actor 设置的，才允许退回 `In Progress`。

## 9. Start Date

PR `opened` 时，会处理正文中引用的所有同仓库 Issue，包括信息型引用和关闭型引用：

- Issue 不在 Project 中时，先加入 Project。
- `Start Date` 为空时，写入 PR 创建日期。
- 日期按 `project-time-zone` 换算，默认 `Asia/Shanghai`。
- 已有 `Start Date` 不会被覆盖。

## 10. Issue 审计

Issue 事件和发生状态推进的 PR 事件都会触发 Issue 审计。


自动修复：

- 删除 Issue 上的所有 `kind/*` 标签
- 删除已退役的旧标签别名

审计规则：

- Type 必须为以下三种原生英文类型之一：
  - `Task`
  - `Bug`
  - `Feature`
- Issue 必须在 Project 中
- Status 必须是配置允许的选项
- Priority 必须为空或为 `P0` 到 `P3`
- `Done` 必须对应 `closed` + `completed`
- `No Action` 必须对应 `closed` + `not_planned`
- 非终态必须对应开放 Issue

审计结果通过带以下标记的 Issue 评论维护：

```text
<!-- dsh-issue-policy -->
```

- 有错误时创建或更新评论
- 没有错误时删除已有审计评论

## 11. Project 配置要求

目标 ProjectV2 必须满足：

- Project 编号和标题匹配输入
- 存在 `Status` single-select 字段
- 存在配置的 Priority single-select 字段
- 存在配置的 Start Date 日期字段
- Status 选项包含配置中的全部状态

字段或 Project 不匹配时 workflow 会失败，而不是跳过写操作。

## 12. 本流程使用的 Action

| Action | 作用 |
| --- | --- |
| `actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1` | 检出 governance 策略脚本 |
| `actions/create-github-app-token@bcd2ba49218906704ab6c1aa796996da409d3eb1` | 创建可写 Issue/Project 的 App token |

## 13. 测试

本仓库的 [`test.yml`](.github/workflows/test.yml) 会在 `push` 和 `pull_request` 时运行：

```sh
node --test .github/issue-management/policy.test.mjs
```

Issue 看板相关测试覆盖生命周期事件分发、状态推进、Start Date、Issue 审计、Project 访问、Project Status 到 Issue 状态的映射、反向同步和 workflow 声明。
