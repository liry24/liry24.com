import type { ContentDocumentSessions, ContentSession } from 'vite-hub/content'

type AdminLeaseAction =
    | { action: 'acquire'; session: string; takeover?: boolean }
    | { action: 'report'; session: string; kind: 'view' | 'edit'; input?: boolean }
    | { action: 'release'; session: string }

interface LeaseTarget {
    collection: ContentCollectionName
    id: string
}

const VISIBLE_HEARTBEAT_MS = 15_000
const HIDDEN_HEARTBEAT_MS = 60_000
const INITIAL_RETRY_MS = 5000
const MAX_RETRY_MS = 60_000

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
    const sessionId = import.meta.client ? crypto.randomUUID() : ''
    const editing = ref(false)
    const holder = ref<ContentSession | null>(null)
    const takingOver = ref(false)

    const lockedByOther = computed(() =>
        Boolean(holder.value && holder.value.session !== sessionId && !editing.value),
    )

    let dirtySinceReport = false
    let activeTarget: LeaseTarget | null = null
    let disposed = false
    let generation = 0
    let retryDelayMs = INITIAL_RETRY_MS
    let pendingRelease: Promise<void> | null = null
    let scheduledAction: 'report' | 'acquire' = 'report'
    const timerDelay = ref(VISIBLE_HEARTBEAT_MS)

    const { start: startTimer, stop: stopTimer } = useTimeoutFn(
        () => {
            if (!activeTarget || disposed) return
            if (scheduledAction === 'acquire') void acquire(activeTarget, false, generation)
            else void sendReport(generation)
        },
        timerDelay,
        { immediate: false },
    )

    const clearHeartbeat = () => {
        stopTimer()
    }

    const scheduleHeartbeat = (mode: 'report' | 'acquire' = 'report', delayOverride?: number) => {
        clearHeartbeat()
        if (!import.meta.client || disposed || !activeTarget) return

        scheduledAction = mode
        timerDelay.value =
            delayOverride ??
            (document.visibilityState === 'hidden' ? HIDDEN_HEARTBEAT_MS : VISIBLE_HEARTBEAT_MS)
        startTimer()
    }

    const isCurrent = (target: LeaseTarget, gen: number) =>
        !disposed &&
        gen === generation &&
        activeTarget?.collection === target.collection &&
        activeTarget?.id === target.id

    const applyState = (state: ContentDocumentSessions) => {
        editing.value = state.editing
        holder.value = state.holder
    }

    const acquire = async (target: LeaseTarget, takeover = false, gen = ++generation) => {
        if (!import.meta.client || !sessionId || disposed) return
        clearHeartbeat()

        if (pendingRelease) {
            try {
                await pendingRelease
            } catch {
                // Ignore release failures; proceed with acquire.
            }
        }
        if (!isCurrent(target, gen)) return

        try {
            const payload: AdminLeaseAction = {
                action: 'acquire',
                session: sessionId,
            }
            if (takeover) payload.takeover = true
            const state = await postLeaseAction(target.collection, target.id, payload)
            if (!isCurrent(target, gen)) return
            retryDelayMs = INITIAL_RETRY_MS
            applyState(state)
            scheduleHeartbeat('report')
        } catch (error) {
            if (takeover) toastAdminError(error, 'Could not take over editing.')
            if (!isCurrent(target, gen)) return
            const delay = retryDelayMs
            retryDelayMs = Math.min(retryDelayMs * 2, MAX_RETRY_MS)
            scheduleHeartbeat('acquire', delay)
        }
    }

    async function sendReport(gen = generation) {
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
            if (!isCurrent(target, gen)) return
            retryDelayMs = INITIAL_RETRY_MS
            applyState(state)
        } catch {
            if (input) dirtySinceReport = true
        } finally {
            if (isCurrent(target, gen)) scheduleHeartbeat('report')
        }
    }

    const releaseTarget = (target: LeaseTarget | null, keepalive = false) => {
        generation += 1
        clearHeartbeat()
        dirtySinceReport = false
        retryDelayMs = INITIAL_RETRY_MS
        holder.value = null
        editing.value = false
        if (!import.meta.client || !sessionId || !target) return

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
        const request = $fetch(url, {
            method: 'POST',
            body: { action: 'release', session: sessionId },
        })
            .then(() => undefined)
            .catch(() => undefined)
            .finally(() => {
                if (pendingRelease === request) pendingRelease = null
            })
        pendingRelease = request
    }

    const target = computed<LeaseTarget | null>(() => {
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

        useEventListener(document, 'visibilitychange', () => {
            if (!activeTarget || disposed) return
            if (document.visibilityState === 'visible') {
                if (scheduledAction === 'acquire') void acquire(activeTarget)
                else void sendReport()
            } else scheduleHeartbeat(scheduledAction)
        })

        useEventListener(window, 'pagehide', () => {
            releaseTarget(activeTarget, true)
            activeTarget = null
        })

        useEventListener(window, 'pageshow', (event: PageTransitionEvent) => {
            if (!event.persisted || disposed) return
            const next = target.value
            if (!next) return
            activeTarget = next
            void acquire(next)
        })

        onBeforeUnmount(() => {
            disposed = true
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
