export const useAdminArtDepth = () => {
    const { uploadImage } = useAdminMediaUpload('art-depths')
    const generating = ref(false)
    const error = ref('')

    const generateAndUpload = async (
        source: File | string,
        baseName?: string,
    ): Promise<MediaReference | undefined> => {
        generating.value = true
        error.value = ''
        try {
            const { file } = await generateArtDepthFile(source, { baseName })
            return await uploadImage(file)
        } catch (error_) {
            error.value = adminErrorMessage(error_, 'Could not generate depth map.')
            return undefined
        } finally {
            generating.value = false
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
        error,
        generateAndUploadFromFile,
        generateAndUploadFromMedia,
    }
}
