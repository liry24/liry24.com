import { contentSchedulesRef } from 'vite-hub/content'
import { isWorkspaceConflict } from 'vite-hub/workspace'
import { z } from 'zod'

import content from '#server/content'

const payloadSchema = z.object({
    model: z.enum([...contentCollectionNames.filter((name) => name !== 'posts'), 'games']),
    from: z.array(z.string().min(1)),
    to: z.array(z.string().min(1)),
})

const jsonDocument = z.looseObject({})

function orderConflict() {
    return createError({
        status: 409,
        statusText: 'The list changed. Review the latest order and try again.',
    })
}

function hasErrorCode(value: unknown, code: string): boolean {
    return typeof value === 'object' && value !== null && 'code' in value && value.code === code
}

function throwWorkspaceError(error: unknown): never {
    if (isWorkspaceConflict(error)) throw orderConflict()

    const cause =
        typeof error === 'object' && error !== null && 'cause' in error ? error.cause : undefined
    if (hasErrorCode(error, 'CONTENT_LEASE_HELD') || hasErrorCode(cause, 'CONTENT_LEASE_HELD')) {
        throw createError({
            status: 409,
            statusText: 'An item is being edited. Try again after it is saved.',
        })
    }
    throw error
}

function orderChanges(
    items: Array<{ id: string; data: { order?: number } }>,
    { from, to }: Pick<z.infer<typeof payloadSchema>, 'from' | 'to'>,
) {
    const expectedIds = new Set(from)
    if (
        from.length !== to.length ||
        expectedIds.size !== from.length ||
        new Set(to).size !== to.length ||
        to.some((id) => !expectedIds.has(id))
    ) {
        throw createError({
            status: 400,
            statusText: 'Provide the same unique items in both orders.',
        })
    }
    if (items.length === to.length && items.every(({ id }, index) => id === to[index])) return []

    if (items.length !== from.length || items.some(({ id }, index) => id !== from[index]))
        throw orderConflict()

    const current = new Map(items.map(({ id, data }) => [id, data.order ?? 0]))
    const ranks = Array.from(current.values())
    const distinctRanks = new Set(ranks).size === ranks.length
    return to.flatMap((id, index) => {
        const order = distinctRanks ? (ranks[index] ?? index) : index
        return current.get(id) === order ? [] : [{ id, order }]
    })
}

export default defineEventHandler(async (event) => {
    const session = await requireAdminSession(event)
    const input = await readValidatedJsonBody(event, payloadSchema, {
        requireJsonContentType: true,
        invalidStatusText: 'Invalid reorder payload.',
    })

    if (input.model === 'games') {
        const catalog = gameCatalog()
        const items = await catalog.listOrdered()
        const changes = orderChanges(items, input)
        const expected = items.map(({ id, data }) => ({ id, order: data.order ?? 0 }))
        if (changes.length && !(await catalog.reorder(expected, changes))) throw orderConflict()

        return { ok: true }
    }

    const collection = content.collection(input.model)
    const { history } = useWorkspace('content', { mode: 'write' })
    const [[draftError, draft], [schedulesHeadError, schedulesHead]] = await Promise.all([
        history.head({ ref: 'draft' }),
        history.head({ ref: contentSchedulesRef }),
    ])
    if (draftError) throwWorkspaceError(draftError)
    if (schedulesHeadError) throwWorkspaceError(schedulesHeadError)

    const [publishedError, published] = draft
        ? ([undefined, null] as const)
        : await history.head({ ref: 'published' })
    if (publishedError) throwWorkspaceError(publishedError)

    const revision = draft ?? published
    const [docs, schedules] = await Promise.all([
        revision ? listCollectionByName(input.model, 'draft', revision.id) : Promise.resolve([]),
        content.schedules({ collection: input.model }),
    ])
    const items = docs
        .slice()
        .sort((a, b) => a.data.order - b.data.order || a.id.localeCompare(b.id))
    const changes = orderChanges(items, input)
    if (!changes.length) return { ok: true }

    if (!revision) throw orderConflict()

    const scheduledIds = new Set(
        schedules
            .filter((schedule) => schedule.status !== 'failed')
            .flatMap((schedule) => schedule.expect)
            .filter((item) => item.collection === input.model)
            .map((item) => item.id),
    )
    if (changes.some(({ id }) => scheduledIds.has(id))) {
        throw createError({
            status: 409,
            statusText: 'Unschedule affected items before reordering.',
        })
    }
    const put = Object.fromEntries(
        await Promise.all(
            changes.map(async ({ id, order }) => {
                const raw = await collection.raw(id, { revision: revision.id })
                if (!raw) throw orderConflict()

                const data = jsonDocument.parse(JSON.parse(raw.text))
                return [raw.path, JSON.stringify({ ...data, order }, null, 2) + '\n'] as const
            }),
        ),
    )

    const ifHeads = {
        [contentSchedulesRef]: schedulesHead?.id ?? null,
    }
    const options = {
        ref: 'draft',
        ifHead: draft?.id ?? null,
        ifHeads: published ? { ...ifHeads, published: published.id } : ifHeads,
        message: `Reorder ${input.model}`,
        metadata: { actorUserId: session.user.id },
    }
    if (draft) {
        const [commitError] = await history.commit({ ...options, changes: { put } })
        if (commitError) throwWorkspaceError(commitError)
    } else {
        // Match Content's draft fallback when the workspace only has a published ref.
        const [openError, view] = await history.open(revision.id)
        if (openError) throwWorkspaceError(openError)

        const [listError, listed] = await view.list('', { recursive: true })
        if (listError) throwWorkspaceError(listError)

        const entries = listed.filter((entry) => entry.type === 'file')
        const files: Record<string, string | Uint8Array> = Object.fromEntries(
            await Promise.all(
                entries.map(async ({ path }): Promise<readonly [string, string | Uint8Array]> => {
                    const existing = put[path]
                    if (existing !== undefined) return [path, existing]

                    const [readError, bytes] = await view.readFile(path, { encoding: 'binary' })
                    if (readError) throwWorkspaceError(readError)

                    return [path, bytes]
                }),
            ),
        )
        const [commitError] = await history.commit({ ...options, files })
        if (commitError) throwWorkspaceError(commitError)
    }
    return { ok: true }
})
