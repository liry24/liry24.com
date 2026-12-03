import { describe, expect, test } from 'vitest'

import {
    detectMigrationChanges,
    dropRevertedCommits,
    findEffectiveBaseSha,
    inspectReleaseState,
    MARKER_END,
    MARKER_START,
    mergeReleaseBody,
    parseCommitRecord,
    parseRepositoryFromRemote,
    renderChangelog,
    renderGeneratedSection,
    syncReleasePr,
    truncateReleaseBody,
} from '../scripts/release-pr.ts'
import type { ParsedCommit, ReleaseState } from '../scripts/release-pr.ts'

const REPO = { owner: 'liry24', repo: 'liry24.com' }

function makeGitRecord(fields: {
    hash: string
    shortHash?: string
    parents?: string
    tree?: string
    authorName?: string
    authorEmail?: string
    subject: string
    body?: string
}): string {
    return [
        fields.hash,
        fields.shortHash ?? fields.hash.slice(0, 7),
        fields.parents ?? 'parent0',
        fields.tree ?? 'tree0',
        fields.authorName ?? 'Liry24',
        fields.authorEmail ?? 'liry24@example.com',
        fields.subject,
        fields.body ?? '',
    ].join('\u001f')
}

function makeBaseState(overrides: Partial<ReleaseState> = {}): ReleaseState {
    return {
        baseBranch: 'main',
        headBranch: 'dev',
        baseRef: 'refs/remotes/origin/main',
        headRef: 'refs/remotes/origin/dev',
        baseSha: '1111111111111111111111111111111111111111',
        headSha: '2222222222222222222222222222222222222222',
        baseTree: 'treebase',
        headTree: 'treehead',
        mergeBase: '1111111111111111111111111111111111111111',
        mergeBaseTree: 'treebase',
        effectiveBaseSha: '1111111111111111111111111111111111111111',
        aheadCount: 2,
        behindCount: 0,
        hasChanges: true,
        mainDiverged: false,
        hasMergeConflicts: false,
        commits: [],
        migrations: [],
        ...overrides,
    }
}

describe('parseRepositoryFromRemote', () => {
    test('parses HTTPS and SSH GitHub remote URLs', () => {
        expect(parseRepositoryFromRemote('https://github.com/liry24/liry24.com.git')).toEqual(REPO)
        expect(parseRepositoryFromRemote('git@github.com:liry24/liry24.com.git')).toEqual(REPO)
        expect(parseRepositoryFromRemote('https://github.com/liry24/liry24.com')).toEqual(REPO)
    })
})

describe('parseCommitRecord and renderChangelog', () => {
    test('parses conventional commits, scopes, breaking changes, chore(deps), and non-conventional subjects', () => {
        const records = [
            makeGitRecord({
                hash: 'aaaaaaa111111111111111111111111111111111',
                subject: 'feat(ui): refine artwork layout (#88)',
            }),
            makeGitRecord({
                hash: 'bbbbbbb111111111111111111111111111111111',
                subject: 'fix!: enforce strict validation (#89)',
            }),
            makeGitRecord({
                hash: 'ccccccc111111111111111111111111111111111',
                subject: 'chore(deps): update nuxt to 4.7.2',
                body: 'Closes #90',
            }),
            makeGitRecord({
                hash: 'ddddddd111111111111111111111111111111111',
                subject: 'Fix Windows dev reload crashes (#84)',
            }),
            makeGitRecord({
                hash: 'eeeeeee111111111111111111111111111111111',
                subject: 'perf: optimize cache warmup',
                body: 'BREAKING CHANGE: cache format changed',
            }),
        ]

        const parsed: Array<ParsedCommit> = []
        for (const record of records) {
            const commit = parseCommitRecord(record)
            if (commit) parsed.push(commit)
        }

        expect(parsed).toHaveLength(5)
        expect(parsed[0]).toMatchObject({
            group: 'feat',
            scope: 'ui',
            description: 'refine artwork layout',
            references: ['#88'],
            isBreaking: false,
        })
        expect(parsed[1]).toMatchObject({
            group: 'fix',
            description: 'enforce strict validation',
            references: ['#89'],
            isBreaking: true,
        })
        expect(parsed[2]).toMatchObject({
            group: 'deps',
            scope: 'deps',
            description: 'update nuxt to 4.7.2',
            references: ['#90'],
        })
        expect(parsed[3]).toMatchObject({
            group: 'other',
            scope: '',
            description: 'Fix Windows dev reload crashes',
            references: ['#84'],
        })
        expect(parsed[4]).toMatchObject({
            group: 'perf',
            isBreaking: true,
            references: [],
        })

        const rendered = renderChangelog(parsed, REPO)
        expect(rendered).toContain('### 🚀 Enhancements\n\n- **ui:** refine artwork layout (#88)')
        expect(rendered).toContain(
            '### 🔥 Performance\n\n- ⚠️ optimize cache warmup ([`eeeeeee`](https://github.com/liry24/liry24.com/commit/eeeeeee))',
        )
        expect(rendered).toContain('### 🩹 Fixes\n\n- ⚠️ enforce strict validation (#89)')
        expect(rendered).toContain('### 📦 Dependencies\n\n- update nuxt to 4.7.2 (#90)')
        expect(rendered).toContain('### 📝 Other Changes\n\n- Fix Windows dev reload crashes (#84)')
    })
})

