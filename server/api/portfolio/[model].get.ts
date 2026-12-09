export default defineEventHandler(async (event) => {
    const raw = getRouterParam(event, 'model')
    const name = portfolioListModels.find((entry) => entry === raw)
    if (!name) throw createError({ status: 404, statusText: 'Collection not found' })

    const revision = await getPublishedRevision()
    if (applyPublicCacheHeaders(event, `portfolio-${name}-${revision ?? 'empty'}`))
        return notModifiedResponse(event)

    const items = await listSortedPortfolioCollection(name)
    return { items, total: items.length }
})
