import { execFileSync } from 'node:child_process'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'

export const MARKER_START = '<!-- release-pr:start -->'
export const MARKER_END = '<!-- release-pr:end -->'

const MAX_GIT_BUFFER = 64 * 1024 * 1024
const DEFAULT_BASE_BRANCH = 'main'
const DEFAULT_HEAD_BRANCH = 'dev'
const DEFAULT_PREVIEW_URL = 'https://dev-liry24-com.liry.workers.dev'

export type CommitGroupKey =
    | 'feat'
    | 'perf'
    | 'fix'
    | 'refactor'
    | 'docs'
    | 'build'
    | 'types'
    | 'deps'
    | 'chore'
    | 'test'
    | 'style'
    | 'ci'
    | 'revert'
    | 'other'

const SECTION_TITLES: ReadonlyArray<{ key: CommitGroupKey; title: string }> = [
    { key: 'feat', title: '🚀 Enhancements' },
    { key: 'perf', title: '🔥 Performance' },
    { key: 'fix', title: '🩹 Fixes' },
    { key: 'refactor', title: '💅 Refactors' },
    { key: 'docs', title: '📖 Documentation' },
    { key: 'build', title: '📦 Build' },
    { key: 'types', title: '🌊 Types' },
    { key: 'deps', title: '📦 Dependencies' },
    { key: 'chore', title: '🏡 Chore' },
    { key: 'test', title: '✅ Tests' },
    { key: 'style', title: '🎨 Styles' },
    { key: 'ci', title: '🤖 CI' },
    { key: 'revert', title: '⏪ Reverts' },
    { key: 'other', title: '📝 Other Changes' },
]

const KNOWN_TYPE_TO_GROUP = new Map<string, CommitGroupKey>([
    ['feat', 'feat'],
    ['perf', 'perf'],
    ['fix', 'fix'],
    ['refactor', 'refactor'],
    ['docs', 'docs'],
    ['build', 'build'],
    ['types', 'types'],
    ['chore', 'chore'],
    ['test', 'test'],
    ['style', 'style'],
    ['ci', 'ci'],
    ['revert', 'revert'],
])

export interface RepositorySlug {
    owner: string
    repo: string
}

export interface ParsedCommit {
    hash: string
    shortHash: string
    parents: Array<string>
    tree: string
    author: {
        name: string
        email: string
    }
    subject: string
    type: string
    group: CommitGroupKey
    scope: string
    description: string
    isBreaking: boolean
    references: Array<string>
    revert?: string
}

export interface MigrationChange {
    status: string
    path: string
}

export interface ReleaseState {
    baseBranch: string
    headBranch: string
    baseRef: string
    headRef: string
    baseSha: string
    headSha: string
    baseTree: string
    headTree: string
    mergeBase: string
    mergeBaseTree: string
    effectiveBaseSha: string
    aheadCount: number
    behindCount: number
    hasChanges: boolean
    mainDiverged: boolean
    hasMergeConflicts: boolean
    commits: Array<ParsedCommit>
    migrations: Array<MigrationChange>
}

export interface OpenPullRequest {
    number: number
    title: string
    body: string | null
    draft: boolean
    html_url?: string
}

export interface SyncReleasePrResult {
    action: 'created' | 'updated' | 'unchanged' | 'closed' | 'noop'
    dryRun: boolean
    prNumber?: number
    title?: string
    body?: string
}

export type GitRunner = (args: ReadonlyArray<string>, cwd?: string) => string

function defaultGitRunner(args: ReadonlyArray<string>, cwd?: string): string {
    return execFileSync('git', [...args], {
        cwd,
        encoding: 'utf8',
        maxBuffer: MAX_GIT_BUFFER,
    }).trim()
}

export function parseRepositoryFromRemote(remoteUrl: string): RepositorySlug {
    const trimmed = remoteUrl.trim()
    const match = trimmed.match(/[/:]([^/:]+)\/([^/]+?)(?:\.git)?$/u)
    if (!match?.[1] || !match[2])
        throw new Error(`Cannot parse GitHub repository from remote URL: ${remoteUrl}`)

    return { owner: match[1], repo: match[2] }
}

