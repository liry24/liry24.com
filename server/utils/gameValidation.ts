import content from '#server/content'

export interface PostGameHint {
    slug: string
    igdbId: number
}

function invalidField(message: string): never {
    throw createError({ status: 400, statusText: message, message })
}

export async function resolvePostGames(
    title: string,
    body: string,
    mentionedGames?: Array<PostGameHint>,
): Promise<
    Pick<PostData, 'plainTitle' | 'gameMentions'> & {
        persistMissingGames: () => Promise<void>
    }
> {
    const slugs = await postGameSlugs(title, body)
    const catalog = gameCatalog()
    const gameDocs = await catalog.bySlugs(slugs)
    const bySlug = new Map(gameDocs.map((doc) => [doc.data.slug, doc]))
    const hints = new Map((mentionedGames ?? []).map((entry) => [entry.slug, entry.igdbId]))

    const missingSlugs = slugs.filter((slug) => !bySlug.has(slug))
    const remoteBySlug = new Map<string, GameSearchResult>()

    if (missingSlugs.length > 0) {
        const hintIds = [
            ...new Set(
                missingSlugs
                    .map((slug) => hints.get(slug))
                    .filter((id): id is number => id !== undefined),
            ),
        ]
        if (hintIds.length > 0) {
            const byIds = await queryIgdb({ ids: hintIds })
            const byIdMap = new Map(byIds.map((entry) => [entry.igdbId, entry]))
            for (const slug of missingSlugs) {
                const hintId = hints.get(slug)
                if (hintId === undefined) continue
                const matched = byIdMap.get(hintId)
                if (matched && matched.slug === slug) remoteBySlug.set(slug, matched)
            }
        }

        const unresolvedSlugs = missingSlugs.filter((slug) => !remoteBySlug.has(slug))
        if (unresolvedSlugs.length > 0) {
            const bySlugs = await queryIgdb({ slugs: unresolvedSlugs })
            for (const entry of bySlugs) remoteBySlug.set(entry.slug, entry)
        }
    }

    const remoteIgdbIds = [...new Set([...remoteBySlug.values()].map((entry) => entry.igdbId))]
    const existingByIgdbId = new Map(
        (await catalog.byIgdbIds(remoteIgdbIds)).map((doc) => [doc.data.igdbId, doc]),
    )

    const matchedIds: Array<string> = []
    const resolvedNames = new Map<string, string>()
    const missingRemote: Array<GameSearchResult> = []
    const seenMissingIgdbIds = new Set<number>()

    for (const slug of slugs) {
        const doc = bySlug.get(slug)
        if (doc) {
            matchedIds.push(doc.id)
            resolvedNames.set(slug, doc.data.name)
            continue
        }

        const remote = remoteBySlug.get(slug)
        if (!remote) invalidField('Choose a valid game for every game mention.')

        const existing = existingByIgdbId.get(remote.igdbId)
        if (existing) {
            matchedIds.push(existing.id)
            resolvedNames.set(slug, existing.data.name)
            continue
        }

        matchedIds.push(catalogGameId(remote.igdbId))
        resolvedNames.set(slug, remote.name)
        if (!seenMissingIgdbIds.has(remote.igdbId)) {
            seenMissingIgdbIds.add(remote.igdbId)
            missingRemote.push(remote)
        }
    }

    const plainTitle = gameTitleParts(title)
        .map((part) => {
            if (!part.slug) return part.text

            return resolvedNames.get(part.slug) ?? part.text
        })
        .join('')

    return {
        plainTitle,
        gameMentions: matchedIds,
        async persistMissingGames() {
            if (missingRemote.length === 0) return
            const existingNow = new Set(
                (await catalog.byIgdbIds(missingRemote.map((entry) => entry.igdbId))).map(
                    (doc) => doc.data.igdbId,
                ),
            )
            for (const remote of missingRemote)
                if (!existingNow.has(remote.igdbId)) await insertCatalogGame(remote)
        },
    }
}

