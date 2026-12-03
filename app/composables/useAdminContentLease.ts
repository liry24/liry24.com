import type { ContentDocumentSessions, ContentSession } from 'vite-hub/content'

type AdminLeaseAction =
    | { action: 'acquire'; session: string; takeover?: boolean }
    | { action: 'report'; session: string; kind: 'view' | 'edit'; input?: boolean }
    | { action: 'release'; session: string }

function leaseEndpoint(collection: ContentCollectionName, id: string) {
    return `/api/admin/content/${encodeURIComponent(collection)}/${encodeURIComponent(id)}/session`
}

async function postLeaseAction(
    collection: ContentCollectionName,
    id: string,
    body: AdminLeaseAction,
) {
    return await $fetch<ContentDocumentSessions>(leaseEndpoint(collection, id), {
        method: 'POST',
        body,
    })
}

export function useAdminContentLease(options: {
    collection: MaybeRefOrGetter<ContentCollectionName>
    id: MaybeRefOrGetter<string | undefined>
    active?: MaybeRefOrGetter<boolean>
}) {
    const toast = useToast()
    const sessionId = import.meta.client ? crypto.randomUUID() : ''
    const editing = ref(false)
    const holder = ref<ContentSession | null>(null)
    const takingOver = ref(false)

    const lockedByOther = computed(() =>
        Boolean(holder.value && holder.value.session !== sessionId && !editing.value),
    )

    let timer: ReturnType<typeof setTimeout> | undefined
    let dirtySinceReport = false
    let activeTarget: { collection: ContentCollectionName; id: string } | null = null
    let disposed = false

    const clearHeartbeat = () => {
        if (timer) {
            clearTimeout(timer)
            timer = undefined
        }
    }

    const scheduleHeartbeat = () => {
        clearHeartbeat()
        if (!import.meta.client || disposed || !activeTarget) return

        const interval = document.visibilityState === 'hidden' ? 60_000 : 15_000
        timer = setTimeout(() => {
            void sendReport()
        }, interval)
    }

    const applyState = (state: ContentDocumentSessions) => {
        editing.value = state.editing
        holder.value = state.holder
    }

    const acquire = async (
        target: { collection: ContentCollectionName; id: string },
        takeover = false,
    ) => {
        if (!import.meta.client || !sessionId || disposed) return
        try {
            const payload: AdminLeaseAction = {
                action: 'acquire',
                session: sessionId,
            }
            if (takeover) payload.takeover = true
            const state = await postLeaseAction(target.collection, target.id, payload)
            if (
                disposed ||
                activeTarget?.collection !== target.collection ||
                activeTarget?.id !== target.id
            )
                return
            applyState(state)
            scheduleHeartbeat()
        } catch (error) {
            if (takeover) {
                toast.add({
                    title: adminErrorMessage(error, 'Could not take over editing.'),
                    color: 'error',
                })
            }
        }
    }

    async function sendReport() {
        if (!import.meta.client || !sessionId || disposed || !activeTarget) return
        const target = activeTarget
        const input = dirtySinceReport
        dirtySinceReport = false
        try {
            const state = await postLeaseAction(target.collection, target.id, {
                action: 'report',
                session: sessionId,
                kind: editing.value ? 'edit' : 'view',
                input,
            })
            if (
                disposed ||
                activeTarget?.collection !== target.collection ||
                activeTarget?.id !== target.id
            )
                return
            applyState(state)
        } catch {
            if (input) dirtySinceReport = true
        } finally {
            scheduleHeartbeat()
        }
    }

    const releaseTarget = (
        target: { collection: ContentCollectionName; id: string } | null,
        keepalive = false,
    ) => {
        if (!import.meta.client || !sessionId || !target) return
        clearHeartbeat()
        dirtySinceReport = false
        holder.value = null
        editing.value = false
        const url = leaseEndpoint(target.collection, target.id)
        const payload = JSON.stringify({ action: 'release', session: sessionId })
        if (keepalive && typeof fetch === 'function') {
            void fetch(url, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: payload,
                keepalive: true,
                credentials: 'same-origin',
            }).catch(() => undefined)
            return
        }
        void $fetch(url, {
            method: 'POST',
            body: { action: 'release', session: sessionId },
        }).catch(() => undefined)
    }

    const target = computed<{ collection: ContentCollectionName; id: string } | null>(() => {
        const isActive = options.active === undefined ? true : Boolean(toValue(options.active))
        const rawId = toValue(options.id)?.trim()
        if (!isActive || !rawId) return null
        return { collection: toValue(options.collection), id: rawId }
    })

    if (import.meta.client) {
        watch(
            target,
            (next, previous) => {
                if (previous?.collection === next?.collection && previous?.id === next?.id) return
                if (activeTarget) releaseTarget(activeTarget)
                activeTarget = next
                if (next) void acquire(next)
            },
            { immediate: true },
        )

        const onVisibilityChange = () => {
            if (!activeTarget) return
            if (document.visibilityState === 'visible') void sendReport()
            else scheduleHeartbeat()
        }
        const onPageHide = () => {
            releaseTarget(activeTarget, true)
            activeTarget = null
        }
        document.addEventListener('visibilitychange', onVisibilityChange)
        window.addEventListener('pagehide', onPageHide)
        onBeforeUnmount(() => {
            disposed = true
            document.removeEventListener('visibilitychange', onVisibilityChange)
            window.removeEventListener('pagehide', onPageHide)
            releaseTarget(activeTarget)
            activeTarget = null
        })
    }

    const markInput = () => {
        if (!activeTarget) return
        dirtySinceReport = true
    }

    const takeover = async () => {
        if (!activeTarget || takingOver.value) return
        takingOver.value = true
        try {
            await acquire(activeTarget, true)
        } finally {
            takingOver.value = false
        }
    }

    const release = () => {
        releaseTarget(activeTarget)
        activeTarget = null
    }

    return {
        sessionId,
        editing,
        holder,
        lockedByOther,
        takingOver,
        markInput,
        takeover,
        release,
    }
}
