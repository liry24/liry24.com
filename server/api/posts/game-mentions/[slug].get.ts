export default defineEventHandler(async (event): Promise<GameMentionData | Response | null> => {
    const slug = getRouterParam(event, 'slug')
    if (!slug || !gameSlugPattern.test(slug)) return null

    const game = await gameCatalog().bySlug(slug)
    if (!game) {
        if (!isContentPreviewActive())
            event.res.headers.set('Cache-Control', 'public, max-age=0, s-maxage=30')
        return null
    }

    if (applyPublicCacheHeaders(event, `game-mention-${game.id}-v${game.version}`))
        return notModifiedResponse(event)

    const { name, icon, cover } = game.data
    return { slug, name, icon, cover }
})
