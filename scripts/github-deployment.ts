import { readFileSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'

export const CLOUDFLARE_APP_SLUG = 'cloudflare-workers-and-pages'
export const WORKERS_BUILDS_CHECK_NAME = 'Workers Builds: liry24-com'
export const DEPLOYMENT_TASK = 'deploy'
export const DEPLOY_BRANCHES = ['main', 'dev'] as const

export interface RepositorySlug {
    owner: string
    repo: string
}

export interface DeploymentTarget {
    environment: string
    url: string
    production: boolean
}

export const PRODUCTION_TARGET: DeploymentTarget = {
    environment: 'production',
    url: 'https://liry24.com',
    production: true,
}

export const DEV_TARGET: DeploymentTarget = {
    environment: 'dev',
    url: 'https://dev-liry24-com.liry.workers.dev',
    production: false,
}

export interface WorkersBuildCheckRun {
    id: number
    name: string
    appSlug: string | null
    headSha: string
    headBranch: string | null
    status: string
    conclusion: string | null
    detailsUrl: string | null
    externalId: string | null
}

export type DeploymentState = 'queued' | 'in_progress' | 'success' | 'failure' | 'error'

export type WorkersBuildKind = { kind: 'production' } | { kind: 'preview'; alias: string }

export interface DeploymentRequest {
    ref: string
    task: string
    environment: string
    auto_merge: false
    required_contexts: Array<string>
    production_environment: boolean
    transient_environment: false
    description: string
    payload: { cloudflare_build_id: string | null }
}

export interface DeploymentStatusRequest {
    state: DeploymentState | 'inactive'
    description: string
    log_url?: string
    environment_url?: string
    auto_inactive?: boolean
}

export interface SyncDeploymentResult {
    action: 'skipped' | 'created' | 'updated' | 'unchanged'
    dryRun: boolean
    reason?: string
    environment?: string
    deploymentId?: number
    state?: DeploymentState
    retiredDeploymentIds?: Array<number>
}

interface ExistingDeployment {
    id: number
    environment: string | null
    buildId: string | null
}

const FINAL_STATUS_STATES: ReadonlySet<string> = new Set([
    'success',
    'failure',
    'error',
    'inactive',
])

function branchTarget(branch: string): DeploymentTarget | null {
    switch (branch) {
        case 'main':
            return PRODUCTION_TARGET
        case 'dev':
            return DEV_TARGET
        default:
            return null
    }
}

function previewAliasTarget(alias: string): DeploymentTarget | null {
    return alias === 'dev' ? DEV_TARGET : null
}

function optionalString(value: unknown): string | null {
    return typeof value === 'string' ? value : null
}

function readAppSlug(app: unknown): string | null {
    if (typeof app !== 'object' || app === null || !('slug' in app)) return null
    return optionalString(app.slug)
}

function readHeadBranch(checkSuite: unknown): string | null {
    if (typeof checkSuite !== 'object' || checkSuite === null || !('head_branch' in checkSuite))
        return null
    return optionalString(checkSuite.head_branch)
}

export function parseCheckRun(value: unknown): WorkersBuildCheckRun | null {
    if (typeof value !== 'object' || value === null) return null
    if (!('id' in value) || typeof value.id !== 'number') return null
    if (!('name' in value) || typeof value.name !== 'string') return null
    if (!('head_sha' in value) || typeof value.head_sha !== 'string') return null
    if (!('status' in value) || typeof value.status !== 'string') return null

    return {
        id: value.id,
        name: value.name,
        appSlug: readAppSlug('app' in value ? value.app : null),
        headSha: value.head_sha,
        headBranch: readHeadBranch('check_suite' in value ? value.check_suite : null),
        status: value.status,
        conclusion: optionalString('conclusion' in value ? value.conclusion : null),
        detailsUrl: optionalString('details_url' in value ? value.details_url : null),
        externalId: optionalString('external_id' in value ? value.external_id : null),
    }
}

export function isWorkersBuildCheckRun(checkRun: WorkersBuildCheckRun): boolean {
    return checkRun.appSlug === CLOUDFLARE_APP_SLUG && checkRun.name === WORKERS_BUILDS_CHECK_NAME
}

/**
 * Workers Builds links each check run to its build in the Cloudflare dashboard:
 * `/workers/services/view/<worker>/<env>/builds/<uuid>` for production builds and
 * `/workers/services/view/<worker>/<env>/previews/<alias>/builds/<uuid>` for Previews.
 */
export function classifyWorkersBuildUrl(detailsUrl: string | null): WorkersBuildKind | null {
    if (!detailsUrl) return null
    let pathname: string
    try {
        pathname = new URL(detailsUrl).pathname
    } catch {
        return null
    }

    const match =
        /\/workers\/services\/view\/[^/]+\/[^/]+\/(?:previews\/([^/]+)\/)?builds\/[^/]+\/?$/.exec(
            pathname,
        )
    if (!match) return null
    const alias = match[1]
    return alias ? { kind: 'preview', alias: decodeURIComponent(alias) } : { kind: 'production' }
}

/**
 * Workers Builds opens every build with an in-progress check run that always links to
 * `/builds/<uuid>`, even for Previews, and reports the result in a second, completed check run
 * that links to the real target. So a completed run's link decides the environment (one commit can
 * be pushed to both `dev` and `main`, and the check suite then names only one branch), and a
 * running build falls back to its branch.
 */
export function resolveDeploymentTarget(options: {
    detailsUrl: string | null
    branch: string | null
    completed: boolean
}): DeploymentTarget | null {
    if (options.completed) {
        const build = classifyWorkersBuildUrl(options.detailsUrl)
        if (build?.kind === 'production') return PRODUCTION_TARGET
        if (build?.kind === 'preview') return previewAliasTarget(build.alias)
    }
    return options.branch ? branchTarget(options.branch) : null
}

export function mapCheckRunToState(
    checkRun: Pick<WorkersBuildCheckRun, 'status' | 'conclusion'>,
): DeploymentState {
    if (checkRun.status === 'queued') return 'queued'
    if (checkRun.status !== 'completed') return 'in_progress'
    switch (checkRun.conclusion) {
        case 'success':
            return 'success'
        case 'failure':
        case 'timed_out':
        case 'action_required':
        case 'startup_failure':
            return 'failure'
        default:
            return 'error'
    }
}

function describeState(state: DeploymentState, conclusion: string | null): string {
    switch (state) {
        case 'queued':
            return 'Cloudflare Workers Builds is queued'
        case 'in_progress':
            return 'Cloudflare Workers Builds is running'
        case 'success':
            return 'Deployed by Cloudflare Workers Builds'
        case 'failure':
            return 'Cloudflare Workers Builds failed'
        case 'error':
            return `Cloudflare Workers Builds ended: ${conclusion ?? 'unknown'}`
    }
}

export function buildDeploymentRequest(
    target: DeploymentTarget,
    checkRun: WorkersBuildCheckRun,
): DeploymentRequest {
    return {
        ref: checkRun.headSha,
        task: DEPLOYMENT_TASK,
        environment: target.environment,
        auto_merge: false,
        required_contexts: [],
        production_environment: target.production,
        transient_environment: false,
        description: 'Cloudflare Workers Builds',
        payload: { cloudflare_build_id: checkRun.externalId },
    }
}

export function buildDeploymentStatusRequest(
    target: DeploymentTarget,
    checkRun: WorkersBuildCheckRun,
    state: DeploymentState,
): DeploymentStatusRequest {
    const request: DeploymentStatusRequest = {
        state,
        description: describeState(state, checkRun.conclusion),
    }
    if (checkRun.detailsUrl) request.log_url = checkRun.detailsUrl
    if (state === 'success') {
        request.environment_url = target.url
        request.auto_inactive = true
    }
    return request
}

function parseExistingDeployment(value: unknown): ExistingDeployment | null {
    if (typeof value !== 'object' || value === null) return null
    if (!('id' in value) || typeof value.id !== 'number') return null
    const payload = 'payload' in value ? value.payload : null
    const buildId =
        typeof payload === 'object' && payload !== null && 'cloudflare_build_id' in payload
            ? optionalString(payload.cloudflare_build_id)
            : null
    const environment = optionalString('environment' in value ? value.environment : null)
    return { id: value.id, environment, buildId }
}

function parseDeploymentList(value: unknown): Array<ExistingDeployment> {
    if (!Array.isArray(value))
        throw new Error('Expected array response from GitHub deployments API')
    const items: ReadonlyArray<unknown> = value
    const deployments: Array<ExistingDeployment> = []
    for (const item of items) {
        const deployment = parseExistingDeployment(item)
        if (deployment) deployments.push(deployment)
    }
    return deployments
}

function parseDeploymentId(value: unknown): number {
    const deployment = parseExistingDeployment(value)
    if (!deployment) throw new Error('Unexpected response when creating a GitHub deployment')
    return deployment.id
}

function parseLatestStatusState(value: unknown): string | null {
    if (!Array.isArray(value)) throw new Error('Expected array response from GitHub statuses API')
    const items: ReadonlyArray<unknown> = value
    const latest = items[0]
    if (typeof latest !== 'object' || latest === null || !('state' in latest)) return null
    return optionalString(latest.state)
}

function parseCheckRunList(value: unknown): Array<WorkersBuildCheckRun> {
    const list =
        typeof value === 'object' && value !== null && 'check_runs' in value
            ? value.check_runs
            : null
    if (!Array.isArray(list)) throw new Error('Expected check_runs in GitHub check runs response')
    const items: ReadonlyArray<unknown> = list
    const checkRuns: Array<WorkersBuildCheckRun> = []
    for (const item of items) {
        const checkRun = parseCheckRun(item)
        if (checkRun) checkRuns.push(checkRun)
    }
    return checkRuns
}

function ignoreResponse(): void {}

async function githubRequest<T>(
    fetchFn: typeof fetch,
    token: string | undefined,
    apiPath: string,
    parse: (value: unknown) => T,
    init: RequestInit = {},
): Promise<T> {
    const headers = new Headers({
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'liry24-github-deployment',
    })
    if (token) headers.set('Authorization', `Bearer ${token}`)
    if (init.body) headers.set('Content-Type', 'application/json')

    const response = await fetchFn(`https://api.github.com${apiPath}`, { ...init, headers })
    const bodyText = await response.text()
    if (!response.ok) {
        throw new Error(
            `GitHub ${init.method ?? 'GET'} ${apiPath} -> ${response.status} ${response.statusText}: ${bodyText}`,
        )
    }
    const parsed: unknown = bodyText ? JSON.parse(bodyText) : undefined
    return parse(parsed)
}

function repoPath(repo: RepositorySlug): string {
    return `/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}`
}

/**
 * Mirrors one Workers Builds check run into GitHub Deployments. A build maps to one deployment
 * (matched by the Cloudflare build ID), so the in-progress and completed check runs of a build
 * share a deployment, a late in-progress event never reopens a finished deployment, and running
 * the sync again does not add duplicate statuses.
 */
export async function syncDeployment(options: {
    repo: RepositorySlug
    checkRun: WorkersBuildCheckRun
    branch?: string | null
    token?: string
    dryRun?: boolean
    fetchFn?: typeof fetch
}): Promise<SyncDeploymentResult> {
    const { repo, checkRun, token } = options
    const dryRun = options.dryRun ?? false
    const fetchFn = options.fetchFn ?? fetch

    if (!isWorkersBuildCheckRun(checkRun))
        return { action: 'skipped', dryRun, reason: `not a ${WORKERS_BUILDS_CHECK_NAME} check run` }

    const completed = checkRun.status === 'completed'
    const branch = options.branch === undefined ? checkRun.headBranch : options.branch
    const target = resolveDeploymentTarget({ detailsUrl: checkRun.detailsUrl, branch, completed })
    if (!target) {
        return {
            action: 'skipped',
            dryRun,
            reason: `no deployment environment for branch ${branch ?? '(none)'}`,
        }
    }

    const state = mapCheckRunToState(checkRun)
    const base = repoPath(repo)
    const readLatestState = (deploymentId: number): Promise<string | null> =>
        githubRequest(
            fetchFn,
            token,
            `${base}/deployments/${deploymentId}/statuses?per_page=1`,
            parseLatestStatusState,
        )
    const query = new URLSearchParams({
        sha: checkRun.headSha,
        task: DEPLOYMENT_TASK,
        per_page: '100',
    })
    const existing = await githubRequest(
        fetchFn,
        token,
        `${base}/deployments?${query.toString()}`,
        parseDeploymentList,
    )
    const sameBuild = existing.filter((deployment) =>
        checkRun.externalId
            ? deployment.buildId === checkRun.externalId
            : deployment.environment === target.environment,
    )
    const match = sameBuild.find((deployment) => deployment.environment === target.environment)

    // While a build runs, it is recorded under its branch's environment; if the completed check
    // run shows Cloudflare built it for the other environment, retire that record.
    const retiredDeploymentIds: Array<number> = []
    if (completed && checkRun.externalId) {
        for (const deployment of sameBuild) {
            if (deployment.environment === target.environment) continue
            if ((await readLatestState(deployment.id)) === 'inactive') continue
            retiredDeploymentIds.push(deployment.id)
            if (dryRun) continue
            await githubRequest(
                fetchFn,
                token,
                `${base}/deployments/${deployment.id}/statuses`,
                ignoreResponse,
                {
                    method: 'POST',
                    body: JSON.stringify({
                        state: 'inactive',
                        description: `Cloudflare built this for ${target.environment}`,
                    } satisfies DeploymentStatusRequest),
                },
            )
        }
    }

    if (match) {
        const latestState = await readLatestState(match.id)
        const reopensFinishedDeployment =
            latestState !== null && FINAL_STATUS_STATES.has(latestState) && !completed
        if (latestState === state || reopensFinishedDeployment) {
            return {
                action: 'unchanged',
                dryRun,
                environment: target.environment,
                deploymentId: match.id,
                state,
                retiredDeploymentIds,
            }
        }
    }

    if (dryRun) {
        return {
            action: match ? 'updated' : 'created',
            dryRun,
            environment: target.environment,
            deploymentId: match?.id,
            state,
            retiredDeploymentIds,
        }
    }

    const deploymentId =
        match?.id ??
        (await githubRequest(fetchFn, token, `${base}/deployments`, parseDeploymentId, {
            method: 'POST',
            body: JSON.stringify(buildDeploymentRequest(target, checkRun)),
        }))

    await githubRequest(
        fetchFn,
        token,
        `${base}/deployments/${deploymentId}/statuses`,
        ignoreResponse,
        {
            method: 'POST',
            body: JSON.stringify(buildDeploymentStatusRequest(target, checkRun, state)),
        },
    )

    return {
        action: match ? 'updated' : 'created',
        dryRun,
        environment: target.environment,
        deploymentId,
        state,
        retiredDeploymentIds,
    }
}

/**
 * Finds the Workers Builds check run for a commit when the sync runs by hand. One commit can have a
 * production build and a `dev` Preview build, so the newest completed run built for the branch's
 * environment wins. The REST API omits the branch of a running build, so a running build is used
 * only when no completed build matches.
 */
export async function findWorkersBuildCheckRun(options: {
    repo: RepositorySlug
    sha: string
    branch: string
    token?: string
    fetchFn?: typeof fetch
}): Promise<WorkersBuildCheckRun | null> {
    const target = branchTarget(options.branch)
    if (!target) return null

    const query = new URLSearchParams({
        check_name: WORKERS_BUILDS_CHECK_NAME,
        filter: 'all',
        per_page: '100',
    })
    const checkRuns = await githubRequest(
        options.fetchFn ?? fetch,
        options.token,
        `${repoPath(options.repo)}/commits/${encodeURIComponent(options.sha)}/check-runs?${query.toString()}`,
        parseCheckRunList,
    )

    const buildRuns = checkRuns.filter(isWorkersBuildCheckRun)
    const completedRuns = buildRuns.filter((run) => run.status === 'completed')
    // The in-progress check run that opens each build is never completed; once the build has a
    // completed run, only that one shows which environment it was built for.
    const completedBuildIds = new Set(completedRuns.map((run) => run.externalId))
    const runningRuns = buildRuns.filter(
        (run) => run.status !== 'completed' && !completedBuildIds.has(run.externalId),
    )
    const newestFor = (
        runs: ReadonlyArray<WorkersBuildCheckRun>,
        completed: boolean,
    ): WorkersBuildCheckRun | undefined =>
        runs
            .filter(
                (run) =>
                    resolveDeploymentTarget({
                        detailsUrl: run.detailsUrl,
                        branch: options.branch,
                        completed,
                    }) === target,
            )
            .toSorted((left, right) => right.id - left.id)[0]

    return newestFor(completedRuns, true) ?? newestFor(runningRuns, false) ?? null
}

function readArg(argv: ReadonlyArray<string>, name: string): string | undefined {
    const index = argv.indexOf(name)
    if (index === -1) return undefined
    const value = argv[index + 1]
    return value && !value.startsWith('--') ? value : undefined
}

function readRepository(): RepositorySlug {
    const value = process.env.GITHUB_REPOSITORY?.trim() ?? ''
    const [owner, repo, extra] = value.split('/')
    if (!owner || !repo || extra !== undefined)
        throw new Error(`GITHUB_REPOSITORY must be "owner/repo" (got "${value}")`)
    return { owner, repo }
}

function readEventCheckRun(): WorkersBuildCheckRun | null {
    const eventPath = process.env.GITHUB_EVENT_PATH
    if (!eventPath) throw new Error('GITHUB_EVENT_PATH is required for check_run events')
    const event: unknown = JSON.parse(readFileSync(eventPath, 'utf8'))
    if (typeof event !== 'object' || event === null || !('check_run' in event)) return null
    return parseCheckRun(event.check_run)
}

export async function runCli(argv: ReadonlyArray<string>): Promise<number> {
    const dryRun =
        argv.includes('--dry-run') || process.env.DRY_RUN === '1' || process.env.DRY_RUN === 'true'
    const token = process.env.GITHUB_TOKEN?.trim() || undefined
    if (!dryRun && !token) {
        process.stderr.write('GITHUB_TOKEN is required unless DRY_RUN is enabled.\n')
        return 1
    }

    const repo = readRepository()
    const sha = readArg(argv, '--sha') ?? (process.env.DEPLOYMENT_SHA?.trim() || undefined)
    let checkRun: WorkersBuildCheckRun | null
    let branch: string | undefined

    if (sha) {
        branch = readArg(argv, '--branch') ?? process.env.DEPLOYMENT_BRANCH?.trim()
        if (!branch || !branchTarget(branch)) {
            process.stderr.write(`--branch must be one of: ${DEPLOY_BRANCHES.join(', ')}\n`)
            return 1
        }
        checkRun = await findWorkersBuildCheckRun({ repo, sha, branch, token })
        if (!checkRun) {
            process.stderr.write(
                `No ${WORKERS_BUILDS_CHECK_NAME} check run for ${branch} on ${sha}.\n`,
            )
            return 1
        }
    } else if (process.env.GITHUB_EVENT_NAME === 'check_run') {
        checkRun = readEventCheckRun()
        if (!checkRun) {
            process.stderr.write('The check_run event payload could not be parsed.\n')
            return 1
        }
    } else {
        process.stderr.write('Pass --sha and --branch, or run from a check_run event.\n')
        return 1
    }

    const result = await syncDeployment({ repo, checkRun, branch, token, dryRun })
    const details = [
        `action=${result.action}`,
        result.environment ? `environment=${result.environment}` : null,
        result.state ? `state=${result.state}` : null,
        result.deploymentId ? `deployment=${result.deploymentId}` : null,
        `sha=${checkRun.headSha.slice(0, 7)}`,
        result.retiredDeploymentIds?.length
            ? `retired=${result.retiredDeploymentIds.join(',')}`
            : null,
        result.reason ? `reason="${result.reason}"` : null,
        result.dryRun ? '(dry-run)' : null,
    ].filter((part) => part !== null)
    process.stdout.write(`GitHub deployment: ${details.join(' ')}\n`)
    return 0
}

const entryArg = process.argv[1]
const isMain =
    entryArg !== undefined && import.meta.url === pathToFileURL(path.resolve(entryArg)).href

if (isMain) {
    const exitCode = await runCli(process.argv.slice(2))
    process.exitCode = exitCode
}
