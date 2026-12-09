export const useAdminReorder = (options: {
    model: PortfolioCollectionName | 'games'
    currentOrder: ComputedRef<Array<string>>
    allOrder?: ComputedRef<Array<string>>
    refresh: () => Promise<void>
    focusToggle?: () => void
    onEnd?: () => void
    successTitle?: string
    errorMessage?: string
}) => {
    const toast = useToast()
    const reorderFrom = ref<Array<string> | null>(null)
    const allOrderFrom = ref<Array<string> | null>(null)
    const orderDraft = ref<Array<string>>([])
    const savingOrder = ref(false)

    const reordering = computed(() => reorderFrom.value !== null)
    const visibleOrder = computed({
        get: () => (reordering.value ? orderDraft.value : options.currentOrder.value),
        set: (value: Array<string>) => {
            orderDraft.value = value
        },
    })
    const orderChanged = computed(() =>
        Boolean(reorderFrom.value?.some((id, index) => id !== orderDraft.value[index])),
    )

    const beginReorder = (subset?: ReadonlyArray<string>) => {
        const snapshot = [...(subset ?? options.currentOrder.value)]
        reorderFrom.value = snapshot
        allOrderFrom.value = options.allOrder ? [...options.allOrder.value] : null
        orderDraft.value = [...snapshot]
    }

    const endReorder = async () => {
        reorderFrom.value = null
        allOrderFrom.value = null
        orderDraft.value = []
        options.onEnd?.()
        await nextTick()
        options.focusToggle?.()
    }

    const cancelReorder = () => {
        void endReorder()
    }

    const safeRefresh = async () => {
        try {
            await options.refresh()
            return true
        } catch (refreshError) {
            toastAdminError(refreshError, 'Could not refresh order.')
            return false
        }
    }

    const saveOrder = async () => {
        const fromSubset = reorderFrom.value
        if (!fromSubset || !orderChanged.value || savingOrder.value) return

        const from = allOrderFrom.value ?? fromSubset
        const to = allOrderFrom.value
            ? spliceGroupOrder(allOrderFrom.value, fromSubset, orderDraft.value)
            : orderDraft.value

        savingOrder.value = true
        let resetOrder = false
        try {
            await $fetch('/api/admin/reorder', {
                method: 'POST',
                body: { model: options.model, from, to },
            })
            await options.refresh()
            toast.add({
                title:
                    options.successTitle ??
                    (options.model === 'games' ? 'Saved order' : 'Saved order as draft'),
                color: 'success',
            })
            resetOrder = true
        } catch (error) {
            if (adminErrorStatus(error) === 409) {
                if (await safeRefresh()) {
                    const latestOrder = options.allOrder?.value ?? options.currentOrder.value
                    resetOrder =
                        latestOrder.length !== from.length ||
                        latestOrder.some((id, index) => id !== from[index])
                }
            }
            toastAdminError(error, options.errorMessage ?? 'Could not save order.')
        } finally {
            savingOrder.value = false
            if (resetOrder) await endReorder()
        }
    }

    return {
        reordering,
        visibleOrder,
        orderChanged,
        savingOrder,
        beginReorder,
        cancelReorder,
        saveOrder,
    }
}
