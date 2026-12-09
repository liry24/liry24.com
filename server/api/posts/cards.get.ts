import { z } from 'zod'

export default defineEventHandler(async (event): Promise<PostCardsPage | Response> => {
    const parsed = z
        .object({
            game: z.string().regex(gameSlugPattern).optional(),
            limit: z.coerce.number().int().min(1).max(1000).default(20),
            offset: z.coerce.number().int().nonnegative().default(0),
        })
        .safeParse(getQuery(event))
    if (!parsed.success) throw createError({ status: 400, statusText: 'Invalid post query' })

    const input = parsed.data
    const catalog = gameCatalog()
    const filterGame = input.game ? await catalog.bySlug(input.game) : undefined
    if (input.game && !filterGame) return { items: [], total: 0, games: {} }

    const [snapshot, catalogRev] = await Promise.all([
        getPublishedPostsSnapshot(),
        catalog.revision(),
    ])
    const revision = snapshot.revision
    const etag = `post-cards-${revision ?? 'empty'}-g${catalogRev}-${input.game ?? ''}-${input.limit}-${input.offset}`
    if (applyPublicCacheHeaders(event, etag)) return notModifiedResponse(event)

    return await buildPublishedPostCardsPage({
        limit: input.limit,
        offset: input.offset,
        filterGame,
        snapshot,
    })
})
