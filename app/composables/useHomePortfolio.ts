const emptyHomePortfolio = (): HomePortfolioResponse => ({
    arts: [],
    socials: [],
    careers: [],
    skills: [],
    gameStats: { items: [], total: 0, games: [] },
    posts: { items: [], total: 0, games: {} },
})

export const useHomePortfolio = async () => {
    const asyncData = useFetch<HomePortfolioResponse>('/api/portfolio/home', {
        key: 'portfolio:home',
        default: emptyHomePortfolio,
    })

    const home = computed(() => asyncData.data.value ?? emptyHomePortfolio())

    // Register injection synchronously before `await` so Vue preserves setup instance context.
    provide(
        postGameMentionsKey,
        computed(() => home.value.posts.games ?? {}),
    )

    await asyncData

    const arts = computed(() => home.value.arts)
    const socials = computed(() => home.value.socials)
    const careers = computed(() => home.value.careers)
    const skills = computed(() => home.value.skills)
    const posts = computed(() => home.value.posts.items)
    const statGames = computed(() => groupGameStatPeriods(home.value.gameStats))

    const findStatGameBySlug = (slug: string | undefined): StatGameEntry | undefined =>
        slug ? statGames.value.find((entry) => entry.data.slug === slug) : undefined

    return {
        data: asyncData.data,
        status: asyncData.status,
        error: asyncData.error,
        refresh: asyncData.refresh,
        arts,
        socials,
        careers,
        skills,
        posts,
        statGames,
        findStatGameBySlug,
    }
}
