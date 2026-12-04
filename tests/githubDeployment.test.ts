import { describe, expect, test } from 'vitest'

import {
    buildDeploymentStatusRequest,
    classifyWorkersBuildUrl,
    DEV_TARGET,
    findWorkersBuildCheckRun,
    mapCheckRunToState,
    parseCheckRun,
    PRODUCTION_TARGET,
    resolveDeploymentTarget,
    syncDeployment,
} from '../scripts/github-deployment.ts'
import type { WorkersBuildCheckRun } from '../scripts/github-deployment.ts'

const REPO = { owner: 'liry24', repo: 'liry24.com' }
const SHA = '0c0c47ed856c95a63ae16d366a761f6f6e657926'
const BUILD_ID = '521a282d-8d83-4894-bc7c-c83d6c0f2661'
const DASHBOARD = 'https://dash.cloudflare.com/account/workers/services/view/liry24-com/production'
const PRODUCTION_BUILD_URL = `${DASHBOARD}/builds/8685700d-61e1-44be-a90f-460b8810dd24`
const DEV_BUILD_URL = `${DASHBOARD}/previews/dev/builds/${BUILD_ID}`
const IN_PROGRESS_BUILD_URL = `${DASHBOARD}/builds/${BUILD_ID}`
const FEATURE_BUILD_URL = `${DASHBOARD}/previews/top-page-redesign/builds/11111111-2222-3333-4444-555555555555`

interface CheckRunPayload {
    id: number
    name: string
    app: { slug: string }
    head_sha: string
    check_suite: { head_branch: string | null }
    status: string
    conclusion: string | null
    details_url: string
    external_id: string
}

interface DeploymentPayload {
    id: number
    environment: string
    payload: { cloudflare_build_id: string }
}

interface RecordedCall {
    method: string
    path: string
    body?: unknown
}

interface GithubMock {
    fetchFn: typeof fetch
    calls: Array<RecordedCall>
}

function makeCheckRun(overrides: Partial<WorkersBuildCheckRun> = {}): WorkersBuildCheckRun {
    return {
        id: 1,
        name: 'Workers Builds: liry24-com',
        appSlug: 'cloudflare-workers-and-pages',
        headSha: SHA,
        headBranch: 'dev',
        status: 'completed',
        conclusion: 'success',
        detailsUrl: DEV_BUILD_URL,
        externalId: BUILD_ID,
        ...overrides,
    }
}

function makeCheckRunPayload(
    id: number,
    detailsUrl: string,
    overrides: Partial<CheckRunPayload> = {},
): CheckRunPayload {
    return {
        id,
        name: 'Workers Builds: liry24-com',
        app: { slug: 'cloudflare-workers-and-pages' },
        head_sha: SHA,
        check_suite: { head_branch: 'dev' },
        status: 'completed',
        conclusion: 'success',
        details_url: detailsUrl,
        external_id: `build-${id}`,
        ...overrides,
    }
}

/** Workers Builds opens each build with this in-progress run and never completes it. */
function makeOpeningCheckRunPayload(id: number, buildId: string): CheckRunPayload {
    return makeCheckRunPayload(id, `${DASHBOARD}/builds/${buildId}`, {
        status: 'in_progress',
        conclusion: null,
        external_id: buildId,
        check_suite: { head_branch: 'main' },
    })
}

function makeDeployment(id: number, environment: string, buildId: string): DeploymentPayload {
    return { id, environment, payload: { cloudflare_build_id: buildId } }
}

function createGithubMock(responses: {
    deployments?: Array<DeploymentPayload>
    latestStatuses?: ReadonlyMap<number, string>
    checkRuns?: Array<CheckRunPayload>
}): GithubMock {
    const calls: Array<RecordedCall> = []
    const fetchFn: typeof fetch = async (input, init) => {
        const url = new URL(String(input))
        const method = init?.method ?? 'GET'
        const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
        calls.push({ method, path: `${url.pathname}${url.search}`, body })

        if (method === 'GET' && url.pathname.endsWith('/deployments'))
            return Response.json(responses.deployments ?? [])
        if (method === 'GET' && url.pathname.endsWith('/statuses')) {
            const deploymentId = Number(/\/deployments\/(\d+)\/statuses$/.exec(url.pathname)?.[1])
            const state = responses.latestStatuses?.get(deploymentId)
            return Response.json(state ? [{ state }] : [])
        }
        if (method === 'GET' && url.pathname.endsWith('/check-runs'))
            return Response.json({ total_count: 0, check_runs: responses.checkRuns ?? [] })
        if (method === 'POST' && url.pathname.endsWith('/deployments'))
            return Response.json({ id: 901 }, { status: 201 })
        return Response.json({ id: 1 }, { status: 201 })
    }
    return { fetchFn, calls }
}