function resolveGroupKey(rawType: string, scope: string): CommitGroupKey {
    const normalizedType = rawType.toLowerCase()
    if (normalizedType === 'chore') {
        const scopes = scope
            .split(',')
            .map((part) => part.trim().toLowerCase())
            .filter(Boolean)
        if (scopes.includes('deps')) return 'deps'
    }
    return KNOWN_TYPE_TO_GROUP.get(normalizedType) ?? 'other'
}

export function parseCommitRecord(raw: string): ParsedCommit | null {
    const cleaned = raw.replace(/^\r?\n/u, '')
    if (!cleaned) return null

    const parts = cleaned.split('\u001f')
    const hash = parts[0]?.trim() ?? ''
    const shortHash = parts[1]?.trim() ?? ''
    const parentsRaw = parts[2]?.trim() ?? ''
    const tree = parts[3]?.trim() ?? ''
    const authorName = parts[4]?.trim() ?? ''
    const authorEmail = parts[5]?.trim() ?? ''
    const subject = parts[6]?.trim() ?? ''
    const body = parts[7] ?? ''

    if (!hash || !shortHash || !subject) return null

    const parents = parentsRaw ? parentsRaw.split(/\s+/u).filter(Boolean) : []
    const revertTargetMatch = body.match(/\breverts\s+(?:commit\s+)?([0-9a-f]{7,40})\b/iu)
    const revert = revertTargetMatch?.[1]?.toLowerCase()

    const revertedSubject = subject.match(/^Revert "(.+)"$/u)?.[1]
    const targetSubject = revertedSubject ?? subject
    const header = targetSubject.match(/^(\w+)(?:\(([^)]+)\))?(!)?:\s*(.+)$/u)

    const isBreaking = Boolean(header?.[3]) || /BREAKING[ -]CHANGE/u.test(body)

    const references: Array<string> = []
    for (const match of body.matchAll(/(?:closes?|fixes?|resolves?)\s+#(\d+)/giu))
        if (match[1]) references.push(`#${match[1]}`)
    for (const match of subject.matchAll(/\(#(\d+)\)/gu))
        if (match[1]) references.push(`#${match[1]}`)

    let type: string
    let group: CommitGroupKey
    let scope: string
    let rawDescription: string

    if (revertedSubject !== undefined) {
        type = 'revert'
        group = 'revert'
        scope = header?.[2]?.trim() ?? ''
        rawDescription = header?.[4] ?? revertedSubject
    } else if (header?.[1] && header[4]) {
        type = header[1].toLowerCase()
        scope = header[2]?.trim() ?? ''
        group = resolveGroupKey(type, scope)
        rawDescription = header[4]
    } else {
        type = 'other'
        group = 'other'
        scope = ''
        rawDescription = subject
    }

    const strippedDescription = rawDescription.replace(/\s*\(#\d+\)\s*$/u, '').trim()
    const description = strippedDescription || targetSubject

    return {
        hash,
        shortHash,
        parents,
        tree,
        author: { name: authorName, email: authorEmail },
        subject,
        type,
        group,
        scope,
        description,
        isBreaking,
        references: [...new Set(references)],
        revert,
    }
}

export function dropRevertedCommits(commits: ReadonlyArray<ParsedCommit>): Array<ParsedCommit> {
    const findByPrefix = (prefix: string) =>
        commits.find((commit) => commit.hash.toLowerCase().startsWith(prefix))
    const paired = new Set<string>()
    const revertCount = new Map<string, number>()

    for (const commit of commits) {
        if (commit.type !== 'revert' || !commit.revert) continue

        let root = findByPrefix(commit.revert)
        if (!root) continue

        const seen = new Set<string>([commit.hash])
        while (root.type === 'revert' && root.revert && !seen.has(root.hash)) {
            seen.add(root.hash)
            const next = findByPrefix(root.revert)
            if (!next) break
            root = next
        }

        paired.add(commit.hash)
        revertCount.set(root.hash, (revertCount.get(root.hash) ?? 0) + 1)
    }

    if (paired.size === 0) return [...commits]

    return commits.filter(
        (commit) => !paired.has(commit.hash) && (revertCount.get(commit.hash) ?? 0) % 2 === 0,
    )
}

export function findEffectiveBaseSha(
    firstParentHistory: ReadonlyArray<{ sha: string; tree: string }>,
    baseTree: string,
    fallbackBaseSha: string,
): string {
    for (const entry of firstParentHistory) if (entry.tree === baseTree) return entry.sha
    return fallbackBaseSha
}

export function detectMigrationChanges(nameStatusOutput: string): Array<MigrationChange> {
    const changes: Array<MigrationChange> = []
    for (const rawLine of nameStatusOutput.split(/\r?\n/u)) {
        const line = rawLine.trim()
        if (!line) continue

        const columns = line.split('\t')
        const status = columns[0]?.trim()
        if (!status) continue

        const isRenameOrCopy = status.startsWith('R') || status.startsWith('C')
        const candidatePath = (isRenameOrCopy ? columns[2] : columns[1])?.replaceAll('\\', '/')
        if (!candidatePath) continue

        if (/\/migrations\/.+\.sql$/u.test(candidatePath)) {
            const displayPath =
                isRenameOrCopy && columns[1]
                    ? `${columns[1].replaceAll('\\', '/')} -> ${candidatePath}`
                    : candidatePath
            changes.push({ status, path: displayPath })
        }
    }
    return changes
}

export function renderChangelog(
    commits: ReadonlyArray<ParsedCommit>,
    repo: RepositorySlug,
): string {
    const grouped = new Map<CommitGroupKey, Array<ParsedCommit>>()
    for (const commit of commits) {
        const list = grouped.get(commit.group) ?? []
        list.push(commit)
        grouped.set(commit.group, list)
    }

    const lines: Array<string> = []
    for (const section of SECTION_TITLES) {
        const items = grouped.get(section.key)
        if (!items?.length) continue

        lines.push(`### ${section.title}`, '')
        for (const commit of items) {
            const hideDepsScope = commit.group === 'deps' && commit.scope.toLowerCase() === 'deps'
            const scopePrefix = commit.scope && !hideDepsScope ? `**${commit.scope}:** ` : ''
            const breakingPrefix = commit.isBreaking ? '⚠️ ' : ''
            const trailer =
                commit.references.length > 0
                    ? ` (${commit.references.join(', ')})`
                    : ` ([\`${commit.shortHash}\`](https://github.com/${repo.owner}/${repo.repo}/commit/${commit.shortHash}))`
            lines.push(`- ${breakingPrefix}${scopePrefix}${commit.description}${trailer}`)
        }
        lines.push('')
    }

    return lines.join('\n').trim()
}

export function renderGeneratedSection(
    state: ReleaseState,
    repo: RepositorySlug,
    previewUrl: string,
): string {
    const repoUrl = `https://github.com/${repo.owner}/${repo.repo}`
    const headShort = state.headSha.slice(0, 7)
    const baseShort = state.baseSha.slice(0, 7)
    const effectiveBaseShort = state.effectiveBaseSha.slice(0, 7)
    const commitLabel = state.commits.length === 1 ? 'commit' : 'commits'

    const lines: Array<string> = [
        MARKER_START,
        '## Release Summary',
        '',
        `- **Head (\`${state.headBranch}\`):** [\`${headShort}\`](${repoUrl}/commit/${state.headSha})`,
        `- **Base (\`${state.baseBranch}\`):** [\`${baseShort}\`](${repoUrl}/commit/${state.baseSha})`,
    ]

    if (previewUrl) lines.push(`- **Preview:** ${previewUrl}`)

    lines.push(
        `- **Compare:** [\`${effectiveBaseShort}...${headShort}\`](${repoUrl}/compare/${effectiveBaseShort}...${headShort}) (${state.commits.length} ${commitLabel})`,
    )

    if (state.migrations.length > 0) {
        lines.push(
            '',
            '> [!IMPORTANT]',
            '> **D1 migrations changed in this release.** Verify the preview migration ledger and apply pending migrations to production D1 before deploying:',
            ...state.migrations.map((m) => `> - \`${m.status}\` \`${m.path}\``),
        )
    }

    if (state.mainDiverged) {
        lines.push(
            '',
            '> [!WARNING]',
            state.hasMergeConflicts
                ? `> **\`${state.baseBranch}\` has diverged from \`${state.headBranch}\` with merge conflicts.** Reconcile \`${state.baseBranch}\` back into \`${state.headBranch}\` before merging.`
                : `> **\`${state.baseBranch}\` contains commits not yet in \`${state.headBranch}\`.** Verify whether those changes should be merged back into \`${state.headBranch}\` first.`,
        )
    }

    const changelog = renderChangelog(state.commits, repo)
    lines.push(
        '',
        '## Changelog',
        '',
        changelog || '_No user-facing changes (tree differs from base)._',
        '',
        `> Verify the preview deployment, mark this PR **Ready for review** to run \`PR quality\`, then merge \`${state.headBranch}\` into \`${state.baseBranch}\` using **Create a merge commit**.`,
        MARKER_END,
    )

    return lines.join('\n')
}

export function mergeReleaseBody(
    existingBody: string | null | undefined,
    generatedSection: string,
): string {
    if (!existingBody || existingBody.trim() === '') {
        return [
            '<!-- Add manual release notes or deployment instructions above this line; they are preserved on updates. -->',
            '',
            generatedSection,
        ].join('\n')
    }

    const startIndex = existingBody.indexOf(MARKER_START)
    const endIndex = existingBody.indexOf(MARKER_END)

    if (startIndex !== -1 && endIndex !== -1 && startIndex < endIndex) {
        const before = existingBody.slice(0, startIndex)
        const after = existingBody.slice(endIndex + MARKER_END.length)
        return `${before}${generatedSection}${after}`
    }

    return `${existingBody.trimEnd()}\n\n${generatedSection}`
}

export function truncateReleaseBody(body: string, limit = 65_536): string {
    if (body.length <= limit) return body

    const markerStartIndex = body.indexOf(MARKER_START)
    const markerEndIndex = body.lastIndexOf(MARKER_END)
    if (markerEndIndex !== -1) {
        const afterMarker = body.slice(markerEndIndex + MARKER_END.length)
        const notice = `\n\n_Changelog truncated: exceeded GitHub's ${limit} character limit._\n${MARKER_END}`
        const budget = limit - notice.length - afterMarker.length
        const minKeptEnd =
            markerStartIndex !== -1 && markerStartIndex < markerEndIndex
                ? markerStartIndex + MARKER_START.length
                : 1

        if (budget >= minKeptEnd) {
            const cut = body.slice(0, Math.min(markerEndIndex, budget))
            const lastBreak = cut.lastIndexOf('\n')
            const kept = (lastBreak >= minKeptEnd ? cut.slice(0, lastBreak) : cut).trimEnd()
            return `${kept}${notice}${afterMarker}`
        }
    }

    const fallbackNotice = `\n\n_Changelog truncated: exceeded GitHub's ${limit} character limit._`
    const fallbackBudget = Math.max(0, limit - fallbackNotice.length)
    const cut = body.slice(0, fallbackBudget)
    const lastBreak = cut.lastIndexOf('\n')
    return `${(lastBreak > 0 ? cut.slice(0, lastBreak) : cut).trimEnd()}${fallbackNotice}`
}

export function inspectReleaseState(options: {
    baseBranch: string
    headBranch: string
    baseRef?: string
    headRef?: string
    cwd?: string
    gitFn?: GitRunner
}): ReleaseState {
    const git = options.gitFn ?? defaultGitRunner
    const baseRef = options.baseRef ?? `refs/remotes/origin/${options.baseBranch}`
    const headRef = options.headRef ?? `refs/remotes/origin/${options.headBranch}`

    const baseSha = git(['rev-parse', baseRef], options.cwd)
    const headSha = git(['rev-parse', headRef], options.cwd)
    const baseTree = git(['rev-parse', `${baseRef}^{tree}`], options.cwd)
    const headTree = git(['rev-parse', `${headRef}^{tree}`], options.cwd)
    const mergeBase = git(['merge-base', baseRef, headRef], options.cwd)
    const mergeBaseTree = git(['rev-parse', `${mergeBase}^{tree}`], options.cwd)

    const countsRaw = git(
        ['rev-list', '--left-right', '--count', `${baseRef}...${headRef}`],
        options.cwd,
    )
    const [behindStr, aheadStr] = countsRaw.split(/\s+/u)
    const behindCount = Number(behindStr ?? 0)
    const aheadCount = Number(aheadStr ?? 0)

    const hasChanges = aheadCount > 0 && headTree !== baseTree
    const mainDiverged = mergeBaseTree !== baseTree

    let hasMergeConflicts = false
    if (mainDiverged) {
        try {
            git(['merge-tree', '--write-tree', baseRef, headRef], options.cwd)
        } catch {
            hasMergeConflicts = true
        }
    }

    if (!hasChanges) {
        return {
            baseBranch: options.baseBranch,
            headBranch: options.headBranch,
            baseRef,
            headRef,
            baseSha,
            headSha,
            baseTree,
            headTree,
            mergeBase,
            mergeBaseTree,
            effectiveBaseSha: mergeBase,
            aheadCount,
            behindCount,
            hasChanges,
            mainDiverged,
            hasMergeConflicts,
            commits: [],
            migrations: [],
        }
    }

    const historyRaw = git(
        ['log', '--first-parent', '--format=%H%x1f%T', `${baseRef}..${headRef}`],
        options.cwd,
    )
    const history: Array<{ sha: string; tree: string }> = []
    for (const line of historyRaw.split(/\r?\n/u)) {
        if (!line) continue
        const [sha, tree] = line.split('\u001f')
        if (sha && tree) history.push({ sha, tree })
    }

    const effectiveBaseSha = findEffectiveBaseSha(history, baseTree, mergeBase)

    const commitsRaw = git(
        [
            'log',
            '--first-parent',
            `${effectiveBaseSha}..${headRef}`,
            '--pretty=format:%H%x1f%h%x1f%P%x1f%T%x1f%an%x1f%ae%x1f%s%x1f%b%x1e',
        ],
        options.cwd,
    )

    const parsedCommits: Array<ParsedCommit> = []
    for (const rawRecord of commitsRaw.split('\u001e')) {
        const commit = parseCommitRecord(rawRecord)
        if (!commit) continue
        if (commit.parents.length > 1 && commit.parents[0]) {
            const firstParentTree = git(['rev-parse', `${commit.parents[0]}^{tree}`], options.cwd)
            if (firstParentTree === commit.tree) continue
        }
        parsedCommits.push(commit)
    }

    const commits = dropRevertedCommits(parsedCommits)
    const migrationDiff = git(
        ['diff', '--name-status', effectiveBaseSha, headRef, '--', 'server/databases/'],
        options.cwd,
    )
    const migrations = detectMigrationChanges(migrationDiff)

    return {
        baseBranch: options.baseBranch,
        headBranch: options.headBranch,
        baseRef,
        headRef,
        baseSha,
        headSha,
        baseTree,
        headTree,
        mergeBase,
        mergeBaseTree,
        effectiveBaseSha,
        aheadCount,
        behindCount,
        hasChanges,
        mainDiverged,
        hasMergeConflicts,
        commits,
        migrations,
    }
}

function parseOpenPullRequest(value: unknown): OpenPullRequest | null {
    if (typeof value !== 'object' || value === null) return null
    if (!('number' in value) || typeof value.number !== 'number') return null
    if (!('title' in value) || typeof value.title !== 'string') return null
    if (!('draft' in value) || typeof value.draft !== 'boolean') return null

    const body = 'body' in value && typeof value.body === 'string' ? value.body : null
    const htmlUrl =
        'html_url' in value && typeof value.html_url === 'string' ? value.html_url : undefined

    return {
        number: value.number,
        title: value.title,
        body,
        draft: value.draft,
        html_url: htmlUrl,
    }
}

function parseOpenPullRequestList(value: unknown): Array<OpenPullRequest> {
    if (!Array.isArray(value)) throw new Error('Expected array response from GitHub pulls API')
    const prs: Array<OpenPullRequest> = []
    for (const item of value) {
        const pr = parseOpenPullRequest(item)
        if (pr) prs.push(pr)
    }
    return prs
}

function requireOpenPullRequest(value: unknown): OpenPullRequest {
    const pr = parseOpenPullRequest(value)
    if (!pr) throw new Error('Unexpected response when creating release PR')
    return pr
}

async function sendGithubRequest(
    fetchFn: typeof fetch,
    token: string | undefined,
    apiPath: string,
    init: RequestInit = {},
): Promise<Response> {
    const headers = new Headers({
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'liry24-release-pr',
    })
    if (token) headers.set('Authorization', `Bearer ${token}`)
    if (init.body) headers.set('Content-Type', 'application/json')

    const response = await fetchFn(`https://api.github.com${apiPath}`, {
        ...init,
        headers,
    })

    if (!response.ok) {
        const text = await response.text()
        throw new Error(
            `GitHub ${init.method ?? 'GET'} ${apiPath} -> ${response.status} ${response.statusText}: ${text}`,
        )
    }

    return response
}

async function githubRequest<T>(
    fetchFn: typeof fetch,
    token: string | undefined,
    apiPath: string,
    parse: (value: unknown) => T,
    init: RequestInit = {},
): Promise<T> {
    const response = await sendGithubRequest(fetchFn, token, apiPath, init)
    const bodyText = await response.text()
    const parsed: unknown = bodyText ? JSON.parse(bodyText) : undefined
    return parse(parsed)
}

async function githubMutate(
    fetchFn: typeof fetch,
    token: string | undefined,
    apiPath: string,
    init: RequestInit,
): Promise<void> {
    await sendGithubRequest(fetchFn, token, apiPath, init)
}

export async function syncReleasePr(options: {
    state: ReleaseState
    repo: RepositorySlug
    previewUrl: string
    token?: string
    dryRun?: boolean
    fetchFn?: typeof fetch
}): Promise<SyncReleasePrResult> {
    const fetchFn = options.fetchFn ?? globalThis.fetch
    const dryRun = options.dryRun ?? false
    const { owner, repo } = options.repo
    const { state } = options

    const query = new URLSearchParams({
        state: 'open',
        head: `${owner}:${state.headBranch}`,
        base: state.baseBranch,
        per_page: '10',
    })
    const openPrs = await githubRequest(
        fetchFn,
        options.token,
        `/repos/${owner}/${repo}/pulls?${query.toString()}`,
        parseOpenPullRequestList,
    )
    const existingPr = openPrs[0]

    if (!state.hasChanges) {
        if (existingPr?.draft) {
            if (!dryRun) {
                if (!options.token)
                    throw new Error('GITHUB_TOKEN is required to close an empty draft release PR')

                await githubMutate(
                    fetchFn,
                    options.token,
                    `/repos/${owner}/${repo}/issues/${existingPr.number}/comments`,
                    {
                        method: 'POST',
                        body: JSON.stringify({
                            body: `Closing automatically because \`${state.headBranch}\` currently has no unreleased changes compared to \`${state.baseBranch}\`.`,
                        }),
                    },
                )
                await githubMutate(
                    fetchFn,
                    options.token,
                    `/repos/${owner}/${repo}/pulls/${existingPr.number}`,
                    {
                        method: 'PATCH',
                        body: JSON.stringify({ state: 'closed' }),
                    },
                )
            }
            return {
                action: 'closed',
                dryRun,
                prNumber: existingPr.number,
                title: existingPr.title,
            }
        }

        return {
            action: 'noop',
            dryRun,
            prNumber: existingPr?.number,
            title: existingPr?.title,
        }
    }

    const generatedSection = renderGeneratedSection(state, options.repo, options.previewUrl)
    const body = truncateReleaseBody(mergeReleaseBody(existingPr?.body, generatedSection))

    if (existingPr) {
        if ((existingPr.body ?? '') === body) {
            return {
                action: 'unchanged',
                dryRun,
                prNumber: existingPr.number,
                title: existingPr.title,
                body,
            }
        }

        if (!dryRun) {
            if (!options.token) throw new Error('GITHUB_TOKEN is required to update the release PR')

            await githubMutate(
                fetchFn,
                options.token,
                `/repos/${owner}/${repo}/pulls/${existingPr.number}`,
                {
                    method: 'PATCH',
                    body: JSON.stringify({ body }),
                },
            )
        }

        return {
            action: 'updated',
            dryRun,
            prNumber: existingPr.number,
            title: existingPr.title,
            body,
        }
    }

    const title = `Release ${state.headBranch} to ${state.baseBranch}`
    let createdNumber: number | undefined

    if (!dryRun) {
        if (!options.token) throw new Error('GITHUB_TOKEN is required to create the release PR')

        const created = await githubRequest(
            fetchFn,
            options.token,
            `/repos/${owner}/${repo}/pulls`,
            requireOpenPullRequest,
            {
                method: 'POST',
                body: JSON.stringify({
                    title,
                    head: state.headBranch,
                    base: state.baseBranch,
                    body,
                    draft: true,
                }),
            },
        )
        createdNumber = created.number
    }

    return {
        action: 'created',
        dryRun,
        prNumber: createdNumber,
        title,
        body,
    }
}

export async function runCli(argv: ReadonlyArray<string>): Promise<number> {
    const dryRun =
        argv.includes('--dry-run') || process.env.DRY_RUN === '1' || process.env.DRY_RUN === 'true'
    const token = process.env.GITHUB_TOKEN?.trim() || undefined

    if (!dryRun && !token) {
        process.stderr.write('GITHUB_TOKEN is required unless DRY_RUN is enabled.\n')
        return 1
    }

    const repoEnv = process.env.GITHUB_REPOSITORY?.trim()
    let repo: RepositorySlug
    if (repoEnv?.includes('/')) {
        const [owner, name] = repoEnv.split('/')
        if (!owner || !name) throw new Error(`Invalid GITHUB_REPOSITORY: ${repoEnv}`)
        repo = { owner, repo: name }
    } else repo = parseRepositoryFromRemote(defaultGitRunner(['remote', 'get-url', 'origin']))

    const baseBranch = process.env.RELEASE_BASE_BRANCH?.trim() || DEFAULT_BASE_BRANCH
    const headBranch = process.env.RELEASE_HEAD_BRANCH?.trim() || DEFAULT_HEAD_BRANCH
    const previewUrl = process.env.RELEASE_PREVIEW_URL?.trim() || DEFAULT_PREVIEW_URL

    const state = inspectReleaseState({ baseBranch, headBranch })
    const result = await syncReleasePr({
        state,
        repo,
        previewUrl,
        token,
        dryRun,
    })

    process.stdout.write(
        `Release PR result: action=${result.action}${result.prNumber ? ` pr=#${result.prNumber}` : ''}${result.dryRun ? ' (dry-run)' : ''}\n`,
    )

    if (dryRun && result.body) {
        if (result.title) process.stdout.write(`Title: ${result.title}\n`)
        process.stdout.write(`\n${result.body}\n`)
    }

    return 0
}

const entryArg = process.argv[1]
const isMain =
    entryArg !== undefined && import.meta.url === pathToFileURL(path.resolve(entryArg)).href

if (isMain) {
    const exitCode = await runCli(process.argv.slice(2))
    process.exitCode = exitCode
}