describe('dropRevertedCommits', () => {
    test('drops in-range revert pairs, preserves double reverts, and keeps reverts of older releases', () => {
        const featA = parseCommitRecord(
            makeGitRecord({
                hash: '1111111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
                subject: 'feat: temporary flag (#91)',
            }),
        )!
        const revertA = parseCommitRecord(
            makeGitRecord({
                hash: '2222222bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
                subject: 'Revert "feat: temporary flag (#91)"',
                body: 'This reverts commit 1111111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.',
            }),
        )!
        const featB = parseCommitRecord(
            makeGitRecord({
                hash: '3333333ccccccccccccccccccccccccccccccccc',
                subject: 'feat: kept feature (#92)',
            }),
        )!
        const revertB1 = parseCommitRecord(
            makeGitRecord({
                hash: '4444444ddddddddddddddddddddddddddddddddd',
                subject: 'Revert "feat: kept feature (#92)"',
                body: 'This reverts commit 3333333.',
            }),
        )!
        const revertB2 = parseCommitRecord(
            makeGitRecord({
                hash: '5555555eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee',
                subject: 'Revert "Revert "feat: kept feature (#92)""',
                body: 'This reverts commit 4444444.',
            }),
        )!
        const revertOld = parseCommitRecord(
            makeGitRecord({
                hash: '6666666fffffffffffffffffffffffffffffffff',
                subject: 'Revert "fix: shipped earlier (#70)"',
                body: 'This reverts commit 9999999000000000000000000000000000000000.',
            }),
        )!

        const remaining = dropRevertedCommits([
            revertOld,
            revertB2,
            revertB1,
            featB,
            revertA,
            featA,
        ])
        expect(remaining.map((c) => c.shortHash)).toEqual(['6666666', '3333333'])
    })
})

