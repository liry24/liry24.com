import { z } from 'zod'

const gameSearchQuerySchema = z.object({
    q: z.coerce.string().trim().max(100).optional().default(''),
    slug: z
        .union([
            z.string().regex(gameSlugPattern),
            z.array(z.string().regex(gameSlugPattern)).max(100),
        ])
        .optional(),
})

function isUnconfiguredIgdbError(error: unknown): boolean {
    if (!error || typeof error !== 'object') return false

    if ('status' in error && error.status === 503) return true

    return 'statusCode' in error && error.statusCode === 503
}

export default defineEventHandler(async (event): Promise<GameSearchResponse> => {
    const session = await requireAdminSession(event)
    const parsedQuery = gameSearchQuerySchema.safeParse(getQuery(event))
    if (!parsedQuery.success)
        throw createError({ status: 400, statusText: 'Invalid game search query' })

    const query = parsedQuery.data.q
    const rawSlug = parsedQuery.data.slug
    const slugs = Array.isArray(rawSlug) ? rawSlug : rawSlug ? [rawSlug] : []
    const numericId = /^\d+$/.test(query) ? Number(query) : 0
    const id = Number.isSafeInteger(numericId) && numericId > 0 ? numericId : undefined
    const catalog = gameCatalog()
    const docs: Array<GameCatalogItem> = slugs.length
        ? await catalog.bySlugs(slugs)
        : await catalog.list()

    const lowerQuery = query.toLowerCase()
    const saved: Array<GameSearchResult> = []

    for (const doc of docs) {
        const { igdbId, slug, name, cover, icon } = doc.data
        saved.push({
            id: doc.id,
            igdbId,
            slug,
            name,
            cover: cover ?? null,
            icon: icon ?? null,
        })
    }

    if (slugs.length) return { games: saved, warning: '' }

    const sortGames = (a: GameSearchResult, b: GameSearchResult) =>
        Number(id !== undefined && b.igdbId === id) - Number(id !== undefined && a.igdbId === id) ||
        Number(b.slug === lowerQuery) - Number(a.slug === lowerQuery) ||
        a.name.localeCompare(b.name)

    const limited = saved
        .filter(
            (game) =>
                (id !== undefined && game.igdbId === id) ||
                game.name.toLowerCase().includes(lowerQuery) ||
                game.slug.includes(lowerQuery),
        )
        .sort(sortGames)
        .slice(0, 100)
    if (!query) return { games: limited, warning: '' }

    await requireRateLimit(event.req, 'adminIgdbSearch', {
        limit: 60,
        window: '60s',
        key: session.user.id,
    })

    try {
        const remoteQueries =
            id === undefined
                ? [queryIgdbWithSource({ search: query })]
                : [queryIgdbWithSource({ id }), queryIgdbWithSource({ search: query })]
        const remoteResults = await Promise.all(remoteQueries)
        const remote = remoteResults.flatMap((result) => result.games)
        const source = remoteResults[0]?.source
        if (
            gameSlugPattern.test(lowerQuery) &&
            lowerQuery.includes('-') &&
            !limited.some((game) => game.slug === lowerQuery) &&
            !remote.some((game) => game.slug === lowerQuery)
        ) {
            const exact = await queryIgdbWithSource({ slug: lowerQuery })
            remote.push(...exact.games)
        }
        const canonical = new Map(saved.map((game) => [game.igdbId, game]))
        const matches = new Map(limited.map((game) => [game.igdbId, game]))
        for (const game of remote) matches.set(game.igdbId, canonical.get(game.igdbId) ?? game)

        return {
            games: [...matches.values()].sort(sortGames),
            warning: '',
            source,
        }
    } catch (error) {
        return {
            games: limited,
            warning: isUnconfiguredIgdbError(error)
                ? 'IGDB search is not configured. Saved games are still available.'
                : 'IGDB search is unavailable. Saved games are still available.',
        }
    }
})
