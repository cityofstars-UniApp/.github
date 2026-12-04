# Issue lifecycle Workflow

## 基本信息

- Workflow 文件：[issue-lifecycle.yml](../../.github/workflows/issue-lifecycle.yml)
- 类型：`workflow_call` reusable workflow
- 脚本入口：`policy.mjs lifecycle`
- 主要实现：[lifecycle.mjs](../../.github/issue-management/lifecycle.mjs)、[rules.mjs](../../.github/issue-management/rules.mjs)、[github.mjs](../../.github/issue-management/github.mjs)

## 作用

`Issue lifecycle` 处理 Issue、PR 和 ProjectV2 的事件驱动同步：

- 新 Issue 自动加入 Project
- Issue 打开、关闭、重开时更新 Project Status
- PR 打开、重开和请求 review 时推进关联 Issue 的 Status
- Review 要求修改时把关联 Issue 退回进行中
- PR 第一次打开时初始化 Issue 的 Start Date
- 修复 Issue 上不应存在的 PR 标签
- 维护 Issue 审计评论

Project Status 到 Issue 原生 Status/state 的单向同步由独立的 [Issue state sync](issue-state-sync.md) 负责。

调用方 required check 名称为：

```text
Issue lifecycle / Issue lifecycle
```

## 触发方式

workflow 自身只声明 `workflow_call`。调用方通常订阅：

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

实际事件列表保留在调用方。

## 过滤与并发

- Review 只有 `changes_requested` 会进入处理。
- PR 的 `edited` 只有正文发生变化时才处理。
- 修改 PR 标题不会触发生命周期处理。
- 并发组为 `issue-lifecycle-<Issue 或 PR 编号>`。
- `cancel-in-progress: false`。

## 输入与权限

| 输入 | 必填 | 默认 | 说明 |
| --- | --- | --- | --- |
| `app-client-id` | 是 | 无 | Issue 管理 App 的 Client ID |
| `governance-ref` | 是 | 无 | 必须与调用方 `uses` 的 ref 一致 |
| `repository` | 否 | 调用方仓库 | 目标仓库 |
| `organization` | 否 | `cityofstars-UniApp` | Project 所属组织 |
| `project-number` | 否 | `1` | ProjectV2 编号 |
| `project-title` | 否 | `UniApp Issue Management` | Project 标题 |
| `statuses` | 否 | 7 个 Status | Status 顺序 |
| `priority-field` | 否 | `Priority` | Priority 字段 |
| `start-date-field` | 否 | `Start Date` | Start Date 字段 |
| `lifecycle-actor` | 否 | `uniapp-issue-management` | 自动状态流转的 App 登录名 |
| `project-time-zone` | 否 | `Asia/Shanghai` | Start Date 换算时区 |

workflow 自身权限：

```yaml
contents: read
```

实际写 Project 时使用 App token。App 需要：

- Issues: write
- Organization Projects: write

## 执行步骤

1. 解析目标仓库。
2. 按 `governance-ref` 检出治理代码。
3. 创建 Issue/Project App token。
4. 运行 `policy.mjs lifecycle`。
5. 根据事件更新 Project、初始化 Start Date、修复标签并审计 Issue。

## Project Status 顺序

```text
In Box
Backlog
Ready
In Progress
In Review
Done
No Action
```

状态含义及原生 Issue Status 映射见 [Issue state sync](issue-state-sync.md#完整映射)。

## Issue 事件行为

| Issue 事件 | 行为 |
| --- | --- |
| `opened` | 设置 `In Box`，确保在 Project 中，然后审计 |
| `closed` + `completed` | 设置 `Done`，然后审计 |
| `closed` + `not_planned` | 设置 `No Action`，然后审计 |
| `reopened` | 设置 `In Box`，然后审计 |
| 其他已订阅事件 | 不主动修改 Status，但确保 Project membership 并审计 |

如果 Issue 不在 Project 中，会先加入 Project，并把新 item 初始化为 `In Box`。已有 item 的 Status 不会被 `ensureProjectItem` 重置。

## PR / Review 事件行为

状态流转只作用于关闭型引用 Issue：

```text
Fixes #123
Closes #123
Resolves #123
```

| 事件 | 目标 Status | 说明 |
| --- | --- | --- |
| PR `opened` | `In Progress` | 只向前推进 |
| PR 正文 `edited` | `In Progress` | 只有正文变化时处理 |
| PR `reopened` | `In Progress` | 只向前推进 |
| PR `review_requested` | `In Review` | 只向前推进 |
| Review `changes_requested` | `In Progress` | 仅允许把 lifecycle App 设置的 `In Review` 退回 |

规则：

- 当前状态早于目标状态时，更新为目标状态。
- 当前状态等于或晚于目标状态时，不变。
- `Done` 和 `No Action` 是终态。
- 人工设置的状态不会被普通只向前规则降级。

## Start Date

PR `opened` 时，对正文中所有同仓库 Issue：

- 不在 Project 时加入 Project
- `Start Date` 为空时写入 PR 创建日期
- 日期按 `project-time-zone` 换算
- 已有值不覆盖

## Issue 审计

Issue 事件和发生状态推进的 PR 事件都会触发审计。

自动修复：

- 删除 Issue 上的 `kind/*`
- 删除退役旧标签别名

审计规则：

- Type 必须是 `Task`、`Bug` 或 `Feature`
- Issue 必须在 Project 中
- Project Status 必须是配置允许值
- Priority 必须为空或 `P0` 到 `P3`
- `Done` 必须对应 `closed` + `completed`
- `No Action` 必须对应 `closed` + `not_planned`
- 非终态必须对应 open Issue

审计评论标记：

```text
<!-- dsh-issue-policy -->
```

有错误时创建或更新评论，无错误时删除评论。

## 防止状态同步反馈

状态同步 App 更新 Issue 时也会产生 `issues` 事件。为避免这些事件把用户选择的 Project Status 重新改成 `In Box`：

- 如果事件由 lifecycle App 发起，不执行 Issue-to-Project 状态覆盖
- App 登录名会兼容 `[bot]` 后缀

## 使用的 Action

- `actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1`
- `actions/create-github-app-token@bcd2ba49218906704ab6c1aa796996da409d3eb1`

## 测试

[Test workflow](test.md) 覆盖生命周期分发、状态推进、Start Date、Issue 审计、Project 访问和 workflow 声明。