describe('findEffectiveBaseSha and inspectReleaseState', () => {
    test('selects matching base tree commit as effective base and falls back to mergeBase otherwise', () => {
        const history = [
            { sha: 'head', tree: 'tree-head' },
            { sha: 'mid', tree: 'tree-mid' },
            { sha: '1c92986', tree: 'tree-main' },
            { sha: 'older', tree: 'tree-older' },
        ]
        expect(findEffectiveBaseSha(history, 'tree-main', 'merge-base')).toBe('1c92986')
        expect(findEffectiveBaseSha(history, 'missing-tree', 'merge-base')).toBe('merge-base')
    })

    test('treats behindCount > 0 with mergeBaseTree === baseTree as non-diverged and skips zero-diff merges', () => {
        const gitMap = new Map<string, string>([
            ['rev-parse refs/remotes/origin/main', 'mainsha111111111111111111111111111111111'],
            ['rev-parse refs/remotes/origin/dev', 'devsha2222222222222222222222222222222222'],
            ['rev-parse refs/remotes/origin/main^{tree}', 'treemain000'],
            ['rev-parse refs/remotes/origin/dev^{tree}', 'treehead999'],
            ['merge-base refs/remotes/origin/main refs/remotes/origin/dev', 'mbsha00000'],
            ['rev-parse mbsha00000^{tree}', 'treemain000'],
            [
                'rev-list --left-right --count refs/remotes/origin/main...refs/remotes/origin/dev',
                '1\t3',
            ],
            [
                'log --first-parent --format=%H%x1f%T refs/remotes/origin/main..refs/remotes/origin/dev',
                [
                    'devsha2222222222222222222222222222222222\u001ftreehead999',
                    'reconcile0000000000000000000000000000000\u001ftreemain000',
                ].join('\n'),
            ],
            [
                'log --first-parent reconcile0000000000000000000000000000000..refs/remotes/origin/dev --pretty=format:%H%x1f%h%x1f%P%x1f%T%x1f%an%x1f%ae%x1f%s%x1f%b%x1e',
                [
                    makeGitRecord({
                        hash: 'devsha2222222222222222222222222222222222',
                        parents:
                            'feat111111111111111111111111111111111111 mainsha111111111111111111111111111111111',
                        tree: 'treehead999',
                        subject: 'chore: zero-diff merge sync',
                    }),
                    makeGitRecord({
                        hash: 'feat111111111111111111111111111111111111',
                        parents: 'reconcile0000000000000000000000000000000',
                        tree: 'treefeat888',
                        subject: 'feat: real release change (#99)',
                    }),
                ].join('\u001e'),
            ],
            ['rev-parse feat111111111111111111111111111111111111^{tree}', 'treehead999'],
            [
                'diff --name-status reconcile0000000000000000000000000000000 refs/remotes/origin/dev -- server/databases/',
                '',
            ],
        ])

        const state = inspectReleaseState({
            baseBranch: 'main',
            headBranch: 'dev',
            gitFn: (args) => {
                const key = args.join(' ')
                if (!gitMap.has(key)) throw new Error(`Unexpected git call: ${key}`)
                return gitMap.get(key)!
            },
        })

        expect(state.behindCount).toBe(1)
        expect(state.mainDiverged).toBe(false)
        expect(state.effectiveBaseSha).toBe('reconcile0000000000000000000000000000000')
        expect(state.commits.map((c) => c.subject)).toEqual(['feat: real release change (#99)'])
    })
})

describe('detectMigrationChanges and renderGeneratedSection', () => {
    test('detects only SQL files inside migrations directories', () => {
        const diff = [
            'A\tserver/databases/default/migrations/20261203120000_add_index/migration.sql',
            'M\tserver/databases/default/migrations/meta/_journal.json',
            'R100\tserver/databases/default/migrations/old/migration.sql\tserver/databases/default/migrations/new/migration.sql',
            'M\tserver/databases/default/schema.ts',
        ].join('\n')

        expect(detectMigrationChanges(diff)).toEqual([
            {
                status: 'A',
                path: 'server/databases/default/migrations/20261203120000_add_index/migration.sql',
            },
            {
                status: 'R100',
                path: 'server/databases/default/migrations/old/migration.sql -> server/databases/default/migrations/new/migration.sql',
            },
        ])
    })

    test('renders D1 migration and main-divergence banners only when active', () => {
        const cleanSection = renderGeneratedSection(
            makeBaseState({ behindCount: 4, mainDiverged: false }),
            REPO,
            'https://dev-liry24-com.liry.workers.dev',
        )
        expect(cleanSection).not.toContain('> [!IMPORTANT]')
        expect(cleanSection).not.toContain('> [!WARNING]')

        const alertSection = renderGeneratedSection(
            makeBaseState({
                mainDiverged: true,
                hasMergeConflicts: true,
                migrations: [
                    {
                        status: 'A',
                        path: 'server/databases/default/migrations/20261203_test/migration.sql',
                    },
                ],
            }),
            REPO,
            'https://dev-liry24-com.liry.workers.dev',
        )
        expect(alertSection).toContain('> [!IMPORTANT]')
        expect(alertSection).toContain('20261203_test/migration.sql')
        expect(alertSection).toContain('> [!WARNING]')
        expect(alertSection).toContain('merge conflicts')
    })
})

