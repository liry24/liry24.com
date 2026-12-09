import type { Session } from 'better-auth'

export const useAdminSessions = () => {
    const { session, signOut } = useAppSession()
    const sessions = ref<Array<Session>>([])
    const busy = ref(false)
    let generation = 0
    let activeWrite = false

    async function run(token?: string, all = false) {
        const isWrite = Boolean(token || all)
        if (isWrite && activeWrite) return
        if (!isWrite && busy.value && activeWrite) return

        const sessionId = session.value?.id
        const currentGeneration = ++generation
        busy.value = true
        if (isWrite) activeWrite = true

        try {
            if (all) {
                const result = await authClient.revokeOtherSessions()
                if (result.error)
                    throw new Error(result.error.message || 'Could not revoke sessions.')
            } else if (token) {
                const result = await authClient.revokeSession({ token })
                if (result.error)
                    throw new Error(result.error.message || 'Could not revoke session.')
            }
            const result = await authClient.listSessions()
            if (result.error) throw new Error(result.error.message || 'Could not list sessions.')

            if (currentGeneration === generation && sessionId === session.value?.id)
                sessions.value = result.data ?? []
        } catch {
            if (currentGeneration === generation && sessionId === session.value?.id) {
                toastAdminError(
                    'Could not update sessions. Please try again.',
                    'Could not update sessions. Please try again.',
                )
            }
        } finally {
            if (isWrite) activeWrite = false
            if (currentGeneration === generation) busy.value = false
        }
    }

    watch(
        () => session.value?.id,
        (nextId, prevId) => {
            generation += 1
            sessions.value = []
            busy.value = false
            if (nextId && nextId !== prevId) void run()
        },
        { flush: 'sync' },
    )

    onMounted(() => {
        void run()
    })

    return {
        sessions,
        busy,
        current: session,
        refresh: () => run(),
        revoke: (token: string) => run(token),
        revokeOthers: () => run(undefined, true),
        signOut,
    }
}
