---
name: dsh-issue-template
description: Use when creating or editing a GitHub Issue in a cityofstars-UniApp repository. Select exactly one of Task, Bug, or Feature, fetch the matching canonical Issue template, and fill the complete body before creating the Issue.
---

# Canonical Issue template workflow

There are exactly three supported Issue types:

- `Task`
- `Bug`
- `Feature`

Choose exactly one type before creating the Issue. Do not use `Idea`, `Research`, or any other type.

## Canonical templates

The source of truth is the organization `.github` repository:

- Repository: https://github.com/cityofstars-UniApp/.github
- Template directory: https://github.com/cityofstars-UniApp/.github/tree/main/.github/ISSUE_TEMPLATE
- Task: https://raw.githubusercontent.com/cityofstars-UniApp/.github/main/.github/ISSUE_TEMPLATE/task.md
- Bug: https://raw.githubusercontent.com/cityofstars-UniApp/.github/main/.github/ISSUE_TEMPLATE/bug.md
- Feature: https://raw.githubusercontent.com/cityofstars-UniApp/.github/main/.github/ISSUE_TEMPLATE/feature.md

Fetch the matching template before constructing the Issue body.

## Creating with `gh`

1. Download or fetch the selected template.
2. Fill every required section rather than copying placeholder comments unchanged.
3. Remove unresolved HTML-comment placeholders.
4. Create the Issue with both the body and type supplied explicitly:

```sh
gh issue create \
  --title "<title>" \
  --body-file <filled-template.md> \
  --type Task
```

Use `Bug` or `Feature` for the other two types.

Template YAML frontmatter is intended for GitHub's web Issue chooser and is not a reliable way to set metadata through non-interactive CLI creation. Pass `--type` explicitly.

## GitHub connector or API

When using an API or connector that does not expose Issue type at creation time:

1. Fill the body from the matching canonical template.
2. Create the Issue with that body.
3. If the connector supports setting the Issue type, set exactly the selected type.
4. Otherwise report that the type still needs to be selected.

## Failure handling

If the selected canonical template cannot be fetched, stop and report the failure. Do not invent a replacement template or create an Issue with an empty body.