describe('mergeReleaseBody and truncateReleaseBody', () => {
    test('seeds editable preamble on empty body and preserves surrounding notes on update', () => {
        const v1 = `${MARKER_START}\nv1\n${MARKER_END}`
        const initial = mergeReleaseBody(null, v1)
        expect(initial).toContain('Add manual release notes')
        expect(initial).toContain(v1)

        const edited = `## Manual Release Notes\n- Check D1\n\n${v1}\n\n### Post-deploy\n- Smoke test`
        const v2 = `${MARKER_START}\nv2\n${MARKER_END}`
        const updated = mergeReleaseBody(edited, v2)
        expect(updated).toBe(
            `## Manual Release Notes\n- Check D1\n\n${v2}\n\n### Post-deploy\n- Smoke test`,
        )

        const manualBody = 'Manual header without markers'
        expect(mergeReleaseBody(manualBody, v2)).toBe(`${manualBody}\n\n${v2}`)
    })

    test('truncates oversized body before MARKER_END while keeping trailing user notes', () => {
        const longLines = Array.from({ length: 40 }, (_, i) => `- item ${i} ${'x'.repeat(30)}`)
        const body = [
            'Manual top note',
            MARKER_START,
            ...longLines,
            MARKER_END,
            '',
            'Trailing note',
        ].join('\n')

        const truncated = truncateReleaseBody(body, 400)
        expect(truncated.length).toBeLessThanOrEqual(400)
        expect(truncated).toContain(MARKER_END)
        expect(truncated).toContain('Trailing note')
        expect(truncated).toContain('Changelog truncated')
    })
})

