import content from '#server/content'

export default defineEventHandler(async (event) => {
    const session = await requireAdminSession(event)
    const collectionName = parseCollectionName(getRouterParam(event, 'collection'))
    const id = readDecodedRouterParam(event, 'id', 'Document not found')

    const publishDeletion = getQuery(event).publish === 'true'
    const col = content.collection(collectionName)
    if (collectionName === 'posts' && publishDeletion) {
        const published = await content.collection('posts').get(id, { ref: 'published' })
        if (published && !(await claimPostSlugs(id, published.data.slug))) throw postSlugConflict()
    }
    try {
        await col.remove(id)
    } catch (error) {
        const code =
            error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
                ? error.code
                : ''
        if (code === 'WORKSPACE_CONFLICT' || code === 'CONTENT_LEASE_HELD') {
            const message =
                error &&
                typeof error === 'object' &&
                'message' in error &&
                typeof error.message === 'string'
                    ? error.message
                    : 'Document cannot be deleted while it is being edited.'
            throw createError({ status: 409, statusText: message, message, cause: error })
        }
        throw error
    }
    if (publishDeletion) {
        await content.publish({
            expect: [{ collection: collectionName, id, digest: null }],
            metadata: { actorUserId: session.user.id },
        })
    }
    return { ok: true, id }
})
