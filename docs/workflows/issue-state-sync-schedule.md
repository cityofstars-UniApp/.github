# Issue state sync schedule Workflow

## 基本信息

- Workflow 文件：[issue-state-sync-schedule.yml](../../.github/workflows/issue-state-sync-schedule.yml)
- 类型：普通 schedule/manual workflow
- 调用的 reusable workflow：[issue-state-sync.yml](issue-state-sync.md)
- 运行位置：`cityofstars-UniApp/governance`

## 作用

这是组织级 Issue 状态同步的固定调度入口：

- 每 15 分钟自动运行
- 支持在 Actions 页面手动运行
- 固定使用 `scope: organization`
- 同步配置 Project 内所有仓库的 Issue

业务仓库不需要各自安装这个 workflow。

## 触发方式

```yaml
on:
  schedule:
    - cron: '*/15 * * * *'
  workflow_dispatch:
```

GitHub Actions 不支持原生 `projects_v2_item` 触发器，所以当前使用轮询。实时 webhook 方案见 [Project Webhook 实时同步方案](../plan/webhook-sync-plan.md)。

## 调用参数

```yaml
scope: organization
organization: cityofstars-UniApp
project-number: 1
project-title: UniApp Issue Management
```

同时传入：

```yaml
app-client-id: ${{ vars.DSH_ISSUE_APP_CLIENT_ID }}
governance-ref: main
secrets: inherit
```

## 运行步骤

1. GitHub 按 cron 或手动事件启动 workflow。
2. job 调用同仓库的 `issue-state-sync.yml`。
3. reusable workflow 创建组织级 App token。
4. 扫描整个 Project。
5. 按 [完整映射](issue-state-sync.md#完整映射) 更新各仓库 Issue。

## 手动运行

在 governance 仓库：

1. 打开 Actions。
2. 选择 **Issue state sync**。
3. 点击 **Run workflow**。
4. 选择 `main`。

不要运行 **Issue state sync reusable**，它只供调用。

成功日志示例：

```text
Issue state sync (organization)：检查 N 个 Issue，更新 M 个。
```

## 前提条件

- workflow 位于默认分支 `main`
- `DSH_ISSUE_APP_CLIENT_ID` 可读取
- `DSH_ISSUE_APP_PRIVATE_KEY` 可读取
- App 安装范围为组织全部仓库
- App 拥有 Issues write、Organization Projects read
- Project 编号和标题匹配

## 延迟说明

- schedule 使用 GitHub Actions cron
- GitHub 可能延迟触发
- 需要立即同步时使用 `workflow_dispatch`
- Project webhook 实时方案尚未实现

## 失败排查

优先检查 workflow 日志中的 node 命令：

```text
node .governance/.github/issue-management/policy.mjs sync-issue-states
```

常见问题：

- App 缺少 Issues write
- App 不能读取 Organization Projects
- Project 标题或编号不匹配
- GraphQL 字段错误
- REST PATCH 返回 403/404/422
