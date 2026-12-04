# Issue policy Workflow

## 基本信息

- Workflow 文件：[issue-policy.yml](../../.github/workflows/issue-policy.yml)
- 类型：`workflow_call` reusable workflow
- 脚本入口：`policy.mjs pr-preflight`、`policy.mjs pr`
- 主要实现：[pull-request.mjs](../../.github/issue-management/pull-request.mjs)、[rules.mjs](../../.github/issue-management/rules.mjs)、[github.mjs](../../.github/issue-management/github.mjs)

## 作用

`Issue policy` 是 PR 的元数据治理检查，通常作为 branch protection 的 required check。

它对每个非 Draft PR 校验组织 PR 模板，包括 Bot/App PR。另对进入 review 的 PR 确认：

- PR 是否引用了同仓库 Issue
- PR 标签是否完整、合法
- 解决型 PR 与其关联 Issue 的 Priority 是否一致
- 当前 PR 是否满足组织准入规则

调用方 required check 名称为：

```text
Issue policy / Issue policy
```

## 触发方式

workflow 自身只声明 `workflow_call`。调用方通常订阅：

```yaml
on:
  pull_request:
    types:
      - opened
      - edited
      - synchronize
      - reopened
      - labeled
      - unlabeled
      - ready_for_review
      - review_requested
  pull_request_review:
    types: [submitted]
```

## 适用范围

只有同时满足以下条件的 PR 才会执行完整校验：

- 不是 Draft
- 作者不是 Bot 或 App
- 已请求 review，或已经存在 review

其余 PR 的元数据规则会豁免，但非 Draft PR 仍会校验 PR 模板。Draft PR 在 `ready_for_review` 后重新校验。

## 输入与权限

| 输入 | 必填 | 默认 | 说明 |
| --- | --- | --- | --- |
| `app-client-id` | 是 | 无 | Issue 管理 App 的 Client ID |
| `governance-ref` | 是 | 无 | 必须与调用方 `uses: ...@X` 的 ref 一致 |
| `repository` | 否 | 调用方仓库 | 目标仓库 |
| `organization` | 否 | `cityofstars-UniApp` | Project 所属组织 |
| `project-number` | 否 | `1` | ProjectV2 编号 |
| `project-title` | 否 | `UniApp Issue Management` | Project 标题 |
| `statuses` | 否 | 7 个 Status | Project Status 顺序 |
| `priority-field` | 否 | `Priority` | Priority 字段名 |
| `start-date-field` | 否 | `Start Date` | Start Date 字段名 |
| `lifecycle-actor` | 否 | `uniapp-issue-management` | App 登录名 |
| `project-time-zone` | 否 | `Asia/Shanghai` | 日期换算时区 |

workflow 权限：

```yaml
contents: read
issues: read
pull-requests: read
```

需要 Project 数据时，额外创建 App token：

- Issues: read
- Organization Projects: read

## 执行流程

1. 解析目标仓库 owner/name。
2. 按 `governance-ref` 检出治理代码。
3. 运行 `pr-preflight` 判断是否需要 Project token。
4. 仅在 PR 含解决型 Issue 引用时创建 Project 只读 token。
5. 运行 `pr` 重新读取当前 GitHub 状态并执行最终校验。

preflight 不是缓存结果，也不能替代最终校验。

## PR 模板规则

- 必须依次包含 `## Motivation`、`## Changes`、`## Testing`、`## AI Usage`
- 每个章节必须有非注释内容
- Testing 必须包含 `<details><summary>Proof</summary>` 证据块
- AI Usage 必须包含一对有序的 `ai-declaration` 标记
- 不得保留 `待填级别`、`待填说明`、`?%` 等占位符

详细标准见 [PR Description 规范](../pr-description.md)。

## PR 规则

### Issue 引用

- PR 正文必须至少引用一个同仓库 Issue。
- 跨仓库引用不满足要求。
- PR 编号不能替代 Issue 引用。
- HTML 注释、代码块和行内代码中的引用不计入。

### 标签

PR 必须恰好有一个受支持的 `kind/*`：

- `kind/feature`
- `kind/bug-fix`
- `kind/doc`
- `kind/testing`
- `kind/cleanup`
- `kind/dependency`

同时要求：

- 至少有一个 `area/*`
- 最多有一个 `p0` 到 `p3`
- 不得出现不支持的 `kind/*`
- 不得出现退役旧标签
- 不得出现 `source/*`

### Priority

关闭型引用包括：

```text
Fixes #123
Closes #123
Resolves #123
```

规则：

- 如果被解决 Issue 中存在 Priority，PR 必须设置 Priority
- PR Priority 必须等于被解决 Issue 中最高优先级
- PR 带 Priority 时，每个被解决 Issue 都必须设置 Priority
- 信息型引用 `Refs #123` 不强制读取 Project Priority

## 失败表现

- 每个错误通过 `::error::` 输出
- job 失败，required check 不通过

## 使用的 Action

- `actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1`
- `actions/create-github-app-token@bcd2ba49218906704ab6c1aa796996da409d3eb1`

## 测试

[test.md](test.md) 中的 `Test` workflow 会覆盖 PR 规则、引用解析、Priority 比对、快照读取、preflight 和 workflow 声明。