describe('classifyWorkersBuildUrl', () => {
    test('distinguishes production builds from Preview builds', () => {
        expect(classifyWorkersBuildUrl(PRODUCTION_BUILD_URL)).toEqual({ kind: 'production' })
        expect(classifyWorkersBuildUrl(DEV_BUILD_URL)).toEqual({ kind: 'preview', alias: 'dev' })
        expect(classifyWorkersBuildUrl(FEATURE_BUILD_URL)).toEqual({
            kind: 'preview',
            alias: 'top-page-redesign',
        })
    })

    test('returns null for missing or unrecognised links', () => {
        expect(classifyWorkersBuildUrl(null)).toBeNull()
        expect(classifyWorkersBuildUrl('not a url')).toBeNull()
        expect(classifyWorkersBuildUrl(`${DASHBOARD}/settings`)).toBeNull()
    })
})

describe('resolveDeploymentTarget', () => {
    const completed = true

    test('maps completed production and dev builds to their environments', () => {
        expect(
            resolveDeploymentTarget({
                detailsUrl: PRODUCTION_BUILD_URL,
                branch: 'main',
                completed,
            }),
        ).toBe(PRODUCTION_TARGET)
        expect(
            resolveDeploymentTarget({ detailsUrl: DEV_BUILD_URL, branch: 'dev', completed }),
        ).toBe(DEV_TARGET)
    })

    test('trusts a completed build link over the check suite branch', () => {
        expect(
            resolveDeploymentTarget({ detailsUrl: DEV_BUILD_URL, branch: 'main', completed }),
        ).toBe(DEV_TARGET)
        expect(
            resolveDeploymentTarget({ detailsUrl: PRODUCTION_BUILD_URL, branch: 'dev', completed }),
        ).toBe(PRODUCTION_TARGET)
    })

    test('uses the branch while a build runs, because its link is always /builds/<id>', () => {
        const running = { detailsUrl: IN_PROGRESS_BUILD_URL, completed: false }
        expect(resolveDeploymentTarget({ ...running, branch: 'dev' })).toBe(DEV_TARGET)
        expect(resolveDeploymentTarget({ ...running, branch: 'main' })).toBe(PRODUCTION_TARGET)
        expect(resolveDeploymentTarget({ ...running, branch: 'top-page-redesign' })).toBeNull()
    })

    test('skips feature branch Previews', () => {
        expect(
            resolveDeploymentTarget({ detailsUrl: FEATURE_BUILD_URL, branch: 'dev', completed }),
        ).toBeNull()
        expect(
            resolveDeploymentTarget({ detailsUrl: null, branch: 'top-page-redesign', completed }),
        ).toBeNull()
        expect(resolveDeploymentTarget({ detailsUrl: null, branch: null, completed })).toBeNull()
    })

    test('falls back to the branch when the build link is unrecognised', () => {
        expect(resolveDeploymentTarget({ detailsUrl: null, branch: 'main', completed })).toBe(
            PRODUCTION_TARGET,
        )
        expect(resolveDeploymentTarget({ detailsUrl: null, branch: 'dev', completed })).toBe(
            DEV_TARGET,
        )
    })
})

describe('mapCheckRunToState', () => {
    test.each([
        [{ status: 'queued', conclusion: null }, 'queued'],
        [{ status: 'in_progress', conclusion: null }, 'in_progress'],
        [{ status: 'completed', conclusion: 'success' }, 'success'],
        [{ status: 'completed', conclusion: 'failure' }, 'failure'],
        [{ status: 'completed', conclusion: 'timed_out' }, 'failure'],
        [{ status: 'completed', conclusion: 'cancelled' }, 'error'],
        [{ status: 'completed', conclusion: 'skipped' }, 'error'],
        [{ status: 'completed', conclusion: null }, 'error'],
    ] as const)('%o -> %s', (checkRun, state) => {
        expect(mapCheckRunToState(checkRun)).toBe(state)
    })
})

describe('parseCheckRun', () => {
    test('reads the fields from a check_run payload', () => {
        expect(
            parseCheckRun(
                makeCheckRunPayload(144_259_610_962, DEV_BUILD_URL, { external_id: BUILD_ID }),
            ),
        ).toEqual(makeCheckRun({ id: 144_259_610_962 }))
    })

    test('rejects payloads without the required fields', () => {
        expect(parseCheckRun(null)).toBeNull()
        expect(parseCheckRun({ id: 1, name: 'x', status: 'completed' })).toBeNull()
    })
})

