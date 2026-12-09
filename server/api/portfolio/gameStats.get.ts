export default defineEventHandler(async (event): Promise<GameStatsPage | Response> => {
    const [revision, catalogRev] = await Promise.all([
        getPublishedRevision(),
        gameCatalog().revision(),
    ])
    if (applyPublicCacheHeaders(event, `portfolio-gameStats-${revision ?? 'empty'}-g${catalogRev}`))
        return notModifiedResponse(event)

    return await getPublishedGameStatsPage()
})
