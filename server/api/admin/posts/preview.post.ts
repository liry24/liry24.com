import { parseMarkdown } from 'comark/parse'
import { z } from 'zod'

const previewBodySchema = z.object({
    body: z.string().max(262_144),
})

export default defineEventHandler(async (event): Promise<PostRenderedDocument> => {
    await requireAdminSession(event)
    event.res.headers.set('Cache-Control', 'private, no-store')

    const parsed = previewBodySchema.safeParse(await readBody(event))
    if (!parsed.success) {
        throw createError({
            status: 400,
            statusText: parsed.error.issues[0]?.message ?? 'Invalid preview request',
        })
    }

    const tree = await parseMarkdown(parsed.data.body, {
        plugins: postMarkdownPlugins,
        autoClose: false,
    })
    return toPostRenderedDocument(tree)
})
