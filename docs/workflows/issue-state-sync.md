# Issue state sync reusable Workflow

## 基本信息

- Workflow 文件：[issue-state-sync.yml](../../.github/workflows/issue-state-sync.yml)
- 类型：`workflow_call` reusable workflow
- 脚本入口：`policy.mjs sync-issue-states`
- 主要实现：[state-sync.mjs](../../.github/issue-management/state-sync.mjs)、[rules.mjs](../../.github/issue-management/rules.mjs)、[github.mjs](../../.github/issue-management/github.mjs)
- 默认调度方：[Issue state sync schedule](issue-state-sync-schedule.md)

## 作用

以 Project Status 为更新源，同步 Issue 的：

- GitHub 原生 Issue Status
- open/closed 状态
- 关闭原因

默认 `scope: organization`，会扫描 Project 内所有仓库的 Issue。业务仓库不需要各自添加同步 workflow。

## 输入与权限

| 输入 | 必填 | 默认 | 说明 |
| --- | --- | --- | --- |
| `app-client-id` | 是 | 无 | Issue 管理 App Client ID |
| `governance-ref` | 是 | 无 | 治理仓库 ref |
| `scope` | 否 | `organization` | `organization` 或 `repository` |
| `repository` | 否 | 空 | `repository` scope 下的目标仓库 |
| `organization` | 否 | `cityofstars-UniApp` | Project 所属组织 |
| `project-number` | 否 | `1` | ProjectV2 编号 |
| `project-title` | 否 | `UniApp Issue Management` | Project 标题 |
| `statuses` | 否 | 7 个 Status | Project Status 顺序 |

Secret：

```text
DSH_ISSUE_APP_PRIVATE_KEY
```

App 权限：

- Issues: write
- Organization Projects: read

组织级模式创建 token 时：

- `owner` 为组织
- 不限制 `repositories`
- token 覆盖 App 安装范围内所有仓库

## 执行流程

1. 解析目标仓库信息。
2. 按 `governance-ref` 检出治理代码。
3. 创建组织级或仓库级 App token。
4. 运行 `policy.mjs sync-issue-states`。
5. 分页读取 ProjectV2 的 item，每页 100 个。
6. 读取每个 item 的 Project Status 和 Issue 原生 Status/state。
7. 跳过 PR、未知 Status 和已同步的 Issue。
8. 对不一致的 Issue 调用 REST：

```http
PATCH /repos/{owner}/{repo}/issues/{number}
```

请求同时写入：

```json
{
  "state": "open",
  "status": "Todo"
}
```

或：

```json
{
  "state": "closed",
  "state_reason": "completed",
  "status": "Done"
}
```

## 完整映射

| Project Status | Issue 原生 Status | Issue state | category |
| --- | --- | --- | --- |
| `In Box` | `Todo` | open | `planned` |
| `Backlog` | `Backlog` | open | `backlog` |
| `Ready` | `Todo` | open | `planned` |
| `In Progress` | `In progress` | open | `started` |
| `In Review` | `In review` | open | `started` |
| `Done` | `Done` | closed + `completed` | `completed` |
| `No Action` | `Not planned` | closed + `not_planned` | `not_planned` |

映射配置位于 [config.json](../../.github/issue-management/config.json) 的 `issueStatusMap`。

注意：

- GitHub 原生 Issue Status 没有 `In Box` 和 `Ready`
- 因此 `In Box` 和 `Ready` 都映射到 `Todo`
- 原生 `Duplicate` 当前未使用

## 幂等与跳过规则

以下情况不会写请求：

- Project Status 未知或为空
- item 不是 Issue
- `repository` scope 下不属于目标仓库
- 原生 Status、open/closed 和关闭原因都已一致

## 防止反馈覆盖

同步 App 更新 Issue 后，GitHub 可能产生 `issues.reopened`、`issues.closed`、`issues.status_changed` 等事件。

[Issue lifecycle](issue-lifecycle.md) 会识别这些事件是否由 lifecycle App 发起：

- 如果是 App 自己发起，不反向覆盖 Project Status
- 例如从 `Done` 拖到 `In Progress` 时，Issue 被重新打开后不会被 lifecycle 改成 `In Box`

## 使用方式

由 governance 仓库定时调用：

[Issue state sync schedule](issue-state-sync-schedule.md)

调用方也可以只同步单个仓库：

```yaml
with:
  app-client-id: ${{ vars.DSH_ISSUE_APP_CLIENT_ID }}
  governance-ref: main
  scope: repository
  repository: owner/name
secrets: inherit
```

## 测试

[Test workflow](test.md) 覆盖：

- Project Status 映射
- 仓库级过滤
- 组织级多仓库同步
- Issue state/status 比较
- 无变化时不写请求
- REST PATCH 内容
- App 发起的 Issue 事件保护
