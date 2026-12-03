/** Project-to-Issue state synchronization; Project Status is the source of truth. */

import process from 'node:process'

import config from './config.mjs'
import { graphql, repositoryOwner, updateIssueState } from './github.mjs'
import { issueStateForProjectStatus } from './rules.mjs'

const PROJECT_ITEMS_QUERY = `
  query($organization: String!, $project: Int!, $cursor: String) {
    organization(login: $organization) {
      projectV2(number: $project) {
        title
        items(first: 100, after: $cursor) {
          pageInfo { hasNextPage endCursor }
          nodes {
            fieldValueByName(name: "Status") {
              ... on ProjectV2ItemFieldSingleSelectValue { name }
            }
            content {
              __typename
              ... on Issue {
                number
                state
                stateReason
                status { name category }
                repository { nameWithOwner }
              }
            }
          }
        }
      }
    }
  }
`

const repositoryName = `${repositoryOwner}/${config.repository}`.toLowerCase()

/**
 * Synchronize every Issue in the configured Project to the state implied by its Status.
 * @param {{scope?: 'organization'|'repository'}} options Synchronization scope.
 * @returns {Promise<{scanned: number, updated: number}>} Synchronization counts.
 */
export async function runIssueStateSync({ scope = config.scope } = {}) {
  let cursor = null
  let scanned = 0
  let updated = 0

  do {
    const data = await graphql(PROJECT_ITEMS_QUERY, {
      organization: config.organization,
      project: config.projectNumber,
      cursor,
    })
    const project = data.organization?.projectV2
    if (!project || project.title !== config.projectTitle) {
      throw new Error('目标 Project 不存在或标题不匹配')
    }

    for (const item of project.items.nodes) {
      const content = item.content
      if (content?.__typename !== 'Issue') continue
      if (
        scope !== 'organization' &&
        content.repository?.nameWithOwner?.toLowerCase() !== repositoryName
      ) {
        continue
      }

      const desired = issueStateForProjectStatus(item.fieldValueByName?.name ?? null)
      if (!desired) continue
      scanned += 1

      const currentState = content.state?.toLowerCase()
      const currentReason = content.stateReason?.toLowerCase() ?? null
      const currentStatus = content.status?.name
      const stateMatches = currentState === desired.state
      const reasonMatches = desired.state === 'open' || currentReason === desired.stateReason
      const statusMatches = currentStatus === desired.issueStatus
      if (stateMatches && reasonMatches && statusMatches) continue

      await updateIssueState(content.number, desired, content.repository.nameWithOwner)
      updated += 1
    }

    cursor = project.items.pageInfo.hasNextPage ? project.items.pageInfo.endCursor : null
  } while (cursor)

  process.stdout.write(`Issue state sync (${scope})：检查 ${scanned} 个 Issue，更新 ${updated} 个。\n`)
  return { scanned, updated }
}
