import { z } from 'zod'

export default defineEventHandler(async (event): Promise<PostCardsPage | Response> => {
    const parsed = z
        .object({
            game: z.string().regex(gameSlugPattern).optional(),
            limit: z.coerce.number().int().min(1).max(100).default(20),
            offset: z.coerce.number().int().nonnegative().default(0),
        })
        .safeParse(getQuery(event))
    if (!parsed.success) throw createError({ status: 400, statusText: 'Invalid post query' })

    const input = parsed.data
    const catalog = gameCatalog()
    const [filterGame, catalogRev] = await Promise.all([
        input.game ? catalog.bySlug(input.game) : Promise.resolve(undefined),
        catalog.revision(),
    ])
    if (input.game && !filterGame) {
        if (applyPublicCacheHeaders(event, `post-cards-missing-${input.game}-g${catalogRev}`))
            return notModifiedResponse(event)
        return { items: [], total: 0, games: {} }
    }

    const snapshot = await getPublishedPostsSnapshot()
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
