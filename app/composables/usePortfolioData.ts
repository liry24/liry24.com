type PortfolioModel = Exclude<PortfolioCollectionName, 'gameStats'>
type HomePortfolioCollectionKey = Exclude<PortfolioModel, 'works'>

type PortfolioDataGuards = {
    [K in PortfolioModel]: (data: CollectionDocumentData) => data is PortfolioItem<K>['data']
}

const portfolioDataGuards: PortfolioDataGuards = {
    works: (data): data is WorkData => 'style' in data,
    arts: (data): data is ArtData => 'images' in data,
    careers: (data): data is CareerData => 'company' in data,
    skills: (data): data is SkillData => 'name' in data,
    socials: (data): data is SocialData => 'label' in data,
}

const isHomePortfolioCollectionKey = (model: PortfolioModel): model is HomePortfolioCollectionKey =>
    model !== 'works'

const isPortfolioCollectionResponse = (value: unknown): value is PortfolioCollectionResponse =>
    typeof value === 'object' &&
    value !== null &&
    'items' in value &&
    Array.isArray(value.items) &&
    'total' in value &&
    typeof value.total === 'number'

const isHomePortfolioResponse = (value: unknown): value is HomePortfolioResponse =>
    typeof value === 'object' &&
    value !== null &&
    'arts' in value &&
    Array.isArray(value.arts) &&
    'socials' in value &&
    Array.isArray(value.socials) &&
    'careers' in value &&
    Array.isArray(value.careers) &&
    'skills' in value &&
    Array.isArray(value.skills)

const emptyPortfolioCollection = (): PortfolioCollectionResponse => ({ items: [], total: 0 })

export const usePortfolioData = async <Name extends PortfolioModel>(model: Name) => {
    const path: `/api/portfolio/${PortfolioModel}` = `/api/portfolio/${model}`
    const isModelData = portfolioDataGuards[model]

    const asyncData = await useFetch<PortfolioCollectionResponse>(path, {
        key: `portfolio:${model}`,
        default: emptyPortfolioCollection,
        getCachedData(key, nuxtApp) {
            const cached: unknown = nuxtApp.payload.data[key] ?? nuxtApp.static.data[key]
            if (isPortfolioCollectionResponse(cached)) return cached

            if (isHomePortfolioCollectionKey(model)) {
                const home: unknown = nuxtApp.payload.data['portfolio:home']
                if (isHomePortfolioResponse(home)) {
                    const items = home[model]
                    return { items, total: items.length }
                }
            }

            return undefined
        },
    })

    const data = computed<Array<PortfolioItem<Name>>>(() =>
        (asyncData.data.value?.items ?? []).flatMap((item) =>
            isModelData(item.data) ? [{ id: item.id, data: item.data }] : [],
        ),
    )

    return {
        data,
        status: asyncData.status,
        error: asyncData.error,
        refresh: asyncData.refresh,
    }
}

export function groupGameStatPeriods(page: GameStatsPage | null | undefined): Array<StatGameEntry> {
    if (!page?.games.length) return []

    const periodsByGame = new Map<string, Array<GamePeriod>>()
    for (const period of page.items) {
        const list = periodsByGame.get(period.data.game)
        if (list) list.push(period.data)
        else periodsByGame.set(period.data.game, [period.data])
    }

    return page.games.map((game) => ({
        id: game.id,
        data: game.data,
        periods: periodsByGame.get(game.id) ?? [],
    }))
}
