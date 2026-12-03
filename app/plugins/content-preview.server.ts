export default defineNuxtPlugin(() => {
    const event = useRequestEvent()
    const previewActive = useState<boolean>('content-preview-active', () => false)
    previewActive.value = Boolean(
        event?.context &&
        'contentPreview' in event.context &&
        event.context.contentPreview === true,
    )
})