describe('buildDeploymentStatusRequest', () => {
    test('adds the environment URL only to successful deployments', () => {
        expect(buildDeploymentStatusRequest(DEV_TARGET, makeCheckRun(), 'success')).toEqual({
            state: 'success',
            description: 'Deployed by Cloudflare Workers Builds',
            log_url: DEV_BUILD_URL,
            environment_url: 'https://dev-liry24-com.liry.workers.dev',
            auto_inactive: true,
        })
        expect(
            buildDeploymentStatusRequest(
                DEV_TARGET,
                makeCheckRun({ status: 'in_progress', conclusion: null }),
                'in_progress',
            ),
        ).toEqual({
            state: 'in_progress',
            description: 'Cloudflare Workers Builds is running',
            log_url: DEV_BUILD_URL,
        })
    })
})

describe('syncDeployment', () => {
    test('creates a deployment and a status for a new build', async () => {
        const { fetchFn, calls } = createGithubMock({})
        const result = await syncDeployment({
            repo: REPO,
            checkRun: makeCheckRun({ detailsUrl: PRODUCTION_BUILD_URL, headBranch: 'main' }),
            token: 'test-token',
            fetchFn,
        })

        expect(result).toEqual({
            action: 'created',
            dryRun: false,
            environment: 'production',
            deploymentId: 901,
            state: 'success',
            retiredDeploymentIds: [],
        })
        expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
            `GET /repos/liry24/liry24.com/deployments?sha=${SHA}&task=deploy&per_page=100`,
            'POST /repos/liry24/liry24.com/deployments',
            'POST /repos/liry24/liry24.com/deployments/901/statuses',
        ])
        expect(calls[1]?.body).toMatchObject({
            ref: SHA,
            environment: 'production',
            production_environment: true,
            transient_environment: false,
            auto_merge: false,
            required_contexts: [],
            payload: { cloudflare_build_id: BUILD_ID },
        })
        expect(calls[2]?.body).toMatchObject({
            state: 'success',
            environment_url: 'https://liry24.com',
        })
    })

    test('records a running build under its branch environment', async () => {
        const { fetchFn, calls } = createGithubMock({})
        const result = await syncDeployment({
            repo: REPO,
            checkRun: makeCheckRun({
                status: 'in_progress',
                conclusion: null,
                detailsUrl: IN_PROGRESS_BUILD_URL,
            }),
            token: 't',
            fetchFn,
        })

        expect(result).toMatchObject({
            action: 'created',
            environment: 'dev',
            state: 'in_progress',
        })
        expect(calls[1]?.body).toMatchObject({ environment: 'dev', production_environment: false })
        expect(calls[2]?.body).toEqual({
            state: 'in_progress',
            description: 'Cloudflare Workers Builds is running',
            log_url: IN_PROGRESS_BUILD_URL,
        })
    })

    test('adds the completion status to the deployment created for the same build', async () => {
        const { fetchFn, calls } = createGithubMock({
            deployments: [
                makeDeployment(700, 'dev', 'older-build'),
                makeDeployment(701, 'dev', BUILD_ID),
            ],
            latestStatuses: new Map([[701, 'in_progress']]),
        })
        const result = await syncDeployment({
            repo: REPO,
            checkRun: makeCheckRun(),
            token: 't',
            fetchFn,
        })

        expect(result).toMatchObject({ action: 'updated', environment: 'dev', deploymentId: 701 })
        expect(calls.filter((call) => call.method === 'POST').map((call) => call.path)).toEqual([
            '/repos/liry24/liry24.com/deployments/701/statuses',
        ])
    })

    test('does not reopen a finished deployment for a late in-progress event', async () => {
        const { fetchFn, calls } = createGithubMock({
            deployments: [makeDeployment(701, 'dev', BUILD_ID)],
            latestStatuses: new Map([[701, 'success']]),
        })
        const result = await syncDeployment({
            repo: REPO,
            checkRun: makeCheckRun({
                status: 'in_progress',
                conclusion: null,
                detailsUrl: IN_PROGRESS_BUILD_URL,
            }),
            token: 't',
            fetchFn,
        })

        expect(result).toMatchObject({ action: 'unchanged', deploymentId: 701 })
        expect(calls.some((call) => call.method === 'POST')).toBe(false)
    })

    test('retires a running record that the completed build shows was for another environment', async () => {
        const { fetchFn, calls } = createGithubMock({
            deployments: [makeDeployment(800, 'production', BUILD_ID)],
            latestStatuses: new Map([[800, 'in_progress']]),
        })
        const result = await syncDeployment({
            repo: REPO,
            checkRun: makeCheckRun({ headBranch: 'main' }),
            token: 't',
            fetchFn,
        })

        expect(result).toMatchObject({
            action: 'created',
            environment: 'dev',
            deploymentId: 901,
            retiredDeploymentIds: [800],
        })
        expect(
            calls.filter((call) => call.method === 'POST').map((call) => [call.path, call.body]),
        ).toEqual([
            [
                '/repos/liry24/liry24.com/deployments/800/statuses',
                { state: 'inactive', description: 'Cloudflare built this for dev' },
            ],
            [
                '/repos/liry24/liry24.com/deployments',
                expect.objectContaining({ environment: 'dev' }),
            ],
            [
                '/repos/liry24/liry24.com/deployments/901/statuses',
                expect.objectContaining({ state: 'success' }),
            ],
        ])
    })

    test('does not repeat a status that is already recorded', async () => {
        const { fetchFn, calls } = createGithubMock({
            deployments: [makeDeployment(701, 'dev', BUILD_ID)],
            latestStatuses: new Map([[701, 'success']]),
        })
        const result = await syncDeployment({
            repo: REPO,
            checkRun: makeCheckRun(),
            token: 't',
            fetchFn,
        })

        expect(result).toMatchObject({ action: 'unchanged', deploymentId: 701 })
        expect(calls.some((call) => call.method === 'POST')).toBe(false)
    })

    test('creates a new deployment for a rebuild of the same commit', async () => {
        const { fetchFn } = createGithubMock({
            deployments: [makeDeployment(700, 'dev', 'older-build')],
            latestStatuses: new Map([[700, 'success']]),
        })
        const result = await syncDeployment({
            repo: REPO,
            checkRun: makeCheckRun(),
            token: 't',
            fetchFn,
        })

        expect(result).toMatchObject({ action: 'created', deploymentId: 901 })
    })

    test('skips other check runs and feature Previews without calling GitHub', async () => {
        const { fetchFn, calls } = createGithubMock({})
        await expect(
            syncDeployment({
                repo: REPO,
                checkRun: makeCheckRun({ appSlug: 'github-actions', name: 'Lint' }),
                fetchFn,
            }),
        ).resolves.toMatchObject({ action: 'skipped' })
        await expect(
            syncDeployment({
                repo: REPO,
                checkRun: makeCheckRun({
                    detailsUrl: FEATURE_BUILD_URL,
                    headBranch: 'top-page-redesign',
                }),
                fetchFn,
            }),
        ).resolves.toMatchObject({ action: 'skipped' })
        expect(calls).toEqual([])
    })

    test('does not write in dry-run mode', async () => {
        const { fetchFn, calls } = createGithubMock({})
        const result = await syncDeployment({
            repo: REPO,
            checkRun: makeCheckRun(),
            dryRun: true,
            fetchFn,
        })

        expect(result).toEqual({
            action: 'created',
            dryRun: true,
            environment: 'dev',
            state: 'success',
            retiredDeploymentIds: [],
        })
        expect(calls.every((call) => call.method === 'GET')).toBe(true)
    })
})

