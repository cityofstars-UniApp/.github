---
description: "Issue policy enforcement, Project access, and lifecycle events shared by the organization's repositories."
---

# Issue management

## Summary

Contributors can link Issues as context without coupling pull-request validation to Project availability. Resolving references additionally enforce Project Priority. The required `Issue policy` job, lifecycle workflow, and Project-to-Issue state sync run trusted code from this repository through `workflow_call`. Project Status is authoritative for Issue open/closed state. [config.mjs](config.mjs) resolves every repository, Project, and field name from workflow inputs, so one copy serves every calling repository.

## Table of Contents

- [Pull-request policy](#pull-request-policy)
- [Lifecycle events](#lifecycle-events)
- [Issue state sync](#issue-state-sync)
- [Configuration and inputs](#configuration-and-inputs)
- [Module ownership](#module-ownership)
- [Verification](#verification)
- [Dev Note](#dev-note)

-----

<a id="pull-request-policy"></a>
## Pull-request policy

[Issue policy](../workflows/issue-policy.yml) validates the organization PR template for every non-draft PR, including Bot/App PRs. Its older Issue-reference, label, and Priority rules apply to non-draft, human-authored PRs with a requested review or submitted review. Exempt PRs finish successfully without resolving Issue references, minting a Project App token, or querying ProjectV2. Eligibility uses live repository state before expensive reads; the required job remains present for subscribed events. Final validation re-reads live state: preflight is not a cached verdict or an exemption for metadata edits.

Selective preflight requires [selective-preflight.json](selective-preflight.json) in the trusted checkout. Without that marker, the workflow preserves legacy behavior: human PRs receive a Project token and full legacy validation; Bot/App PRs skip both. A failed supported preflight fails the job rather than falling back.

Eligible PRs need at least one same-repository Issue reference, exactly one canonical `kind/*`, at least one `area/*`, and at most one `p0`–`p3` label. Unsupported kinds, retired aliases, and `source/*` labels fail validation; the calling repository documents their meanings.

- Informational references, such as `Refs #3624`, establish context. Validation uses REST to distinguish Issues from PR numbers and does not read their Project fields. An informational-only PR can carry its own Priority without matching the referenced Issue.
- Resolving references use closing keywords such as `Fixes #123`, `Closes #123`, or `Resolves #123`. Only references that resolve to actual Issues require Project reads during validation. A PR Priority must match the highest resolving-Issue Priority; a resolving PR with a Priority label requires every resolving Issue to have Priority. If all resolving Priorities are empty, the PR may omit Priority.
- References inside HTML comments, code fences, or inline code do not count. Cross-repository references and references to PRs do not satisfy the Issue requirement.

REST reads use the repository `GITHUB_TOKEN`, which carries the caller workflow's permissions. Project validation uses a separate App token with Issues and organization Projects read permissions. Missing required Project access or invalid field configuration fails validation rather than bypassing resolving-Issue Priority checks.

-----

<a id="lifecycle-events"></a>
## Lifecycle events

[Issue lifecycle](../workflows/issue-lifecycle.yml) mutates Project data independently of PR validation eligibility. PR opened/reopened events and body edits can advance resolving Issues to `In progress`; title-only edits do not. Review requests target `In review`. Changes-requested reviews target `In progress`, with human-ownership and terminal-status protections.

Approval-only and comment-only reviews do not allocate a lifecycle runner. PR pushes and label changes, and Issue assignment changes, do not trigger lifecycle work. Event subscriptions live in the calling workflow; the reusable workflow only gates those events with its job condition.

PR opening initializes an empty Project `Start Date` for every referenced Issue, including informational references, using the PR creation date in the configured time zone. This lifecycle operation can add Project membership and needs Project write access; the informational-reference read exemption applies only to PR validation. Existing Start Date values are preserved. A newly added Project item is initialized to `In Box`; an existing item keeps its current Status.

Project mutations for one Issue or PR are serialized by the `issue-lifecycle-<number>` concurrency group that the reusable workflow declares on its job, with `cancel-in-progress: false`.

-----

<a id="issue-state-sync"></a>
## Issue state sync

[Issue state sync](../workflows/issue-state-sync.yml) and its [organization scheduler](../workflows/issue-state-sync-schedule.yml) treat Project Status as the source of truth for both the native Issue status and open/closed state. `Done` maps to `Done`/`completed`; `No Action` maps to `Not planned`/`not_planned`; the other Project Statuses map to `Todo`, `Backlog`, `In progress`, or `In review` and ensure the Issue is open. `In Box` and `Ready` both map to native `Todo` because GitHub issue statuses do not include those names.

The scheduler runs in the `.github` repository every 15 minutes with `scope: organization`, so it synchronizes Issues across repositories in the configured Project. Repository scope remains available for callers that pass `scope: repository`. The sync reads every Project item, skips matching states, and patches only mismatches; unknown or cleared Status values are ignored. Issue events emitted by the lifecycle App after a board-driven state change do not rewrite Project Status, so reopening to `In Progress` or `Backlog` is not forced back to `In Box`. GitHub Actions still does not expose `projects_v2_item` as a native workflow trigger, so real-time updates require the external webhook plan.

-----

<a id="configuration-and-inputs"></a>
## Configuration and inputs

[config.json](config.json) holds the fallback profile: repository, Project, field names, statuses, lifecycle actor, and time zone. [config.mjs](config.mjs) overlays environment overrides on that profile, and the reusable workflows fill those variables from `on.workflow_call.inputs`. The target repository defaults to the caller's `GITHUB_REPOSITORY`, so a new caller needs no configuration of its own.

| Environment | Input | Default |
| --- | --- | --- |
| `POLICY_REPOSITORY` | `repository` | the caller's `GITHUB_REPOSITORY` |
| `POLICY_SCOPE` | `scope` | `repository`; the scheduled governance workflow defaults to `organization` |
| `POLICY_ORGANIZATION` | `organization` | `cityofstars-UniApp` |
| `POLICY_PROJECT_NUMBER` | `project-number` | `1` |
| `POLICY_PROJECT_TITLE` | `project-title` | `UniApp Issue Management` |
| `POLICY_STATUSES` | `statuses` | the seven Status options, comma-separated |
| `POLICY_PRIORITY_FIELD` | `priority-field` | `Priority` |
| `POLICY_START_DATE_FIELD` | `start-date-field` | `Start Date` |
| `POLICY_LIFECYCLE_ACTOR` | `lifecycle-actor` | `uniapp-issue-management` |
| `POLICY_PROJECT_TIME_ZONE` | `project-time-zone` | `Asia/Shanghai` |

`GITHUB_REPOSITORY` is split into owner and name; an explicit `repository` input may be `owner/name` or a bare name. Two inputs are workflow plumbing and have no environment variable: `app-client-id` is the App client ID (the caller passes its `DSH_ISSUE_APP_CLIENT_ID` variable, because `vars` are not inherited), and `governance-ref` is required with no default and must repeat the ref in the caller's `uses` so the workflow definition and the checked-out scripts never drift apart. The policy reads the Project custom single-select `Priority` field, not a native organization Issue Priority field, so Project-local planning fields need no separate organization Issue Fields permission. Maintainers set Project Priority manually; Issue audits remove PR-only kinds and retired label aliases before validating the remaining metadata. There is no field migration or Priority synchronization.

Before removing a legacy organization field, compare every value with its Project value, including archived Project items.

Lifecycle processing is event-driven, not a reconciler. Omitted events do not repair Project state, and concurrent Project mutations have no atomic compare-and-swap. Selective evaluation does not redesign required-check authority or guarantee measured Actions-minute savings.

-----

<a id="module-ownership"></a>
## Module ownership

Maintainers reuse the owning module directly; [policy.mjs](policy.mjs) only reads the event file, dispatches commands, and reports command failures.

<details>
<summary>Implementation owners</summary>

[config.mjs](config.mjs) resolves configuration from [config.json](config.json) and environment overrides. [rules.mjs](rules.mjs) owns pure validation, PR-template validation, reference parsing, status decisions, and date conversion. [github.mjs](github.mjs) owns credential selection, REST/GraphQL transport, Issue/Project reads, and Project membership and field writes.

[pull-request.mjs](pull-request.mjs) assembles read-only PR snapshots and runs policy preflight and validation, including their workflow outputs. [lifecycle.mjs](lifecycle.mjs) reuses the PR reference reader and shared rules to coordinate Project mutations, Issue label repairs, and audit comments. [state-sync.mjs](state-sync.mjs) reads Project items and applies Status-derived Issue state changes. Snapshot readers do not mutate GitHub; the shared transport also supports writes, so importing it does not restrict a caller's permissions.

</details>

-----

<a id="verification"></a>
## Verification

The focused, keyless policy suite runs from this repository root:

```sh
node --test .github/issue-management/policy.test.mjs
```

The suite covers metadata and PR-template validation, transport, snapshots, lifecycle dispatch, Project-to-Issue state sync, and all three reusable workflows. Editorial assertions about `ISSUE_TEMPLATE`, the PR template, and the `dsh-pr-description` skill describe the calling repository and skip when those paths are absent; the bash rollout simulation skips on Windows. Local tests do not establish live GitHub delivery, App installation access, or actual runner cost; maintainers verify those in Actions.

-----

<a id="dev-note"></a>
## Dev Note

### Check names

A job called through a reusable workflow reports the status check `<calling job name> / <called job name>`. The two required workflows keep their original job names, so a caller must require `Issue policy / Issue policy` and `Issue lifecycle / Issue lifecycle`. Required-check contexts match by exact string, so update branch protection before merging a migration; otherwise the pull request waits forever on a context that never reports.

### Event types

Reusable workflows cannot declare `issues`, `pull_request`, or `pull_request_review` triggers. Every caller keeps the exact subscription list it had before the migration; the reusable workflow only carries the job condition that decides whether a lifecycle runner is worth allocating. The state sync workflow is triggered by the caller through `schedule`, `workflow_dispatch`, or another supported trigger because Actions has no native `projects_v2_item` event.
