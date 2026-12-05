# .github

`cityofstars-UniApp` 各仓库共用的 Issue 治理逻辑：PR 元数据策略检查 + Issue/Project 生命周期同步，并以 Project Status 为源同步 Issue 的原生 Status 和 open/closed 状态。
代码以 reusable workflow 形式提供，调用方只保留触发器和薄壳，规则只有这一份。

- [docs/](docs/README.md)：workflow 流程与规划文档索引
- [PR Description 标准](docs/pr-description.md)：组织级模板、skill 与校验
- [Issue Template Skill](.agents/skills/dsh-issue-template/SKILL.md)：Task/Bug/Feature 模板与 `gh` 用法
- [Rebase PR Skill](.agents/skills/rebase-pr/SKILL.md)：验证 Issue、rebase merge、清理分支与 worktree
- [.github/issue-management/](.github/issue-management/README.md)：策略脚本、规则、测试、默认配置
- [Issue policy](docs/workflows/issue-policy.md)：PR 策略检查
- [Issue lifecycle](docs/workflows/issue-lifecycle.md)：Issue/Project 生命周期
- [Issue state sync](docs/workflows/issue-state-sync.md)：Project Status 到 Issue Status/state 同步
- [Issue state sync schedule](docs/workflows/issue-state-sync-schedule.md)：组织级定时/手动同步
- [Test](docs/workflows/test.md)：治理代码测试
- [Webhook 实时同步方案](docs/plan/webhook-sync-plan.md)：未来实时方案

## 接入新 repo

### 1. 把 Issue 治理 App 的安装范围改成 All repositories

App（登录名默认 `uniapp-issue-management`）必须在 Settings → GitHub Apps → 该 App → Install App 中
对本组织选择 **All repositories**，否则新 repo 拿不到 token，`Issue lifecycle` 和 `Issue state sync` 会在创建 token 时失败。
`Issue policy` 同时校验非 Draft PR 的组织级 PR 模板，包括 Bot/App 创建的 PR。`issue-policy` 只需 Issues + Organization Projects **读**权限；`issue-lifecycle` 需要
Issues + Organization Projects **写**权限（它要 `addProjectV2ItemById` / `updateProjectV2ItemFieldValue`）；
`issue-state-sync` 需要 Issues **写**权限和 Organization Projects **读**权限。

### 2. 在新 repo 配置 vars 与 secret

| 名称 | 类型 | 用途 |
| --- | --- | --- |
| `DSH_ISSUE_APP_CLIENT_ID` | Repo/Org variable | App client id；`vars` 不会随 reusable workflow 继承，必须由调用方作为 `app-client-id` 输入传入 |
| `DSH_ISSUE_APP_PRIVATE_KEY` | Repo/Org secret | App 私钥；靠 `secrets: inherit` 传给 `DSH_ISSUE_APP_PRIVATE_KEY` |

`secrets: inherit` 会把所有 secret 传进来，但 reusable workflow 仍须在 `on.workflow_call.secrets`
中声明它才会被解析，所以调用方不用改名，secret 名保持 `DSH_ISSUE_APP_PRIVATE_KEY` 即可。

### 3. 添加两条薄壳 workflow

`.github/workflows/issue-policy.yml`：

```yaml
name: Issue policy
on:
  pull_request:
    types: [opened, edited, synchronize, reopened, labeled, unlabeled, ready_for_review, review_requested]
  pull_request_review:
    types: [submitted]
permissions:
  contents: read
  issues: read
  pull-requests: read
jobs:
  policy:
    name: Issue policy
    uses: cityofstars-UniApp/.github/.github/workflows/issue-policy.yml@main
    with:
      app-client-id: ${{ vars.DSH_ISSUE_APP_CLIENT_ID }}
      governance-ref: main
    secrets: inherit
```

`.github/workflows/issue-lifecycle.yml`：

```yaml
name: Issue lifecycle
on:
  issues:
    types: [opened, edited, labeled, unlabeled, closed, reopened, typed, untyped, field_added, field_removed]
  pull_request:
    types: [opened, edited, reopened, review_requested]
  pull_request_review:
    types: [submitted]
permissions:
  contents: read
jobs:
  lifecycle:
    name: Issue lifecycle
    uses: cityofstars-UniApp/.github/.github/workflows/issue-lifecycle.yml@main
    with:
      app-client-id: ${{ vars.DSH_ISSUE_APP_CLIENT_ID }}
      governance-ref: main
    secrets: inherit
```

