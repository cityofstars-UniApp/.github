# Test Workflow

## 基本信息

- Workflow 文件：[test.yml](../../.github/workflows/test.yml)
- 类型：普通 CI workflow
- 触发：`push`、`pull_request`
- 测试文件：[policy.test.mjs](../../.github/issue-management/policy.test.mjs)

## 作用

验证 Issue 治理规则、脚本行为和 workflow 声明没有回归。

## 执行流程

1. 检出仓库，禁用 checkout 凭据持久化。
2. 安装 Node.js 24。
3. 运行：

```sh
node --test .github/issue-management/policy.test.mjs
```

## 覆盖范围

- PR 标签、Issue 引用和 Priority 校验
- PR 模板标题、章节内容、Proof 和 AI declaration 校验
- 引用解析
- Project 读取和字段校验
- Issue lifecycle 状态推进与审计
- Project Status 到 Issue 原生 Status/state 的映射
- 组织级与仓库级状态同步
- reusable workflow 的输入、权限和步骤声明
- REST/GraphQL transport 行为

测试不需要 GitHub token 或网络。调用方仓库模板相关断言在本仓库缺失时自动跳过。
