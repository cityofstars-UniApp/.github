# PR Description Standard

## Canonical sources

The organization keeps one canonical copy of:

- PR template: [.github/pull_request_template.md](../.github/pull_request_template.md)
- PR description skill: [.agents/skills/dsh-pr-description/SKILL.md](../.agents/skills/dsh-pr-description/SKILL.md)

Repositories without a local PR template inherit the organization template through GitHub's community-health mechanism.

## Consumer repositories

Consumer repositories should not copy the full template or skill. Keep only a small Codex-discoverable pointer skill at:

```text
.agents/skills/dsh-pr-description/SKILL.md
```

The pointer skill must tell Codex to fetch and follow the canonical files from `cityofstars-UniApp/.github` on `main`. If those files cannot be fetched, the agent must stop rather than invent a partial PR body.

Codex scans `.agents/skills` from the current directory to the repository root. A root `AGENTS.md` entry is not required for discovery.

## Pull request creation

Agents creating PRs with `gh` or the GitHub connector must:

1. Fetch and read the canonical template and skill.
2. Build the complete PR body.
3. Pass it explicitly, normally with:

```sh
gh pr create --body-file <file>
```

The GitHub API and `gh pr create` do not automatically apply the organization template.

## Required sections

- `## Motivation`
- `## Changes`
- `## Testing`
- `## AI Usage`

The existing `Issue policy` required check validates these sections for every non-draft PR, including Bot and App PRs. Draft PRs are validated again after `ready_for_review`.
