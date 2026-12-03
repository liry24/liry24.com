import content from '#server/content'

function isMissingContentKeyError(error: unknown): boolean {
    return (
        typeof error === 'object' &&
        error !== null &&
        (('code' in error && error.code === 'CONTENT_R0010') ||
            ('message' in error &&
                typeof error.message === 'string' &&
                error.message.includes('VITEHUB_CONTENT_KEY')))
    )
}

export default defineEventHandler(async (event) => {
    const session = await requireAdminSession(event)
    const allowed = await content.can({
        action: 'read-draft',
        collection: 'posts',
        user: session.user,
    })
    if (!allowed) throw createError({ status: 403, statusText: 'Access denied' })

    try {
        const preview = await content.preview.enable(event)
        return {
            active: true,
            expiresAt: preview.expiresAt?.toISOString() ?? null,
        }
    } catch (error) {
        if (isMissingContentKeyError(error)) {
            throw createError({
                status: 503,
                statusText: 'Draft preview is not configured.',
                message: 'Configure VITEHUB_CONTENT_KEY to enable draft previews.',
            })
        }
        throw error
    }
})
