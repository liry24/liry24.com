import { z } from 'zod'

import content from '#server/content'

const sessionPayloadSchema = z.object({
    action: z.enum(['acquire', 'report', 'release']),
    session: leaseSessionSchema,
    takeover: z.boolean().optional(),
    kind: z.enum(['view', 'edit']).optional(),
    input: z.boolean().optional(),
})

export default defineEventHandler(async (event) => {
    const authSession = await requireAdminSession(event)
    const collection = parseCollectionName(getRouterParam(event, 'collection'))
    const id = validateDocumentId(readDecodedRouterParam(event, 'id', 'Document not found'))

    const parsed = sessionPayloadSchema.safeParse(await readBody(event))
    if (!parsed.success) {
        throw createError({
            status: 400,
            statusText: parsed.error.issues[0]?.message ?? 'Invalid lease request',
        })
    }

    const body = parsed.data
    if (body.action === 'release') {
        await content.sessions.release(collection, id, { session: body.session })
        return { released: true }
    }

    const user = {
        id: authSession.user.id,
        name: authSession.user.name ?? authSession.user.email ?? 'Admin',
        image: authSession.user.image ?? null,
    }

    if (body.action === 'acquire') {
        return await content.sessions.acquire(collection, id, {
            session: body.session,
            user,
            takeover: body.takeover,
        })
    }

    return await content.sessions.report(collection, id, {
        session: body.session,
        user,
        kind: body.kind ?? 'edit',
        input: body.input,
    })
})
