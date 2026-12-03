/** Resolved policy configuration: [config.json](config.json) defaults with workflow input overrides. */

import process from 'node:process'

import defaults from './config.json' with { type: 'json' }

/**
 * Read one environment-provided override.
 * @param {string} name Environment variable name.
 * @returns {string|undefined} Trimmed value, or undefined when unset or blank.
 */
function setting(name) {
  const value = process.env[name]
  if (value === undefined) return undefined
  const trimmed = value.trim()
  return trimmed === '' ? undefined : trimmed
}

/**
 * Split an `owner/name` or bare `name` repository reference.
 * @param {string|undefined} value Repository reference.
 * @returns {{owner: string, name: string}|undefined} Parsed reference with the owner blank for a bare name.
 */
function parseRepository(value) {
  if (!value) return undefined
  const [first, second, ...rest] = value.split('/')
  if (!first || rest.length > 0) throw new Error(`无效的仓库引用：${value}`)
  return { owner: second ? first : '', name: second || first }
}

/**
 * Parse a positive integer override.
 * @param {string} name Environment variable name.
 * @param {string|undefined} value Environment value.
 * @returns {number|undefined} Positive integer, or undefined when unset.
 */
function parsePositiveInteger(name, value) {
  if (value === undefined) return undefined
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed <= 0) throw new Error(`${name} 必须是正整数：${value}`)
  return parsed
}

function parseStatuses(value) {
  if (value === undefined) return undefined
  const statuses = value
    .split(',')
    .map((status) => status.trim())
    .filter(Boolean)
  if (statuses.length === 0) throw new Error(`POLICY_STATUSES 至少需要一个状态：${value}`)
  return statuses
}

// The caller repository identifies the target by default; workflow inputs may override it.
const target = parseRepository(setting('POLICY_REPOSITORY') ?? setting('GITHUB_REPOSITORY'))

const config = {
  ...defaults,
  scope: setting('POLICY_SCOPE') ?? defaults.scope,
  organization: setting('POLICY_ORGANIZATION') ?? defaults.organization,
  repository: target?.name ?? defaults.repository,
  projectNumber:
    parsePositiveInteger('POLICY_PROJECT_NUMBER', setting('POLICY_PROJECT_NUMBER')) ??
    defaults.projectNumber,
  projectTitle: setting('POLICY_PROJECT_TITLE') ?? defaults.projectTitle,
  lifecycleActor: setting('POLICY_LIFECYCLE_ACTOR') ?? defaults.lifecycleActor,
  priorityField: setting('POLICY_PRIORITY_FIELD') ?? defaults.priorityField,
  startDateField: setting('POLICY_START_DATE_FIELD') ?? defaults.startDateField,
  projectTimeZone: setting('POLICY_PROJECT_TIME_ZONE') ?? defaults.projectTimeZone,
  statuses: parseStatuses(setting('POLICY_STATUSES')) ?? defaults.statuses,
}

if (!['organization', 'repository'].includes(config.scope)) {
  throw new Error(`POLICY_SCOPE 必须是 organization 或 repository：${config.scope}`)
}
if (target?.owner) config.repositoryOwner = target.owner

export default config
