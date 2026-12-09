import content from '#server/content'

export default defineEventHandler(async (event) => {
    const session = await requireAdminSession(event)
    const collectionName = parseCollectionName(getRouterParam(event, 'collection'))
    const id = validateDocumentId(readDecodedRouterParam(event, 'id', 'Document not found'))

    const query = getQuery(event)
    const publishDeletion = query.publish === 'true'
    const rawLeaseSession = typeof query.leaseSession === 'string' ? query.leaseSession : undefined
    let leaseSession: string | undefined
    if (rawLeaseSession !== undefined) {
        const parsedSession = leaseSessionSchema.safeParse(rawLeaseSession)
        if (!parsedSession.success)
            throw createError({ status: 400, statusText: 'Invalid lease session.' })
        leaseSession = parsedSession.data
    }

    const col = content.collection(collectionName)
    try {
        if (collectionName === 'posts' && publishDeletion) {
            const published = await content.collection('posts').get(id, { ref: 'published' })
            if (published && !(await claimPostSlugs(id, published.data.slug)))
                throw postSlugConflict()
        }
        await col.remove(id, leaseSession ? { session: leaseSession } : undefined)
        if (publishDeletion) {
            await content.publish({
                expect: [{ collection: collectionName, id, digest: null }],
                metadata: { actorUserId: session.user.id },
            })
        }
    } catch (error) {
        rethrowContentError(error, 'Document cannot be deleted while it is being edited.')
    }
    return { ok: true, id }
})
