export type AdminMediaFolder = 'posts' | 'works' | 'arts' | 'art-depths' | 'games' | 'uploads'

export const useAdminMediaUpload = (folder: MaybeRefOrGetter<AdminMediaFolder>) => {
    const activeUploads = ref(0)
    const uploading = computed(() => activeUploads.value > 0)

    const uploadImage = async (file: File): Promise<MediaReference> => {
        const body = new FormData()
        body.append('file', file)
        body.append('folder', toValue(folder))
        return await $fetch('/api/admin/media', {
            method: 'POST',
            body,
        })
    }

    const uploadSingle = async (
        file: File,
        options?: { successTitle?: string; fallbackError?: string },
    ): Promise<MediaReference | undefined> => {
        const toast = useToast()
        activeUploads.value += 1
        try {
            const media = await uploadImage(file)
            if (options?.successTitle) toast.add({ title: options.successTitle, color: 'success' })
            return media
        } catch (error) {
            toastAdminError(
                error,
                options?.fallbackError ?? 'Could not upload image.',
                'Upload failed',
            )
            return undefined
        } finally {
            activeUploads.value = Math.max(0, activeUploads.value - 1)
        }
    }

    return {
        uploading,
        uploadImage,
        uploadSingle,
    }
}
