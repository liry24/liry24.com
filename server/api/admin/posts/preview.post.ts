import { parseMarkdown } from 'comark/parse'
import { z } from 'zod'

const previewBodySchema = z.object({
    body: z.string().max(262_144),
})

export default defineEventHandler(async (event): Promise<PostRenderedDocument> => {
    await requireAdminSession(event)
    const parsed = await readValidatedJsonBody(event, previewBodySchema, {
        invalidStatusText: 'Invalid preview request',
        useIssueMessage: true,
    })

    const tree = await parseMarkdown(parsed.body, {
        plugins: postMarkdownPlugins,
        autoClose: false,
    })
    return toPostRenderedDocument(tree)
})
