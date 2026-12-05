---
name: rebase-pr
description: Use when the user asks to finalize an existing cityofstars-UniApp pull request by validating its Issue linkage, marking it ready, rebase-merging it, deleting its remote and local branches and worktree, and fast-forwarding the local base branch. Do not use to create a PR or to choose among merge methods.
---

# Rebase a pull request

This workflow mutates both GitHub and local Git state. An explicit request to rebase and merge the named PR authorizes marking it ready, rebase-merging it, deleting its branches, removing its worktree, and synchronizing the local base branch. Stop rather than guessing when the PR does not clearly correspond to the intended Issue.

## 1. Confirm the PR and its Issue linkage

Prefer the GitHub CLI for this workflow because the same tool can inspect the PR and drive local Git cleanup:

```sh
gh auth status
gh pr view <pr> --repo <owner/repo> \
  --json state,isDraft,mergeable,mergeStateStatus,reviewDecision,statusCheckRollup,baseRefName,headRefName,body,url
```

Derive the resolved Issue from the PR body:

- Require a same-repository reference in `## Motivation` using `Fixes #N`, `Closes #N`, or `Resolves #N`.
- If the PR only provides context, `Refs #N` is valid for the description, but do not treat the PR as resolving that Issue or expect it to close automatically.
- Read the Issue and the PR change set:

```sh
gh issue view <issue> --repo <owner/repo> --json number,state,stateReason,title,body,url
gh pr diff <pr> --repo <owner/repo> --name-only
gh pr checks <pr> --repo <owner/repo>
```

Check that the description, changed files, implemented behavior, and tests correspond to the Issue. If the linkage or scope is wrong, update the PR description under the `dsh-pr-description` rules or stop when the correct Issue cannot be established.

Also verify that required checks are successful and that unresolved review threads do not block merging. The Codex GitHub connector can read the PR, Issue, and review threads when it is available.

## 2. Enforce the merge preconditions

Proceed only when all of these are true:

- PR state is open.
- `mergeable` is `MERGEABLE`.
- `mergeStateStatus` is acceptable for the repository, normally `CLEAN`.
- Required checks are successful; do not merge pending or failed checks.
- No unresolved review thread requires handling.
- The PR description correctly references the Issue it resolves.
- The requested merge method is rebase.

If the PR is already merged, skip the merge mutation but continue with cleanup and local synchronization.

## 3. Mark ready and rebase-merge

```sh
gh pr ready <pr> --repo <owner/repo>
gh pr merge <pr> --repo <owner/repo> --rebase
```

Skip `gh pr ready` when the PR is not a draft. Do not add `--admin`, do not switch to squash or merge commits, and do not bypass failing checks unless the user explicitly requests and is authorized to bypass them.

Verify the merge before deleting anything:

```sh
gh pr view <pr> --repo <owner/repo> --json state,mergedAt,mergeCommit,baseRefName,headRefName,url
```

Stop if `state` is not `MERGED`.

## 4. Remove the worktree and branches

Identify the PR branch worktree from the primary checkout:

```sh
git status --short --branch
git worktree list --porcelain
```

Find the worktree whose branch is `refs/heads/<head-branch>`, then verify it has no uncommitted tracked changes:

```sh
git -C <worktree-path> status --short --branch
```

Do not discard user changes. Remove only known generated artifacts after confirming they are safe. Then remove the worktree before deleting its branch:

```sh
git worktree remove <worktree-path>
git branch -D <head-branch>
git push origin --delete <head-branch>
git fetch --prune origin
```

Use `git branch -D` only after verifying the PR is merged; rebase merging rewrites commit IDs, so `-d` may incorrectly report the branch as unmerged. Treat an already-absent remote branch as success. If `git worktree remove` rejects only ignored local artifacts after the tracked worktree is verified clean, `git worktree remove --force <worktree-path>` is allowed for this requested cleanup. Never use `--force` to discard tracked or uncommitted user changes.

On Windows, a failed worktree removal can report `Filename too long` after Git has already deregistered it. Verify the exact registered/deregistered path, ensure it is the intended worktree, then remove only that directory with a long-path-capable filesystem tool.

## 5. Fast-forward the local base branch

Treat the PR's `baseRefName` as the local branch to synchronize unless the user explicitly names another branch. This may not be `main`.

```sh
git switch <base-branch>
git pull --ff-only origin <base-branch>
git status --short --branch
```

Do not merge, rebase, or force-reset the local base branch. Stop and report if fast-forwarding is impossible.

## 6. Verify cleanup

```sh
gh pr view <pr> --repo <owner/repo> --json state,mergedAt,mergeCommit,url
gh issue view <issue> --repo <owner/repo> --json number,state,stateReason,url
git branch --list <head-branch>
git ls-remote --heads origin <head-branch>
git worktree list --porcelain
git status --short --branch
```

Confirm that:

- The PR is merged with the expected rebase merge commit.
- Each resolved Issue is closed as completed.
- The remote branch is absent.
- The local branch is absent.
- The Issue worktree is absent from both Git and the filesystem.
- The local base branch is clean and fast-forwarded.

Report the PR, merged commit, closed Issues, deleted branches and worktree, and final local branch/commit.

## GitHub connector option

The Codex GitHub connector can replace GitHub CLI reads and mutations:

- Read the PR, Issue, changed files, checks, and review threads.
- Mark a draft PR ready for review when that action is exposed.
- Merge with the rebase method explicitly selected.

The connector cannot delete local branches or worktrees, inspect the local working tree, or fast-forward the local base branch. Use Git for those steps. If both `gh` and the connector are available, choose one for the PR mutation and do not merge twice; `gh` is the simpler end-to-end choice for this workflow.
