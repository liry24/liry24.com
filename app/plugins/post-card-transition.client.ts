const transitionType = 'post-cards'
const activeTransition = `:active-view-transition-type(${transitionType})`

export default defineNuxtPlugin({
    name: 'post-card-transition',
    dependsOn: ['nuxt:router'],
    enforce: 'pre',
    setup(nuxtApp) {
        if (!document.startViewTransition || !CSS.supports(`selector(${activeTransition})`)) return

        const router = useRouter()
        const scrollPositions = new WeakMap<object, ScrollToOptions | null>()

        addRouteMiddleware(
            'post-card-transition',
            (to, from) => {
                const home = from.path === '/' ? from : to
                const posts = from.path === '/' ? to : from
                if (home.path !== '/' || posts.path !== '/posts' || to.hash) return
                if (
                    posts.query.game !== undefined ||
                    window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
                    !document.querySelector('[data-shared-post-card]')
                )
                    return

                to.meta.viewTransition = { enabled: true, types: [transitionType] }
                to.meta.pageTransition = false
                scrollPositions.set(to, null)
            },
            { global: true },
        )

        nuxtApp.hook('app:mounted', () => {
            const scrollBehavior = router.options.scrollBehavior
            router.options.scrollBehavior = (to, from, savedPosition) => {
                if (scrollPositions.has(to) && document.documentElement.matches(activeTransition)) {
                    scrollPositions.set(to, savedPosition ?? { left: 0, top: 0 })
                    return false
                }
                return scrollBehavior?.(to, from, savedPosition)
            }
        })

        // Apply the router's scroll position before Nuxt releases the new snapshot.
        nuxtApp.hook('page:finish', () => {
            const route = router.currentRoute.value
            const position = scrollPositions.get(route)
            if (!position) return

            scrollPositions.delete(route)
            window.scrollTo({ ...position, behavior: 'instant' })
        })
    },
})