describe('findWorkersBuildCheckRun', () => {
    test('returns the newest Workers Builds run for the requested environment', async () => {
        const { fetchFn, calls } = createGithubMock({
            checkRuns: [
                makeCheckRunPayload(10, DEV_BUILD_URL),
                makeCheckRunPayload(12, DEV_BUILD_URL),
                makeCheckRunPayload(13, PRODUCTION_BUILD_URL),
                makeCheckRunPayload(14, DEV_BUILD_URL, { app: { slug: 'other-app' } }),
            ],
        })

        await expect(
            findWorkersBuildCheckRun({ repo: REPO, sha: SHA, branch: 'dev', fetchFn }),
        ).resolves.toMatchObject({ id: 12 })
        await expect(
            findWorkersBuildCheckRun({ repo: REPO, sha: SHA, branch: 'main', fetchFn }),
        ).resolves.toMatchObject({ id: 13 })
        expect(calls[0]?.path).toBe(
            `/repos/liry24/liry24.com/commits/${SHA}/check-runs?check_name=Workers+Builds%3A+liry24-com&filter=all&per_page=100`,
        )
    })

    test('ignores the never-completed opening run once its build has completed', async () => {
        const { fetchFn } = createGithubMock({
            checkRuns: [
                makeOpeningCheckRunPayload(20, 'build-a'),
                makeCheckRunPayload(21, DEV_BUILD_URL, { external_id: 'build-a' }),
                makeOpeningCheckRunPayload(30, 'build-b'),
            ],
        })

        // build-a finished as a dev Preview, so its opening run must not count as production.
        await expect(
            findWorkersBuildCheckRun({ repo: REPO, sha: SHA, branch: 'dev', fetchFn }),
        ).resolves.toMatchObject({ id: 21 })
        // build-b is still running, so its opening run is the only record of it.
        await expect(
            findWorkersBuildCheckRun({ repo: REPO, sha: SHA, branch: 'main', fetchFn }),
        ).resolves.toMatchObject({ id: 30, status: 'in_progress' })
    })

    test('returns null for branches without an environment', async () => {
        const { fetchFn, calls } = createGithubMock({})
        await expect(
            findWorkersBuildCheckRun({ repo: REPO, sha: SHA, branch: 'feature', fetchFn }),
        ).resolves.toBeNull()
        expect(calls).toEqual([])
    })
})
