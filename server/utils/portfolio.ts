import { markdownPlainText } from '@liry24/ui/markdown-plain-text'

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
    if (name === 'works') {
        return items.map(({ id, data }) => {
            const excerpt =
                'description' in data && typeof data.description === 'string' && data.description
                    ? markdownPlainText(data.description)
                    : undefined
            return excerpt ? { id, data, excerpt } : { id, data }
        })
    }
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
    const previewActive = isContentPreviewActive()
    const loadCard = (summary: (typeof pageSummaries)[number]): Promise<PostCard> => {
        if (!previewActive) {
            const cached = snapshot.cards.get(summary.id)
            if (cached) return cached
        }

        const pending = (async () => {
            const full = await collection.get(summary.id, { revision })
            const updatedAt = full?.updatedAt ?? summary.updatedAt ?? undefined
            const [card] = await postCards(
                [
                    {
                        id: summary.id,
                        url: full?.url ?? summary.url ?? null,
                        data: full?.data ?? summary.data,
                        body: full?.body ?? '',
                        digest: full?.digest,
                        publishedAt: updatedAt,
                        updatedAt,
                    },
                ],
                getParsedPostContent,
            )
            if (!card) throw new Error(`Failed to build post card for ${summary.id}`)
            return card
        })().catch((error: unknown) => {
            if (snapshot.cards.get(summary.id) === pending) snapshot.cards.delete(summary.id)
            throw error
        })

        if (!previewActive) snapshot.cards.set(summary.id, pending)
        return pending
    }

    const items = await Promise.all(pageSummaries.map(loadCard))
    const gameIds = new Set(items.flatMap((card) => card.gameMentions))
    if (filterGame) gameIds.add(filterGame.id)
    const games = await catalog.byIds([...gameIds])

    return {
        items,
        total: selected.length,
        games: gameMentionDataBySlug(games),
    }
}
