let nextViewerModalId = 0
const activeViewerModalStack: Array<number> = []

const readViewerModalId = (state: unknown): number | undefined =>
    typeof state === 'object' &&
    state !== null &&
    '__viewerModalId' in state &&
    typeof state.__viewerModalId === 'number'
        ? state.__viewerModalId
        : undefined

export const useViewerModal = (open: Ref<boolean>) => {
    const modalId = ++nextViewerModalId
    const historyStateAdded = ref(false)
    let returnFocus: FocusableElement | null = null

    const removeFromStack = () => {
        const index = activeViewerModalStack.lastIndexOf(modalId)
        if (index !== -1) activeViewerModalStack.splice(index, 1)
    }

    const restoreFocus = (event: Event) => {
        if (returnFocus?.isConnected) {
            event.preventDefault()
            returnFocus.focus()
        }
    }

    const onPopState = () => {
        if (!open.value || !historyStateAdded.value) return
        if (activeViewerModalStack.at(-1) !== modalId) return
        if (readViewerModalId(history.state) === modalId) return

        historyStateAdded.value = false
        removeFromStack()
        open.value = false
    }

    watch(
        open,
        (val) => {
            if (!import.meta.client) return

            if (val) {
                returnFocus = captureActiveFocus()
                const currentState: unknown = history.state
                const nextState = Object.assign(
                    {},
                    typeof currentState === 'object' && currentState !== null ? currentState : null,
                    { __viewerModal: true, __viewerModalId: modalId },
                )
                history.pushState(nextState, '')
                activeViewerModalStack.push(modalId)
                historyStateAdded.value = true
                window.addEventListener('popstate', onPopState)
            } else {
                window.removeEventListener('popstate', onPopState)
                removeFromStack()
                if (historyStateAdded.value) {
                    historyStateAdded.value = false
                    if (readViewerModalId(history.state) === modalId) history.back()
                }
            }
        },
        { immediate: true },
    )

    onUnmounted(() => {
        if (!import.meta.client) return
        window.removeEventListener('popstate', onPopState)
        removeFromStack()
        if (historyStateAdded.value) {
            historyStateAdded.value = false
            if (readViewerModalId(history.state) === modalId) history.back()
        }
    })

    return { restoreFocus }
}
