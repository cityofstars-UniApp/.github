# 文档索引

这里集中存放 workflow 与治理流程说明。根目录仅保留仓库入口 `README.md` 和 agent 指令 `AGENTS.md`。

## Workflow 文档

| Workflow | 类型 | 文档 |
| --- | --- | --- |
| `Issue policy` | Reusable workflow | [issue-policy.md](workflows/issue-policy.md) |
| `Issue lifecycle` | Reusable workflow | [issue-lifecycle.md](workflows/issue-lifecycle.md) |
| `Issue state sync reusable` | Reusable workflow | [issue-state-sync.md](workflows/issue-state-sync.md) |
| `Issue state sync` | 定时/手动调度 workflow | [issue-state-sync-schedule.md](workflows/issue-state-sync-schedule.md) |
| `Test` | 普通 CI workflow | [test.md](workflows/test.md) |

## 共享标准

- [PR Description 规范](pr-description.md)：组织级模板、skill 与校验
- [Issue Template Skill](../.agents/skills/dsh-issue-template/SKILL.md)：Task/Bug/Feature 模板与 `gh` 用法
- [Rebase PR Skill](../.agents/skills/rebase-pr/SKILL.md)：验证 Issue、rebase merge、清理分支与 worktree

## 规划文档

- [Project Webhook 实时同步方案](plan/webhook-sync-plan.md)

## 相关代码

- [Issue management 实现说明](../.github/issue-management/README.md)
- [组织接入说明](../README.md)
