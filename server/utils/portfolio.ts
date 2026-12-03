import content from '#server/content'

export const portfolioListModels = [
    'works',
    'arts',
    'careers',
    'skills',
    'socials',
] as const satisfies ReadonlyArray<PortfolioCollectionName>

export type PortfolioListModel = (typeof portfolioListModels)[number]

type PortfolioCollectionLoaderMap = {
    [K in PortfolioListModel]: () => Promise<Array<PortfolioItem<K>>>
}

const portfolioCollectionLoaders: PortfolioCollectionLoaderMap = {
    works: () => listAllCollectionItems(content.collection('works'), getContentReadRef()),
    arts: () => listAllCollectionItems(content.collection('arts'), getContentReadRef()),
    careers: () => listAllCollectionItems(content.collection('careers'), getContentReadRef()),
    skills: () => listAllCollectionItems(content.collection('skills'), getContentReadRef()),
    socials: () => listAllCollectionItems(content.collection('socials'), getContentReadRef()),
}

export async function listSortedPortfolioCollection<TName extends PortfolioListModel>(
    name: TName,
): Promise<Array<PortfolioItem<TName>>> {
    const items = await portfolioCollectionLoaders[name]()
    items.sort((a, b) => a.data.order - b.data.order || a.id.localeCompare(b.id))
    return items.map(({ id, data }) => ({ id, data }))
}

export async function getPublishedGameStatsPage(): Promise<GameStatsPage> {
    const items = await listAllCollectionItems(content.collection('gameStats'), getContentReadRef())
    items.sort((a, b) => a.data.order - b.data.order || a.id.localeCompare(b.id))

    const referencedIds = new Set(items.map((item) => item.data.game))
    const games = await gameCatalog().byIds([...referencedIds])
    const gameDisplays = games
        .sort((a, b) => a.data.order - b.data.order || a.id.localeCompare(b.id))
        .map(({ id, data: { slug, name, cover, icon, primaryMetric, metrics } }) => ({
            id,
            data: { slug, name, cover, icon, primaryMetric, metrics },
        }))
    return {
        items: items.map(({ id, data }) => ({ id, data })),
        total: items.length,
        games: gameDisplays,
    }
}

const postTimestamp = (entry: { data: PostData; updatedAt?: string | null }) =>
    Date.parse(entry.data.authoredAt ?? entry.updatedAt ?? '') || 0

export async function buildPublishedPostCardsPage(options: {
    limit: number
    offset: number
    filterGame?: GameCatalogItem
    snapshot?: Awaited<ReturnType<typeof getPublishedPostsSnapshot>>
}): Promise<PostCardsPage> {
    const catalog = gameCatalog()
    const snapshot = options.snapshot ?? (await getPublishedPostsSnapshot())
    const revision = snapshot.revision
    if (!revision) {
        return {
            items: [],
            total: 0,
            games: options.filterGame ? gameMentionDataBySlug([options.filterGame]) : {},
        }
    }

    const collection = content.collection('posts')
    const filterGame = options.filterGame
    const selected = filterGame
        ? snapshot.items.filter((entry) => entry.data.gameMentions.includes(filterGame.id))
        : [...snapshot.items]
    selected.sort((a, b) => postTimestamp(b) - postTimestamp(a) || a.id.localeCompare(b.id))

    const pageSummaries = selected.slice(options.offset, options.offset + options.limit)
    const page = await Promise.all(
        pageSummaries.map(async (summary) => {
            const full = await collection.get(summary.id, { revision })
            const updatedAt = full?.updatedAt ?? summary.updatedAt ?? undefined
            return {
                id: summary.id,
                url: full?.url ?? summary.url ?? null,
                data: full?.data ?? summary.data,
                body: full?.body ?? '',
                digest: full?.digest,
                publishedAt: updatedAt,
                updatedAt,
            }
        }),
    )

    const gameIds = new Set(page.flatMap(({ data }) => data.gameMentions))
    if (filterGame) gameIds.add(filterGame.id)
    const [items, games] = await Promise.all([
        postCards(page, getParsedPostContent),
        catalog.byIds([...gameIds]),
    ])
    return {
        items,
        total: selected.length,
        games: gameMentionDataBySlug(games),
    }
}
