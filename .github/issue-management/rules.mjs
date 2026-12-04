/** Pure Issue/PR validation, reference parsing, lifecycle decisions, and Project dates. */

import config from './config.mjs'

const ISSUE_TYPES = ['Task', 'Bug', 'Feature']
const ISSUE_TYPE_SET = new Set(ISSUE_TYPES)
const PRIORITIES = ['p0', 'p1', 'p2', 'p3']
const ISSUE_STATUS_NAMES = new Set([
  'Backlog',
  'Todo',
  'In progress',
  'In review',
  'Done',
  'Not planned',
  'Duplicate',
])
const PR_KINDS = new Set([
  'kind/feature',
  'kind/bug-fix',
  'kind/doc',
  'kind/testing',
  'kind/cleanup',
  'kind/dependency',
])
// Retired label aliases stay reserved so they cannot be recreated.
const LEGACY_LABELS = new Set([
  'kind/bug',
  'kind/documentation',
  'feature',
  'bug-fix',
  'doc',
  'cleanup',
  'testing',
  'dependencies',
  'ci',
  'cli',
  'llm',
  'web-search',
])
const STATUS = {
  inbox: config.statuses.find((status) => status.toLowerCase().replaceAll(' ', '') === 'inbox'),
  inProgress: config.statuses.find((status) => status.toLowerCase().replaceAll(' ', '') === 'inprogress'),
  inReview: config.statuses.find((status) => status.toLowerCase().replaceAll(' ', '') === 'inreview'),
  done: config.statuses.find((status) => status.toLowerCase() === 'done'),
  noAction: config.statuses.find((status) => status.toLowerCase().replaceAll(' ', '') === 'noaction'),
}
const TERMINAL_STATUSES = new Set([STATUS.done, STATUS.noAction])
const ACTIVE_STATUS_ORDER = config.statuses.filter((status) => !TERMINAL_STATUSES.has(status))
const IMPLEMENTATION_PULL_REQUEST_ACTIONS = new Set([
  'opened',
  'edited',
  'reopened',
])

for (const [name, status] of Object.entries(STATUS)) {
  if (!status) throw new Error(`config.statuses 缺少 ${name} 状态`)
}
if (typeof config.lifecycleActor !== 'string' || !config.lifecycleActor) {
  throw new Error('config.lifecycleActor 未设置')
}
if (typeof config.priorityField !== 'string' || !config.priorityField) {
  throw new Error('config.priorityField 未设置')
}
if (typeof config.startDateField !== 'string' || !config.startDateField) {
  throw new Error('config.startDateField 未设置')
}
if (typeof config.projectTimeZone !== 'string' || !config.projectTimeZone) {
  throw new Error('config.projectTimeZone 未设置')
}
for (const status of config.statuses) {
  const issueStatus = config.issueStatusMap?.[status]
  if (!ISSUE_STATUS_NAMES.has(issueStatus)) {
    throw new Error(`Issue Status 映射缺失或非法：${status} -> ${issueStatus}`)
  }
}
Intl.DateTimeFormat('en-US', { timeZone: config.projectTimeZone })

/**
 * Decide whether the human-review policy applies to a PR.
 * @param {{isDraft: boolean, authorType: string, reviewRequestCount: number, reviewCount: number}} input PR state.
 * @returns {boolean} Whether the PR policy is mandatory.
 */
export function requiresPullRequestPolicy({
  isDraft,
  authorType,
  reviewRequestCount,
  reviewCount,
}) {
  const automated = authorType === 'Bot' || authorType === 'App'
  return !isDraft && !automated && (reviewRequestCount > 0 || reviewCount > 0)
}

/**
 * Translate a repository event into one resolving-Issue lifecycle command.
 * @param {string} eventName GitHub event name.
 * @param {{action?: string, changes?: {body?: object}, review?: {state?: string}}} event GitHub event payload.
 * @returns {'implementation'|'review-requested'|'changes-requested'|null} Lifecycle command.
 */
export function resolvingIssueStatusCommand(eventName, event) {
  if (eventName === 'pull_request') {
    if (event.action === 'edited' && !event.changes?.body) return null
    if (event.action === 'review_requested') return 'review-requested'
    return IMPLEMENTATION_PULL_REQUEST_ACTIONS.has(event.action) ? 'implementation' : null
  }
  if (
    eventName === 'pull_request_review' &&
    event.action === 'submitted' &&
    event.review?.state?.toLowerCase() === 'changes_requested'
  ) {
    return 'changes-requested'
  }
  return null
}

