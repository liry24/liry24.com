import type { Predictor } from 'gpu-icons-search'

const PREDICTOR_IDLE_MS = 60_000

let sharedPredictor: Promise<Predictor> | undefined
let sharedIdleTimer: ReturnType<typeof setTimeout> | undefined
let activeOpenPickers = 0

function disposeSharedPredictor() {
    if (activeOpenPickers > 0) return
    void sharedPredictor?.then(
        (model) => model.dispose(),
        () => {},
    )
    sharedPredictor = undefined
}

function scheduleSharedDispose() {
    if (sharedIdleTimer) clearTimeout(sharedIdleTimer)
    sharedIdleTimer = setTimeout(disposeSharedPredictor, PREDICTOR_IDLE_MS)
}

function cacheSharedPredictor(pending: Promise<Predictor>) {
    sharedPredictor = pending
    void pending.catch(() => {
        if (sharedPredictor === pending) sharedPredictor = undefined
    })
    return pending
}

export function useAdminIconSearch(isOpen: () => boolean) {
    let session = 0
    let wasOpen = false

    watch(
        isOpen,
        (open) => {
            if (open === wasOpen) return
            wasOpen = open
            if (open) {
                activeOpenPickers += 1
                if (sharedIdleTimer) {
                    clearTimeout(sharedIdleTimer)
                    sharedIdleTimer = undefined
                }
            } else {
                session++
                activeOpenPickers = Math.max(0, activeOpenPickers - 1)
                if (activeOpenPickers === 0) scheduleSharedDispose()
            }
        },
        { flush: 'sync', immediate: true },
    )

    onScopeDispose(() => {
        session++
        if (wasOpen) {
            wasOpen = false
            activeOpenPickers = Math.max(0, activeOpenPickers - 1)
            if (activeOpenPickers === 0) scheduleSharedDispose()
        }
    })

    async function predict(query: string, signal: AbortSignal) {
        const active = session
        try {
            const { createPredictor, isSupported } = await import('gpu-icons-search')
            signal.throwIfAborted()
            if (active !== session) return []
            const pending =
                sharedPredictor ??
                cacheSharedPredictor(
                    isSupported()
                        ? createPredictor({ backend: 'webgpu' }).catch(() =>
                              createPredictor({ backend: 'cpu' }),
                          )
                        : createPredictor({ backend: 'cpu' }),
                )
            const model = await pending
            signal.throwIfAborted()
            if (active !== session) return []
            try {
                return await model.predict(query, { limit: 2, signal })
            } catch (error) {
                signal.throwIfAborted()
                if (active !== session || model.backend !== 'webgpu') throw error
                let fallbackPromise = sharedPredictor
                if (sharedPredictor === pending) {
                    model.dispose()
                    fallbackPromise = cacheSharedPredictor(createPredictor({ backend: 'cpu' }))
                }
                const fallback = await fallbackPromise
                signal.throwIfAborted()
                if (!fallback || active !== session) return []
                return await fallback.predict(query, { limit: 2, signal })
            }
        } catch {
            signal.throwIfAborted()
            return []
        }
    }

    return async (
        input: string,
        signal: AbortSignal,
        onUpdate?: (items: Array<string>) => void,
    ): Promise<Array<string>> => {
        const query = input.trim()
        if (query.length < 2) return []
        const [direct, predictions] = await Promise.all([
            searchIconify(query, signal).then((items) => {
                signal.throwIfAborted()
                onUpdate?.(items)
                return items
            }),
            predict(query, signal),
        ])
        const words = [...new Set(predictions.map(({ word }) => word))].filter(
            (word) => word.toLowerCase() !== query.toLowerCase(),
        )
        const related = await Promise.all(
            words.map((word) => searchIconify(word, signal).catch(() => [])),
        )
        signal.throwIfAborted()
        // Interleave the expansions so the first related term cannot fill the entire list.
        const expanded = Array.from({ length: 32 }, (_, i) =>
            related.flatMap((ids) => (ids[i] ? [ids[i]] : [])),
        ).flat()
        return [...new Set([...direct, ...expanded])].slice(0, 48)
    }
}