触发事件类型必须留在调用方：reusable workflow 不能声明 `issues` / `pull_request` /
`pull_request_review`。并发组（`issue-lifecycle-<number>`，`cancel-in-progress: false`）和
job 级 `if:` 门在 reusable workflow 里，不需要在调用方重复。

### 4. 组织级状态同步

`.github` 仓库本身就是全组织 Issue 状态同步的调度源：

- [Issue state sync schedule](docs/workflows/issue-state-sync-schedule.md) 使用 `schedule` 和 `workflow_dispatch`
- 默认 `scope: organization`
- 每 15 分钟扫描配置的 Project
- 更新 Project 内所有仓库的 Issue，不需要业务仓库各自添加同步 workflow

组织级模式要求 Issue 管理 App：

- 安装范围覆盖组织内所有仓库
- 拥有 Issues write 和 Organization Projects read 权限

Project Status 同时同步 Issue 的原生 status 和 open/closed 状态：

| Project Status | Issue 原生 Status | Issue state |
| --- | --- | --- |
| `In Box` | `Todo` | open |
| `Backlog` | `Backlog` | open |
| `Ready` | `Todo` | open |
| `In Progress` | `In progress` | open |
| `In Review` | `In review` | open |
| `Done` | `Done` | closed + `completed` |
| `No Action` | `Not planned` | closed + `not_planned` |

GitHub 原生 Issue Status 没有 `In Box` 和 `Ready`，所以这两个 Project 状态都映射为原生 `Todo`。

如需只同步单个仓库，可以在 reusable workflow 调用中传 `scope: repository` 和 `repository: owner/name`。
GitHub Actions 不支持原生 `projects_v2_item` 触发器，实时 webhook 方案见
[docs/plan/webhook-sync-plan.md](docs/plan/webhook-sync-plan.md)。

`@main` 便于联调；稳定后请改用 tag（如 `@v1`）。

**硬规则：`uses: ...@X` 与 `with.governance-ref: X` 必须成对修改，且必须是同一个 ref。**
workflow 定义取自 `uses` 的 ref，脚本却从 `governance-ref` 的 ref 检出：
只改一个就会得到"新 YAML + 旧脚本"或"旧 YAML 不认识新输入"的错配。`governance-ref` 是必填输入，
没有默认值，漏传会在 workflow 校验阶段直接失败。

### 5. 新建 Project 时覆盖默认值

治理默认值对齐 UniApp 的 Project #1。若新 repo 的 Project 不同（编号/标题/Status 选项/字段名/时区），
在 `with:` 里覆盖即可，其余保持默认：

```yaml
    with:
      app-client-id: ${{ vars.DSH_ISSUE_APP_CLIENT_ID }}
      governance-ref: main
      project-number: 2
      project-title: My Repo Issue Management
      statuses: In Box, Backlog, Ready, In Progress, In Review, Done, No Action
```

| 输入 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `app-client-id` | string | 必填 | App client id |
| `governance-ref` | string | 必填 | 跑的 governance ref；必须与 `uses` 的 `@X` 一致 |
| `repository` | string | 空 = 调用方 `GITHUB_REPOSITORY` | 目标仓库，`owner/name` 或裸名 |
| `organization` | string | `cityofstars-UniApp` | Project 所属组织，也用作 App token 的 owner |
| `project-number` | number | `1` | ProjectV2 编号 |
| `project-title` | string | `UniApp Issue Management` | 标题不匹配直接失败 |
| `statuses` | string | `In Box, Backlog, Ready, In Progress, In Review, Done, No Action` | 状态机顺序 |
| `priority-field` | string | `Priority` | Project 单选字段 |
| `start-date-field` | string | `Start Date` | Project 日期字段 |
| `lifecycle-actor` | string | `uniapp-issue-management` | 自动改状态的 App 登录名 |
| `project-time-zone` | string | `Asia/Shanghai` | 日期换算时区 |

### 6. 更新分支保护的 required checks

reusable workflow 的 check 名是 `<调用方 job 名> / <被调用 workflow job 名>`，两条都是
`Issue policy / Issue policy`、`Issue lifecycle / Issue lifecycle`。required check 是精确字符串匹配，
所以**先**在分支保护里加新名字（旧名字可保留到下个 PR 合入后再删），否则迁移 PR 会永远等一个不会出现的 check。

## 本地验证

```sh
node --test .github/issue-management/policy.test.mjs
```

keyless 运行，不需要 token 或网络。测试覆盖规则、传输、快照、生命周期分发，以及两个 reusable workflow 的
权限/步骤/输入声明；`ISSUE_TEMPLATE`、PR 模板与 skill 相关断言属于调用方仓库，路径不存在时自动 skip。