/**
 * Plan one event-directed resolving-Issue status transition.
 * @param {string|null} currentStatus Current Project status.
 * @param {'implementation'|'review-requested'|'changes-requested'} command Lifecycle command.
 * @param {string|null} currentStatusActor Actor that last set the current Project status.
 * @returns {string|null} Status to write, or null when no permitted transition exists.
 */
export function nextResolvingIssueStatus(currentStatus, command, currentStatusActor = null) {
  let target
  if (command === 'review-requested') target = STATUS.inReview
  else if (command === 'implementation' || command === 'changes-requested') target = STATUS.inProgress
  else throw new Error(`未知 lifecycle command：${command}`)

  const currentIndex = ACTIVE_STATUS_ORDER.indexOf(currentStatus)
  const targetIndex = ACTIVE_STATUS_ORDER.indexOf(target)
  if (
    command === 'changes-requested' &&
    currentStatus === STATUS.inReview &&
    currentStatusActor === config.lifecycleActor
  ) {
    return target
  }
  return currentIndex >= 0 && currentIndex < targetIndex ? target : null
}

/**
 * Translate a Project Status into the Issue open/closed state it owns.
 * @param {string|null} status Current Project Status.
 * @returns {{state: 'open'|'closed', stateReason: 'completed'|'not_planned'|null, issueStatus: string}|null} Desired Issue state.
 */
export function issueStateForProjectStatus(status) {
  const issueStatus = config.issueStatusMap?.[status]
  if (!issueStatus) return null
  if (status === STATUS.done) {
    return { state: 'closed', stateReason: 'completed', issueStatus }
  }
  if (status === STATUS.noAction) {
    return { state: 'closed', stateReason: 'not_planned', issueStatus }
  }
  if (config.statuses.includes(status)) return { state: 'open', stateReason: null, issueStatus }
  return null
}
/**
 * Convert a GitHub timestamp to a Project date in one configured time zone.
 * @param {string} timestamp ISO timestamp.
 * @param {string} timeZone IANA time-zone name.
 * @returns {string} Calendar date in YYYY-MM-DD form.
 */
export function projectDate(timestamp, timeZone = config.projectTimeZone) {
  const instant = new Date(timestamp)
  if (Number.isNaN(instant.getTime())) throw new Error(`无效的 PR 创建时间：${timestamp}`)
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
      .formatToParts(instant)
      .filter((part) => part.type !== 'literal')
      .map((part) => [part.type, part.value]),
  )
  return `${parts.year}-${parts.month}-${parts.day}`
}

function stripIgnoredMarkdown(body) {
  const lines = body.replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/)
  const kept = []
  let fence = null
  for (const line of lines) {
    const marker = line.match(/^\s*([\u0060~]{3,})/)
    if (marker) {
      if (fence === null) fence = marker[1][0]
      else if (marker[1][0] === fence) fence = null
      continue
    }
    if (fence === null) kept.push(line)
  }
  return kept.join('\n').replace(/\u0060[^\u0060]*\u0060/g, ' ')
}

/**
 * Parse same-repository resolving and informational references.
 * @param {{body: string, repository: string}} input PR body and repository.
 * @returns {{all: number[], resolving: number[], related: number[]}} References.
 */
