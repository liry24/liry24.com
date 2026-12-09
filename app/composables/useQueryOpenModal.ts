export function useQueryOpenModal<T>(options: {
    param: string
    resolve: (value: string) => T | undefined
    open: (matched: T) => Promise<void> | void
}) {
    const route = useRoute()
    const router = useRouter()

    onMounted(async () => {
        const raw = route.query[options.param]
        const value = (Array.isArray(raw) ? raw[0] : raw)?.trim()
        if (!value) return

        const matched = options.resolve(value)
        if (!matched) return

        await options.open(matched)

        const currentRaw = route.query[options.param]
        const currentValue = (Array.isArray(currentRaw) ? currentRaw[0] : currentRaw)?.trim()
        if (currentValue !== value) return

        const nextQuery = { ...route.query }
        delete nextQuery[options.param]
        await router.replace({ query: nextQuery })
    })
}
