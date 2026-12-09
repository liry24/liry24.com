type PortfolioModel = Exclude<PortfolioCollectionName, 'gameStats'>

type HomeCollectionReaderMap = {
    [K in PortfolioModel]: (
        home: HomePortfolioResponse,
    ) => PortfolioCollectionResponse<K> | undefined
}

const readHomeCollection: HomeCollectionReaderMap = {
    works: () => undefined,
    arts: (home) => ({ items: home.arts, total: home.arts.length }),
    careers: (home) => ({ items: home.careers, total: home.careers.length }),
    skills: (home) => ({ items: home.skills, total: home.skills.length }),
    socials: (home) => ({ items: home.socials, total: home.socials.length }),
}

const isPortfolioCollectionResponse = <Name extends PortfolioModel>(
    value: unknown,
): value is PortfolioCollectionResponse<Name> =>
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

const emptyPortfolioCollection = <
    Name extends PortfolioModel,
>(): PortfolioCollectionResponse<Name> => ({
    items: [],
    total: 0,
})

export const usePortfolioData = async <Name extends PortfolioModel>(model: Name) => {
    const path: `/api/portfolio/${PortfolioModel}` = `/api/portfolio/${model}`

    const asyncData = await useFetch<PortfolioCollectionResponse<Name>>(path, {
        key: `portfolio:${model}`,
        default: () => emptyPortfolioCollection<Name>(),
        getCachedData(key, nuxtApp) {
            const cached: unknown = nuxtApp.payload.data[key] ?? nuxtApp.static.data[key]
            if (isPortfolioCollectionResponse<Name>(cached)) return cached

            const home: unknown = nuxtApp.payload.data['portfolio:home']
            if (isHomePortfolioResponse(home)) return readHomeCollection[model](home)

            return undefined
        },
    })

    const data = computed<Array<PortfolioItem<Name>>>(() => asyncData.data.value?.items ?? [])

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