export function parseReferences({ body, repository }) {
  const source = stripIgnoredMarkdown(body)
  const expected = repository.toLowerCase()
  const all = new Set()
  const resolving = new Set()
  const reference =
    /(?:([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)#|#)(\d+)|https:\/\/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\/issues\/(\d+)/gi
  const closing =
    /\b(?:close(?:s|d)?|fix(?:es|ed)?|resolve(?:s|d)?)\s*:?\s+(?:(?:([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)#|#)(\d+)|https:\/\/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\/issues\/(\d+))/gi

  for (const match of source.matchAll(reference)) {
    const explicit = (match[1] ?? match[3] ?? '').toLowerCase()
    const number = Number(match[2] ?? match[4])
    if (!explicit || explicit === expected) all.add(number)
  }
  for (const match of source.matchAll(closing)) {
    const explicit = (match[1] ?? match[3] ?? '').toLowerCase()
    const number = Number(match[2] ?? match[4])
    if (!explicit || explicit === expected) {
      all.add(number)
      resolving.add(number)
    }
  }
  return {
    all: [...all].sort((left, right) => left - right),
    resolving: [...resolving].sort((left, right) => left - right),
    related: [...all].filter((number) => !resolving.has(number)).sort((a, b) => a - b),
  }
}

/**
 * Retain only references that resolve to Issues rather than pull requests.
 * @param {{all: number[], resolving: number[], related: number[]}} references Parsed references.
 * @param {Map<number, unknown>} issues Resolved same-repository Issues.
 * @returns {{all: number[], resolving: number[], related: number[]}} Issue-only references.
 */
export function retainIssueReferences(references, issues) {
  return {
    all: references.all.filter((number) => issues.has(number)),
    resolving: references.resolving.filter((number) => issues.has(number)),
    related: references.related.filter((number) => issues.has(number)),
  }
}

/**
 * Validate one Issue with its Project status.
 * @param {{labels: string[], type: string|null, priority: string|null, status: string|null, state: string, stateReason: string|null}} issue Issue snapshot.
 * @returns {string[]} Validation errors.
 */
export function validateIssue(issue) {
  const errors = []
  const status = issue.status
  const invalidLabels = issue.labels.filter(isInvalidIssueLabel)

  if (invalidLabels.length > 0) {
    errors.push(`Issue 不得使用 PR kind 或旧版标签：${invalidLabels.join(', ')}`)
  }
  if (!ISSUE_TYPE_SET.has(issue.type ?? '')) {
    errors.push(`Type 必须为 ${ISSUE_TYPES.join('、')} 之一`)
  }
  if (!status || !config.statuses.includes(status)) errors.push('Issue 必须在 Project 中且具有合法 Status')
  if (issue.priority !== null && !PRIORITIES.includes(issue.priority.toLowerCase())) {
    errors.push('Priority 必须为空或为 P0–P3')
  }
  if (status === STATUS.done && (issue.state !== 'closed' || issue.stateReason !== 'completed')) {
    errors.push('Done 必须对应 Completed 关闭原因')
  }
  if (
    status === STATUS.noAction &&
    (issue.state !== 'closed' || issue.stateReason !== 'not_planned')
  ) {
    errors.push('No action 必须对应 Not planned 关闭原因')
  }
  if (!TERMINAL_STATUSES.has(status ?? '') && issue.state !== 'open') {
    errors.push(`${status} 必须对应开放 Issue`)
  }
  return errors
}

/**
 * Identify PR kinds and retired aliases that cannot label an Issue.
 * @param {string} label Label name.
 * @returns {boolean} Whether the label is invalid for Issues.
 */
export function isInvalidIssueLabel(label) {
  return label.startsWith('kind/') || LEGACY_LABELS.has(label)
}

const PR_TEMPLATE_HEADINGS = ['Motivation', 'Changes', 'Testing', 'AI Usage']
const PR_AI_PLACEHOLDERS = ['待填级别', '待填说明', '?%']

function pullRequestSections(body) {
  const sections = new Map()
  const headings = []
  let current = null
  let fence = null
  let inComment = false
  for (const line of body.split(/\r?\n/)) {
    if (inComment) {
      if (current) sections.get(current).push(line)
      if (line.includes('-->')) inComment = false
      continue
    }
    if (!fence && /^\s*<!--/.test(line) && !line.includes('-->')) {
      inComment = true
      if (current) sections.get(current).push(line)
      continue
    }
    const fenceMarker = line.match(/^\s*(`{3,}|~{3,})/)
    if (fenceMarker) {
      if (fence === null) fence = fenceMarker[1][0]
      else if (fenceMarker[1][0] === fence) fence = null
      if (current) sections.get(current).push(line)
      continue
    }
    if (!fence) {
      const heading = line.match(/^## (.+?)\s*$/)
      if (heading) {
        current = heading[1]
        headings.push(current)
        sections.set(current, [])
        continue
      }
    }
    if (current) sections.get(current).push(line)
  }
  return { headings, sections }
}

/**
 * Validate that a non-draft PR body follows the organization PR template.
 * @param {{isDraft: boolean, body: string}} pull Pull-request snapshot.
 * @returns {string[]} Validation errors.
 */
export function validatePullRequestTemplate({ isDraft, body = '' }) {
  if (isDraft) return []
  const errors = []
  const { headings, sections } = pullRequestSections(body)
  const expected = PR_TEMPLATE_HEADINGS.map((heading) => `## ${heading}`)
  const actual = headings.map((heading) => `## ${heading}`)
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    errors.push(`PR 正文必须依次包含且仅包含以下二级标题：${expected.join('、')}`)
  }

  for (const heading of PR_TEMPLATE_HEADINGS) {
    const raw = sections.get(heading)?.join('\n') ?? ''
    const content = raw.replace(/<!--[\s\S]*?-->/g, '').replace(/\s+/g, ' ').trim()
    if (!content) errors.push(`PR 的 ${heading} 章节不能为空`)
  }

  const testing = sections.get('Testing')?.join('\n') ?? ''
  if (
    testing &&
    !/<details>\s*<summary>Proof<\/summary>[\s\S]*?<\/details>/i.test(testing)
  ) {
    errors.push('PR 的 Testing 章节必须包含 <details><summary>Proof</summary> 证据块')
  }

  const aiUsage = sections.get('AI Usage')?.join('\n') ?? ''
  const startCount = (aiUsage.match(/<!-- ai-declaration:start -->/g) ?? []).length
  const endCount = (aiUsage.match(/<!-- ai-declaration:end -->/g) ?? []).length
  const startIndex = aiUsage.indexOf('<!-- ai-declaration:start -->')
  const endIndex = aiUsage.indexOf('<!-- ai-declaration:end -->')
  if (startCount !== 1 || endCount !== 1 || startIndex < 0 || endIndex < startIndex) {
    errors.push('PR 的 AI Usage 必须包含一对有序的 ai-declaration 标记')
  }
  for (const placeholder of PR_AI_PLACEHOLDERS) {
    if (body.includes(placeholder)) errors.push(`PR 正文仍包含占位符：${placeholder}`)
  }
  return errors
}
/**
 * Validate PR metadata and its referenced Issues.
 * @param {{authorType: string, labels: string[], references: ReturnType<typeof parseReferences>, issues: Map<number, {priority: string|null}>}} input PR snapshot.
 * @returns {string[]} Validation errors.
 */
export function validatePullRequest(input) {
  if (!requiresPullRequestPolicy(input)) return []
  const errors = []
  const kinds = input.labels.filter((label) => PR_KINDS.has(label))
  const unknownKinds = input.labels.filter(
    (label) => label.startsWith('kind/') && !PR_KINDS.has(label) && !LEGACY_LABELS.has(label),
  )
  const legacyLabels = input.labels.filter((label) => LEGACY_LABELS.has(label))
  const sourceLabels = input.labels.filter((label) => label.startsWith('source/'))
  const priorities = input.labels.filter((label) => PRIORITIES.includes(label))
  const areas = input.labels.filter((label) => label.startsWith('area/'))

  if (input.references.all.length === 0) {
    errors.push('PR 正文必须引用至少一个同仓库 Issue；PR 编号（包括堆叠依赖 PR）不算 Issue 引用')
  }
  if (kinds.length !== 1) {
    errors.push(`PR 必须恰好有一个允许的 kind/*，当前为 ${kinds.length}`)
  }
  if (unknownKinds.length > 0) {
    errors.push(`PR 含不支持的 kind/*：${unknownKinds.join(', ')}`)
  }
  if (legacyLabels.length > 0) errors.push(`PR 含旧版标签：${legacyLabels.join(', ')}`)
  if (sourceLabels.length > 0) errors.push(`source/* 仅用于 Issue：${sourceLabels.join(', ')}`)
  if (priorities.length > 1) errors.push(`PR 最多有一个 p0–p3，当前为 ${priorities.length}`)
  if (areas.length === 0) errors.push('PR 必须至少有一个 area/*')
  for (const number of input.references.all) {
    if (!input.issues.has(number)) errors.push(`#${number} 不是同仓库 Issue`)
  }

  const resolving = input.references.resolving
    .map((number) => [number, input.issues.get(number)])
    .filter((entry) => entry[1])
  if (resolving.length === 0) return errors

  const issuePriorities = resolving
    .map(([, issue]) => issue.priority?.toLowerCase())
    .filter((priority) => PRIORITIES.includes(priority))
  if (priorities.length === 0 && issuePriorities.length > 0) {
    const highest = issuePriorities.sort(
      (left, right) => PRIORITIES.indexOf(left) - PRIORITIES.indexOf(right),
    )[0]
    errors.push(`PR Priority 应为 ${highest}`)
  } else if (priorities.length === 1 && issuePriorities.length !== resolving.length) {
    errors.push('有 Priority 的解决型 PR 要求每个被解决 Issue 都设置 Priority')
  } else if (priorities.length === 1) {
    const highest = issuePriorities.sort(
      (left, right) => PRIORITIES.indexOf(left) - PRIORITIES.indexOf(right),
    )[0]
    if (priorities[0] !== highest) errors.push(`PR Priority 应为 ${highest}`)
  }
  return errors
}
