export default defineNuxtRouteMiddleware(async (to) => {
    to.meta.pageTransition = false
    const signInError = to.query[pocketIdErrorParam]
    if (signInError !== undefined) {
        if (import.meta.client && useNuxtApp().isHydrating && useError().value) return

        const unavailable = signInError === 'unavailable'
        throw createError({
            status: unavailable ? 503 : 403,
            statusText: unavailable
                ? 'Could not start Pocket ID sign-in'
                : 'Could not sign in with Pocket ID',
            data: { retryAdminPath: pocketIdRetryPath(to.fullPath) },
        })
    }
    const verifiedPath = useState('admin-ssr-path', () => '')
    if (import.meta.server) {
        // The Nitro sign-in middleware has already authorized this request.
        verifiedPath.value = to.path
        return
    }

    const nuxt = useNuxtApp()
    if (
        nuxt.isHydrating &&
        nuxt.payload.serverRendered &&
        !useError().value &&
        verifiedPath.value === to.path
    ) {
        verifiedPath.value = ''
        return
    }

    const native = useUserSession()
    const current = await native.refresh()
    if (native.error.value) {
        throw createError({
            status: 500,
            statusText: native.error.value.message || 'Could not verify session',
        })
    }
    if (!current?.user) return navigateTo(to.fullPath, { external: true })

    if (current.user.role !== 'admin')
        throw createError({ status: 403, statusText: 'Access denied' })
})
