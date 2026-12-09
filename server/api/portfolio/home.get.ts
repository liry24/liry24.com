export default defineEventHandler(async (event): Promise<HomePortfolioResponse | Response> => {
    const [revision, catalogRev] = await Promise.all([
        getPublishedRevision(),
        gameCatalog().revision(),
    ])
    if (applyPublicCacheHeaders(event, `portfolio-home-${revision ?? 'empty'}-g${catalogRev}`))
        return notModifiedResponse(event)

    const [arts, socials, careers, skills, gameStats, posts] = await Promise.all([
        listSortedPortfolioCollection('arts'),
        listSortedPortfolioCollection('socials'),
        listSortedPortfolioCollection('careers'),
        listSortedPortfolioCollection('skills'),
        getPublishedGameStatsPage(),
        buildPublishedPostCardsPage({ limit: 4, offset: 0 }),
    ])

    return {
        arts,
        socials,
        careers,
        skills,
        gameStats,
        posts,
    }
})
