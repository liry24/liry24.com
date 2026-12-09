export function useMasonryGrid(
    itemIds: ComputedRef<ReadonlyArray<string>> | Ref<ReadonlyArray<string>>,
    options?: {
        gap?: number
        rowSize?: number
        idAttribute?: string
        fallbackHeight?: number
    },
) {
    const gap = options?.gap ?? 20
    const rowSize = options?.rowSize ?? 4
    const idAttribute = options?.idAttribute ?? 'data-masonry-id'
    const fallbackSpan = Math.ceil(((options?.fallbackHeight ?? 200) + gap) / rowSize)

    const cards = shallowReactive(new Map<string, HTMLElement>())
    const rowSpans = shallowReactive(new Map<string, number>())
    const masonryReady = computed(() => itemIds.value.every((id) => rowSpans.has(id)))

    function setCard(id: string, element: HTMLElement | null) {
        if (element) {
            cards.set(id, element)
            return
        }

        cards.delete(id)
        rowSpans.delete(id)
    }

    useResizeObserver(
        computed(() => [...cards.values()]),
        (entries) => {
            for (const { target, borderBoxSize, contentRect } of entries) {
                const id = target.getAttribute(idAttribute)
                if (!id || cards.get(id) !== target) continue

                const height = borderBoxSize[0]?.blockSize ?? contentRect.height
                // Include the vertical gap in the span; fall back if height is 0 so masonryReady still resolves.
                rowSpans.set(id, height > 0 ? Math.ceil((height + gap) / rowSize) : fallbackSpan)
            }
        },
        { box: 'border-box' },
    )

    const gridStyle = {
        '--masonry-gap': `${gap}px`,
        '--masonry-row-size': `${rowSize}px`,
    }

    const cardStyle = (id: string) => ({
        '--masonry-row-span': rowSpans.get(id),
    })

    return {
        gap,
        rowSize,
        rowSpans,
        masonryReady,
        setCard,
        gridStyle,
        cardStyle,
    }
}
