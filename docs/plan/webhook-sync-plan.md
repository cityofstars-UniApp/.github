# Project Webhook 实时同步未来方案

> 状态：**未实现，仅作为未来方案记录**。当前生效方案仍是 `governance` 仓库中的 `schedule` / `workflow_dispatch` 定时或手动同步。

## 目标

当前的 [Issue state sync](../../.github/workflows/issue-state-sync.yml) 通过轮询 ProjectV2 同步 Issue 原生 Status 和 open/closed 状态。轮询存在延迟，也会产生固定 Actions 消耗。

未来可接入组织级 Project webhook，在 Status 变化后立即触发同步：

~~~text
用户修改 Project Status
  -> projects_v2_item webhook
  -> Webhook 接收器
  -> 触发目标仓库同步 workflow
  -> 重新读取当前 Project Status
  -> 更新 Issue open/closed
~~~

## 为什么需要外部接收器

GitHub Actions 不支持原生的 `projects_v2_item` workflow 触发器：

- webhook 事件存在，但 `on.projects_v2_item` 不能直接用于 Actions workflow
- 因此需要外部 HTTPS 服务接收 webhook
- 接收器确认事件合法后，再通过 GitHub API 触发仓库 workflow

## 推荐架构

~~~text
GitHub Organization
  └── ProjectV2 webhook: projects_v2_item
        └── HTTPS Webhook Receiver
              ├── 校验 X-Hub-Signature-256
              ├── 过滤 project / field_name / action
              ├── 解析 content_node_id
              ├── 防重放和幂等处理
              └── repository_dispatch 或 workflow_dispatch
                    └── Issue state sync workflow
                          └── 重新读取 Project Status
                                └── PATCH Issue status/state
~~~

接收器可以部署在 Cloudflare Worker、Cloud Run、AWS Lambda 或现有后端服务上。

## Webhook 处理步骤

### 1. 订阅事件

组织级 GitHub App 或 Organization webhook 订阅：

~~~text
projects_v2_item
~~~

建议至少处理：

- `edited`：Status 字段发生变化
- `created`：Issue 被加入 Project，并按默认 Status 初始化

只处理目标 `project_node_id` 或 `project_number`，避免同步无关 Project。

### 2. 过滤 Status 字段变更

重点检查：

~~~text
changes.field_value.field_name == "Status"
changes.field_value.field_type == "single_select"
~~~

`projects_v2_item` payload 通常包含：

- `projects_v2_item.content_node_id`
- `projects_v2_item.content_type`
- `projects_v2_item.project_node_id`
- `changes.field_value.from`
- `changes.field_value.to`

它不一定直接包含 Issue number，因此接收器可能需要通过 GraphQL 查询 `content_node_id` 获取 Issue 编号和仓库。

### 3. 重新读取当前状态

不要在接收器里直接相信 webhook 里的旧/新值作为最终状态。推荐流程：

1. 接收器只负责识别“Status 可能已变化”
2. 触发同步 workflow
3. workflow 再次读取 Project 的当前 Status
4. 以当前 Status 为准更新 Issue

这样可避免事件乱序、重投或连续快速拖动导致的旧事件覆盖新状态。

### 4. 触发 GitHub Actions

可选方式一：`repository_dispatch`

~~~http
POST /repos/{owner}/{repo}/dispatches
~~~

~~~json
{
  "event_type": "issue-state-sync",
  "client_payload": {
    "content_node_id": "I_kw...",
    "project_node_id": "PVT_...",
    "delivery_id": "..."
  }
}
~~~

调用方 workflow 使用：

~~~yaml
on:
  repository_dispatch:
    types: [issue-state-sync]
~~~

可选方式二：`workflow_dispatch`

~~~http
POST /repos/{owner}/{repo}/actions/workflows/issue-state-sync.yml/dispatches
~~~

适合已有固定 workflow 文件、只需要触发一次运行的场景。

### 5. 幂等与防重

建议记录最近处理过的：

- `X-GitHub-Delivery`
- `projects_v2_item.node_id`
- `content_node_id`
- 当前 Status 和更新时间

处理原则：

- 重复 delivery 不重复触发
- 同一 item 的旧事件不能覆盖新状态
- workflow 最终以重新读取的当前 Project Status 为准
- 写入 Issue 前再次比较当前 open/closed，避免无意义 PATCH

### 6. 安全要求

- 校验 `X-Hub-Signature-256`
- 验证 `X-GitHub-Event == projects_v2_item`
- 限制允许的 `project_node_id`
- 保存 webhook secret 到接收器密钥管理系统
- 接收器使用的 GitHub token 只授予必要权限
- 防止重放攻击和重复触发

## 所需 GitHub App 权限

建议使用单独的最小权限 App：

- Organization Projects: read
- Issues: write
- Contents: write（仅当需要触发 `repository_dispatch` 或调用 workflow API 时）

如果接收器只做转发，不同权限可以由接收器和同步 workflow 的 App 分开持有。

## 与当前轮询方案的关系

迁移顺序建议：

1. 保留当前 `schedule` 作为兜底
2. 上线 webhook 接收器并验证幂等
3. 观察一段时间实时同步和失败重试
4. 稳定后再降低轮询频率，或只保留每日兜底

不建议直接删除轮询：webhook 可能因为服务故障、网络问题或 GitHub 投递问题丢失，定时同步可以作为最终一致性兜底。

## 验收标准

- 修改 Status 后，Issue 在目标延迟内更新
- `Done` 映射到 Issue `Done` 并关闭为 `completed`
- `No Action` 映射到 Issue `Not planned` 并关闭为 `not_planned`
- 其他 Status 按映射更新 Issue 原生 Status，并保持或恢复 open
- 重复 webhook 不产生重复写入
- 乱序事件不会覆盖最新 Status
- webhook 验签失败时拒绝请求
- 接收器故障不会导致 Project 数据被修改
