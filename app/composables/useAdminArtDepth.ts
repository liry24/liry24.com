export const useAdminArtDepth = () => {
    const { uploadImage } = useAdminMediaUpload('art-depths')
    const activeCount = ref(0)
    const generating = computed(() => activeCount.value > 0)
    let disposed = false

    onScopeDispose(() => {
        disposed = true
    })

    const generateAndUpload = async (
        source: File | string,
        baseName?: string,
    ): Promise<MediaReference | undefined> => {
        if (disposed) return undefined
        activeCount.value += 1
        try {
            const { file } = await generateArtDepthFile(source, { baseName })
            if (disposed) return undefined
            const uploaded = await uploadImage(file)
            return disposed ? undefined : uploaded
        } catch (error_) {
            if (!disposed) toastAdminError(error_, 'Could not generate depth map.')
            return undefined
        } finally {
            activeCount.value = Math.max(0, activeCount.value - 1)
        }
    }

    const generateAndUploadFromFile = async (file: File): Promise<MediaReference | undefined> =>
        await generateAndUpload(file, file.name)

    const generateAndUploadFromMedia = async (
        image: MediaReference,
    ): Promise<MediaReference | undefined> =>
        await generateAndUpload(sameOriginMediaUrl(image), image.pathname)

    return {
        generating,
        generateAndUploadFromFile,
        generateAndUploadFromMedia,
    }
}
