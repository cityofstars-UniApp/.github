# AGENTS.md

## Repository purpose

This repository contains shared GitHub governance automation for `cityofstars-UniApp`.

Primary responsibilities:

- PR metadata and organization PR-template checks
- ProjectV2 lifecycle updates from Issue and PR events
- Project Status to native GitHub Issue Status/state synchronization
- Workflow tests and documentation

Project Status is the source of truth for Issue Status and open/closed state.

## Layout

- `.github/workflows/`: reusable and directly triggered GitHub Actions workflows
- `.github/issue-management/`: policy implementation, configuration, and tests
- `.github/pull_request_template.md`: canonical organization PR template
- `.agents/skills/dsh-pr-description/SKILL.md`: canonical PR description skill
- `.agents/skills/dsh-issue-template/SKILL.md`: canonical Issue-template skill
- `.agents/skills/rebase-pr/SKILL.md`: canonical rebase-and-finalize PR skill
- `docs/README.md`: documentation index
- `docs/workflows/`: one Markdown file per workflow
- `docs/plan/`: design and future implementation plans
- `README.md`: repository entry point and onboarding
- `AGENTS.md`: repository instructions for coding agents

Keep the repository root free of additional Markdown files. Put workflow documentation in `docs/workflows/` and plans in `docs/plan/`.

## Workflows

| Workflow | Type | Purpose |
| --- | --- | --- |
| `issue-policy.yml` | `workflow_call` | PR metadata policy check |
| `issue-lifecycle.yml` | `workflow_call` | Issue/PR-driven Project lifecycle updates |
| `issue-state-sync.yml` | `workflow_call` | Project Status to Issue Status/state synchronization |
| `issue-state-sync-schedule.yml` | `schedule` / `workflow_dispatch` | Organization-wide synchronization scheduler |
| `test.yml` | `push` / `pull_request` | Run the governance test suite |

When adding or changing a workflow:

1. Update its page under `docs/workflows/`.
2. Update `docs/README.md` if the workflow inventory changes.
3. Update `README.md` only when onboarding or deployment instructions change.
4. Add or adjust tests in `.github/issue-management/policy.test.mjs`.

## Commands

Run the full keyless test suite:

```sh
node --test .github/issue-management/policy.test.mjs
```

The suite is expected to run without a GitHub token or network access. Tests that depend on a caller repository's templates or hosted Ubuntu bash may skip locally; this is expected.

## Workflow conventions

- The reusable workflow definition ref and `governance-ref` input must point to the same ref. Never update only one.
- Keep third-party actions pinned to a full commit SHA.
- The existing `Issue policy` check validates PR template headings and content for every non-draft PR, including Bot/App PRs.
- Consumer repositories should keep a pointer skill under `.agents/skills`, not duplicate the canonical template or full skill.
- Do not expose or print secrets, installation tokens, private keys, or raw authorization headers.
- Keep workflow inputs backward compatible unless the migration is intentional and documented.
- Preserve least privilege:
  - PR policy: Issues and Organization Projects read
  - Lifecycle: Issues and Organization Projects write where required
  - State sync: Issues write and Organization Projects read
- Organization-level state sync must mint an App token with `owner` set and no repository restriction so it covers all installed repositories.
- Repository-level state sync must explicitly set `scope: repository` and a target repository.

## Status mapping

The mapping lives in `.github/issue-management/config.json` under `issueStatusMap`.

Current Project Status to native Issue Status mapping:

| Project Status | Issue Status | Issue state |
| --- | --- | --- |
| `In Box` | `Todo` | open |
| `Backlog` | `Backlog` | open |
| `Ready` | `Todo` | open |
| `In Progress` | `In progress` | open |
| `In Review` | `In review` | open |
| `Done` | `Done` | closed + `completed` |
| `No Action` | `Not planned` | closed + `not_planned` |

GitHub native Issue Status does not include `In Box` or `Ready`; both intentionally map to `Todo`. Do not introduce an invalid native status name.

## Implementation conventions

- Node source uses ESM (`.mjs`) and the existing no-semicolon style.
- Keep REST/GraphQL transport in `github.mjs`.
- Keep pure validation and mapping logic in `rules.mjs`.
- Keep event orchestration in `lifecycle.mjs`.
- Keep Project-to-Issue synchronization in `state-sync.mjs`.
- Prefer no-op behavior when current Issue state and native Status already match.
- Do not let App-authored `issues` events caused by state synchronization overwrite the Project Status that triggered them.
- Issue audits must fail closed when Project configuration or permissions are invalid.

## Documentation conventions

- Each workflow gets one file in `docs/workflows/`.
- Plans and future designs go in `docs/plan/`.
- Use relative Markdown links that resolve from the document's own directory.
- Keep status mappings, inputs, permissions, triggers, and failure modes in the workflow page.
- Remove stale references when files move.
