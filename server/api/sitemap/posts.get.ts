import content from '#server/content'

export default defineSitemapEventHandler(async () => {
    const posts = await listAllCollectionItems(content.collection('posts'), 'published')
    const urls: Array<{ loc: string; lastmod?: string }> = []
    for (const doc of posts) {
        if (!doc.url || doc.data.seo?.noindex) continue

        urls.push({ loc: doc.url, lastmod: doc.data.authoredAt ?? doc.updatedAt ?? undefined })
    }
    return urls
})