describe('syncReleasePr', () => {
    test('creates a draft PR when no open PR exists', async () => {
        const calls: Array<{ url: string; method: string; body?: string }> = []
        const mockFetch: typeof fetch = async (input, init) => {
            const url = String(input)
            const method = init?.method ?? 'GET'
            calls.push({
                url,
                method,
                body: typeof init?.body === 'string' ? init.body : undefined,
            })

            if (method === 'GET') return new Response(JSON.stringify([]), { status: 200 })

            return new Response(
                JSON.stringify({ number: 99, title: 'Release dev to main', draft: true }),
                {
                    status: 201,
                },
            )
        }

        const result = await syncReleasePr({
            state: makeBaseState(),
            repo: REPO,
            previewUrl: 'https://dev-liry24-com.liry.workers.dev',
            token: 'test-token',
            fetchFn: mockFetch,
        })

        expect(result).toMatchObject({
            action: 'created',
            dryRun: false,
            prNumber: 99,
            title: 'Release dev to main',
        })
        expect(calls).toHaveLength(2)
        expect(calls[1]?.method).toBe('POST')
        const payload: unknown = JSON.parse(calls[1]!.body!)
        expect(payload).toMatchObject({
            title: 'Release dev to main',
            draft: true,
            base: 'main',
            head: 'dev',
        })
    })

    test('updates existing PR body without touching custom title and skips identical body', async () => {
        const state = makeBaseState()
        const generated = renderGeneratedSection(
            state,
            REPO,
            'https://dev-liry24-com.liry.workers.dev',
        )
        const existingBody = `Custom note\n\n${MARKER_START}\noutdated\n${MARKER_END}`
        const currentBody = `Custom note\n\n${generated}`

        const patchBodies: Array<string> = []
        const mockUpdateFetch: typeof fetch = async (_input, init) => {
            if ((init?.method ?? 'GET') === 'GET') {
                return new Response(
                    JSON.stringify([
                        {
                            number: 100,
                            title: 'Release v2.0 (custom)',
                            body: existingBody,
                            draft: true,
                        },
                    ]),
                    { status: 200 },
                )
            }
            patchBodies.push(String(init?.body ?? ''))
            return new Response(JSON.stringify({ number: 100 }), { status: 200 })
        }

        const updated = await syncReleasePr({
            state,
            repo: REPO,
            previewUrl: 'https://dev-liry24-com.liry.workers.dev',
            token: 'test-token',
            fetchFn: mockUpdateFetch,
        })
        expect(updated).toMatchObject({
            action: 'updated',
            prNumber: 100,
            title: 'Release v2.0 (custom)',
        })
        expect(patchBodies).toHaveLength(1)
        const parsedPatch: unknown = JSON.parse(patchBodies[0]!)
        expect(parsedPatch).not.toHaveProperty('title')
        expect(parsedPatch).toEqual({ body: currentBody })

        let patchCalled = false
        const unchanged = await syncReleasePr({
            state,
            repo: REPO,
            previewUrl: 'https://dev-liry24-com.liry.workers.dev',
            token: 'test-token',
            fetchFn: async (_input, init) => {
                if ((init?.method ?? 'GET') === 'GET') {
                    return new Response(
                        JSON.stringify([
                            {
                                number: 100,
                                title: 'Release v2.0 (custom)',
                                body: currentBody,
                                draft: true,
                            },
                        ]),
                        { status: 200 },
                    )
                }
                patchCalled = true
                return new Response('{}', { status: 200 })
            },
        })
        expect(unchanged).toMatchObject({ action: 'unchanged', prNumber: 100 })
        expect(patchCalled).toBe(false)
    })

    test('closes empty draft PR with comment, leaves ready PR untouched, and never mutates in dry-run', async () => {
        const emptyState = makeBaseState({ aheadCount: 0, headTree: 'treebase', hasChanges: false })

        const draftMutations: Array<{ url: string; method: string }> = []
        const closedResult = await syncReleasePr({
            state: emptyState,
            repo: REPO,
            previewUrl: 'https://dev-liry24-com.liry.workers.dev',
            token: 'test-token',
            fetchFn: async (input, init) => {
                const method = init?.method ?? 'GET'
                if (method === 'GET') {
                    return new Response(
                        JSON.stringify([
                            { number: 101, title: 'Release dev to main', body: '', draft: true },
                        ]),
                        { status: 200 },
                    )
                }
                draftMutations.push({ url: String(input), method })
                return new Response('{}', { status: 200 })
            },
        })
        expect(closedResult).toMatchObject({ action: 'closed', prNumber: 101 })
        expect(draftMutations.map((m) => m.method)).toEqual(['POST', 'PATCH'])

        let readyMutated = false
        const readyResult = await syncReleasePr({
            state: emptyState,
            repo: REPO,
            previewUrl: 'https://dev-liry24-com.liry.workers.dev',
            token: 'test-token',
            fetchFn: async (_input, init) => {
                if ((init?.method ?? 'GET') === 'GET') {
                    return new Response(
                        JSON.stringify([
                            { number: 102, title: 'Release dev to main', body: '', draft: false },
                        ]),
                        { status: 200 },
                    )
                }
                readyMutated = true
                return new Response('{}', { status: 200 })
            },
        })
        expect(readyResult).toMatchObject({ action: 'noop', prNumber: 102 })
        expect(readyMutated).toBe(false)

        let dryRunMutated = false
        const dryResult = await syncReleasePr({
            state: makeBaseState(),
            repo: REPO,
            previewUrl: 'https://dev-liry24-com.liry.workers.dev',
            dryRun: true,
            fetchFn: async (_input, init) => {
                if ((init?.method ?? 'GET') === 'GET')
                    return new Response(JSON.stringify([]), { status: 200 })
                dryRunMutated = true
                return new Response('{}', { status: 200 })
            },
        })
        expect(dryResult).toMatchObject({ action: 'created', dryRun: true })
        expect(dryRunMutated).toBe(false)
    })
})
