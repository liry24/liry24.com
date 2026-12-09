import { defineForm } from 'vite-hub/forms'
import { z } from 'zod'

import content from '#server/content'

const workFormSchema = z.object({
    id: z.string().optional(),
    leaseSession: leaseSessionSchema.optional(),
    data: workFieldsSchema
        .partial({ slug: true })
        .extend({ order: z.number().finite().optional() }),
})

export default defineForm({
    ...adminFormOptions,
    store: false,
    schema: workFormSchema,
    onSubmit: adminFormSubmit(async ({ data: { id, leaseSession, data } }) => {
        const saved = await saveEntryDraft(content.collection('works'), {
            id,
            data,
            key: 'slug',
            session: leaseSession,
            fields: (slug, order) => ({ ...data, slug, order }),
            label: data.title,
        })
        return Response.json({ id: saved.id }, { status: 201 })
    }),
})
