export default defineEventHandler(async (event): Promise<HomePortfolioResponse | Response> => {
    const revision = await getPublishedRevision()
    if (applyPublicCacheHeaders(event, `portfolio-home-${revision ?? 'empty'}`))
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