export async function validateGameMetrics(options: {
    gameId?: string
    metrics: GameRecordData['metrics']
    primaryMetric?: string
    previousMetrics?: GameRecordData['metrics']
    ignoreDraftStatId?: string
}) {
    const { gameId, metrics, primaryMetric, previousMetrics, ignoreDraftStatId } = options
    const metricKeys = new Set(metrics.map((item) => item.key))
    if (metricKeys.size !== metrics.length) invalidField('Metric keys must be unique.')

    if (primaryMetric && !metrics.some((item) => item.key === primaryMetric))
        invalidField('Choose an existing metric.')

    for (const metric of metrics) {
        for (const position of metric.positions ?? []) {
            const issues = gameValueIssues([metric], [{ ...position, key: metric.key }])
            const firstIssue = issues[0]
            if (firstIssue) invalidField(firstIssue)
        }
    }

    if (!gameId || !previousMetrics) return

    const stats = content.collection('gameStats')
    const [draftHead, publishedHead] = await Promise.all([
        content.head('draft'),
        content.head('published'),
    ])
    const filter = { game: gameId }
    const sameHead = draftHead !== null && draftHead === publishedHead
    const draft = await listAllCollectionItems(stats, 'draft', draftHead ?? undefined, filter)
    const published = sameHead
        ? draft
        : await listAllCollectionItems(stats, 'published', publishedHead ?? undefined, filter)
    const relevantStats = [
        ...published,
        ...draft.filter((doc) => !ignoreDraftStatId || doc.id !== ignoreDraftStatId),
    ]
    const recordedKeys = new Set(
        relevantStats
            .filter((doc) => doc.data.game === gameId)
            .flatMap((doc) => (Array.isArray(doc.data.values) ? doc.data.values : []))
            .map((entry) =>
                entry &&
                typeof entry === 'object' &&
                'key' in entry &&
                typeof entry.key === 'string'
                    ? entry.key
                    : '',
            ),
    )
    for (const key of recordedKeys) {
        if (!key) continue

        const before = previousMetrics.find((metric) => metric.key === key)
        const after = metrics.find((metric) => metric.key === key)
        if (
            !after ||
            after.format !== before?.format ||
            (after.unit || '') !== (before?.unit || '')
        )
            invalidField(`Keep the key, format and unit of recorded metric ${key}.`)
    }
}

export async function validateGameSave(options: {
    id: string
    data: GameRecordData
    previous: GameRecordData
}) {
    const { id, data, previous } = options
    if (
        previous.igdbId !== data.igdbId ||
        previous.slug !== data.slug ||
        previous.name !== data.name
    )
        invalidField('IGDB identity cannot be edited.')

    await validateGameMetrics({
        gameId: id,
        metrics: data.metrics,
        primaryMetric: data.primaryMetric,
        previousMetrics: previous.metrics,
    })
}

export async function validateGameStatsSave(options: {
    id: string
    data: Omit<GameStatsRecordData, 'order'>
    game?: GameRecordData
    existing?: ReadonlyArray<{ id: string; data: GameStatsRecordData }>
}) {
    const { id, data } = options
    if (data.start && data.end && Date.parse(data.start) > Date.parse(data.end))
        invalidField('End must follow start.')

    const game = options.game ?? (await gameCatalog().get(data.game))?.data
    if (!game) invalidField('Choose a valid game.')

    const issues = gameValueIssues(game.metrics, data.values)
    const firstIssue = issues[0]
    if (firstIssue) invalidField(firstIssue)

    const existing =
        options.existing ??
        (await listAllCollectionItems(content.collection('gameStats'), 'draft', undefined, {
            game: data.game,
        }))
    for (const doc of existing) {
        if (doc.id === id) continue

        if (doc.data.game === data.game && doc.data.periodKey === data.periodKey)
            invalidField('A stat period with this game and periodKey already exists.')
    }
}

export async function validateGameRemoval(id: string) {
    const stats = content.collection('gameStats')
    const posts = content.collection('posts')
    const [draftHead, publishedHead] = await Promise.all([
        content.head('draft'),
        content.head('published'),
    ])
    const sameHead = draftHead !== null && draftHead === publishedHead
    const checks: Array<Promise<{ items: Array<unknown> }>> = [
        stats.list({
            ...(draftHead ? { revision: draftHead } : { ref: 'draft' }),
            filter: { game: id },
            limit: 1,
        }),
        posts.list({
            ...(draftHead ? { revision: draftHead } : { ref: 'draft' }),
            filter: { gameMentions: id },
            limit: 1,
        }),
    ]
    if (!sameHead) {
        checks.push(
            stats.list({
                ...(publishedHead ? { revision: publishedHead } : { ref: 'published' }),
                filter: { game: id },
                limit: 1,
            }),
            posts.list({
                ...(publishedHead ? { revision: publishedHead } : { ref: 'published' }),
                filter: { gameMentions: id },
                limit: 1,
            }),
        )
    }

    const pages = await Promise.all(checks)
    if (pages.some((page) => page.items.length > 0))
        throw createError({ status: 409, statusText: 'Game is referenced by Game Stats or Posts' })
}
