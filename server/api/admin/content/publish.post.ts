import { z } from 'zod'

import content from '#server/content'

const collectionSchema = z.enum(contentCollectionNames)

const publishPayloadSchema = z.discriminatedUnion('action', [
    z.object({
        action: z.literal('publish'),
        collection: collectionSchema,
        id: z.string().min(1),
        digest: z.string().min(1).nullable().optional(),
        leaseSession: leaseSessionSchema.optional(),
        message: z.string().optional(),
    }),
    z.object({
        action: z.literal('schedule'),
        collection: collectionSchema,
        id: z.string().min(1),
        at: z.iso.datetime({ offset: true }),
        digest: z.string().min(1).nullable().optional(),
        leaseSession: leaseSessionSchema.optional(),
        message: z.string().optional(),
    }),
    z.object({
        action: z.literal('unschedule'),
        scheduleId: z.string().min(1),
    }),
])

async function validatePostGameReferences(id: string, digest: string) {
    const post = await content.collection('posts').get(id, { ref: 'draft' })
    if (post?.digest !== digest) {
        throw createError({
            status: 409,
            statusText:
                'The post draft changed after this version was saved. Review the latest draft before publishing.',
        })
    }

    if (!post.data.gameMentions?.length) return post

    const gameIds = await gameCatalog().existingIds(post.data.gameMentions)
    if (post.data.gameMentions.some((gameId) => !gameIds.has(gameId))) {
        throw createError({
            status: 400,
            statusText:
                'Save the post again so every mentioned game is registered before publishing.',
        })
    }
    return post
}

export default defineEventHandler(async (event) => {
    const session = await requireAdminSession(event)
    const input = await readValidatedJsonBody(event, publishPayloadSchema, {
        invalidStatusText: 'Invalid publish payload',
    })

    try {
        if (input.action === 'unschedule') {
            await content.unschedule(input.scheduleId, {
                metadata: { actorUserId: session.user.id },
            })
            return { ok: true }
        }

        if (input.action === 'schedule' && Date.parse(input.at) <= Date.now())
            throw createError({ status: 400, statusText: 'Choose a future publication time.' })

        let digest = input.digest
        if (digest === undefined) {
            const status = await content.collection(input.collection).status(input.id)
            if (!status) throw createError({ status: 404, statusText: 'Document not found' })

            digest = status.draft
        }

        // Scheduled publishes are executed directly by content.publishDue() against the pinned digest,
        // so post slug claiming/generation must run before pinning the expect digest for both publish and schedule.
        if (input.collection === 'posts' && digest) {
            const post = await validatePostGameReferences(input.id, digest)
            if (!post.issues?.length) digest = await preparePostSlug(post, input.leaseSession)
        }
        const expect = [{ collection: input.collection, id: input.id, digest }]

        if (input.action === 'publish') {
            const result = await content.publish({
                expect,
                message: input.message,
                metadata: { actorUserId: session.user.id },
            })
            return { ok: true, result }
        }

        const schedule = await content.schedule({
            at: input.at,
            expect,
            message: input.message,
            metadata: { actorUserId: session.user.id },
        })
        return { ok: true, schedule }
    } catch (error) {
        rethrowContentError(error)
    }
})
