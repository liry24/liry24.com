export const useAppSession = () => {
    const nuxt = useNuxtApp()
    if (import.meta.server) {
        const event = useRequestEvent()
        if (event?.context && 'adminSession' in event.context && event.context.adminSession) {
            const seed = useState<unknown>('vitehub:auth:session')
            if (seed.value === undefined) seed.value = event.context.adminSession
        }
    }
    const native = useUserSession()
    const isLocalAdmin = computed(
        () => import.meta.dev && native.user.value?.id === localAdminUserId,
    )

    return {
        load: async () => {
            if (native.ready.value) return

            await native.refresh()
        },
        user: native.user,
        session: native.session,
        isLocalAdmin,
        signOut: async () => {
            try {
                await nuxt.runWithContext(() => clearNuxtData((key) => key.startsWith('admin-')))
                await native.signOut({ redirectTo: '/' })
            } catch (error) {
                const toast = useToast()
                toast.add({
                    title: 'Sign-out failed',
                    description: error instanceof Error ? error.message : 'Could not sign out.',
                    color: 'error',
                })
                throw error
            }
        },
    }
}
